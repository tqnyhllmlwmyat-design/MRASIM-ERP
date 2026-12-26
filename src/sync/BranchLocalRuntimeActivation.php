<?php
declare(strict_types=1);
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchLocalActivationProof.php';
require_once __DIR__.'/BranchWriteFence.php';

/**
 * Internal local maintenance transition, never an HTTP endpoint. Root-signed
 * offline lease is distinct from the grant's initial acceptance expiry.
 * It is deliberately at most 24 hours; renewal is not implemented here.
 * Clock tampering/full-disk clones are outside the protection of local wall time.
 * Activation does NOT start the application, create a session, remove the native
 * quarantine markers, bind the replication journal, or verify a live remote
 * connection. Bootstrap must bind the exact sender journal before serving.
 */
final class BranchLocalRuntimeActivation
{
    public const RESULT='BRANCH_LOCAL_RUNTIME_ACTIVE_V1';
    public const MAX_LEASE_SECONDS=86400;
    private const ACTOR='sync-local-runtime-activation:v1';
    private const BUSINESS=['suppliers','catalog_items','bookings','calendar_blocks','documents','document_lines','work_orders','work_order_lines','approvals',
                             'financial_accounts','financial_operations','ledger_entries','attachments','notifications'];
    private readonly string $org;
    private readonly string $rawOrg;
    private readonly string $partition;
    private readonly string $node;
    private readonly string $profileSha;
    private readonly string $centerPublic;
    private readonly BranchLocalActivationProof $proof;
    private ?BranchWriteFence $bound=null;

    public function __construct(private readonly Database $db,private readonly BranchRuntimeIdentity $runtime,private readonly string $seed){
        $this->org=$runtime->organization();$this->rawOrg=requireId($this->org);$this->partition=$runtime->partition();$this->node=$runtime->node();
        if(!$db->mysql||$this->partition===$this->org||preg_match('/\A[a-f0-9]{64}\z/D',$seed)!==1)
            throw new InvalidArgumentException('Local independent branch runtime identity and verified seed required.');
        $peer=$runtime->peers()[$this->node]??null;
        if(count($runtime->peers())!==1||!is_array($peer)||!($peer['profile'] instanceof BranchPeerProfile)||
           !is_string($peer['wire_sha256']??null)||preg_match('/\A[a-f0-9]{64}\z/D',$peer['wire_sha256'])!==1||
           $peer['profile']->sender()!==$this->node||$peer['profile']->partition()!==$this->partition||
           $peer['profile']->recipient()!==$runtime->authority()->writer($this->org))
            throw new InvalidArgumentException('Exact signed center profile required.');
        $this->profileSha=$peer['wire_sha256'];$this->centerPublic=$peer['profile']->peerKey();
        $this->proof=new BranchLocalActivationProof($db,$this->org,$runtime->rootPublic(),$this->node,
            $runtime->nodePublic(),$runtime->nodeSecret(),$this->centerPublic,$seed);
    }
    public static function markerPresent(Database $db):bool{
        return $db->one("SELECT id FROM audit_events WHERE created_actor=? OR result_code LIKE 'BRANCH_LOCAL_RUNTIME_ACTIVE%' LIMIT 1",[self::ACTOR])!==null;
    }
    private static function fields(array $a,array $names):void{
        $keys=array_keys($a);sort($keys);sort($names);
        if($keys!==$names)throw new InvalidArgumentException('Unexpected local runtime lease or marker fields.');
    }
    private static function id(mixed $v):string{
        if(!is_string($v)||preg_match('/\A[a-f0-9]{32}\z/D',$v)!==1)throw new InvalidArgumentException('Invalid lease identity.');
        return $v;
    }
    private static function decode(string $wire):array{
        try{$a=json_decode($wire,true,12,JSON_THROW_ON_ERROR);}catch(JsonException $e){throw new InvalidArgumentException('Invalid runtime evidence JSON.',0,$e);}
        if(!is_array($a)||packJson($a)!==$wire)throw new InvalidArgumentException('Noncanonical runtime evidence.');
        return $a;
    }
    private static function b64(mixed $v):string{
        if(!is_string($v)||$v===''||($s=base64_decode($v,true))===false||base64_encode($s)!==$v)
            throw new InvalidArgumentException('Invalid runtime evidence encoding.');
        return $s;
    }
    private static function signed(string $wire,string $key):array{
        if(strlen($wire)>32768)throw new InvalidArgumentException('Runtime evidence exceeds bound.');
        $f=self::decode($wire);self::fields($f,['body','sig']);$body=self::b64($f['body']);$sig=self::b64($f['sig']);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$key))
            throw new InvalidArgumentException('Runtime evidence signature rejected.');
        return self::decode($body);
    }
    private static function sha(string $s):string{return hash('sha256',$s);}
    private static function eventTime(string $s):int{
        $d=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.u',$s,new DateTimeZone('UTC'));
        if(!$d||$d->format('Y-m-d H:i:s.u')!==$s)throw new InvalidArgumentException('Invalid runtime activation persistence time.');
        return $d->getTimestamp();
    }
    private function independent():void{
        if($this->db->inManagedTransaction()||$this->db->pdo->inTransaction())
            throw new Fault(409,'Runtime activation requires an independent maintenance connection.');
    }
    private function durableIdentity():void{
        $i=BranchRuntimeIdentity::load($this->db->config);
        $p=$i?($i->peers()[$this->node]??null):null;
        $original=$this->runtime->peers()[$this->node];
        if(!$i||$i->organization()!==$this->org||$i->node()!==$this->node||$i->partition()!==$this->partition||
           !hash_equals($i->rootPublic(),$this->runtime->rootPublic())||!hash_equals($i->nodeSecret(),$this->runtime->nodeSecret())||
           $i->manifestWire()!==$this->runtime->manifestWire()||!is_array($p)||($p['wire_sha256']??null)!==$this->profileSha||
           $p['ca']!==$original['ca']||$p['leaf']!==$original['leaf'])
            throw new Fault(409,'Durable authenticated branch runtime file missing or mismatched.');
    }
    private function quarantine(bool $required):void{
        // Existing Windows staged provisioner writes exact UTF-8 bytes in
        // DataRoot (parent of the verified private storage directory).
        $storage=$this->db->config['storage']??null;
        if(!is_string($storage)||($real=realpath($storage))===false)throw new Fault(409,'Private storage unavailable.');
        $base=dirname($real);$files=['branch-seed.pending'=>'STAGED','recovery.pending'=>'BRANCH_SEED_STAGED'];$present=0;
        foreach($files as $name=>$expected){
            $file=$base.DIRECTORY_SEPARATOR.$name;
            if(!file_exists($file)&&!is_link($file))continue;
            $present++;
            if(is_link($file)||!is_file($file)||filesize($file)!==strlen($expected)||file_get_contents($file)!==$expected)
                throw new Fault(409,'Exact native branch quarantine markers required.');
        }
        if(($required&&$present!==2)||(!$required&&$present===1))
            throw new Fault(409,'Missing or partially released branch quarantine.');
    }
    private function lease(string $wire):array{
        $this->durableIdentity();
        $receipt=$this->proof->current();
        if($receipt===null)throw new InvalidArgumentException('Verified durable local acceptance proof required.');
        $receiptWire=$this->proof->receiptWire();
        $staged=(new BranchAuthorityState($this->db,$this->org,$this->runtime->rootPublic(),$this->node,$this->runtime->nodePublic(),$this->seed))->current();
        if($staged===null||$staged['manifest_sha256']!==self::sha($this->runtime->manifestWire())||
           $staged['partition']!==$this->partition||$receipt['partition']!==$this->partition||
           !$this->runtime->authority()->permits($this->node,$this->partition,$receipt['epoch'])||
           $this->runtime->authority()->revision()!==$receipt['revision'])
            throw new InvalidArgumentException('Runtime identity does not match accepted signed local topology.');
        $l=self::signed($wire,$this->runtime->rootPublic());
        self::fields($l,['v','purpose','org','partition','node','revision','epoch','manifest_sha256','receipt_sha256','seed_sha256','grant_sha256',
                         'center_fence_sha256','profile_sha256','server_uuid','database_name','user','role_ids','grant_ids','issued_at','expires_at','lease_id']);
        self::id($l['lease_id']);$now=time();
        if($l['v']!==1||$l['purpose']!=='MRASIM_BRANCH_OFFLINE_LEASE'||$l['org']!==$this->org||$l['partition']!==$this->partition||$l['node']!==$this->node||
           $l['revision']!==$receipt['revision']||$l['epoch']!==$receipt['epoch']||$l['manifest_sha256']!==$staged['manifest_sha256']||
           $l['receipt_sha256']!==self::sha($receiptWire)||$l['seed_sha256']!==$this->seed||$l['grant_sha256']!==$receipt['grant_sha256']||
           $l['center_fence_sha256']!==$receipt['center_fence_sha256']||$l['profile_sha256']!==$this->profileSha||
           $l['server_uuid']!==$receipt['server_uuid']||$l['database_name']!==$receipt['database_name']||
           $l['user']!==$receipt['user']||$l['role_ids']!==$receipt['role_ids']||$l['grant_ids']!==$receipt['grant_ids']||
           !is_int($l['issued_at'])||!is_int($l['expires_at'])||$l['issued_at']<$receipt['accepted_at']||$l['issued_at']>$now||
           $l['expires_at']<=$now||$l['expires_at']<=$l['issued_at']||$l['expires_at']-$l['issued_at']>self::MAX_LEASE_SECONDS)
            throw new InvalidArgumentException('Root offline lease context, issued time or expiry rejected.');
        return ['lease'=>$l,'receipt'=>$receipt];
    }

    private function selected(array $receipt,array $lease,bool $initial):array{
        $root=$this->db->get('org_units',$this->rawOrg);$branch=$this->db->get('org_units',requireId($this->partition));
        $unitState=$initial?'RESTRICTED':'ACTIVE';
        if(!$root||!$branch||$root['state']!==$unitState||$branch['state']!==$unitState)
            throw new Fault(409,'Local activated/quarantined unit state mismatch.');
        $users=[];$roles=[];$grants=[];
        foreach($this->db->all('SELECT id,state FROM users') as $u){
            $selected=hex($u['id'])===$receipt['user'];
            if($u['state']!==($selected&&!$initial?'ACTIVE':'SUSPENDED'))throw new Fault(409,'Unexpected user activation state.');
            if($selected)$users[]=$this->db->get('users',$u['id']);
        }
        foreach($this->db->all('SELECT id,state,org_id,role_code,audience,scope_allowed,unit_kind_allowed FROM roles') as $r){
            $selected=in_array(hex($r['id']),$receipt['role_ids'],true);
            if($r['state']!==($selected&&!$initial?'ACTIVE':'DISABLED'))throw new Fault(409,'Unexpected role activation state.');
            if($selected){
                if($r['org_id']!==$this->rawOrg||strtoupper($r['role_code'])==='OWNER'||$r['audience']!=='STAFF'||
                   $r['scope_allowed']!=='UNIT_ONLY'||$r['unit_kind_allowed']!=='BRANCH'||
                   $this->db->one("SELECT id FROM role_permissions WHERE role_id=? AND permission_code='*' AND state='ENABLED'",[bytes($r['id'])]))
                    throw new Fault(409,'Global/owner role cannot be activated locally.');
                $roles[]=$this->db->get('roles',$r['id']);
            }
        }
        foreach($this->db->all('SELECT id,state,org_id,unit_id,user_id,role_id,audience,scope_mode,supplier_id,parent_grant_id,valid_from,valid_to FROM role_grants') as $g){
            $selected=in_array(hex($g['id']),$receipt['grant_ids'],true);
            if($g['state']!==($selected&&!$initial?'ACTIVE':'PENDING'))throw new Fault(409,'Unexpected grant activation state.');
            if($selected){
                if($g['org_id']!==$this->rawOrg||$g['unit_id']!==requireId($this->partition)||$g['user_id']!==requireId($receipt['user'])||
                   !in_array(hex($g['role_id']),$receipt['role_ids'],true)||$g['audience']!=='STAFF'||$g['scope_mode']!=='UNIT'||
                   $g['supplier_id']!==null||$g['parent_grant_id']!==null||self::eventTime($g['valid_from'])>time()||
                   ($g['valid_to']!==null&&self::eventTime($g['valid_to'])<$lease['expires_at']))
                    throw new Fault(409,'Lease exceeds selected branch-only grant authority.');
                $grants[]=$this->db->get('role_grants',$g['id']);
            }
        }
        if(count($users)!==1||count($roles)!==count($receipt['role_ids'])||count($grants)!==count($receipt['grant_ids']))
            throw new Fault(409,'Selected activation identities missing.');
        return ['units'=>[$root,$branch],'users'=>$users,'roles'=>$roles,'role_grants'=>$grants];
    }
    private function fresh():void{
        foreach(self::BUSINESS as $table)
            if($this->db->one("SELECT id FROM $table ORDER BY id LIMIT 1 FOR UPDATE"))throw new Fault(409,'Business rows present before first activation.');
        if($this->db->one("SELECT id FROM auth_records WHERE credential_kind='SESSION' LIMIT 1")||
           $this->db->one("SELECT id FROM audit_events WHERE entity_code IN ('T07','T08','T09','T10','T11','T12','T13','T14','T15','T16','T17','T18','T19','T20')
                         OR event_kind IN ('COMMAND_RESULT','COMMAND_INTAKE') LIMIT 1"))
            throw new Fault(409,'Session or business/command history found before first activation.');
        $allowed=['BRANCH_FRESH_SEED_IMPORTED_V1'=>'system:fresh-seed','BRANCH_AUTHORITY_STAGED_V1'=>'sync-authority-state:v1',
                  'BRANCH_LOCAL_CREDENTIAL_CHALLENGE_V1'=>'sync-local-credential:v1','BRANCH_LOCAL_CREDENTIAL_STAGED_V1'=>'sync-local-credential:v1',
                  'BRANCH_GRANT_STAGED_V1'=>'sync-activation-grant:v1','BRANCH_LOCAL_ACCEPTED_V1'=>'sync-local-activation-proof:v1'];
        $rows=$this->db->all("SELECT org_id,result_code,created_actor FROM audit_events WHERE event_kind='MIGRATION_EVENT' LIMIT 4097");
        if(count($rows)>4096)throw new Fault(409,'Preactivation history bound exceeded.');
        foreach($rows as $r)
            if($r['org_id']!==$this->rawOrg||($allowed[$r['result_code']]??null)!==$r['created_actor'])
                throw new Fault(409,'Unrecognized preactivation runtime history.');
    }

    private function key():string{return hash('sha256',packJson(['MRASIM:branch-local-runtime-active:v1',$this->org]),true);}
    private function body(array $l,int $at,string $leaseWire):array{
        return ['v'=>1,'purpose'=>'MRASIM_BRANCH_LOCAL_RUNTIME_ACTIVATION','state'=>'LOCAL_ACTIVE','write_authority'=>true,'replication_enabled'=>false,
                'session_created'=>false,'org'=>$this->org,'partition'=>$this->partition,'node'=>$this->node,'revision'=>$l['revision'],'epoch'=>$l['epoch'],
                'manifest_sha256'=>$l['manifest_sha256'],'receipt_sha256'=>$l['receipt_sha256'],'seed_sha256'=>$this->seed,
                'grant_sha256'=>$l['grant_sha256'],'center_fence_sha256'=>$l['center_fence_sha256'],'profile_sha256'=>$l['profile_sha256'],
                'server_uuid'=>$l['server_uuid'],'database_name'=>$l['database_name'],'user'=>$l['user'],'role_ids'=>$l['role_ids'],'grant_ids'=>$l['grant_ids'],
                'root_key_sha256'=>self::sha($this->runtime->rootPublic()),'node_key_sha256'=>self::sha($this->runtime->nodePublic()),
                'central_key_sha256'=>self::sha($this->centerPublic),'lease_id'=>$l['lease_id'],'lease_sha256'=>self::sha($leaseWire),
                'activated_at'=>$at,'expires_at'=>$l['expires_at']];
    }
    private function stored():?array{
        $rows=$this->db->all("SELECT org_id,unit_id,entity_id,event_kind,created_actor,result_code,reason_code,dedupe_key,event_details,occurred_at
                       FROM audit_events WHERE created_actor=? OR result_code LIKE 'BRANCH_LOCAL_RUNTIME_ACTIVE%' LIMIT 2",[self::ACTOR]);
        if(count($rows)===0)return null;
        if(count($rows)!==1)throw new Fault(409,'Competing local runtime activation markers.');
        $r=$rows[0];$d=unpackJson($r['event_details']);self::fields($d,['lease_wire','activation_wire']);
        if(!is_string($d['lease_wire'])||!is_string($d['activation_wire']))throw new InvalidArgumentException('Missing signed runtime evidence.');
        $v=$this->lease($d['lease_wire']);$l=$v['lease'];$receipt=$v['receipt'];
        $p=self::signed($d['activation_wire'],$this->runtime->nodePublic());$at=$p['activated_at']??null;$t=self::eventTime($r['occurred_at']);
        if(!is_int($at)||$at<$l['issued_at']||$at>$t||$t-$at>2||$t>=$l['expires_at']||$p!==$this->body($l,$at,$d['lease_wire'])||
           $r['org_id']!==$this->rawOrg||$r['unit_id']!==requireId($this->partition)||$r['entity_id']!==requireId($this->node)||
           $r['event_kind']!=='MIGRATION_EVENT'||$r['created_actor']!==self::ACTOR||$r['result_code']!==self::RESULT||
           $r['reason_code']!==$l['lease_id']||!is_string($r['dedupe_key'])||!hash_equals($this->key(),$r['dedupe_key']))
            throw new InvalidArgumentException('Durable local runtime activation evidence mismatch.');
        $this->selected($receipt,$l,false);
        return ['summary'=>$p,'lease_wire'=>$d['lease_wire']];
    }
    private function bind(array $p):void{
        if(time()>=$p['expires_at'])throw new Fault(409,'Offline lease expired before write-fence binding.');
        if($this->bound!==null){
            if(!$this->db->hasBoundBranchFence($this->bound))throw new Fault(409,'Local bound fence identity mismatch.');
            return;
        }
        $fence=new BranchWriteFence($this->runtime->authority(),new BranchOwnership($this->rawOrg,fn($table,$id)=>$this->db->get($table,$id)),
                                    $this->rawOrg,$this->node,$p['epoch'],$p['revision'],$p['expires_at']);
        $this->db->bindBranchWriteFence($fence);$this->bound=$fence;
    }
    public function boundFence():BranchWriteFence{
        if($this->bound===null||!$this->db->hasBoundBranchFence($this->bound))throw new Fault(409,'Local runtime guard not yet bound.');
        return $this->bound;
    }
    public function identity():BranchRuntimeIdentity{return $this->runtime;}
    public function loadAndBind():array{
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        $entry=$this->db->tx($this->rawOrg,fn()=>$this->stored());
        if($entry===null)throw new Fault(409,'Durable local runtime activation marker missing.');
        $this->bind($entry['summary']);return $entry['summary'];
    }
    public function activate(string $leaseWire):array{
        $this->independent();$this->durableIdentity();$this->quarantine(true);
        if($this->bound===null)$this->db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        $summary=$this->db->tx($this->rawOrg,function()use($leaseWire){
            $old=$this->stored();
            if($old!==null){
                if($old['lease_wire']!==$leaseWire)throw new Fault(409,'Runtime activation lease replacement is not implemented.');
                return $old['summary'];
            }
            $v=$this->lease($leaseWire);$l=$v['lease'];$this->fresh();$selected=$this->selected($v['receipt'],$l,true);
            // Exact selected immutable IDs only. No enrollment, no session,
            // no additional grants or role changes, no permission widening.
            foreach($selected as $table=>$rows){
                $actualTable=$table==='units'?'org_units':$table;
                foreach($rows as $row)$this->db->update($actualTable,$row,['state'=>'ACTIVE'],'sync-local-runtime-transition:v1');
            }
            $at=time();
            if($at>=$l['expires_at'])throw new Fault(409,'Offline lease expired before commit.');
            $p=$this->body($l,$at,$leaseWire);$b=packJson($p);
            $activationWire=packJson(['body'=>base64_encode($b),'sig'=>base64_encode(sodium_crypto_sign_detached($b,$this->runtime->nodeSecret()))]);
            audit($this->db,'MIGRATION_EVENT',$this->rawOrg,requireId($this->partition),self::ACTOR,[
                'lease_wire'=>$leaseWire,'activation_wire'=>$activationWire
            ],['entity_id'=>requireId($this->node),'result_code'=>self::RESULT,'reason_code'=>$l['lease_id'],'dedupe_key'=>$this->key()]);
            $verified=$this->stored();
            if($verified===null||$verified['summary']!==$p||time()>=$l['expires_at'])
                throw new Fault(409,'Runtime activation self-verification failed or lease expired.');
            return $p;
        });
        $this->bind($summary);return $summary;
    }
}

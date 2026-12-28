<?php
declare(strict_types=1);
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchLocalActivationProof.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchExternalAccess.php';

/**
 * Internal local maintenance transition, never an HTTP endpoint. Root-signed
 * offline lease is distinct from the grant's initial acceptance expiry.
 * It is deliberately at most 24 hours; only an exact root-signed successor
 * may renew, through a separate immutable local acceptance journal.
 * Clock tampering/full-disk clones are outside the protection of local wall time.
 * Activation does NOT start the application, create a session, remove the native
 * quarantine markers, bind the replication journal, or verify a live remote
 * connection. Bootstrap must bind the exact sender journal before serving.
 */
final class BranchLocalRuntimeActivation
{
    public const RESULT='BRANCH_LOCAL_RUNTIME_ACTIVE_V1';
    public const MAX_LEASE_SECONDS=86400;
    public const RENEWED='BRANCH_LOCAL_RUNTIME_LEASE_RENEWED_V1';
    private const RENEWAL_ACTOR='sync-local-runtime-lease-renewal:v1';
    private const MAX_RENEWALS=1024;
    private const ACTOR='sync-local-runtime-activation:v1';
    private const BUSINESS=['suppliers','catalog_items','bookings','calendar_blocks','documents','document_lines','work_orders','work_order_lines','approvals',
                             'financial_accounts','financial_operations','ledger_entries','attachments','notifications','complaints'];
    private readonly string $org;
    private readonly string $rawOrg;
    private readonly string $partition;
    private readonly string $node;
    private readonly string $profileSha;
    private readonly string $centerPublic;
    private readonly BranchLocalActivationProof $proof;
    private ?BranchWriteFence $bound=null;
    private ?string $boundLeaseSha=null;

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
        return $db->one("SELECT id FROM audit_events WHERE created_actor IN (?,?) OR result_code LIKE 'BRANCH_LOCAL_RUNTIME_ACTIVE%' OR result_code LIKE 'BRANCH_LOCAL_RUNTIME_LEASE_RENEWED%' LIMIT 1",[self::ACTOR,self::RENEWAL_ACTOR])!==null;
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
    // A historical timestamp is supplied ONLY internally after verifying a
    // durable local node signature and exact persisted acceptance time.
    private function lease(string $wire,?int $historicalAt=null,?array $previous=null,bool $durable=true):array{
        if($durable)$this->durableIdentity();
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
        $fields=['v','purpose','org','partition','node','revision','epoch','manifest_sha256','receipt_sha256','seed_sha256','grant_sha256',
                         'center_fence_sha256','profile_sha256','server_uuid','database_name','user','role_ids','grant_ids','issued_at','expires_at','lease_id'];
        if($previous!==null)$fields=array_merge($fields,['previous_lease_sha256','sequence']);
        self::fields($l,$fields);
        self::id($l['lease_id']);$now=$historicalAt??time();
        if($historicalAt!==null&&($historicalAt<1||$historicalAt>time()))
            throw new InvalidArgumentException('Historical signed acceptance time outside local clock.');
        if($previous!==null){
            $prior=$previous['lease'];
            if($l['previous_lease_sha256']!==self::sha($previous['lease_wire'])||
               $l['sequence']!==$previous['sequence']+1||$l['sequence']>self::MAX_RENEWALS+1||
               !is_int($l['issued_at'])||!is_int($l['expires_at'])||$l['issued_at']<=$prior['issued_at']||
               $l['expires_at']<=$prior['expires_at']||isset($previous['lease_ids'][$l['lease_id']]))
                throw new InvalidArgumentException('Lease successor sequence, predecessor, issue/expiry or identity rejected.');
        }
        if($l['v']!==1||$l['purpose']!==($previous===null?'MRASIM_BRANCH_OFFLINE_LEASE':'MRASIM_BRANCH_OFFLINE_LEASE_RENEWAL')||$l['org']!==$this->org||$l['partition']!==$this->partition||$l['node']!==$this->node||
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

    private function selected(array $receipt,array $lease,bool $initial,?array $externalRepair=null):array{
        $root=$this->db->get('org_units',$this->rawOrg);$branch=$this->db->get('org_units',requireId($this->partition));
        $unitState=$initial?'RESTRICTED':'ACTIVE';
        if(!$root||!$branch||$root['state']!==$unitState||$branch['state']!==$unitState)
            throw new Fault(409,'Local activated/quarantined unit state mismatch.');
        $users=[];$roles=[];$grants=[];
        $external=$externalRepair===null?BranchExternalAccess::stored($this->db,$this->runtime):
            (!empty($externalRepair['discover'])?BranchExternalAccess::discoverHistoryForRepair($this->db,$this->runtime):BranchExternalAccess::historyForRepair($this->db,$this->runtime,$externalRepair['user'],$externalRepair['sequence']));
        if($initial&&$external['users']!==[])throw new Fault(409,'Unexpected external history before initial activation.');
        foreach($this->db->all('SELECT id,state FROM users') as $u){
            if(isset($external['users'][hex($u['id'])])){if(hex($u['id'])===$receipt['user'])throw new Fault(409,'External/staff identity collision.');continue;}
            $selected=hex($u['id'])===$receipt['user'];
            if($u['state']!==($selected&&!$initial?'ACTIVE':'SUSPENDED'))throw new Fault(409,'Unexpected user activation state.');
            if($selected)$users[]=$this->db->get('users',$u['id']);
        }
        foreach($this->db->all('SELECT id,state,org_id,role_code,audience,scope_allowed,unit_kind_allowed FROM roles') as $r){
            if(isset($external['roles'][hex($r['id'])])){if(in_array(hex($r['id']),$receipt['role_ids'],true))throw new Fault(409,'External/staff role collision.');continue;}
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
            if(isset($external['grants'][hex($g['id'])])){if(in_array(hex($g['id']),$receipt['grant_ids'],true))throw new Fault(409,'External/staff grant collision.');continue;}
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
           $this->db->one("SELECT id FROM audit_events WHERE entity_code IN ('T07','T08','T09','T10','T11','T12','T13','T14','T15','T16','T17','T18','T19','T20','T22')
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
    private function renewalKey(int $sequence):string{
        return hash('sha256',packJson(['MRASIM:branch-local-runtime-renewal:v1',$this->org,$sequence]),true);
    }
    private function renewalBody(array $l,string $leaseWire,string $initialActivationSha,int $at):array{
        return ['v'=>1,'purpose'=>'MRASIM_BRANCH_LOCAL_LEASE_ACCEPTANCE','org'=>$this->org,'partition'=>$this->partition,'node'=>$this->node,
                'revision'=>$l['revision'],'epoch'=>$l['epoch'],'sequence'=>$l['sequence'],'previous_lease_sha256'=>$l['previous_lease_sha256'],
                'lease_sha256'=>self::sha($leaseWire),'lease_id'=>$l['lease_id'],'initial_activation_sha256'=>$initialActivationSha,
                'receipt_sha256'=>$l['receipt_sha256'],'profile_sha256'=>$l['profile_sha256'],'server_uuid'=>$l['server_uuid'],'database_name'=>$l['database_name'],
                'accepted_at'=>$at,'expires_at'=>$l['expires_at']];
    }
    private function renewalRows():array{
        $rows=$this->db->all("SELECT org_id,unit_id,entity_id,event_kind,created_actor,result_code,reason_code,dedupe_key,event_details,occurred_at
                FROM audit_events WHERE created_actor=? OR result_code LIKE 'BRANCH_LOCAL_RUNTIME_LEASE_RENEWED%' ORDER BY reason_code ASC,id ASC LIMIT ".(self::MAX_RENEWALS+1),[self::RENEWAL_ACTOR]);
        if(count($rows)>self::MAX_RENEWALS)throw new Fault(409,'Lease renewal verification bound exceeded; verified rollover required.');
        return $rows;
    }
    /**
     * Private, append-only external anchor protects against DB-only suffix
     * truncation. Whole-disk/privileged OS rollback can remove both journals;
     * this boundary is not a hardware monotonic register.
     */
    private function anchorDirectory(bool $create):?string{
        $storage=$this->db->config['storage']??null;$base=is_string($storage)?realpath($storage):false;
        if($base===false||!is_dir($base)||is_link($storage))throw new Fault(409,'Private lease anchor storage unavailable.');
        $dir=$base.DIRECTORY_SEPARATOR.'branch-lease-renewals-v1';
        if(!file_exists($dir)&&!is_link($dir)){
            if(!$create)return null;
            $old=umask(0077);
            try{if(!@mkdir($dir,0700)&&!is_dir($dir))throw new Fault(409,'Unable to create private renewal anchor directory.');}
            finally{umask($old);}
        }
        if(is_link($dir)||!is_dir($dir)||realpath($dir)===false||
           (PHP_OS_FAMILY!=='Windows'&&((fileperms($dir)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($dir)!==posix_geteuid()))))
            throw new Fault(409,'Unsafe renewal anchor directory.');
        return $dir;
    }
    private static function anchorName(int $sequence):string{return sprintf('%010d.receipt',$sequence);}
    private function anchorBytes(string $file):string{
        clearstatcache(true,$file);
        if(is_link($file)||!is_file($file)||!is_readable($file)||filesize($file)>32768||
           (PHP_OS_FAMILY!=='Windows'&&((fileperms($file)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($file)!==posix_geteuid()))))
            throw new Fault(409,'Unsafe renewal anchor file.');
        $data=file_get_contents($file,false,null,0,32769);
        if(!is_string($data)||strlen($data)>32768)throw new Fault(409,'Renewal anchor unreadable.');
        return $data;
    }
    /** Only the exact latest sequence may be temporarily missing during the
     * private DB transaction/self-verification or explicit operator repair.
     * Every earlier anchor and any extra orphan are always rejected. */
    private function anchors(array $expected,?int $missing=null,bool $partial=false):void{
        $dir=$this->anchorDirectory(false);$seen=[];
        if($dir!==null){
            $files=scandir($dir);
            if(!is_array($files)||count($files)>self::MAX_RENEWALS+2)throw new Fault(409,'Unexpected renewal anchor inventory.');
            foreach($files as $name){
                if($name==='.'||$name==='..')continue;
                if(preg_match('/\A([0-9]{10})\.receipt\z/D',$name,$m)!==1)
                    throw new Fault(409,'Unexpected renewal anchor filename.');
                $sequence=(int)$m[1];
                if(!isset($expected[$sequence])||$name!==self::anchorName($sequence))
                    throw new Fault(409,'Orphaned renewal anchor: DB history rollback or incomplete repair.');
                $seen[$sequence]=true;$data=$this->anchorBytes($dir.DIRECTORY_SEPARATOR.$name);
                if(!hash_equals($expected[$sequence],$data)&&
                   !($missing===$sequence&&$partial&&str_starts_with($expected[$sequence],$data)))
                    throw new Fault(409,'Renewal anchor differs from signed DB history.');
            }
        }
        foreach($expected as $sequence=>$wire)
            if(!isset($seen[$sequence])&&$sequence!==$missing)
                throw new Fault(409,'Renewal anchor missing; explicit signed-evidence repair required.');
    }
    /** Write only after the DB commit. A crash leaves an unavailable runtime
     * rather than silently falling back. Repair can complete an exact prefix,
     * never overwrite changed bytes or discard an orphan. */
    private function publishAnchor(int $sequence,string $wire,bool $repair=false):void{
        $dir=$this->anchorDirectory(true);$file=$dir.DIRECTORY_SEPARATOR.self::anchorName($sequence);
        $exists=file_exists($file)||is_link($file);$old=umask(0077);$h=null;
        try{
            if($exists){
                if(!$repair)throw new Fault(409,'Renewal anchor already exists; refusing replacement.');
                $initial=$this->anchorBytes($file);
                if(!str_starts_with($wire,$initial))throw new Fault(409,'Changed renewal anchor cannot be overwritten.');
                $h=@fopen($file,'r+b');
            }else $h=@fopen($file,'x+b');
            if(!is_resource($h))throw new Fault(409,'Cannot publish private renewal anchor.');
            if(PHP_OS_FAMILY!=='Windows'&&!chmod($file,0600))throw new Fault(409,'Cannot secure renewal anchor.');
            if(!flock($h,LOCK_EX))throw new Fault(409,'Renewal anchor lock unavailable.');
            rewind($h);$prefix=stream_get_contents($h,32769);
            if(!is_string($prefix)||strlen($prefix)>32768||!str_starts_with($wire,$prefix)||(!$exists&&$prefix!==''))
                throw new Fault(409,'Renewal anchor changed during publication.');
            if(fseek($h,0,SEEK_END)!==0)throw new Fault(409,'Renewal anchor append unavailable.');
            $offset=strlen($prefix);
            while($offset<strlen($wire)){
                $w=fwrite($h,substr($wire,$offset));
                if($w===false||$w===0)throw new Fault(409,'Incomplete anchor publication; explicit repair required.');
                $offset+=$w;
            }
            if(!fflush($h)||(function_exists('fsync')&&!fsync($h)))throw new Fault(409,'Renewal anchor flush failed; explicit repair required.');
        }finally{if(is_resource($h))fclose($h);umask($old);}
        if(!hash_equals($wire,$this->anchorBytes($file)))throw new Fault(409,'Published renewal anchor does not match signed evidence.');
    }
    private function stored(?int $allowMissingAnchor=null,bool $allowPartialAnchor=false,?array $externalRepair=null):?array{
        $rows=$this->db->all("SELECT org_id,unit_id,entity_id,event_kind,created_actor,result_code,reason_code,dedupe_key,event_details,occurred_at
                       FROM audit_events WHERE created_actor=? OR result_code LIKE 'BRANCH_LOCAL_RUNTIME_ACTIVE%' LIMIT 2",[self::ACTOR]);
        $renewals=$this->renewalRows();
        if(count($rows)===0){
            if($renewals!==[])throw new Fault(409,'Orphaned runtime lease renewal history.');
            $this->anchors([]);
            return null;
        }
        if(count($rows)!==1)throw new Fault(409,'Competing local runtime activation markers.');
        $r=$rows[0];$d=unpackJson($r['event_details']);self::fields($d,['lease_wire','activation_wire']);
        if(!is_string($d['lease_wire'])||!is_string($d['activation_wire']))throw new InvalidArgumentException('Missing signed runtime evidence.');
        // Verify durable local marker and its immutable timestamp before
        // evaluating the original root lease as of that acceptance.
        $p=self::signed($d['activation_wire'],$this->runtime->nodePublic());$at=$p['activated_at']??null;$t=self::eventTime($r['occurred_at']);
        if(!is_int($at)||$at<1||$at>time()||$at>$t||$t-$at>2||
           $r['org_id']!==$this->rawOrg||$r['unit_id']!==requireId($this->partition)||$r['entity_id']!==requireId($this->node)||
           $r['event_kind']!=='MIGRATION_EVENT'||$r['created_actor']!==self::ACTOR||$r['result_code']!==self::RESULT||
           !is_string($r['dedupe_key'])||!hash_equals($this->key(),$r['dedupe_key']))
            throw new InvalidArgumentException('Durable local runtime activation evidence mismatch.');
        $v=$this->lease($d['lease_wire'],$at);$l=$v['lease'];$receipt=$v['receipt'];
        if($at<$l['issued_at']||$t>=$l['expires_at']||$r['reason_code']!==$l['lease_id']||$p!==$this->body($l,$at,$d['lease_wire']))
            throw new InvalidArgumentException('Original lease was not valid at signed activation.');
        $initialSha=self::sha($d['activation_wire']);$anchors=[];
        $previous=['lease'=>$l,'lease_wire'=>$d['lease_wire'],'sequence'=>1,'lease_ids'=>[$l['lease_id']=>true],
                   'last_accepted_at'=>$at,'initial_activation_sha256'=>$initialSha,'receipt'=>$receipt,'summary'=>$p];
        foreach($renewals as $row){
            $details=unpackJson($row['event_details']);self::fields($details,['lease_wire','renewal_wire']);
            if(!is_string($details['lease_wire'])||!is_string($details['renewal_wire']))
                throw new InvalidArgumentException('Missing signed renewal evidence.');
            $proof=self::signed($details['renewal_wire'],$this->runtime->nodePublic());$accepted=$proof['accepted_at']??null;
            $occurred=self::eventTime($row['occurred_at']);$sequence=$previous['sequence']+1;
            if(!is_int($accepted)||$accepted<$previous['last_accepted_at']||$accepted>time()||$accepted>$occurred||$occurred-$accepted>2||
               $row['org_id']!==$this->rawOrg||$row['unit_id']!==requireId($this->partition)||$row['entity_id']!==requireId($this->node)||
               $row['event_kind']!=='MIGRATION_EVENT'||$row['created_actor']!==self::RENEWAL_ACTOR||$row['result_code']!==self::RENEWED||
               $row['reason_code']!==sprintf('%010d',$sequence)||!is_string($row['dedupe_key'])||!hash_equals($this->renewalKey($sequence),$row['dedupe_key']))
                throw new InvalidArgumentException('Durable renewal journal scope or acceptance time rejected.');
            $checked=$this->lease($details['lease_wire'],$accepted,$previous);$next=$checked['lease'];
            if($accepted<$next['issued_at']||$occurred>=$next['expires_at']||$proof!==$this->renewalBody($next,$details['lease_wire'],$initialSha,$accepted))
                throw new InvalidArgumentException('Local signed renewal acceptance mismatch.');
            $ids=$previous['lease_ids'];$ids[$next['lease_id']]=true;$anchors[$sequence]=$details['renewal_wire'];
            $summary=array_replace($p,['lease_id'=>$next['lease_id'],'lease_sha256'=>self::sha($details['lease_wire']),'expires_at'=>$next['expires_at'],
                                       'lease_sequence'=>$sequence,'renewed_at'=>$accepted]);
            $previous=['lease'=>$next,'lease_wire'=>$details['lease_wire'],'sequence'=>$sequence,'lease_ids'=>$ids,
                       'last_accepted_at'=>$accepted,'initial_activation_sha256'=>$initialSha,'receipt'=>$checked['receipt'],'summary'=>$summary,'renewal_wire'=>$details['renewal_wire']];
        }
        // Historical cryptography does not bypass current local identity/policy.
        // If roles, aliases, grants or scope changed, fail closed even for a
        // mathematically valid chain. Only the frontier may confer live authority.
        $this->selected($previous['receipt'],$previous['lease'],false,$externalRepair);
        if($allowMissingAnchor!==null&&($previous['sequence']!==$allowMissingAnchor||$allowMissingAnchor<2))
            throw new Fault(409,'Only exact latest signed renewal anchor may be repaired.');
        $this->anchors($anchors,$allowMissingAnchor,$allowPartialAnchor);
        return $previous;
    }
    private function bind(array $p):void{
        if(time()>=$p['expires_at'])throw new Fault(409,'Offline lease expired before write-fence binding.');
        if($this->bound!==null){
            if(!$this->db->hasBoundBranchFence($this->bound)||$this->boundLeaseSha!==$p['lease_sha256'])
                throw new Fault(409,'New verified connection required for latest lease.');
            return;
        }
        $fence=new BranchWriteFence($this->runtime->authority(),new BranchOwnership($this->rawOrg,fn($table,$id)=>$this->db->get($table,$id)),
                                    $this->rawOrg,$this->node,$p['epoch'],$p['revision'],$p['expires_at']);
        $this->db->bindBranchWriteFence($fence);$this->bound=$fence;$this->boundLeaseSha=$p['lease_sha256'];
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
    /** Pure pre-activation check for explicit native operator confirmation.
     * No private runtime file is created and no DB row is changed here. */
    public function inspectLease(string $leaseWire):array{
        $this->independent();$this->quarantine(true);
        return $this->db->tx($this->rawOrg,function()use($leaseWire){
            if(self::markerPresent($this->db))throw new Fault(409,'Local runtime has prior activation history.');
            $v=$this->lease($leaseWire,null,null,false);$this->fresh();$this->selected($v['receipt'],$v['lease'],true);
            return $this->verificationSummary($v['lease'],$leaseWire,'LEASE_VERIFIED',1);
        });
    }
    private function verificationSummary(array $l,string $wire,string $state,int $sequence):array{
        return ['state'=>$state,'write_authority'=>false,'replication_enabled'=>false,'login_enabled'=>false,'session_created'=>false,
                'org'=>$this->org,'partition'=>$this->partition,'node'=>$this->node,'revision'=>$l['revision'],'epoch'=>$l['epoch'],
                'lease_sequence'=>$sequence,'lease_id'=>$l['lease_id'],'lease_sha256'=>self::sha($wire),'receipt_sha256'=>$l['receipt_sha256'],
                'profile_sha256'=>$l['profile_sha256'],'issued_at'=>$l['issued_at'],'expires_at'=>$l['expires_at'],
                'user'=>$l['user'],'role_ids'=>$l['role_ids'],'grant_ids'=>$l['grant_ids']];
    }
    private function successor(string $wire):array{
        $previous=$this->stored();
        if($previous===null)throw new Fault(409,'Original local runtime activation required before renewal.');
        if($previous['sequence']>=self::MAX_RENEWALS+1)throw new Fault(409,'Verified lease rollover required.');
        $v=$this->lease($wire,null,$previous);$this->selected($v['receipt'],$v['lease'],false);
        return ['previous'=>$previous,'next'=>$v['lease']];
    }
    /** Native maintenance readback only; even an expired frontier is verified
     * historically and exposed as a digest, never as live authority. */
    public function renewalStatus():array{
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        return $this->db->tx($this->rawOrg,function(){
            $v=$this->stored();
            if($v===null)throw new Fault(409,'Local runtime activation missing.');
            $live=time()<$v['lease']['expires_at'];
            return $this->verificationSummary($v['lease'],$v['lease_wire'],$live?'LEASE_LIVE':'LEASE_EXPIRED',$v['sequence'])
                +['current_predecessor_sha256'=>self::sha($v['lease_wire']),'lease_live'=>$live];
        });
    }
    /** Select a candidate latest sequence only from the private journal;
     * inspectAnchorRepair repeats full signed-chain/head verification. */
    public function inspectLatestAnchorRepair():array{
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        return $this->db->tx($this->rawOrg,function(){
            $row=$this->db->one("SELECT reason_code FROM audit_events WHERE org_id=? AND result_code=? AND created_actor=? ORDER BY reason_code DESC,id DESC LIMIT 1",
                                [bytes($this->rawOrg),self::RENEWED,self::RENEWAL_ACTOR]);
            $reason=$row['reason_code']??null;
            if(!is_string($reason)||preg_match('/\A[0-9]{10}\z/D',$reason)!==1||(int)$reason<2)
                throw new Fault(409,'No exact latest renewal anchor candidate.');
            $entry=$this->stored((int)$reason,true);
            if($entry===null||$entry['sequence']!==(int)$reason||!is_string($entry['renewal_wire']??null))
                throw new Fault(409,'Exact latest signed renewal evidence unavailable.');
            return ['state'=>'LEASE_ANCHOR_REPAIR_VERIFIED','write_authority'=>false,'replication_enabled'=>false,'login_enabled'=>false,
                    'lease_sequence'=>$entry['sequence'],'renewal_receipt_sha256'=>self::sha($entry['renewal_wire']),
                    'lease_sha256'=>self::sha($entry['lease_wire']),'expires_at'=>$entry['lease']['expires_at']];
        });
    }
    public function inspectRenewal(string $wire):array{
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        return $this->db->tx($this->rawOrg,function()use($wire){
            $v=$this->successor($wire);
            return $this->verificationSummary($v['next'],$wire,'RENEWAL_VERIFIED',$v['next']['sequence']);
        });
    }
    /**
     * Native maintenance only. No clock-based renewal, no local issuer, no
     * state or session changes, no fence rebind. Operator must quiesce running
     * connections, persist this root-signed successor, then open a fresh
     * verified runtime connection. Expired existing guards remain expired.
     */
    public function renew(string $wire):array{
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        if($this->bound!==null)throw new Fault(409,'Renewal requires a fresh unbound maintenance connection.');
        // Raw SET also fails on a connection already guarded by another object.
        $this->db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        $committed=$this->db->tx($this->rawOrg,function()use($wire){
            $v=$this->successor($wire);$l=$v['next'];$previous=$v['previous'];$at=time();
            if($at<$previous['last_accepted_at']||$at>=$l['expires_at'])throw new Fault(409,'Successor not live at local acceptance.');
            $p=$this->renewalBody($l,$wire,$previous['initial_activation_sha256'],$at);$body=packJson($p);
            $signed=packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$this->runtime->nodeSecret()))]);
            audit($this->db,'MIGRATION_EVENT',$this->rawOrg,requireId($this->partition),self::RENEWAL_ACTOR,
                ['lease_wire'=>$wire,'renewal_wire'=>$signed],['entity_id'=>requireId($this->node),'result_code'=>self::RENEWED,
                 'reason_code'=>sprintf('%010d',$l['sequence']),'dedupe_key'=>$this->renewalKey($l['sequence'])]);
            $checked=$this->stored($l['sequence']);
            if($checked===null||$checked['sequence']!==$l['sequence']||$checked['lease_wire']!==$wire||
               $checked['renewal_wire']!==$signed||time()>=$l['expires_at'])
                throw new Fault(409,'Local renewal self-verification failed or successor expired before commit.');
            return ['summary'=>$this->verificationSummary($l,$wire,'LEASE_RENEWED',$l['sequence']),
                    'sequence'=>$l['sequence'],'signed'=>$signed];
        });
        // DB is already committed. Anchor is exclusively published and synced;
        // any failure is fail-closed and requires explicit signed repair.
        $this->publishAnchor($committed['sequence'],$committed['signed']);
        return $committed['summary'];
    }
    /** Explicit maintenance inspection. It does not grant a live lease or
     * silently repair a partial write, and only the exact latest receipt is
     * eligible. The operator must approve the returned receipt digest. */
    public function inspectAnchorRepair(int $sequence):array{
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        return $this->db->tx($this->rawOrg,function()use($sequence){
            $entry=$this->stored($sequence,true);
            if($entry===null||$entry['sequence']!==$sequence||!is_string($entry['renewal_wire']??null))
                throw new Fault(409,'Exact latest signed renewal evidence unavailable.');
            return ['state'=>'LEASE_ANCHOR_REPAIR_VERIFIED','write_authority'=>false,'replication_enabled'=>false,'login_enabled'=>false,
                    'lease_sequence'=>$sequence,'renewal_receipt_sha256'=>self::sha($entry['renewal_wire']),
                    'lease_sha256'=>self::sha($entry['lease_wire']),'expires_at'=>$entry['lease']['expires_at']];
        });
    }
    public function repairLatestAnchor(int $sequence,string $expectedReceiptSha256):array{
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        if($this->bound!==null||preg_match('/\A[a-f0-9]{64}\z/D',$expectedReceiptSha256)!==1)
            throw new Fault(409,'Explicit signed-evidence repair requires unbound maintenance and exact receipt digest.');
        // Independent maintenance only; an already-bound connection cannot use
        // SET outside its classified business write path.
        $this->db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        $entry=$this->db->tx($this->rawOrg,function()use($sequence,$expectedReceiptSha256){
            $v=$this->stored($sequence,true);
            if($v===null||$v['sequence']!==$sequence||!is_string($v['renewal_wire']??null)||
               !hash_equals($expectedReceiptSha256,self::sha($v['renewal_wire'])))
                throw new Fault(409,'Approved signed renewal receipt does not match exact durable evidence.');
            return $v;
        });
        $this->publishAnchor($sequence,$entry['renewal_wire'],true);
        $checked=$this->db->tx($this->rawOrg,fn()=>$this->stored());
        if($checked===null||$checked['sequence']!==$sequence||$checked['renewal_wire']!==$entry['renewal_wire'])
            throw new Fault(409,'Repaired anchor verification failed.');
        return ['state'=>'LEASE_ANCHOR_REPAIRED','write_authority'=>false,'replication_enabled'=>false,'login_enabled'=>false,
                'lease_sequence'=>$sequence,'renewal_receipt_sha256'=>$expectedReceiptSha256,'expires_at'=>$entry['lease']['expires_at']];
    }
    /** Exact native maintenance only, no active authority or password reset.
     * Operator may restore one latest missing/partial private digest from the
     * already-signed local DB receipt after verifying full activation history. */
    /** Discover one latest missing/partial private receipt, no arbitrary repair
     * target entry or access to credentials; full signed activation validation. */
    public function inspectLatestExternalAnchorRepair():array{
        if(PHP_SAPI!=='cli'||$this->bound!==null)throw new Fault(409,'Unbound private maintenance required.');
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        return $this->db->tx($this->rawOrg,function(){
            $entry=$this->stored(null,false,['discover'=>true]);
            if($entry===null)throw new Fault(409,'Verified existing runtime required.');
            $candidate=BranchExternalAccess::discoverHistoryForRepair($this->db,$this->runtime)['repair_candidate'];
            return ['state'=>'EXTERNAL_ANCHOR_REPAIR_VERIFIED','write_authority'=>false,'replication_enabled'=>false,'login_enabled'=>false,
                'lease_sha256'=>$entry['summary']['lease_sha256']]+$candidate;
        });
    }
    public function inspectExternalAnchorRepair(string $user,int $sequence):array{
        if(PHP_SAPI!=='cli'||$this->bound!==null)throw new Fault(409,'Unbound private maintenance required.');
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        return $this->db->tx($this->rawOrg,function()use($user,$sequence){
            $entry=$this->stored(null,false,['user'=>$user,'sequence'=>$sequence]);
            if($entry===null)throw new Fault(409,'Verified existing runtime required.');
            $digest=BranchExternalAccess::repairEvidence($this->db,$this->runtime,$user,$sequence);
            return ['state'=>'EXTERNAL_ANCHOR_REPAIR_VERIFIED','write_authority'=>false,'replication_enabled'=>false,'login_enabled'=>false,
                'user'=>$user,'sequence'=>$sequence,'anchor_sha256'=>$digest,'lease_sha256'=>$entry['summary']['lease_sha256']];
        });
    }
    public function repairExternalAnchor(string $user,int $sequence,string $expectedSha):array{
        if(PHP_SAPI!=='cli'||$this->bound!==null||!preg_match('/\A[a-f0-9]{64}\z/D',$expectedSha))
            throw new Fault(409,'Exact signed-evidence repair confirmation required.');
        $this->independent();$this->quarantine(false);$this->durableIdentity();
        $this->db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        $proof=$this->inspectExternalAnchorRepair($user,$sequence);
        if(!hash_equals($expectedSha,$proof['anchor_sha256']))throw new Fault(409,'Approved anchor fingerprint mismatch.');
        BranchExternalAccess::publishRepair($this->db,$this->runtime,$user,$sequence,$expectedSha);
        $checked=$this->db->tx($this->rawOrg,fn()=>$this->stored());
        if($checked===null||$checked['summary']['lease_sha256']!==$proof['lease_sha256'])throw new Fault(409,'Exact repaired runtime verification failed.');
        return array_replace($proof,['state'=>'EXTERNAL_ANCHOR_REPAIRED']);
    }
    public function activate(string $leaseWire):array{
        $this->independent();$this->durableIdentity();$this->quarantine(true);
        if($this->bound===null)$this->db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        $summary=$this->db->tx($this->rawOrg,function()use($leaseWire){
            $old=$this->stored();
            if($old!==null){
                if($old['sequence']!==1||$old['lease_wire']!==$leaseWire)throw new Fault(409,'Original activation cannot replace or roll back a renewed lease.');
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

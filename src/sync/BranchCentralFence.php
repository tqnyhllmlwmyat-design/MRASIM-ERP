<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityState.php';
require_once __DIR__.'/BranchWriteFence.php';

require_once __DIR__."/BranchInitialInstallMarker.php";

/**
 * Maintenance-only center marker and connection-local guard. The deployment
 * bootstrap MUST quiesce existing unguarded connections before staging, and
 * call loadAndBind on every new connection before exposure to normal writes.
 * No public endpoint, branch activation, synchronization, handover or failover.
 * The externally consumable proof is returned only after marker commit and
 * binding the actual BranchWriteFence to this database connection.
 */
final class BranchCentralFence
{
    public const RESULT='BRANCH_CENTER_FENCED_V1';
    private const ACTOR='sync-center-fence:v1';
    private const MAX_WIRE=16384;
    private const BUSINESS=['suppliers','catalog_items','bookings','calendar_blocks','documents','document_lines','work_orders','work_order_lines','approvals',
                            'financial_accounts','financial_operations','ledger_entries','attachments','notifications','complaints'];
    private readonly BranchAuthorityState $state;
    private readonly string $rawOrg;
    private bool $bound=false;
    private ?BranchAuthorityManifest $boundManifest=null;
    private ?BranchWriteFence $boundFence=null;

    public function __construct(
        private readonly Database $db,private readonly string $org,
        private readonly string $rootKey,private readonly string $centralNode,
        private readonly string $centralPublicKey,string $centralSecretKey
    ){
        $this->rawOrg=requireId(self::id($org));self::id($centralNode);
        if(strlen($centralSecretKey)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||
           strlen($centralPublicKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||
           !hash_equals(sodium_crypto_sign_publickey_from_secretkey($centralSecretKey),$centralPublicKey))
            throw new InvalidArgumentException('Verified private central node configuration required');
        // Merely extracting the public tail of a claimed secret key is not a
        // possession proof. Check the configured signing seed with a challenge.
        $challenge=random_bytes(32);
        if(!sodium_crypto_sign_verify_detached(sodium_crypto_sign_detached($challenge,$centralSecretKey),$challenge,$centralPublicKey))
            throw new InvalidArgumentException('Central private node key possession rejected');
        $this->state=new BranchAuthorityState($db,$org,$rootKey,$centralNode,$centralPublicKey);
    }

    public static function markerPresent(Database $db):bool{
        // Bootstrap must use this BEFORE deciding that missing private config
        // means standalone mode, including malformed or unknown marker events.
        return $db->one("SELECT id FROM audit_events WHERE created_actor=? OR result_code LIKE 'BRANCH_CENTER_FENCE%' LIMIT 1",[self::ACTOR])!==null;
    }
    private static function id(mixed $v):string{
        if(!is_string($v)||preg_match('/\A[a-f0-9]{32}\z/D',$v)!==1)throw new InvalidArgumentException('Invalid center fence identifier');
        return $v;
    }
    private static function fields(array $a,array $expected):void{
        $keys=array_keys($a);sort($keys);sort($expected);
        if($keys!==$expected)throw new InvalidArgumentException('Unexpected center fence fields');
    }
    private static function decode(string $raw):array{
        try{$a=json_decode($raw,true,12,JSON_THROW_ON_ERROR);}
        catch(JsonException $e){throw new InvalidArgumentException('Invalid center fence JSON',0,$e);}
        if(!is_array($a)||packJson($a)!==$raw)throw new InvalidArgumentException('Noncanonical center fence encoding');
        return $a;
    }
    private static function b64(mixed $raw):string{
        if(!is_string($raw)||$raw===''||($v=base64_decode($raw,true))===false||base64_encode($v)!==$raw)
            throw new InvalidArgumentException('Invalid center fence base64');
        return $v;
    }
    private static function signature(mixed $sig,string $body,string $key):void{
        $raw=self::b64($sig);
        if(strlen($raw)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($raw,$body,$key))
            throw new InvalidArgumentException('Center fence signature rejected');
    }
    private static function sameFlat(mixed $a,array $b):bool{
        if(!is_array($a))return false;
        ksort($a,SORT_STRING);ksort($b,SORT_STRING);return $a===$b;
    }
    private function independentConnection():void{
        if($this->db->inManagedTransaction()||$this->db->pdo->inTransaction())
            throw new Fault(409,'Center fence requires independent maintenance connection; cannot return uncommitted proof.');
        $version=$this->db->one('SELECT VERSION() AS version')['version']??'';
        if(!$this->db->mysql||!is_string($version)||preg_match('/\A8\.4\./',$version)!==1)
            throw new Fault(409,'Center fence requires MySQL 8.4.');
        $tables=$this->db->all('SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.tables WHERE table_schema=DATABASE()');
        $names=array_column($tables,'name');$expected=array_keys(MRASIM_ENTITIES);
        sort($names,SORT_STRING);sort($expected,SORT_STRING);
        if($names!==$expected){
            require_once __DIR__.'/BranchIntentStore.php';
            $known=array_merge($expected,BranchIntentStore::tableNames());sort($known,SORT_STRING);
            if($names!==$known||!BranchIntentStore::installed($this->db))throw new Fault(409,'Center fence requires the exact installed schema.');
        }
        foreach($tables as $table)if($table['engine']!=='InnoDB')
            throw new Fault(409,'Center fence requires transactional InnoDB tables.');
    }
    private function topology(BranchAuthorityManifest $m,string $wire):void{
        $raw=self::decode(self::b64(self::decode($wire)['body']));
        $expected=[];
        foreach($raw['branches'] as $entry)$expected[$entry['branch']]=$entry['node'];
        if(count($expected)===0)throw new InvalidArgumentException('At least one independent branch required');
        $actual=[];
        $units=$this->db->all('SELECT id,org_id,parent_id,unit_kind,state FROM org_units LIMIT 1025');
        if(count($units)>1024)throw new InvalidArgumentException('Topology verification bound exceeded');
        foreach($units as $u){
            if($u['org_id']!==$this->rawOrg)throw new InvalidArgumentException('Center requires a dedicated organization store');
            if($u['id']===$this->rawOrg){
                if($u['unit_kind']!=='ORG'||$u['state']!=='ACTIVE'||$u['parent_id']!==null)
                    throw new InvalidArgumentException('Center organization root unavailable');
                continue;
            }
            if($u['unit_kind']!=='BRANCH'||$u['parent_id']!==$this->rawOrg)
                throw new InvalidArgumentException('Nested or unsupported topology requires migration');
            if($u['state']==='ACTIVE'){
                $id=hex($u['id']);$writer=$m->writer($id);
                if($writer===null||$writer===$this->centralNode)throw new InvalidArgumentException('Active direct branch not independently mapped');
                $actual[$id]=$writer;
            }
        }
        ksort($actual,SORT_STRING);ksort($expected,SORT_STRING);
        if($actual!==$expected)throw new InvalidArgumentException('Signed manifest must map all and only active direct branches');
    }

    private function verify(string $manifestWire,string $bindingWire,string $proofWire):array{
        $s=$this->state->current();
        if($s===null||$s['state']!=='STAGED'||$s['write_authority']!==false||$s['replication_enabled']!==false||
           $s['node']!==$this->centralNode||$s['partition']!==$this->org||$s['epoch']!==1||
           $s['manifest_sha256']!==hash('sha256',$manifestWire)||$s['binding_sha256']!==hash('sha256',$bindingWire))
            throw new InvalidArgumentException('Exact verified local central staged binding required');
        $m=BranchAuthorityManifest::verify($manifestWire,$this->rootKey,$this->org);
        if($m->writer($this->org)!==$this->centralNode||$m->revision()!==$s['revision'])
            throw new InvalidArgumentException('Unexpected central writer or revision');
        $this->topology($m,$manifestWire);
        if(strlen($proofWire)>self::MAX_WIRE)throw new InvalidArgumentException('Center fence proof too large');
        $frame=self::decode($proofWire);self::fields($frame,['body','issuer_sig','node_sig']);
        $body=self::b64($frame['body']);
        self::signature($frame['issuer_sig'],$body,$this->rootKey);
        self::signature($frame['node_sig'],$body,$this->centralPublicKey);
        $f=self::decode($body);
        self::fields($f,['v','purpose','org','revision','manifest_sha256','central_node','server_uuid','database_name',
                         'center_binding_sha256','fence_id','declaration']);
        $fenceId=self::id($f['fence_id']);
        if($f['v']!==1||$f['purpose']!=='MRASIM_CENTER_FENCE_DECLARATION'||$f['org']!==$this->org||
           $f['revision']!==$s['revision']||$f['manifest_sha256']!==$s['manifest_sha256']||
           $f['central_node']!==$this->centralNode||$f['server_uuid']!==$s['server_uuid']||$f['database_name']!==$s['database_name']||
           $f['center_binding_sha256']!==$s['binding_sha256']||$f['declaration']!=='CENTRAL_PARTITION_ONLY')
            throw new InvalidArgumentException('Central fence declaration mismatch');
        $summary=['state'=>'CENTRAL_FENCED','replication_enabled'=>false,'declaration'=>'CENTRAL_PARTITION_ONLY','org'=>$this->org,
                  'revision'=>$s['revision'],'central_node'=>$this->centralNode,'server_uuid'=>$s['server_uuid'],'database_name'=>$s['database_name'],
                  'manifest_sha256'=>$s['manifest_sha256'],'center_binding_sha256'=>$s['binding_sha256'],'fence_id'=>$fenceId,
                  'center_fence_sha256'=>hash('sha256',$proofWire),'organization_key_sha256'=>$s['organization_key_sha256'],
                  'central_key_sha256'=>$s['node_key_sha256']];
        return ['summary'=>$summary,'manifest'=>$m];
    }

    private function registration(array $row,BranchAuthorityManifest $m):void{
        $d=unpackJson($row['event_details']);
        self::fields($d,['org','branch','node','public_key','state','write_authority','replication_enabled']);
        $branch=self::id($d['branch']);$node=self::id($d['node']);
        $key=self::b64($d['public_key']);$actor=$row['created_actor'];
        if($d['org']!==$this->org||$m->writer($branch)!==$node||$branch===$this->org||
           strlen($key)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||$d['state']!=='STAGED'||$d['write_authority']!==false||$d['replication_enabled']!==false||
           $row['unit_id']!==requireId($branch)||$row['entity_id']!==requireId($node)||
           !is_string($row['dedupe_key'])||!hash_equals(hash('sha256','MRASIM:branch-node:v1:'.$this->org.':'.$node,true),$row['dedupe_key'])||
           !is_string($actor)||preg_match('/\Auser:([a-f0-9]{32})\z/D',$actor,$match)!==1)
            throw new InvalidArgumentException('Unverified branch registration metadata');
        $this->ownerActor($actor);
        $this->eventDigest($row,['org'=>$this->org,'branch'=>$branch,'node'=>$node,'public_key'=>base64_encode($key),
                          'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false]);
    }
    private function ownerActor(mixed $actor):void{
        if(!is_string($actor)||preg_match('/\Auser:([a-f0-9]{32})\z/D',$actor,$match)!==1)
            throw new InvalidArgumentException('Untrusted center maintenance actor.');
        // The earlier registration endpoint verifies the key possession and
        // owner permission at staging. Require the recorded owner still be
        // an active root wildcard grant; never treat registration as authority.
        $now=utc();
        if(!$this->db->one("SELECT g.id FROM role_grants g
          JOIN users u ON u.id=g.user_id AND u.state='ACTIVE'
          JOIN roles r ON r.org_id=g.org_id AND r.id=g.role_id AND r.audience=g.audience AND r.state='ACTIVE'
          JOIN role_permissions p ON p.org_id=g.org_id AND p.role_id=g.role_id AND p.permission_code='*' AND p.state='ENABLED'
          WHERE g.org_id=? AND g.unit_id=? AND g.user_id=? AND g.audience='STAFF' AND g.state='ACTIVE'
            AND g.valid_from<=? AND (g.valid_to IS NULL OR g.valid_to>?) LIMIT 1",
          [bytes($this->rawOrg),bytes($this->rawOrg),bytes(requireId($match[1])),$now,$now]))
            throw new InvalidArgumentException('Registered node lacks a verifiable root owner');
    }

    private function eventDigest(array $row,array $details):void{
        $d=['id'=>$row['id'],'org_id'=>$row['org_id'],'unit_id'=>$row['unit_id'],'event_kind'=>$row['event_kind'],
            'event_details'=>$details,'trace_id'=>$row['trace_id'],'occurred_at'=>$row['occurred_at'],
            'result_code'=>$row['result_code'],'entity_id'=>$row['entity_id']];
        if($row['dedupe_key']!==null)$d['dedupe_key']=$row['dedupe_key'];
        foreach($d as $k=>$v)if(is_string($v)&&binaryField($k))$d[$k]=bin2hex($v);
        ksort($d);
        if(!is_string($row['event_digest'])||!hash_equals($row['event_digest'],hash('sha256',packJson([$row['created_actor'],$d]),true)))
            throw new InvalidArgumentException('Center maintenance audit event integrity mismatch.');
    }
    private function seedPin(array $row):void{
        $d=unpackJson($row['event_details']);
        $expected=['org'=>$this->org,'root_public_key'=>base64_encode($this->rootKey),'root_key_sha256'=>hash('sha256',$this->rootKey)];
        if(!self::sameFlat($d,$expected)||$row['event_kind']!=='DOMAIN_ACTION'||$row['unit_id']!==$this->rawOrg||
           $row['entity_id']!==$this->rawOrg||!is_string($row['dedupe_key'])||
           !hash_equals(hash('sha256','MRASIM:seed-root-signer:v1:'.$this->org,true),$row['dedupe_key']))
            throw new InvalidArgumentException('Root seed signer fingerprint pin mismatch.');
        $this->ownerActor($row['created_actor']);$this->eventDigest($row,$expected);
    }
    private function seedExport(array $row,BranchAuthorityManifest $m):string{
        $d=unpackJson($row['event_details']);
        self::fields($d,['purpose','branch','recipient_node','sha256','root_key_sha256','expires_at','write_authority','replication_enabled']);
        $branch=self::id($d['branch']);$node=self::id($d['recipient_node']);
        if($d['purpose']!=='MRASIM_BRANCH_FRESH_SEED'||$branch===$this->org||$m->writer($branch)!==$node||
           !is_string($d['sha256'])||preg_match('/\A[a-f0-9]{64}\z/D',$d['sha256'])!==1||
           $d['root_key_sha256']!==hash('sha256',$this->rootKey)||!is_int($d['expires_at'])||$d['expires_at']<1||
           $d['write_authority']!==false||$d['replication_enabled']!==false||$row['event_kind']!=='EXPORT'||
           $row['unit_id']!==requireId($branch)||$row['entity_id']!==requireId($node)||$row['dedupe_key']!==null)
            throw new InvalidArgumentException('Fresh seed export fingerprint mismatch.');
        $this->ownerActor($row['created_actor']);
        $this->eventDigest($row,['purpose'=>$d['purpose'],'branch'=>$branch,'recipient_node'=>$node,'sha256'=>$d['sha256'],
            'root_key_sha256'=>$d['root_key_sha256'],'expires_at'=>$d['expires_at'],'write_authority'=>false,'replication_enabled'=>false]);
        return $branch.':'.$node.':'.$d['sha256'];
    }
    private static function digestList(mixed $list,int $size):void{
        if(!is_array($list)||!array_is_list($list)||count($list)>512)throw new InvalidArgumentException('Invalid seed selection list.');
        foreach($list as $d)if(!is_string($d)||preg_match('/\A[a-f0-9]{'.$size.'}\z/D',$d)!==1)
            throw new InvalidArgumentException('Invalid seed selection fingerprint.');
        $sorted=$list;sort($sorted,SORT_STRING);
        if($list!==$sorted||count(array_unique($list))!==count($list))throw new InvalidArgumentException('Noncanonical seed selection fingerprint list.');
    }
    private function seedSelection(array $row,BranchAuthorityManifest $m):string{
        $d=unpackJson($row['event_details']);
        self::fields($d,['v','purpose','org','branch','recipient_node','seed_sha256','root_key_sha256','grant_bindings','role_bindings']);
        $branch=self::id($d['branch']);$node=self::id($d['recipient_node']);$seed=$d['seed_sha256'];
        self::digestList($d['grant_bindings'],64);self::digestList($d['role_bindings'],64);
        if($d['v']!==1||$d['purpose']!=='MRASIM_BRANCH_FRESH_SEED_SELECTION'||$d['org']!==$this->org||$branch===$this->org||$m->writer($branch)!==$node||
           !is_string($seed)||preg_match('/\A[a-f0-9]{64}\z/D',$seed)!==1||$d['root_key_sha256']!==hash('sha256',$this->rootKey)||
           $row['event_kind']!=='EXPORT'||$row['unit_id']!==requireId($branch)||$row['entity_id']!==requireId($node)||
           !is_string($row['dedupe_key'])||!hash_equals(hash('sha256',packJson(['MRASIM:branch-fresh-seed-selection:v1',$this->org,$branch,$node,$seed]),true),$row['dedupe_key']))
            throw new InvalidArgumentException('Seed selection fingerprint marker mismatch.');
        $this->ownerActor($row['created_actor']);
        $this->eventDigest($row,['v'=>1,'purpose'=>$d['purpose'],'org'=>$this->org,'branch'=>$branch,'recipient_node'=>$node,
            'seed_sha256'=>$seed,'root_key_sha256'=>$d['root_key_sha256'],'grant_bindings'=>$d['grant_bindings'],'role_bindings'=>$d['role_bindings']]);
        return $branch.':'.$node.':'.$seed;
    }
    private function credentialAuthorized(array $row,BranchAuthorityManifest $m):string{
        $d=unpackJson($row['event_details']);
        self::fields($d,['v','org','branch','node','seed_sha256','user','role_ids','grant_ids','challenge_sha256','request_sha256','authorization_sha256','expires_at','login_enabled']);
        $branch=self::id($d['branch']);$node=self::id($d['node']);$user=self::id($d['user']);$seed=$d['seed_sha256'];
        self::digestList($d['role_ids'],32);self::digestList($d['grant_ids'],32);
        self::digestList([$seed],64);self::digestList([$d['challenge_sha256']],64);self::digestList([$d['request_sha256']],64);self::digestList([$d['authorization_sha256']],64);
        if($d['v']!==1||$d['org']!==$this->org||$branch===$this->org||$m->writer($branch)!==$node||$d['login_enabled']!==false||
           !is_int($d['expires_at'])||$d['expires_at']<1||!$d['role_ids']||!$d['grant_ids']||
           $row['event_kind']!=='DOMAIN_ACTION'||$row['unit_id']!==requireId($branch)||$row['entity_id']!==requireId($user)||
           !is_string($row['dedupe_key'])||strlen($row['dedupe_key'])!==32)
            throw new InvalidArgumentException('Credential authorization fingerprint marker mismatch.');
        $this->ownerActor($row['created_actor']);
        // Raw challenge intentionally not persisted; verify original Core audit digest.
        $this->eventDigest($row,['v'=>1,'org'=>$this->org,'branch'=>$branch,'node'=>$node,'seed_sha256'=>$seed,'user'=>$user,
            'role_ids'=>$d['role_ids'],'grant_ids'=>$d['grant_ids'],'challenge_sha256'=>$d['challenge_sha256'],
            'request_sha256'=>$d['request_sha256'],'authorization_sha256'=>$d['authorization_sha256'],'expires_at'=>$d['expires_at'],'login_enabled'=>false]);
        return $branch.':'.$node.':'.$seed;
    }
    private function runtimeHistory(BranchAuthorityManifest $m,bool $allowMarker):void{
        // Explicit non-authorizing known events only; no generic migration,
        // retirement, activation, handover or replication evidence accepted.
        $filter='';$args=[];
        if($allowMarker){
            $units=$this->db->all("SELECT id FROM org_units WHERE org_id=? AND unit_kind='BRANCH' AND state='ACTIVE' LIMIT 129",[bytes($this->rawOrg)]);
            if(!$units||count($units)>128)throw new Fault(409,'Invalid center inbox scope.');
            foreach($units as $u)if($m->writer(hex($u['id']))===null)throw new Fault(409,'Invalid center inbox partition.');
            $params=implode(',',array_fill(0,count($units),'?'));
            // Applied business receipts are not authority-stage history. Only
            // the exact scoped center inbox stream is exempt on reload, not
            // initial fencing or unknown/foreign migration records.
            $filter=" AND NOT (COALESCE(result_code,'')='BRANCH_BATCH_APPLIED_V1' AND created_actor=? AND org_id IS NOT NULL AND org_id=? AND unit_id IS NOT NULL AND unit_id IN ($params))";
            $args=['sync-inbox:'.$this->centralNode,bytes($this->rawOrg)];
            foreach($units as $u)$args[]=bytes($u['id']);
            // Bounded latest marker per center stream (indexed org+actor+time).
            // The exact receipt is checked again on every predecessor/replay,
            // so ordinary bootstrap never scans an unbounded valid inbox.
            $latest=$this->db->one("SELECT * FROM audit_events WHERE org_id=? AND created_actor=? AND event_kind='MIGRATION_EVENT' AND result_code='BRANCH_BATCH_APPLIED_V1' ORDER BY occurred_at DESC,id DESC LIMIT 1",
                [bytes($this->rawOrg),'sync-inbox:'.$this->centralNode]);
            if($latest){require_once __DIR__.'/BranchBatchInbox.php';BranchBatchInbox::verifyStoredReceiptRow($latest,$m,$this->centralNode,$this->centralPublicKey);}
        }
        $rows=$this->db->all("SELECT id,org_id,unit_id,entity_id,event_kind,created_actor,result_code,dedupe_key,event_details,trace_id,occurred_at,event_digest FROM audit_events
                              WHERE (event_kind='MIGRATION_EVENT' OR result_code IN ('BRANCH_SEED_SIGNER_PINNED','BRANCH_FRESH_SEED_EXPORTED','BRANCH_FRESH_SEED_SELECTION_V1','BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1'))".$filter." ORDER BY id LIMIT 4097",$args);
        if(count($rows)>4096)throw new Fault(409,'Runtime history verification bound exceeded.');
        $initial=BranchInitialInstallMarker::verifiedId($this->db,$this->rawOrg);
        $pin=0;$exports=[];$selections=[];$authorizations=[];
        foreach($rows as $row){
            if($row['org_id']!==$this->rawOrg)throw new Fault(409,'Foreign migration history in center store.');
            if($initial!==null&&$row['id']===$initial)continue;
            if($row['result_code']==='BRANCH_AUTHORITY_STAGED_V1'&&$row['created_actor']==='sync-authority-state:v1'&&$row['event_kind']==='MIGRATION_EVENT')continue;
            if($row['result_code']==='BRANCH_NODE_STAGED'&&$row['event_kind']==='MIGRATION_EVENT'){$this->registration($row,$m);continue;}
            if($row['result_code']==='BRANCH_SEED_SIGNER_PINNED'){$this->seedPin($row);$pin++;continue;}
            if($row['result_code']==='BRANCH_FRESH_SEED_EXPORTED'){$exports[$this->seedExport($row,$m)]=true;continue;}
            if($row['result_code']==='BRANCH_FRESH_SEED_SELECTION_V1'){$key=$this->seedSelection($row,$m);if(isset($selections[$key]))throw new Fault(409,'Duplicate seed selection.');$selections[$key]=true;continue;}
            if($row['result_code']==='BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1'){$authorizations[$this->credentialAuthorized($row,$m)]=true;continue;}
            if($allowMarker&&$row['result_code']===self::RESULT&&$row['created_actor']===self::ACTOR&&$row['event_kind']==='MIGRATION_EVENT')continue;
            throw new Fault(409,'Unknown or conflicting prior runtime history.');
        }
        if($pin>1||($exports!==[]&&$pin!==1)||array_diff_key($selections,$exports)!==[]||array_diff_key($authorizations,$selections)!==[])
            throw new Fault(409,'Seed and credential fingerprint marker chain inconsistent.');
    }
    private function fresh(BranchAuthorityManifest $m):void{
        // A preprovisioned technical journal in a genuinely fresh center must
        // be empty; never hide prior independent intent history from activation.
        require_once __DIR__.'/BranchIntentStore.php';
        if(BranchIntentStore::installed($this->db))foreach(BranchIntentStore::tableNames() as $known){
            if($this->db->one("SELECT 1 n FROM `$known` LIMIT 1"))throw new Fault(409,'Fresh center intent journal must be empty.');
        }
        // Initial marker only; never reject valid central business rows on
        // reload merely because central operations occurred after fencing.
        // Called in SERIALIZABLE org-locked maintenance transaction.
        foreach(self::BUSINESS as $table)
            if($this->db->one("SELECT id FROM $table ORDER BY id LIMIT 1 FOR UPDATE")!==null)
                throw new Fault(409,'Existing business rows require a verified data migration.');
        if($this->db->one("SELECT id FROM audit_events WHERE entity_code IN ('T07','T08','T09','T10','T11','T12','T13','T14','T15','T16','T17','T18','T19','T20','T22')
                      OR event_kind='COMMAND_INTAKE'
                      OR (event_kind='COMMAND_RESULT' AND (COALESCE(result_code,'')<>'SUCCESS' OR
                        COALESCE(JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.action')),'') NOT IN
                        ('org.update','settings.setup','branch.save','branch.move','role.save','grant.save','grant.revoke','user.state','settings.branchNode'))) LIMIT 1")!==null)
            throw new Fault(409,'Existing business or command history requires migration.');
        $this->runtimeHistory($m,false);
    }

    private function key():string{return hash('sha256',packJson(['MRASIM:center-fence:v1',$this->org]),true);}
    private function stored():?array{
        $rows=$this->db->all("SELECT org_id,unit_id,entity_id,event_kind,created_actor,result_code,reason_code,dedupe_key,event_details FROM audit_events
                              WHERE created_actor=? OR result_code LIKE 'BRANCH_CENTER_FENCE%' LIMIT 2",[self::ACTOR]);
        if(count($rows)===0)return null;
        if(count($rows)!==1)throw new Fault(409,'Multiple or unknown center fence markers.');
        try{
            $r=$rows[0];$d=unpackJson($r['event_details']);
            self::fields($d,['summary','manifest_wire','binding_wire','proof_wire']);
            foreach(['manifest_wire','binding_wire','proof_wire'] as $name)
                if(!is_string($d[$name]))throw new InvalidArgumentException('Missing signed center evidence');
            $verified=$this->verify($d['manifest_wire'],$d['binding_wire'],$d['proof_wire']);
            $s=$verified['summary'];
            if(!self::sameFlat($d['summary'],$s)||$r['org_id']!==$this->rawOrg||$r['unit_id']!==$this->rawOrg||
               $r['entity_id']!==requireId($this->centralNode)||$r['event_kind']!=='MIGRATION_EVENT'||$r['created_actor']!==self::ACTOR||
               $r['result_code']!==self::RESULT||$r['reason_code']!==$s['fence_id']||
               !is_string($r['dedupe_key'])||!hash_equals($this->key(),$r['dedupe_key']))
                throw new InvalidArgumentException('Durable center marker metadata mismatch');
            $this->runtimeHistory($verified['manifest'],true);
            return $d+['verified'=>$verified];
        }catch(InvalidArgumentException $e){throw new Fault(409,'Durable center fence marker failed verification.');}
    }
    private function bind(BranchAuthorityManifest $m,int $revision):void{
        if($this->bound)return;
        $fence=new BranchWriteFence($m,new BranchOwnership($this->rawOrg,fn($table,$id)=>$this->db->get($table,$id)),
            $this->rawOrg,$this->centralNode,1,$revision);
        $this->db->bindBranchWriteFence($fence);
        $this->boundManifest=$m;$this->boundFence=$fence;$this->bound=true;
    }
    public function boundManifest():BranchAuthorityManifest{
        if($this->boundManifest===null)throw new Fault(409,'Verified central fence has not been bound.');
        return $this->boundManifest;
    }
    public function boundFence():BranchWriteFence{
        if($this->boundFence===null)throw new Fault(409,'Verified central fence has not been bound.');
        return $this->boundFence;
    }
    public function loadAndBind():string{
        $this->independentConnection();
        $entry=$this->db->tx($this->rawOrg,fn()=>$this->stored());
        if($entry===null)throw new Fault(409,'Durable center fence marker missing.');
        $this->bind($entry['verified']['manifest'],$entry['verified']['summary']['revision']);
        return $entry['proof_wire'];
    }
    public function stageAndBind(string $manifestWire,string $bindingWire,string $proofWire):string{
        $this->independentConnection();
        if(!$this->bound)$this->db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        $verified=$this->db->tx($this->rawOrg,function()use($manifestWire,$bindingWire,$proofWire){
            $verified=$this->verify($manifestWire,$bindingWire,$proofWire);
            $stored=$this->stored();
            if($stored!==null){
                if($stored['manifest_wire']!==$manifestWire||$stored['binding_wire']!==$bindingWire||$stored['proof_wire']!==$proofWire)
                    throw new Fault(409,'Center fence replacement is not supported.');
                return $verified;
            }
            $this->fresh($verified['manifest']);$s=$verified['summary'];
            audit($this->db,'MIGRATION_EVENT',$this->rawOrg,$this->rawOrg,self::ACTOR,
                ['summary'=>$s,'manifest_wire'=>$manifestWire,'binding_wire'=>$bindingWire,'proof_wire'=>$proofWire],
                ['entity_id'=>requireId($this->centralNode),'result_code'=>self::RESULT,'reason_code'=>$s['fence_id'],'dedupe_key'=>$this->key()]);
            return $verified;
        });
        // tx() was outermost, so a successful return implies actual commit.
        // Refuse returning proof if the connection cannot bind the fence.
        $this->bind($verified['manifest'],$verified['summary']['revision']);
        return $proofWire;
    }
}

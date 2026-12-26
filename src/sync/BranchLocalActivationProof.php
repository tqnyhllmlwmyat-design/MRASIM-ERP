<?php
declare(strict_types=1);
require_once __DIR__.'/BranchActivationGrant.php';
require_once __DIR__.'/BranchImportedSeedEvidence.php';

/**
 * Signed local ACCEPTANCE receipt only. The root and center signatures remain
 * in the original staged grant/fence evidence; this receipt is signed by the
 * branch's local key, not by transferring root or center secrets to the branch.
 * It authorizes no login, runtime mutation, authority or replication here.
 * Runtime bootstrap must separately enforce quarantine, fence, and enable
 * exactly the selected principal after validating this entire proof.
 */
final class BranchLocalActivationProof
{
    public const RESULT='BRANCH_LOCAL_ACCEPTED_V1';
    private const ACTOR='sync-local-activation-proof:v1';
    private readonly string $rawOrg;
    private readonly BranchActivationGrant $grant;

    public function __construct(
        private readonly Database $db,private readonly string $org,private readonly string $rootPublic,
        private readonly string $node,private readonly string $nodePublic,private readonly string $nodeSecret,
        private readonly string $centerPublic,private readonly string $seed
    ){
        $this->rawOrg=requireId(self::id($org));self::id($node);self::digest($seed);
        if(strlen($nodeSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||strlen($nodePublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||
           !hash_equals(sodium_crypto_sign_publickey_from_secretkey($nodeSecret),$nodePublic))
            throw new InvalidArgumentException('Private local node identity required.');
        $challenge=random_bytes(32);
        if(!sodium_crypto_sign_verify_detached(sodium_crypto_sign_detached($challenge,$nodeSecret),$challenge,$nodePublic))
            throw new InvalidArgumentException('Local node key possession rejected.');
        $this->grant=new BranchActivationGrant($db,$org,$rootPublic,$node,$nodePublic,$centerPublic,$seed);
    }
    private static function id(mixed $v):string{
        if(!is_string($v)||preg_match('/\A[a-f0-9]{32}\z/D',$v)!==1)throw new InvalidArgumentException('Invalid acceptance identity.');
        return $v;
    }
    private static function digest(mixed $v):string{
        if(!is_string($v)||preg_match('/\A[a-f0-9]{64}\z/D',$v)!==1)throw new InvalidArgumentException('Invalid acceptance digest.');
        return $v;
    }
    private static function fields(array $d,array $f):void{
        $k=array_keys($d);sort($k);sort($f);if($k!==$f)throw new InvalidArgumentException('Unexpected acceptance fields.');
    }
    private static function decode(string $s):array{
        try{$d=json_decode($s,true,12,JSON_THROW_ON_ERROR);}catch(JsonException $e){throw new InvalidArgumentException('Invalid acceptance JSON.',0,$e);}
        if(!is_array($d)||packJson($d)!==$s)throw new InvalidArgumentException('Noncanonical acceptance envelope.');
        return $d;
    }
    private static function b64(mixed $s):string{
        if(!is_string($s)||$s===''||($d=base64_decode($s,true))===false||base64_encode($d)!==$s)
            throw new InvalidArgumentException('Invalid acceptance encoding.');
        return $d;
    }
    private static function signed(string $wire,string $key):array{
        if(strlen($wire)>32768||strlen($key)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)throw new InvalidArgumentException('Invalid signed evidence.');
        $f=self::decode($wire);self::fields($f,['body','sig']);$body=self::b64($f['body']);$sig=self::b64($f['sig']);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$key))
            throw new InvalidArgumentException('Acceptance signature rejected.');
        return self::decode($body);
    }
    private static function ids(mixed $v):array{
        if(!is_array($v)||!array_is_list($v)||count($v)<1||count($v)>128)
            throw new InvalidArgumentException('Invalid selected identity list.');
        $s=array_map(self::id(...),$v);sort($s,SORT_STRING);
        if($s!==$v||count(array_unique($s))!==count($s))throw new InvalidArgumentException('Noncanonical selected identities.');
        return $s;
    }
    private static function eventTime(string $utc):int{
        $t=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.u',$utc,new DateTimeZone('UTC'));
        if(!$t||$t->format('Y-m-d H:i:s.u')!==$utc)throw new InvalidArgumentException('Invalid stored event time.');
        return $t->getTimestamp();
    }
    private static function schema(Database $db):void{
        $v=$db->one('SELECT VERSION() AS version')['version']??'';
        if(!$db->mysql||!is_string($v)||preg_match('/\A8\.4\./',$v)!==1)throw new Fault(409,'Local acceptance requires MySQL 8.4.');
        $rows=$db->all('SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.tables WHERE table_schema=DATABASE()');
        $names=array_column($rows,'name');$expected=array_keys(MRASIM_ENTITIES);sort($names);sort($expected);
        if($names!==$expected){
            require_once __DIR__.'/BranchIntentStore.php';
            $withTechnical=array_merge($expected,BranchIntentStore::tableNames());sort($withTechnical);
            if($names!==$withTechnical||!BranchIntentStore::installed($db))throw new Fault(409,'Local acceptance requires exact schema.');
        }
        foreach($rows as $r)if($r['engine']!=='InnoDB')throw new Fault(409,'Local acceptance requires transactional tables.');
    }
    private static function markerKey(string $org):string{return hash('sha256',packJson(['MRASIM:branch-local-accepted:v1',$org]),true);}
    private static function sha(string $s):string{return hash('sha256',$s);}

    /** Credential evidence is anchored in the already consummated signed
     * request; the raw wire is supplied only during first acceptance. */
    private static function credential(Database $db,array $seed,string $user,?array $request=null,?string $wire=null):array{
        $strict=$request!==null;$org=$seed['org'];$branch=$seed['branch'];$node=$seed['node'];
        $rows=$db->all("SELECT id,org_id,unit_id,entity_id,event_kind,created_actor,result_code,dedupe_key,event_details,occurred_at FROM audit_events
                       WHERE result_code='BRANCH_LOCAL_CREDENTIAL_STAGED_V1' AND entity_id=? LIMIT 2",[bytes(requireId($user))]);
        if(count($rows)!==1)throw new InvalidArgumentException('Exactly one staged credential marker required for selected user.');
        $r=$rows[0];$d=unpackJson($r['event_details']);
        self::fields($d,['state','login_enabled','org','branch','node','seed_sha256','user','role_ids','grant_ids','credential_id','authorization_sha256','challenge_sha256','expires_at']);
        $roles=self::ids($d['role_ids']);$grants=self::ids($d['grant_ids']);$credentialId=self::id($d['credential_id']);
        self::digest($d['authorization_sha256']);self::digest($d['challenge_sha256']);
        if($d['state']!=='CREDENTIAL_STAGED'||$d['login_enabled']!==false||$d['org']!==$org||$d['branch']!==$branch||$d['node']!==$node||
           $d['seed_sha256']!==$seed['seed_sha256']||$d['user']!==$user||!is_int($d['expires_at'])||
           self::eventTime($r['occurred_at'])>=$d['expires_at']||
           $r['org_id']!==requireId($org)||$r['unit_id']!==requireId($branch)||$r['entity_id']!==requireId($user)||
           $r['event_kind']!=='MIGRATION_EVENT'||$r['created_actor']!=='sync-local-credential:v1'||
           !is_string($r['dedupe_key'])||strlen($r['dedupe_key'])!==32)
            throw new InvalidArgumentException('Credential marker is not bound to verified imported seed.');
        if($strict){
            self::fields($request,['v','purpose','org','branch','node','seed_sha256','user','role_ids','grant_ids','username','challenge','issued_at','expires_at']);
            if($wire===null||$request['v']!==1||$request['purpose']!=='MRASIM_BRANCH_LOCAL_CREDENTIAL_AUTHORIZATION'||
               $request['org']!==$org||$request['branch']!==$branch||$request['node']!==$node||$request['seed_sha256']!==$seed['seed_sha256']||
               $request['user']!==$user||$request['role_ids']!==$roles||$request['grant_ids']!==$grants||
               $request['expires_at']!==$d['expires_at']||!is_int($request['issued_at'])||$request['issued_at']>self::eventTime($r['occurred_at'])||
               $request['expires_at']<=$request['issued_at']||$request['expires_at']-$request['issued_at']>300||
               self::sha($wire)!==$d['authorization_sha256']||self::sha(self::digest($request['challenge']))!==$d['challenge_sha256'])
                throw new InvalidArgumentException('Root-signed credential authorization mismatch.');
            $context=['org'=>$org,'branch'=>$branch,'node'=>$node,'seed_sha256'=>$seed['seed_sha256']];
            $eventKey=fn(string $type)=>hash('sha256',packJson(['MRASIM:branch-local-credential:v1',$context,$type,$request['challenge']]),true);
            $challenge=$db->one("SELECT org_id,unit_id,entity_id,event_kind,created_actor,result_code,event_details FROM audit_events WHERE dedupe_key=?",[bytes($eventKey('challenge'))]);
            $want=['v'=>1,'seed_sha256'=>$seed['seed_sha256'],'challenge_sha256'=>self::sha($request['challenge']),
                   'request_sha256'=>self::sha(packJson($request)),'expires_at'=>$request['expires_at']];
            $cd=$challenge?unpackJson($challenge['event_details']):[];ksort($cd);ksort($want);
            if(!$challenge||$challenge['org_id']!==requireId($org)||$challenge['unit_id']!==requireId($branch)||
               $challenge['entity_id']!==requireId($user)||$challenge['event_kind']!=='MIGRATION_EVENT'||$challenge['created_actor']!=='sync-local-credential:v1'||
               $challenge['result_code']!=='BRANCH_LOCAL_CREDENTIAL_CHALLENGE_V1'||$cd!==$want||!hash_equals($eventKey('staged'),$r['dedupe_key']))
                throw new InvalidArgumentException('Credential one-use challenge provenance rejected.');
        }
        $u=$db->get('users',requireId($user));$cr=$db->get('auth_records',requireId($credentialId));
        if(!$u||!$cr||$u['created_actor']!=='system:fresh-seed'||!in_array($u['state'],$strict?['SUSPENDED']:['SUSPENDED','ACTIVE'],true)||
           !is_string($u['email_normalized'])||preg_match('/\A[a-z0-9][a-z0-9_.-]{2,63}@local\.mrasim\.invalid\z/D',$u['email_normalized'])!==1||
           ($strict&&$u['email_normalized']!==$request['username'].'@local.mrasim.invalid')||
           $cr['user_id']!==$u['id']||$cr['credential_kind']!=='PASSWORD'||$cr['issuer_key']!=='LOCAL'||$cr['state']!=='ACTIVE'||
           !is_string($cr['secret_digest'])||!in_array(password_get_info($cr['secret_digest'])['algoName'],['argon2id','argon2i','bcrypt'],true))
            throw new InvalidArgumentException('Actual local staged credential no longer matches identity.');
        $roleMap=[];$permissionEvidence=[];
        foreach($roles as $id){
            $role=$db->get('roles',requireId($id));
            if(!$role||$role['org_id']!==requireId($org)||$role['created_actor']!=='system:fresh-seed'||
               !in_array($role['state'],$strict?['DISABLED']:['DISABLED','ACTIVE'],true)||
               $role['audience']!=='STAFF'||$role['scope_allowed']!=='UNIT_ONLY'||$role['unit_kind_allowed']!=='BRANCH')
                throw new InvalidArgumentException('Actual role is not selected branch-local staff.');
            $roleMap[$id]=false;
            foreach($db->all('SELECT id,permission_code,state FROM role_permissions WHERE org_id=? AND role_id=? ORDER BY id',[bytes(requireId($org)),bytes($role['id'])]) as $p){
                if(!in_array($p['permission_code'],MRASIM_PERMISSIONS,true)||!in_array($p['state'],['ENABLED','REVOKED'],true))
                    throw new InvalidArgumentException('Unapproved branch permission.');
                $permissionEvidence[]=[$id,hex($p['id']),$p['permission_code'],$p['state']];
            }
        }
        foreach($grants as $id){
            $g=$db->get('role_grants',requireId($id));$role=$g?hex($g['role_id']):null;
            if(!$g||$g['org_id']!==requireId($org)||$g['unit_id']!==requireId($branch)||$g['user_id']!==$u['id']||
               !array_key_exists($role,$roleMap)||!in_array($g['state'],$strict?['PENDING']:['PENDING','ACTIVE'],true)||
               $g['audience']!=='STAFF'||$g['scope_mode']!=='UNIT'||$g['supplier_id']!==null||$g['parent_grant_id']!==null||
               ($strict&&($g['valid_from']>utc()||($g['valid_to']!==null&&$g['valid_to']<=utc()))))
                throw new InvalidArgumentException('Actual grant not selected branch-local staff.');
            $roleMap[$role]=true;
        }
        if(in_array(false,$roleMap,true))throw new InvalidArgumentException('Selected role has no selected grant.');
        if($strict){
            foreach(['users'=>"state<>'SUSPENDED'",'roles'=>"state<>'DISABLED'",'role_grants'=>"state<>'PENDING'",'auth_records'=>"credential_kind='SESSION'"] as $table=>$where)
                if($db->one("SELECT id FROM $table WHERE $where LIMIT 1"))throw new InvalidArgumentException('Quarantine authority state changed.');
        }
        $sorted=$d;ksort($sorted);
        return ['user'=>$user,'role_ids'=>$roles,'grant_ids'=>$grants,'credential_id'=>$credentialId,
                'credential_authorization_sha256'=>$d['authorization_sha256'],
                'credential_marker_sha256'=>self::sha(packJson([hex($r['id']),hex($r['dedupe_key']),$sorted])),
                'permission_snapshot_sha256'=>self::sha(packJson($permissionEvidence)),
                'alias_sha256'=>self::sha(packJson([$org,$user,$u['email_normalized']]))];
    }

    /** Used internally by historical grant verifier. This method reads the
     * exact immutable journal and verifies the local signature, never caller
     * supplied acceptance time or unsigned expiry override. */
    public static function verifiedReceipt(Database $db,string $org,string $rootPublic,string $node,string $nodePublic,string $centerPublic,string $seed):?array{
        self::schema($db);
        $rows=$db->all("SELECT id,org_id,unit_id,entity_id,event_kind,created_actor,result_code,reason_code,dedupe_key,event_details,occurred_at
                      FROM audit_events WHERE created_actor=? OR result_code LIKE 'BRANCH_LOCAL_ACCEPTED%' LIMIT 2",[self::ACTOR]);
        if(count($rows)===0)return null;
        if(count($rows)!==1)throw new Fault(409,'Multiple competing branch acceptance receipts.');
        $r=$rows[0];$d=unpackJson($r['event_details']);self::fields($d,['receipt_wire']);
        if(!is_string($d['receipt_wire']))throw new InvalidArgumentException('Signed acceptance receipt missing.');
        $p=self::signed($d['receipt_wire'],$nodePublic);
        self::fields($p,['v','purpose','state','write_authority','replication_enabled','login_enabled','org','partition','node','revision','epoch',
                         'server_uuid','database_name','seed_sha256','seed_marker_sha256','staged_summary_sha256','grant_sha256','grant_id','grant_expires_at','center_fence_sha256',
                         'root_key_sha256','node_key_sha256','central_key_sha256','accepted_at','user','role_ids','grant_ids','credential_id','credential_authorization_sha256',
                         'credential_marker_sha256','permission_snapshot_sha256','alias_sha256']);
        $import=BranchImportedSeedEvidence::verify($db,$org,$node,$rootPublic,$nodePublic,$seed);
        $identity=$db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name');
        $t=self::eventTime($r['occurred_at']);
        if($p['v']!==1||$p['purpose']!=='MRASIM_BRANCH_LOCAL_ACCEPTANCE'||$p['state']!=='ACTIVATION_RECORDED'||
           $p['write_authority']!==false||$p['replication_enabled']!==false||$p['login_enabled']!==false||
           $p['org']!==$org||$p['node']!==$node||$p['partition']!==$import['branch']||$p['seed_sha256']!==$seed||
           $p['seed_marker_sha256']!==$import['marker_sha256']||$p['root_key_sha256']!==self::sha($rootPublic)||
           $p['node_key_sha256']!==self::sha($nodePublic)||$p['central_key_sha256']!==self::sha($centerPublic)||
           $p['server_uuid']!==$identity['server_uuid']||$p['database_name']!==$identity['database_name']||
           !is_int($p['accepted_at'])||$p['accepted_at']<1||$p['accepted_at']>time()||$t<$p['accepted_at']||$t-$p['accepted_at']>2||
           !is_int($p['grant_expires_at'])||$p['grant_expires_at']<=$t||
           $r['org_id']!==requireId($org)||$r['unit_id']!==requireId($p['partition'])||$r['entity_id']!==requireId($node)||
           $r['created_actor']!==self::ACTOR||$r['event_kind']!=='MIGRATION_EVENT'||$r['result_code']!==self::RESULT||
           $r['reason_code']!==self::id($p['grant_id'])||!is_string($r['dedupe_key'])||!hash_equals(self::markerKey($org),$r['dedupe_key']))
            throw new InvalidArgumentException('Signed local receipt context or persistence time rejected.');
        foreach(self::credential($db,$import,self::id($p['user'])) as $key=>$value)
            if($p[$key]!==$value)throw new InvalidArgumentException('Accepted credential evidence changed.');
        return $p;
    }

    public function current():?array{
        $e=$this->grant->acceptedReceiptEvidence($this->seed);return $e['receipt']??null;
    }
    /** Exact committed node-signed public receipt; never includes raw credential
     * authorization, password, alias, challenge or any private signing key. */
    public function receiptWire():string{
        return $this->db->tx($this->rawOrg,function(){
            $current=$this->current();
            if($current===null)throw new Fault(409,'Verified local acceptance receipt missing.');
            $r=$this->db->one("SELECT event_details FROM audit_events WHERE org_id=? AND result_code=? AND created_actor=?",[bytes($this->rawOrg),self::RESULT,self::ACTOR]);
            $d=$r?unpackJson($r['event_details']):[];
            self::fields($d,['receipt_wire']);
            if(!is_string($d['receipt_wire'])||self::signed($d['receipt_wire'],$this->nodePublic)!==$current)
                throw new Fault(409,'Committed receipt export does not match verified acceptance.');
            return $d['receipt_wire'];
        });
    }
    public function accept(string $credentialAuthorizationWire):array{
        if($this->db->inManagedTransaction()||$this->db->pdo->inTransaction())
            throw new Fault(409,'Cannot return an uncommitted local receipt.');
        self::schema($this->db);
        return $this->db->tx($this->rawOrg,function()use($credentialAuthorizationWire){
            $request=self::signed($credentialAuthorizationWire,$this->rootPublic);
            $old=$this->grant->acceptedReceiptEvidence($this->seed);
            if($old!==null){
                if(self::sha($credentialAuthorizationWire)!==$old['receipt']['credential_authorization_sha256'])
                    throw new Fault(409,'Accepted receipt replacement is not supported.');
                return $old['receipt'];
            }
            // A new acceptance is fresh-only; durable replay above may contain active journal rows.
            if(class_exists('BranchIntentStore',false)&&BranchIntentStore::installed($this->db))foreach(BranchIntentStore::tableNames() as $table){
                if((int)$this->db->one('SELECT COUNT(*) AS n FROM '.$table)['n']!==0)throw new Fault(409,'Fresh acceptance requires empty technical journals.');
            }
            $import=BranchImportedSeedEvidence::verify($this->db,$this->org,$this->node,$this->rootPublic,$this->nodePublic,$this->seed,true);
            $credential=self::credential($this->db,$import,self::id($request['user']??null),$request,$credentialAuthorizationWire);
            $g=$this->grant->current($this->seed);
            if($g===null||$g['state']!=='GRANT_STAGED'||$g['partition']!==$import['branch']||$g['write_authority']!==false||$g['replication_enabled']!==false)
                throw new InvalidArgumentException('Current independently verified staged activation grant required.');
            $accepted=time();
            if($accepted>=$g['expires_at'])throw new InvalidArgumentException('Activation grant expired before local acceptance.');
            $p=['v'=>1,'purpose'=>'MRASIM_BRANCH_LOCAL_ACCEPTANCE','state'=>'ACTIVATION_RECORDED',
                'write_authority'=>false,'replication_enabled'=>false,'login_enabled'=>false,
                'org'=>$this->org,'partition'=>$g['partition'],'node'=>$this->node,'revision'=>$g['revision'],'epoch'=>$g['epoch'],
                'server_uuid'=>$g['server_uuid'],'database_name'=>$g['database_name'],'seed_sha256'=>$this->seed,'seed_marker_sha256'=>$import['marker_sha256'],
                'staged_summary_sha256'=>$g['staged_summary_sha256'],'grant_sha256'=>$g['grant_sha256'],'grant_id'=>$g['grant_id'],'grant_expires_at'=>$g['expires_at'],
                'center_fence_sha256'=>$g['center_fence_sha256'],'root_key_sha256'=>self::sha($this->rootPublic),'node_key_sha256'=>self::sha($this->nodePublic),
                'central_key_sha256'=>self::sha($this->centerPublic),'accepted_at'=>$accepted]+$credential;
            $body=packJson($p);
            $wire=packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$this->nodeSecret))]);
            audit($this->db,'MIGRATION_EVENT',$this->rawOrg,requireId($g['partition']),self::ACTOR,['receipt_wire'=>$wire],
                  ['entity_id'=>requireId($this->node),'result_code'=>self::RESULT,'reason_code'=>$g['grant_id'],'dedupe_key'=>self::markerKey($this->org)]);
            if(time()>=$g['expires_at'])throw new Fault(409,'Activation grant expired before receipt commit.');
            $rechecked=$this->grant->acceptedReceiptEvidence($this->seed);
            if($rechecked===null||$rechecked['receipt']!==$p)throw new Fault(409,'Acceptance receipt self-verification failed.');
            return $p;
        });
    }
}

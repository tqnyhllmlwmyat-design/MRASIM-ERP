<?php
declare(strict_types=1);
require_once __DIR__.'/BranchRuntimeBootstrap.php';
require_once __DIR__.'/BranchFreshSeed.php';
require_once __DIR__.'/../app/Deployment.php';

/**
 * Specific, internal first offline lease issuer on verified CENTRAL_FENCED
 * runtime. Caller owns the maintenance boundary and root key closure. There
 * is no generic signer, renewal, activation or HTTP entrypoint here.
 */
final class BranchOfflineLeaseIssuer
{
    public const MAX_SECONDS=86400;
    public const RESULT='BRANCH_OFFLINE_LEASE_ISSUED_V1';
    private const GRANT='BRANCH_CENTER_GRANT_ISSUED_V1';
    private static function fail(string $s):never{throw new Fault(409,$s);}
    private static function fields(array $a,array $f):void{$k=array_keys($a);sort($k);sort($f);if($k!==$f)self::fail('Unexpected offline lease evidence fields.');}
    private static function id(mixed $s):string{if(!is_string($s)||!preg_match('/\A[a-f0-9]{32}\z/D',$s))self::fail('Invalid lease identity.');return $s;}
    private static function digest(mixed $s):string{if(!is_string($s)||!preg_match('/\A[a-f0-9]{64}\z/D',$s))self::fail('Invalid lease digest.');return $s;}
    private static function list(mixed $a,bool $digest=false,bool $allowEmpty=false):array{
        if(!is_array($a)||!array_is_list($a)||count($a)>128||(!$allowEmpty&&!$a))self::fail('Invalid selected lease identities.');
        foreach($a as $x){if($digest)self::digest($x);else self::id($x);}
        $s=$a;sort($s,SORT_STRING);if($s!==$a||count(array_unique($a))!==count($a))self::fail('Noncanonical lease selection.');
        return $a;
    }
    private static function sha(string $s):string{return hash('sha256',$s);}
    private static function parse(string $wire):array{
        if(strlen($wire)>32768)self::fail('Lease evidence too large.');
        try{$v=json_decode($wire,true,12,JSON_THROW_ON_ERROR);}catch(JsonException){self::fail('Invalid lease evidence encoding.');}
        if(!is_array($v)||packJson($v)!==$wire)self::fail('Noncanonical lease evidence.');
        return $v;
    }
    private static function b64(mixed $s):string{
        if(!is_string($s)||$s===''||($v=base64_decode($s,true))===false||base64_encode($v)!==$s)self::fail('Invalid lease signature encoding.');
        return $v;
    }
    private static function signed(string $wire,string $key):array{
        if(strlen($key)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)self::fail('Invalid lease verification key.');
        $f=self::parse($wire);self::fields($f,['body','sig']);$body=self::b64($f['body']);$sig=self::b64($f['sig']);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$key))self::fail('Lease evidence signature rejected.');
        return self::parse($body);
    }
    private static function same(array $a,array $b):bool{ksort($a);ksort($b);return $a===$b;}
    private static function timestamp(string $s):int{
        $d=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.u',$s,new DateTimeZone('UTC'));
        if(!$d||$d->format('Y-m-d H:i:s.u')!==$s)self::fail('Invalid durable lease evidence time.');
        return $d->getTimestamp();
    }
    private static function integrity(array $r,array $details,string $org,string $branch,string $entity,string $code,string $kind,?string $dedupe):void{
        if(!self::same(unpackJson($r['event_details']),$details)||$r['org_id']!==requireId($org)||$r['unit_id']!==requireId($branch)||
            $r['entity_id']!==requireId($entity)||$r['event_kind']!==$kind||$r['result_code']!==$code||$r['dedupe_key']!==$dedupe||
            !preg_match('/\Auser:[a-f0-9]{32}\z/D',$r['created_actor']))self::fail('Durable lease evidence metadata rejected.');
        $d=['id'=>$r['id'],'org_id'=>$r['org_id'],'unit_id'=>$r['unit_id'],'event_kind'=>$kind,'event_details'=>$details,'trace_id'=>$r['trace_id'],
            'occurred_at'=>$r['occurred_at'],'result_code'=>$code,'entity_id'=>$r['entity_id']];
        if($dedupe!==null)$d['dedupe_key']=$dedupe;
        foreach($d as $k=>$v)if(is_string($v)&&binaryField($k))$d[$k]=hex($v);
        ksort($d);if(!is_string($r['event_digest'])||!hash_equals($r['event_digest'],hash('sha256',packJson([$r['created_actor'],$d]),true)))self::fail('Durable lease evidence digest rejected.');
    }
    private static function unique(array $rows,string $label):array{
        if(count($rows)!==1)self::fail($label);
        return $rows[0];
    }
    private static function leaseKey(string $org,string $node):string{
        return hash('sha256',packJson(['MRASIM:branch-offline-lease:v1',$org,$node]),true);
    }
    private static function receipt(string $wire,BranchRuntimeIdentity $id):array{
        // Only untrusted node hint is used to select an already verified peer.
        $f=self::parse($wire);self::fields($f,['body','sig']);$hint=self::parse(self::b64($f['body']));
        $node=self::id($hint['node']??null);$entry=$id->peers()[$node]??null;
        if(!is_array($entry)||!($entry['profile'] instanceof BranchPeerProfile)||!is_string($entry['wire_sha256']??null))self::fail('Verified current branch peer missing.');
        $profile=$entry['profile'];$p=self::signed($wire,$profile->peerKey());
        self::fields($p,['v','purpose','state','write_authority','replication_enabled','login_enabled','org','partition','node','revision','epoch',
            'server_uuid','database_name','seed_sha256','seed_marker_sha256','staged_summary_sha256','grant_sha256','grant_id','grant_expires_at','center_fence_sha256',
            'root_key_sha256','node_key_sha256','central_key_sha256','accepted_at','user','role_ids','grant_ids','credential_id','credential_authorization_sha256',
            'credential_marker_sha256','permission_snapshot_sha256','alias_sha256']);
        foreach(['org','partition','node','user','grant_id','credential_id'] as $k)self::id($p[$k]);
        foreach(['seed_sha256','seed_marker_sha256','staged_summary_sha256','grant_sha256','center_fence_sha256','root_key_sha256','node_key_sha256',
            'central_key_sha256','credential_authorization_sha256','credential_marker_sha256','permission_snapshot_sha256','alias_sha256'] as $k)self::digest($p[$k]);
        self::list($p['role_ids']);self::list($p['grant_ids']);
        if($p['v']!==1||$p['purpose']!=='MRASIM_BRANCH_LOCAL_ACCEPTANCE'||$p['state']!=='ACTIVATION_RECORDED'||
            $p['write_authority']!==false||$p['replication_enabled']!==false||$p['login_enabled']!==false||
            $p['org']!==$id->organization()||$p['partition']!==$profile->partition()||$p['node']!==$profile->sender()||$profile->recipient()!==$id->node()||
            $p['revision']!==$id->authority()->revision()||$p['epoch']!==$profile->epoch()||!$id->authority()->permits($node,$p['partition'],$p['epoch'])||
            $p['root_key_sha256']!==self::sha($id->rootPublic())||$p['node_key_sha256']!==self::sha($profile->peerKey())||$p['central_key_sha256']!==self::sha($id->nodePublic())||
            !is_string($p['server_uuid'])||!preg_match('/\A[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\z/D',$p['server_uuid'])||
            !is_string($p['database_name'])||!preg_match('/\A[a-zA-Z0-9_]{1,64}\z/D',$p['database_name'])||
            !is_int($p['accepted_at'])||$p['accepted_at']<1||$p['accepted_at']>time()||!is_int($p['grant_expires_at'])||$p['accepted_at']>=$p['grant_expires_at'])
            self::fail('Node acceptance receipt scope or time rejected.');
        return ['receipt'=>$p,'profile'=>$profile,'profile_sha256'=>self::digest($entry['wire_sha256'])];
    }
    private static function registration(Database $db,array $p,BranchPeerProfile $profile):void{
        $key=hash('sha256','MRASIM:branch-node:v1:'.$p['org'].':'.$p['node'],true);
        $r=self::unique($db->all("SELECT * FROM audit_events WHERE org_id=? AND (dedupe_key=? OR (result_code='BRANCH_NODE_STAGED' AND entity_id=?)) LIMIT 2",
            [bytes(requireId($p['org'])),bytes($key),bytes(requireId($p['node']))]),'Exactly one verified branch registration required.');
        $expected=['org'=>$p['org'],'branch'=>$p['partition'],'node'=>$p['node'],'public_key'=>base64_encode($profile->peerKey()),'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
        self::integrity($r,$expected,$p['org'],$p['partition'],$p['node'],'BRANCH_NODE_STAGED','MIGRATION_EVENT',$key);
    }
    private static function grant(Database $db,array $p,BranchRuntimeIdentity $id,string $fenceWire):void{
        $key=hash('sha256',packJson(['MRASIM:center-enrollment:v1',self::GRANT,$p['org'],$p['node']]),true);
        $r=self::unique($db->all("SELECT * FROM audit_events WHERE org_id=? AND (dedupe_key=? OR (result_code=? AND entity_id=?)) LIMIT 2",
            [bytes(requireId($p['org'])),bytes($key),self::GRANT,bytes(requireId($p['node']))]),'Exact issued root grant not found.');
        $v=unpackJson($r['event_details']);self::fields($v,['org','branch','node','seed_sha256','grant_wire','grant_sha256','expires_at']);
        if(!is_string($v['grant_wire'])||$v['grant_sha256']!==self::sha($v['grant_wire'])||$v['grant_sha256']!==$p['grant_sha256']||$v['expires_at']!==$p['grant_expires_at'])
            self::fail('Exact issued grant fingerprint rejected.');
        $expected=['org'=>$p['org'],'branch'=>$p['partition'],'node'=>$p['node'],'seed_sha256'=>$p['seed_sha256'],
            'grant_wire'=>$v['grant_wire'],'grant_sha256'=>$p['grant_sha256'],'expires_at'=>$p['grant_expires_at']];
        self::integrity($r,$expected,$p['org'],$p['partition'],$p['node'],self::GRANT,'DOMAIN_ACTION',$key);
        $g=self::signed($v['grant_wire'],$id->rootPublic());
        self::fields($g,['v','purpose','org','revision','node','partition','epoch','server_uuid','database_name','staged_summary_sha256',
            'seed_sha256','center_fence_sha256','expires_at','grant_id','state','write_authority','replication_enabled']);
        foreach(['org','revision','node','partition','epoch','server_uuid','database_name','staged_summary_sha256','seed_sha256','center_fence_sha256','grant_id'] as $k)
            if($g[$k]!==$p[$k])self::fail('Receipt does not match root-issued grant.');
        $center=$db->one('SELECT @@server_uuid u');
        if($g['v']!==1||$g['purpose']!=='MRASIM_BRANCH_ACTIVATION_GRANT'||$g['state']!=='GRANT_STAGED'||$g['write_authority']!==false||$g['replication_enabled']!==false||
            $g['center_fence_sha256']!==self::sha($fenceWire)||$g['expires_at']!==$p['grant_expires_at']||$p['accepted_at']>= $g['expires_at']||
            $p['accepted_at']<self::timestamp($r['occurred_at'])||$p['server_uuid']===($center['u']??null))self::fail('Grant context, source fence, physical store or acceptance time rejected.');
    }
    private static function policy(Database $db,array $lease,string $rootPublic,string $authorizationSha,string $permissionSnapshotSha):array{
        if(strlen($rootPublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)self::fail('Pinned root public key required.');
        foreach(['org','partition','node','user'] as $k)self::id($lease[$k]??null);
        self::digest($lease['seed_sha256']??null);self::digest($authorizationSha);self::digest($permissionSnapshotSha);
        $roleIds=self::list($lease['role_ids']??null);$grantIds=self::list($lease['grant_ids']??null);
        if(!is_int($lease['issued_at']??null))self::fail('Lease issue time unavailable.');
        $o=$lease['org'];$branch=$lease['partition'];$node=$lease['node'];$user=$lease['user'];$seed=$lease['seed_sha256'];$orgRaw=requireId($o);$branchRaw=requireId($branch);$userRaw=requireId($user);$nodeRaw=requireId($node);
        $a=self::unique($db->all("SELECT * FROM audit_events WHERE org_id=? AND unit_id=? AND entity_id=? AND result_code='BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1'
            AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.authorization_sha256'))=? LIMIT 2",
            [bytes($orgRaw),bytes($branchRaw),bytes($userRaw),$authorizationSha]),'Exact root-authorized staff credential evidence missing.');
        $d=unpackJson($a['event_details']);self::fields($d,['v','org','branch','node','seed_sha256','user','role_ids','grant_ids','challenge_sha256','request_sha256','authorization_sha256','expires_at','login_enabled']);
        self::digest($d['challenge_sha256']);self::digest($d['request_sha256']);$authorizedAt=self::timestamp($a['occurred_at']);
        if(!is_int($d['expires_at'])||$d['expires_at']<=$authorizedAt||$lease['issued_at']<$authorizedAt||!is_string($a['dedupe_key'])||strlen($a['dedupe_key'])!==32)
            self::fail('Credential authorization timing or marker rejected.');
        $auth=['v'=>1,'org'=>$o,'branch'=>$branch,'node'=>$node,'seed_sha256'=>$seed,'user'=>$user,'role_ids'=>$roleIds,'grant_ids'=>$grantIds,
            'challenge_sha256'=>$d['challenge_sha256'],'request_sha256'=>$d['request_sha256'],'authorization_sha256'=>$authorizationSha,'expires_at'=>$d['expires_at'],'login_enabled'=>false];
        self::integrity($a,$auth,$o,$branch,$user,'BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1','DOMAIN_ACTION',$a['dedupe_key']);
        $e=self::unique($db->all("SELECT * FROM audit_events WHERE org_id=? AND unit_id=? AND entity_id=? AND result_code='BRANCH_FRESH_SEED_EXPORTED'
            AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.sha256'))=? LIMIT 2",[bytes($orgRaw),bytes($branchRaw),bytes($nodeRaw),$seed]),'Exact seed export evidence missing.');
        $ed=unpackJson($e['event_details']);self::fields($ed,['purpose','branch','recipient_node','sha256','root_key_sha256','expires_at','write_authority','replication_enabled']);
        if(!is_int($ed['expires_at'])||$ed['expires_at']<=self::timestamp($e['occurred_at'])||$authorizedAt<self::timestamp($e['occurred_at']))self::fail('Seed provenance timing rejected.');
        $expected=['purpose'=>'MRASIM_BRANCH_FRESH_SEED','branch'=>$branch,'recipient_node'=>$node,'sha256'=>$seed,'root_key_sha256'=>self::sha($rootPublic),
            'expires_at'=>$ed['expires_at'],'write_authority'=>false,'replication_enabled'=>false];
        self::integrity($e,$expected,$o,$branch,$node,'BRANCH_FRESH_SEED_EXPORTED','EXPORT',null);
        $key=hash('sha256',packJson(['MRASIM:branch-fresh-seed-selection:v1',$o,$branch,$node,$seed]),true);
        $s=self::unique($db->all("SELECT * FROM audit_events WHERE org_id=? AND (dedupe_key=? OR (result_code='BRANCH_FRESH_SEED_SELECTION_V1' AND entity_id=? AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.seed_sha256'))=?)) LIMIT 2",
            [bytes($orgRaw),bytes($key),bytes($nodeRaw),$seed]),'Exact seed selection commitments missing.');
        $sd=unpackJson($s['event_details']);self::fields($sd,['v','purpose','org','branch','recipient_node','seed_sha256','root_key_sha256','grant_bindings','role_bindings']);
        $gb=self::list($sd['grant_bindings'],true,true);$rb=self::list($sd['role_bindings'],true,true);
        $select=['v'=>1,'purpose'=>'MRASIM_BRANCH_FRESH_SEED_SELECTION','org'=>$o,'branch'=>$branch,'recipient_node'=>$node,'seed_sha256'=>$seed,
            'root_key_sha256'=>self::sha($rootPublic),'grant_bindings'=>$gb,'role_bindings'=>$rb];
        self::integrity($s,$select,$o,$branch,$node,'BRANCH_FRESH_SEED_SELECTION_V1','EXPORT',$key);
        $u=$db->get('users',$userRaw);if(!$u||$u['state']!=='ACTIVE')self::fail('Central selected staff user no longer active.');
        $roleMap=[];$permission=[];
        foreach($roleIds as $role){
            $r=$db->get('roles',requireId($role));
            if(!$r||$r['org_id']!==$orgRaw||$r['state']!=='ACTIVE'||$r['audience']!=='STAFF'||$r['scope_allowed']!=='UNIT_ONLY'||$r['unit_kind_allowed']!=='BRANCH')self::fail('Current branch staff role rejected.');
            $rows=$db->all('SELECT id,permission_code,state FROM role_permissions WHERE org_id=? AND role_id=? ORDER BY id',[bytes($orgRaw),bytes(requireId($role))]);
            if(!in_array(BranchFreshSeed::credentialRoleBinding($role,$rows),$rb,true))self::fail('Current role policy changed from exported seed.');
            foreach($rows as $x)$permission[]=[$role,hex($x['id']),$x['permission_code'],$x['state']];
            $roleMap[$role]=false;
        }
        if(!hash_equals(self::sha(packJson($permission)),$permissionSnapshotSha))self::fail('Current center permission snapshot differs from accepted branch receipt.');
        $cap=PHP_INT_MAX;$now=utc();
        foreach($grantIds as $gid){
            $g=$db->get('role_grants',requireId($gid));$role=$g?hex($g['role_id']):null;
            if(!$g||$g['org_id']!==$orgRaw||$g['unit_id']!==$branchRaw||$g['user_id']!==$userRaw||$g['state']!=='ACTIVE'||$g['audience']!=='STAFF'||$g['scope_mode']!=='UNIT'||
                $g['supplier_id']!==null||$g['parent_grant_id']!==null||!array_key_exists($role,$roleMap)||$g['valid_from']>$now||($g['valid_to']!==null&&$g['valid_to']<=$now))
                self::fail('Current selected branch staff grant rejected.');
            $binding=BranchFreshSeed::credentialGrantBinding(['id'=>$gid,'user_id'=>$user,'role_id'=>$role,'unit_id'=>$branch,'valid_from'=>$g['valid_from'],
                'valid_to'=>$g['valid_to'],'seat_no'=>$g['seat_no']===null?null:(int)$g['seat_no']]);
            if(!in_array($binding,$gb,true))self::fail('Current grant differs from exact exported seed.');
            if($g['valid_to']!==null)$cap=min($cap,self::timestamp($g['valid_to']));
            $roleMap[$role]=true;
        }
        if(in_array(false,$roleMap,true)||$cap<=time())self::fail('Current selected grant validity rejected.');
        return ['cap'=>$cap,'authorized_at'=>$authorizedAt];
    }
    /** Internal read-only revalidation for the product receiver, after it
     * verifies the root-signed lease and exact durable lease marker. */
    public static function assertCurrentPolicy(Database $db,array $lease,string $rootPublic,string $authorizationSha,string $permissionSnapshotSha):int{
        $cap=self::policy($db,$lease,$rootPublic,$authorizationSha,$permissionSnapshotSha)['cap'];
        if(!is_int($lease['expires_at']??null)||$lease['expires_at']<=time()||$lease['expires_at']>$cap)self::fail('Lease exceeds current selected grant validity or has expired.');
        return $cap;
    }
    private static function body(array $p,BranchRuntimeIdentity $id,string $profileSha,string $receiptSha,int $issued,int $expires,string $leaseId):array{
        return ['v'=>1,'purpose'=>'MRASIM_BRANCH_OFFLINE_LEASE','org'=>$p['org'],'partition'=>$p['partition'],'node'=>$p['node'],
            'revision'=>$p['revision'],'epoch'=>$p['epoch'],'manifest_sha256'=>self::sha($id->manifestWire()),'receipt_sha256'=>$receiptSha,
            'seed_sha256'=>$p['seed_sha256'],'grant_sha256'=>$p['grant_sha256'],'center_fence_sha256'=>$p['center_fence_sha256'],'profile_sha256'=>$profileSha,
            'server_uuid'=>$p['server_uuid'],'database_name'=>$p['database_name'],'user'=>$p['user'],'role_ids'=>$p['role_ids'],'grant_ids'=>$p['grant_ids'],
            'issued_at'=>$issued,'expires_at'=>$expires,'lease_id'=>$leaseId];
    }
    private static function result(array $l,string $wire):array{
        return ['state'=>'LEASE_ISSUED','remote_activated'=>false,'org'=>$l['org'],'branch'=>$l['partition'],'node'=>$l['node'],'receipt_sha256'=>$l['receipt_sha256'],
            'issued_at'=>$l['issued_at'],'expires_at'=>$l['expires_at'],'lease_id'=>$l['lease_id'],'sha256'=>self::sha($wire),
            'filename'=>'mrasim-offline-lease-'.$l['node'].'.mrasimlease','wire'=>$wire];
    }
    public static function issue(Context $ctx,string $rootSecret,BranchRuntimeBootstrap $runtime,string $receiptWire,int $ttl=self::MAX_SECONDS):array{
        deploymentOwner($ctx);$db=$ctx->db;
        if($runtime!==BranchRuntimeBootstrap::verifiedFor($db)||$runtime->mode()!=='CENTRAL_FENCED'||$db->inManagedTransaction()||$db->pdo->inTransaction())
            self::fail('Independent verified guarded center runtime required.');
        $id=$runtime->identity();
        if($ttl<1||$ttl>self::MAX_SECONDS||strlen($rootSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||
            $id->partition()!==$id->organization()||$id->organization()!==hex($ctx->org['id'])||!hash_equals(sodium_crypto_sign_publickey_from_secretkey($rootSecret),$id->rootPublic()))
            self::fail('Lease root or duration rejected.');
        $challenge=random_bytes(32);
        if(!sodium_crypto_sign_verify_detached(sodium_crypto_sign_detached($challenge,$rootSecret),$challenge,$id->rootPublic()))self::fail('Root signing possession rejected.');
        $v=self::receipt($receiptWire,$id);$p=$v['receipt'];$profile=$v['profile'];$profileSha=$v['profile_sha256'];$receiptSha=self::sha($receiptWire);
        $e=$runtime->centralEvidence();$fence=$e['fenceWire']??null;if(!is_string($fence))self::fail('Verified central fence evidence missing.');
        try{return $db->tx(requireId($p['org']),function()use($ctx,$db,$id,$rootSecret,$p,$profile,$profileSha,$receiptSha,$fence,$ttl){
            self::registration($db,$p,$profile);self::grant($db,$p,$id,$fence);
            $now=time();$policy=self::policy($db,self::body($p,$id,$profileSha,$receiptSha,$now,$now+1,hex(newId())),$id->rootPublic(),$p['credential_authorization_sha256'],$p['permission_snapshot_sha256']);
            if($p['accepted_at']<$policy['authorized_at'])self::fail('Receipt predates current credential authorization.');
            $key=self::leaseKey($p['org'],$p['node']);
            $rows=$db->all("SELECT * FROM audit_events WHERE org_id=? AND (dedupe_key=? OR (result_code=? AND entity_id=?)) LIMIT 2",[bytes(requireId($p['org'])),bytes($key),self::RESULT,bytes(requireId($p['node']))]);
            if($rows){
                $r=self::unique($rows,'Conflicting durable lease history.');$d=unpackJson($r['event_details']);
                self::fields($d,['v','org','branch','node','receipt_sha256','lease_sha256','lease_wire','authorization_sha256','permission_snapshot_sha256','issued_at','expires_at','lease_id']);
                $issued=$d['issued_at'];$expires=$d['expires_at'];$lid=self::id($d['lease_id']);
                if(!is_int($issued)||!is_int($expires)||$issued<$p['accepted_at']||$issued>$now||$expires<=$now||$expires<=$issued||$expires-$issued>self::MAX_SECONDS||$expires>$policy['cap']||!is_string($d['lease_wire']))
                    self::fail('Initial offline lease expired or changed; renewal not available.');
                $lease=self::body($p,$id,$profileSha,$receiptSha,$issued,$expires,$lid);$wire=$d['lease_wire'];
                if(!self::same(self::signed($wire,$id->rootPublic()),$lease))self::fail('Prior lease does not bind exact current receipt and topology.');
            }else{
                $issued=$now;$expires=min($issued+$ttl,$policy['cap']);if($expires<=time())self::fail('Current staff grant or lease expired.');
                $lid=hex(newId());$lease=self::body($p,$id,$profileSha,$receiptSha,$issued,$expires,$lid);$raw=packJson($lease);
                $wire=packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$rootSecret))]);
                if(!self::same(self::signed($wire,$id->rootPublic()),$lease))self::fail('Offline lease signer verification failed.');
            }
            $details=['v'=>1,'org'=>$p['org'],'branch'=>$p['partition'],'node'=>$p['node'],'receipt_sha256'=>$receiptSha,'lease_sha256'=>self::sha($wire),
                'lease_wire'=>$wire,'authorization_sha256'=>$p['credential_authorization_sha256'],'permission_snapshot_sha256'=>$p['permission_snapshot_sha256'],
                'issued_at'=>$issued,'expires_at'=>$expires,'lease_id'=>$lid];
            if($rows)self::integrity($r,$details,$p['org'],$p['partition'],$p['node'],self::RESULT,'DOMAIN_ACTION',$key);
            else audit($db,'DOMAIN_ACTION',requireId($p['org']),requireId($p['partition']),$ctx->actor,$details,
                ['result_code'=>self::RESULT,'entity_id'=>requireId($p['node']),'dedupe_key'=>$key]);
            if(time()>=$expires)self::fail('Offline lease expired before issuance commit.');
            return self::result($lease,$wire);
        });}finally{sodium_memzero($rootSecret);}
    }
}

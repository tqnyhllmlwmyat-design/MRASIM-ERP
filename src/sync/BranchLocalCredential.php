<?php
declare(strict_types=1);
require_once __DIR__.'/BranchFreshSeed.php';
require_once __DIR__.'/../app/Auth.php';

/**
 * Internal, preactivation-only local credential provisioning. A signed local
 * request is a one-use authorization to prepare a password for an existing
 * imported staff identity, not permission to log in or activate authority.
 * No network handler, login screen or public endpoint may call this directly.
 */
final class BranchLocalCredential
{
    private const ACTOR='sync-local-credential:v1';
    private const PURPOSE='MRASIM_BRANCH_LOCAL_CREDENTIAL_AUTHORIZATION';
    private const CHALLENGE='BRANCH_LOCAL_CREDENTIAL_CHALLENGE_V1';
    private const STAGED='BRANCH_LOCAL_CREDENTIAL_STAGED_V1';
    private const IMPORTED='BRANCH_FRESH_SEED_IMPORTED_V1';
    private const TTL=300;
    private const MAX_WIRE=32768;
    private readonly string $rawOrg;
    private readonly string $rawBranch;

    public function __construct(private readonly Database $db,private readonly string $org,private readonly string $branch,
        private readonly string $node,private readonly string $seedSha256,private readonly string $rootPublic,private readonly string $nodePublic){
        if(!$db->mysql||strlen($rootPublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||strlen($nodePublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||
            hash_equals($rootPublic,$nodePublic))self::fail('Independent pinned root and local node keys required.');
        $this->rawOrg=requireId(self::id($org));$this->rawBranch=requireId(self::id($branch));self::id($node);self::digest($seedSha256);
        if($org===$branch||$org===$node||$branch===$node)self::fail('Credential scope identity rejected.');
    }
    private static function fail(string $message):never{throw new InvalidArgumentException($message);}
    private static function id(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))self::fail('Credential identity rejected.');
        return $v;
    }
    private static function digest(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))self::fail('Credential digest rejected.');
        return $v;
    }
    private static function fields(array $v,array $expected):void{
        $keys=array_keys($v);sort($keys);sort($expected);if($keys!==$expected)self::fail('Credential fields rejected.');
    }
    private static function decode(string $s):array{
        try{$v=json_decode($s,true,10,JSON_THROW_ON_ERROR);}catch(JsonException){self::fail('Credential encoding rejected.');}
        if(!is_array($v)||packJson($v)!==$s)self::fail('Canonical credential encoding required.');
        return $v;
    }
    private static function b64(mixed $v):string{
        if(!is_string($v)||$v===''||($raw=base64_decode($v,true))===false||base64_encode($raw)!==$v)self::fail('Credential encoding rejected.');
        return $raw;
    }
    private static function ids(mixed $ids):array{
        if(!is_array($ids)||!array_is_list($ids)||count($ids)<1||count($ids)>128)self::fail('Credential role/grant list rejected.');
        $normalized=array_map(self::id(...),$ids);sort($normalized,SORT_STRING);
        if(count(array_unique($normalized))!==count($normalized))self::fail('Duplicate credential role/grant.');
        return $normalized;
    }
    private static function alias(mixed $username):string{
        if(!is_string($username)||!preg_match('/\A[a-z0-9][a-z0-9_.-]{2,63}\z/D',$username))self::fail('Use a local sign-in alias, not contact details.');
        if(authNormalizedEmail($username)!==$username.'@local.mrasim.invalid')self::fail('Local alias rejected.');
        return $username;
    }
    private function context():array{return ['org'=>$this->org,'branch'=>$this->branch,'node'=>$this->node,'seed_sha256'=>$this->seedSha256];}
    private function eventKey(string $kind,string $challenge):string{
        return hash('sha256',packJson(['MRASIM:branch-local-credential:v1',$this->context(),$kind,$challenge]),true);
    }
    private function equal(array $actual,array $expected):bool{ksort($actual);ksort($expected);return $actual===$expected;}
    private function verifySeed():void{
        $root=$this->db->get('org_units',$this->rawOrg);$branch=$this->db->get('org_units',$this->rawBranch);
        if(!$root||!$branch||$root['org_id']!==$this->rawOrg||$root['unit_kind']!=='ORG'||$root['state']!=='RESTRICTED'||
            $branch['org_id']!==$this->rawOrg||$branch['parent_id']!==$this->rawOrg||$branch['unit_kind']!=='BRANCH'||$branch['state']!=='RESTRICTED')self::fail('Only a restricted fresh local branch may stage credentials.');
        if($this->db->one("SELECT id FROM org_units WHERE org_id=? AND id NOT IN (?,?) LIMIT 1",[bytes($this->rawOrg),bytes($this->rawOrg),bytes($this->rawBranch)]))self::fail('Unexpected local topology.');
        foreach(['users'=>"state<>'SUSPENDED'",'roles'=>"state<>'DISABLED'",'role_grants'=>"state<>'PENDING'"] as $table=>$condition)
            if($this->db->one("SELECT id FROM $table WHERE $condition LIMIT 1"))self::fail('Local authority is not fully staged.');
        $rows=$this->db->all("SELECT unit_id,entity_id,created_actor,dedupe_key,event_details FROM audit_events WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND result_code=? LIMIT 2",[bytes($this->rawOrg),self::IMPORTED]);
        if(count($rows)!==1)self::fail('Verified seed import evidence unavailable.');
        $r=$rows[0];$expected=['v'=>1]+$this->context()+['root_key_sha256'=>hash('sha256',$this->rootPublic),
            'node_key_sha256'=>hash('sha256',$this->nodePublic),'store_sha256'=>BranchFreshSeed::storeDigest($this->db),'state'=>'IMPORTED_RESTRICTED'];
        $key=hash('sha256',packJson(['MRASIM:branch-fresh-seed-import:v1',$this->org,$this->branch,$this->node]),true);
        if($r['unit_id']!==$this->rawBranch||$r['entity_id']!==requireId($this->node)||$r['created_actor']!=='system:fresh-seed'||
            !is_string($r['dedupe_key'])||!hash_equals($key,$r['dedupe_key'])||!$this->equal(unpackJson($r['event_details']),$expected))
            self::fail('Verified seed provenance does not match pinned local context.');
    }
    private function selection(string $user,array $roleIds,array $grantIds,string $alias):array{
        $u=$this->db->get('users',requireId($user));
        if(!$u||$u['created_actor']!=='system:fresh-seed'||$u['state']!=='SUSPENDED'||(int)$u['row_version']!==1||
            (int)$u['auth_epoch']!==1||$u['email_normalized']!==null||$u['phone_e164']!==null||$u['email_verified_at']!==null||$u['phone_verified_at']!==null)
            self::fail('Imported unprepared staff identity required.');
        // Historical or revoked credentials are also a hard conflict. Never
        // silently turn the normal authSetPassword update path into a reset.
        if($this->db->one('SELECT id FROM auth_records WHERE user_id=? LIMIT 1 FOR UPDATE',[bytes($u['id'])]))self::fail('Existing credential cannot be overwritten.');
        $login=authNormalizedEmail($alias);
        if($this->db->one('SELECT id FROM users WHERE email_normalized=? LIMIT 1 FOR UPDATE',[$login]))self::fail('Local alias already assigned.');
        $roleMap=[];
        foreach($roleIds as $id){
            $r=$this->db->get('roles',requireId($id));
            if(!$r||$r['org_id']!==$this->rawOrg||$r['created_actor']!=='system:fresh-seed'||(int)$r['row_version']!==1||
                $r['state']!=='DISABLED'||$r['audience']!=='STAFF'||$r['scope_allowed']!=='UNIT_ONLY'||$r['unit_kind_allowed']!=='BRANCH')
                self::fail('Unapproved branch-local staff role.');
            $roleMap[$id]=false;
        }
        $now=utc();
        foreach($grantIds as $id){
            $g=$this->db->get('role_grants',requireId($id));$role=$g?hex($g['role_id']):null;
            if(!$g||$g['org_id']!==$this->rawOrg||$g['unit_id']!==$this->rawBranch||$g['user_id']!==$u['id']||
                $g['created_actor']!=='system:fresh-seed'||(int)$g['row_version']!==1||$g['state']!=='PENDING'||
                $g['audience']!=='STAFF'||$g['scope_mode']!=='UNIT'||!array_key_exists($role,$roleMap)||
                $g['valid_from']>$now||($g['valid_to']!==null&&$g['valid_to']<=$now))self::fail('Unapproved or expired branch-local staff grant.');
            $roleMap[$role]=true;
        }
        if(in_array(false,$roleMap,true))self::fail('Each selected role needs a matching selected grant.');
        return $u;
    }
    /** Local operator prepares a non-secret request for the pinned root signer. */
    public function prepare(string $user,array $roles,array $grants,string $username,int $ttl=self::TTL):array{
        self::id($user);$roles=self::ids($roles);$grants=self::ids($grants);$username=self::alias($username);
        if($ttl<1||$ttl>self::TTL)self::fail('Challenge expiry rejected.');
        return $this->db->tx($this->rawOrg,function()use($user,$roles,$grants,$username,$ttl){
            $this->verifySeed();$this->selection($user,$roles,$grants,$username);
            $now=time();$challenge=bin2hex(random_bytes(32));
            $request=['v'=>1,'purpose'=>self::PURPOSE]+$this->context()+['user'=>$user,'role_ids'=>$roles,'grant_ids'=>$grants,
                'username'=>$username,'challenge'=>$challenge,'issued_at'=>$now,'expires_at'=>$now+$ttl];
            $details=['v'=>1,'seed_sha256'=>$this->seedSha256,'challenge_sha256'=>hash('sha256',$challenge),
                'request_sha256'=>hash('sha256',packJson($request)),'expires_at'=>$request['expires_at']];
            audit($this->db,'MIGRATION_EVENT',$this->rawOrg,$this->rawBranch,self::ACTOR,$details,[
                'entity_id'=>requireId($user),'result_code'=>self::CHALLENGE,'dedupe_key'=>$this->eventKey('challenge',$challenge)]);
            return $request;
        });
    }
    private function signed(string $wire):array{
        if(strlen($wire)>self::MAX_WIRE)self::fail('Credential authorization too large.');
        $frame=self::decode($wire);self::fields($frame,['body','sig']);$body=self::b64($frame['body']);$sig=self::b64($frame['sig']);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$this->rootPublic))self::fail('Credential root signature rejected.');
        $v=self::decode($body);self::fields($v,['v','purpose','org','branch','node','seed_sha256','user','role_ids','grant_ids','username','challenge','issued_at','expires_at']);
        if($v['v']!==1||$v['purpose']!==self::PURPOSE||$v['org']!==$this->org||$v['branch']!==$this->branch||$v['node']!==$this->node||$v['seed_sha256']!==$this->seedSha256||
            self::ids($v['role_ids'])!==$v['role_ids']||self::ids($v['grant_ids'])!==$v['grant_ids'])self::fail('Credential authorization scope rejected.');
        self::id($v['user']);self::alias($v['username']);self::digest($v['challenge']);
        $this->checkTime($v);return $v;
    }
    private function checkTime(array $v):void{
        $now=time();
        if(!is_int($v['issued_at'])||!is_int($v['expires_at'])||$v['issued_at']>$now||$v['expires_at']<=$now||
            $v['expires_at']<=$v['issued_at']||$v['expires_at']-$v['issued_at']>self::TTL)self::fail('Credential authorization expired or outside challenge time.');
    }
    /** Verify durable one-use challenge and current preactivation selection. */
    private function validated(array $v):array{
        $this->verifySeed();$this->checkTime($v);
        $challenge=$v['challenge'];$key=$this->eventKey('challenge',$challenge);
        $r=$this->db->one("SELECT unit_id,entity_id,created_actor,event_details FROM audit_events WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND result_code=? AND dedupe_key=?",
            [bytes($this->rawOrg),self::CHALLENGE,bytes($key)]);
        $expected=['v'=>1,'seed_sha256'=>$this->seedSha256,'challenge_sha256'=>hash('sha256',$challenge),
            'request_sha256'=>hash('sha256',packJson($v)),'expires_at'=>$v['expires_at']];
        if(!$r||$r['unit_id']!==$this->rawBranch||$r['entity_id']!==requireId($v['user'])||$r['created_actor']!==self::ACTOR||!$this->equal(unpackJson($r['event_details']),$expected))self::fail('Local one-use challenge does not match authorization.');
        $used=$this->eventKey('staged',$challenge);
        if($this->db->one('SELECT id FROM audit_events WHERE dedupe_key=?',[bytes($used)]))self::fail('Credential challenge was already used.');
        return ['user'=>$this->selection($v['user'],$v['role_ids'],$v['grant_ids'],$v['username']),'used'=>$used];
    }
    /** Local-only read-only preview; does not reserve, consume or stage a credential. */
    public function inspectAuthorization(string $wire):array{
        $v=$this->signed($wire);
        return $this->db->tx($this->rawOrg,function()use($wire,$v){
            $this->validated($v);$this->checkTime($v);
            return ['state'=>'AUTHORIZATION_READY','login_enabled'=>false]+$this->context()+[
                'user'=>$v['user'],'role_ids'=>$v['role_ids'],'grant_ids'=>$v['grant_ids'],'username'=>$v['username'],
                'authorization_sha256'=>hash('sha256',$wire),'expires_at'=>$v['expires_at']];
        });
    }
    /** Password comes only from the local operator; it is never in the signed request. */
    public function stage(string $wire,mixed $password):array{
        $v=$this->signed($wire);$password=authNewPassword($password);
        try{
            return $this->db->tx($this->rawOrg,function()use($wire,$password,$v){
                $validation=$this->validated($v);$u=$validation['user'];$used=$validation['used'];$challenge=$v['challenge'];
                // Existing password helper uses the official Argon2id/default policy.
                // The selection checks disallow *any* prior credential.
                $u=$this->db->update('users',$u,['email_normalized'=>authNormalizedEmail($v['username'])],self::ACTOR);
                $record=authSetPassword($this->db,$u['id'],$password,self::ACTOR);
                $this->checkTime($v);
                $summary=['state'=>'CREDENTIAL_STAGED','login_enabled'=>false]+$this->context()+[
                    'user'=>$v['user'],'role_ids'=>$v['role_ids'],'grant_ids'=>$v['grant_ids'],'credential_id'=>hex($record['id']),
                    'authorization_sha256'=>hash('sha256',$wire),'challenge_sha256'=>hash('sha256',$challenge),'expires_at'=>$v['expires_at']];
                audit($this->db,'MIGRATION_EVENT',$this->rawOrg,$this->rawBranch,self::ACTOR,$summary,[
                    'entity_id'=>$u['id'],'result_code'=>self::STAGED,'dedupe_key'=>$used]);
                $this->checkTime($v);
                return $summary;
            });
        }finally{if(is_string($password))sodium_memzero($password);}
    }
}

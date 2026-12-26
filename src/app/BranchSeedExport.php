<?php
declare(strict_types=1);
require_once __DIR__.'/Auth.php';
require_once __DIR__.'/BranchNodeRegistration.php';
require_once __DIR__.'/../sync/BranchFreshSeed.php';

/**
 * Internal owner-only fresh seed maintenance service. HTTP integration must
 * call this BEFORE bootContext (shared lock) or runAction (managed tx), with
 * POST, CSRF, no-store headers and trusted local server configuration.
 * No authority activation, key replacement, handover or data migration.
 */
final class BranchSeedExport
{
    private const KEY_FILE='organization-seed-signer.json';
    private static function id(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))throw new Fault(422,'Invalid fresh seed identity.');
        return $v;
    }
    private static function fields(array $v,array $expected):void{
        $actual=array_keys($v);sort($actual);sort($expected);
        if($actual!==$expected)throw new Fault(422,'Unexpected fresh seed request fields.');
    }
    private static function publicKey(mixed $v):string{
        if(!is_string($v)||strlen($v)>64||($p=base64_decode($v,true))===false||strlen($p)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||base64_encode($p)!==$v)
            throw new Fault(409,'Invalid staged public identity.');
        return $p;
    }
    private static function storage(array $config):string{
        $path=$config['storage']??null;
        if(!is_string($path)||is_link($path)||!is_dir($path)||!is_string($dir=realpath($path)))throw new Fault(409,'Private storage is unavailable.');
        $norm=static function(string $p):string{$p=str_replace('\\','/',$p);return PHP_OS_FAMILY==='Windows'?strtolower($p):$p;};
        $public=realpath(__DIR__.'/../public');$actual=$norm($dir);
        if($public&&($actual===$norm($public)||str_starts_with($actual,$norm($public).'/')))throw new Fault(409,'Private storage cannot be public.');
        // POSIX modes enforced locally. On Windows storage must be created by
        // the existing installer DataRoot restricted DACL; the key is also
        // encrypted at rest with the existing independent local application key.
        if(PHP_OS_FAMILY!=='Windows'&&((fileperms($dir)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($dir)!==posix_geteuid())))
            throw new Fault(409,'Private storage permissions are not secure.');
        return $dir;
    }
    private static function maintenance(array $config,string $expectedOrg,string $csrf,callable $fn,bool $activeCenter=false):array{
        self::id($expectedOrg);$dir=self::storage($config);
        if(!str_starts_with((string)($config['db_dsn']??''),'mysql:'))throw new Fault(422,'MySQL required for branch seed.');
        $path=$dir.'/.maintenance.lock';$old=umask(0077);$lock=null;
        try{
            if(is_link($path)||(file_exists($path)&&!is_file($path)))throw new Fault(409,'Invalid maintenance lock.');
            $lock=@fopen($path,'c+b');
            if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))throw new Fault(503,'Another application request or maintenance task is active.');
            if(file_exists($dir.'/.migration-quarantine')||is_link($dir.'/.migration-quarantine'))throw new Fault(409,'Quarantined source cannot export a branch seed.');
            startAppSession($config);
            if(!is_string($_SESSION['csrf']??null)||!hash_equals($_SESSION['csrf'],$csrf))throw new Fault(419,'Fresh seed CSRF rejected.');
            $db=new Database($config);
            if($activeCenter){
                require_once __DIR__.'/../sync/BranchRuntimeBootstrap.php';
                $runtime=BranchRuntimeBootstrap::open($db);
                if(!$runtime||$runtime->mode()!=='CENTRAL_FENCED')throw new Fault(409,'Verified central fence required.');
            }else migrationAssertActive($db);
            $ctx=new Context($db);deploymentOwner($ctx);
            if(hex($ctx->org['id'])!==$expectedOrg||$ctx->org['state']!=='ACTIVE')throw new Fault(403,'Organization scope rejected.');
            return $fn($ctx,$dir);
        }finally{
            if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}
            umask($old);
        }
    }
    private static function pinKey(string $org):string{return hash('sha256','MRASIM:seed-root-signer:v1:'.$org,true);}
    private static function pinnedIdentity(Context $ctx):?array{
        $org=hex($ctx->org['id']);$rawOrg=$ctx->org['id'];$dedupe=self::pinKey($org);$db=$ctx->db;
        $rows=$db->all("SELECT id,org_id,unit_id,event_kind,event_details,trace_id,occurred_at,dedupe_key,result_code,entity_id,event_digest,created_actor FROM audit_events WHERE org_id=? AND (result_code='BRANCH_SEED_SIGNER_PINNED' OR dedupe_key=?) LIMIT 2",[bytes($rawOrg),bytes($dedupe)]);
        if(!$rows)return null;
        if(count($rows)!==1)throw new Fault(409,'Root signer pin history inconsistent.');
        $r=$rows[0];$v=unpackJson($r['event_details']);self::fields($v,['org','root_public_key','root_key_sha256']);
        $public=self::publicKey($v['root_public_key']);
        $expected=['org'=>$org,'root_public_key'=>base64_encode($public),'root_key_sha256'=>hash('sha256',$public)];
        $actual=$v;ksort($actual);$sorted=$expected;ksort($sorted);
        if($actual!==$sorted||$r['org_id']!==$rawOrg||$r['unit_id']!==$rawOrg||$r['entity_id']!==$rawOrg||$r['dedupe_key']!==$dedupe||
            $r['event_kind']!=='DOMAIN_ACTION'||$r['result_code']!=='BRANCH_SEED_SIGNER_PINNED'||!preg_match('/\Auser:[a-f0-9]{32}\z/D',$r['created_actor']))
            throw new Fault(409,'Root signer pin history rejected.');
        $digestInput=['id'=>$r['id'],'org_id'=>$rawOrg,'unit_id'=>$rawOrg,'event_kind'=>'DOMAIN_ACTION','event_details'=>$expected,
            'trace_id'=>$r['trace_id'],'occurred_at'=>$r['occurred_at'],'dedupe_key'=>$dedupe,'result_code'=>'BRANCH_SEED_SIGNER_PINNED','entity_id'=>$rawOrg];
        foreach($digestInput as $f=>$val)if(is_string($val)&&binaryField($f))$digestInput[$f]=bin2hex($val);
        ksort($digestInput);
        if(!hash_equals($r['event_digest'],hash('sha256',packJson([$r['created_actor'],$digestInput]),true)))throw new Fault(409,'Root signer pin event integrity rejected.');
        return $expected;
    }
    private static function ensurePin(Context $ctx,array $identity):void{
        $org=$ctx->org['id'];$ctx->db->tx($org,function()use($ctx,$identity,$org){
            $existing=self::pinnedIdentity($ctx);
            if($existing!==null){
                if($existing!==$identity)throw new Fault(409,'Root signer differs from existing organization pin.');
                return;
            }
            audit($ctx->db,'DOMAIN_ACTION',$org,$org,$ctx->actor,$identity,[
                'dedupe_key'=>self::pinKey(hex($org)),'result_code'=>'BRANCH_SEED_SIGNER_PINNED','entity_id'=>$org
            ]);
        });
    }
    /** Root secret exists only in this internal call and encrypted local file. */
    private static function secret(Context $ctx,string $dir):string{
        $path=$dir.'/'.self::KEY_FILE;$org=hex($ctx->org['id']);$config=$ctx->db->config;$secret=null;$pair=null;$plain=null;
        try{
            $pinned=self::pinnedIdentity($ctx);
            if(is_link($path))throw new Fault(409,'Signer identity is invalid.');
            if($pinned!==null&&!file_exists($path))throw new Fault(409,'Pinned signer file is missing; restore original key.');
            if(!file_exists($path)){
                $pair=sodium_crypto_sign_keypair();$secret=sodium_crypto_sign_secretkey($pair);
                $pub=sodium_crypto_sign_publickey($pair);
                // Authenticate organization identity together with the secret.
                $plain=hex2bin($org).$secret;
                $record=['org'=>$org,'root_public_key'=>base64_encode($pub),'root_key_sha256'=>hash('sha256',$pub),'encrypted_secret'=>base64_encode(encryptLocal($config,$plain))];
                $raw=packJson($record);
                // Exclusive creation under application maintenance lock. An
                // incomplete or corrupt identity is deliberately never replaced.
                $f=@fopen($path,'xb');
                if(!$f)throw new Fault(409,'Cannot create private root signer.');
                try{
                    if(PHP_OS_FAMILY!=='Windows'&&!chmod($path,0600))throw new Fault(409,'Cannot protect signer file.');
                    if(fwrite($f,$raw)!==strlen($raw)||!fflush($f))throw new Fault(409,'Cannot persist root signer.');
                    if(function_exists('fsync')&&!fsync($f))throw new Fault(409,'Cannot synchronize root signer.');
                }finally{fclose($f);}
                sodium_memzero($secret);$secret=null;
            }
            clearstatcache(true,$path);
            if(!is_file($path)||is_link($path)||filesize($path)>4096||filesize($path)<100||
                (PHP_OS_FAMILY!=='Windows'&&((fileperms($path)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($path)!==posix_geteuid()))))
                throw new Fault(409,'Root signer file is invalid or insecure.');
            $raw=file_get_contents($path);
            $record=unpackJson($raw);self::fields($record,['org','root_public_key','root_key_sha256','encrypted_secret']);
            if($record['org']!==$org||!is_string($record['encrypted_secret'])||strlen($record['encrypted_secret'])>512||
                ($cipher=base64_decode($record['encrypted_secret'],true))===false||base64_encode($cipher)!==$record['encrypted_secret'])throw new Fault(409,'Root signer identity mismatch.');
            $pub=self::publicKey($record['root_public_key']);
            if(!is_string($record['root_key_sha256'])||!hash_equals(hash('sha256',$pub),$record['root_key_sha256']))throw new Fault(409,'Root signer fingerprint mismatch.');
            $plain=decryptLocal($config,$cipher);
            if(strlen($plain)!==16+SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||!hash_equals(hex2bin($org),substr($plain,0,16)))throw new Fault(409,'Root signer organization mismatch.');
            $secret=substr($plain,16);
            if(!hash_equals($pub,sodium_crypto_sign_publickey_from_secretkey($secret)))throw new Fault(409,'Root secret does not match pinned signer.');
            $identity=self::publicIdentity($org,$secret);
            if($pinned!==null&&$pinned!==$identity)throw new Fault(409,'Root secret differs from organization pin.');
            self::ensurePin($ctx,$identity);
            return $secret;
        }catch(Throwable $e){
            if(is_string($secret))sodium_memzero($secret);
            // Avoid exposing decrypted bytes, local path, private keys or file contents.
            throw new Fault(409,'Root signer unavailable; existing identity was not replaced.');
        }finally{
            foreach(['pair','plain'] as $k)if(is_string($$k))sodium_memzero($$k);
        }
    }
    private static function publicIdentity(string $org,string $secret):array{
        $pub=sodium_crypto_sign_publickey_from_secretkey($secret);
        return ['org'=>$org,'root_public_key'=>base64_encode($pub),'root_key_sha256'=>hash('sha256',$pub)];
    }
    public static function identity(array $config,string $org,string $csrf):array{
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($org){
            $secret=self::secret($ctx,$dir);
            try{return self::publicIdentity($org,$secret);}finally{sodium_memzero($secret);}
        });
    }
    private static function stagedKey(Context $ctx,string $org,string $branch,string $node):string{
        $db=$ctx->db;$rawOrg=hex2bin($org);$rawBranch=hex2bin($branch);$rawNode=hex2bin($node);
        $unit=$db->get('org_units',$rawBranch);
        if(!$unit||$unit['org_id']!==$rawOrg||$unit['parent_id']!==$rawOrg||$unit['unit_kind']!=='BRANCH'||$unit['state']!=='ACTIVE')throw new Fault(404,'Fresh seed branch unavailable.');
        $dedupe=hash('sha256','MRASIM:branch-node:v1:'.$org.':'.$node,true);
        $event=$db->one("SELECT id,org_id,unit_id,event_kind,event_details,trace_id,occurred_at,dedupe_key,result_code,entity_id,event_digest,created_actor FROM audit_events WHERE org_id=? AND unit_id=? AND entity_id=? AND dedupe_key=? AND event_kind='MIGRATION_EVENT' AND result_code='BRANCH_NODE_STAGED'",
            [bytes($rawOrg),bytes($rawBranch),bytes($rawNode),bytes($dedupe)]);
        if(!$event)throw new Fault(403,'Branch node has no matching verified registration.');
        $details=unpackJson($event['event_details']);
        self::fields($details,['org','branch','node','public_key','state','write_authority','replication_enabled']);
        $key=self::publicKey($details['public_key']);
        $expected=['org'=>$org,'branch'=>$branch,'node'=>$node,'public_key'=>base64_encode($key),'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
        $actual=$details;ksort($actual);$sorted=$expected;ksort($sorted);
        if($actual!==$sorted||!preg_match('/\Auser:[a-f0-9]{32}\z/D',$event['created_actor']))throw new Fault(403,'Staged identity context rejected.');
        // Recompute the original Core::audit digest, including canonical
        // registration result order. DB trust is the same as existing owner
        // registration; no client-supplied substitute public key is accepted.
        $digestInput=['id'=>$event['id'],'org_id'=>$rawOrg,'unit_id'=>$rawBranch,'event_kind'=>'MIGRATION_EVENT','event_details'=>$expected,
            'trace_id'=>$event['trace_id'],'occurred_at'=>$event['occurred_at'],'dedupe_key'=>$dedupe,'result_code'=>'BRANCH_NODE_STAGED','entity_id'=>$rawNode];
        foreach($digestInput as $f=>$v)if(is_string($v)&&binaryField($f))$digestInput[$f]=bin2hex($v);
        ksort($digestInput);
        if(!hash_equals($event['event_digest'],hash('sha256',packJson([$event['created_actor'],$digestInput]),true)))throw new Fault(409,'Staged identity event integrity check failed.');
        return $key;
    }
    /** Owner-only pending central topology. No final runtime or fence marker. */
    public static function prepareCentralTopology(array $config,array $input,string $csrf):array{
        self::fields($input,['org','endpoint','confirm_pending_only']);
        $org=self::id($input['org']);$endpoint=$input['endpoint'];
        if(!is_string($endpoint)||strlen($endpoint)>1024||$input['confirm_pending_only']!==true)throw new Fault(422,'Explicit staged-only central topology confirmation required.');
        require_once __DIR__.'/../sync/BranchCentralTopology.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($org,$endpoint){
            $secret=self::secret($ctx,$dir);
            try{return BranchCentralTopology::prepare($ctx->db,$org,$secret,$endpoint,$ctx->actor);}
            finally{sodium_memzero($secret);}
        });
    }
    public static function export(array $config,array $input,string $csrf):array{
        self::fields($input,['org','branch','node','confirm_fresh_only']);
        $org=self::id($input['org']);$branch=self::id($input['branch']);$node=self::id($input['node']);
        if($input['confirm_fresh_only']!==true)throw new Fault(422,'Confirmation of fresh-only metadata export required.');
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($org,$branch,$node){
            $key=self::stagedKey($ctx,$org,$branch,$node);$secret=self::secret($ctx,$dir);
            try{
                $expires=time()+600;$selection=null;
                try{$wire=BranchFreshSeed::export($ctx->db,$org,$branch,$node,$key,$secret,$expires,$selection);}
                catch(InvalidArgumentException $e){throw new Fault(409,$e->getMessage());}
                $digest=hash('sha256',$wire);$identity=self::publicIdentity($org,$secret);
                $ctx->db->tx(hex2bin($org),function()use($ctx,$org,$branch,$node,$digest,$expires,$identity,$selection){
                    audit($ctx->db,'EXPORT',hex2bin($org),hex2bin($branch),$ctx->actor,[
                        'purpose'=>'MRASIM_BRANCH_FRESH_SEED','branch'=>$branch,'recipient_node'=>$node,'sha256'=>$digest,
                        'root_key_sha256'=>$identity['root_key_sha256'],'expires_at'=>$expires,'write_authority'=>false,'replication_enabled'=>false
                    ],['result_code'=>'BRANCH_FRESH_SEED_EXPORTED','entity_id'=>hex2bin($node)]);
                    if(!is_array($selection))throw new Fault(409,'Seed credential selection unavailable.');
                    audit($ctx->db,'EXPORT',requireId($org),requireId($branch),$ctx->actor,[
                        'v'=>1,'purpose'=>'MRASIM_BRANCH_FRESH_SEED_SELECTION','org'=>$org,'branch'=>$branch,'recipient_node'=>$node,
                        'seed_sha256'=>$digest,'root_key_sha256'=>$identity['root_key_sha256'],
                        'grant_bindings'=>$selection['grant_bindings'],'role_bindings'=>$selection['role_bindings']
                    ],['result_code'=>'BRANCH_FRESH_SEED_SELECTION_V1','entity_id'=>requireId($node),
                        'dedupe_key'=>self::selectionKey($org,$branch,$node,$digest)]);
                });
                return $identity+['branch'=>$branch,'recipient_node'=>$node,'expires_at'=>$expires,'sha256'=>$digest,
                    'filename'=>'mrasim-branch-fresh-'.$branch.'-'.$node.'.seed','wire'=>$wire,'write_authority'=>false,'replication_enabled'=>false];
            }finally{sodium_memzero($secret);}
        });
    }

    private static function selectionKey(string $org,string $branch,string $node,string $seed):string{
        return hash('sha256',packJson(['MRASIM:branch-fresh-seed-selection:v1',$org,$branch,$node,$seed]),true);
    }
    private static function credentialKey(string $org,string $node,string $challenge):string{
        return hash('sha256',packJson(['MRASIM:branch-local-credential-authorized:v1',$org,$node,$challenge]),true);
    }
    private static function credentialDigest(mixed $s):string{
        if(!is_string($s)||!preg_match('/\A[a-f0-9]{64}\z/D',$s))throw new Fault(422,'Invalid credential digest.');
        return $s;
    }
    private static function credentialList(mixed $v,bool $digest=false,bool $allowEmpty=false):array{
        if(!is_array($v)||!array_is_list($v)||(!$allowEmpty&&count($v)<1)||count($v)>128)throw new Fault(422,'Invalid credential selection.');
        foreach($v as $x){if($digest)self::credentialDigest($x);else self::id($x);}
        $sorted=$v;sort($sorted,SORT_STRING);
        if($sorted!==$v||count(array_unique($v))!==count($v))throw new Fault(422,'Noncanonical credential selection.');
        return $v;
    }
    private static function credentialDecode(string $s):array{
        try{$v=json_decode($s,true,10,JSON_THROW_ON_ERROR);}catch(JsonException){throw new Fault(422,'Invalid credential request.');}
        if(!is_array($v)||packJson($v)!==$s)throw new Fault(422,'Noncanonical credential request.');
        return $v;
    }
    private static function credentialB64(mixed $s):string{
        if(!is_string($s)||$s===''||($b=base64_decode($s,true))===false||base64_encode($b)!==$s)throw new Fault(422,'Invalid credential encoding.');
        return $b;
    }
    private static function credentialTime(array $v):void{
        $now=time();
        if(!is_int($v['issued_at'])||!is_int($v['expires_at'])||$v['issued_at']>$now||$v['expires_at']<=$now||$v['expires_at']<=$v['issued_at']||$v['expires_at']-$v['issued_at']>300)
            throw new Fault(409,'Credential challenge expired or outside allowed time.');
    }
    private static function credentialRequest(Context $ctx,string $org,string $wire):array{
        if(strlen($wire)>32768)throw new Fault(422,'Credential challenge too large.');
        $f=self::credentialDecode($wire);self::fields($f,['body','sig']);
        $body=self::credentialB64($f['body']);$sig=self::credentialB64($f['sig']);$v=self::credentialDecode($body);
        self::fields($v,['v','purpose','org','branch','node','seed_sha256','user','role_ids','grant_ids','username','challenge','issued_at','expires_at']);
        if($v['v']!==1||$v['purpose']!=='MRASIM_BRANCH_LOCAL_CREDENTIAL_AUTHORIZATION'||$v['org']!==$org)throw new Fault(403,'Credential scope rejected.');
        foreach(['branch','node','user'] as $k)self::id($v[$k]);self::credentialDigest($v['seed_sha256']);self::credentialDigest($v['challenge']);
        self::credentialList($v['role_ids']);self::credentialList($v['grant_ids']);
        if(!is_string($v['username'])||!preg_match('/\A[a-z0-9][a-z0-9_.-]{2,63}\z/D',$v['username'])||authNormalizedEmail($v['username'])!==$v['username'].'@local.mrasim.invalid')throw new Fault(422,'Local alias required.');
        self::credentialTime($v);
        $key=self::stagedKey($ctx,$org,$v['branch'],$v['node']);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$key))throw new Fault(403,'Registered node credential signature rejected.');
        return ['body'=>$body,'request'=>$v,'node_key'=>$key];
    }
    private static function eventIntegrity(array $r,array $expected,?string $dedupe):void{
        $actual=unpackJson($r['event_details']);ksort($actual);$sorted=$expected;ksort($sorted);
        if($actual!==$sorted||($r['dedupe_key']??null)!==$dedupe||!preg_match('/\Auser:[a-f0-9]{32}\z/D',$r['created_actor']))throw new Fault(409,'Credential provenance event rejected.');
        $di=['id'=>$r['id'],'org_id'=>$r['org_id'],'unit_id'=>$r['unit_id'],'event_kind'=>$r['event_kind'],'event_details'=>$expected,
            'trace_id'=>$r['trace_id'],'occurred_at'=>$r['occurred_at'],'result_code'=>$r['result_code'],'entity_id'=>$r['entity_id']];
        if($dedupe!==null)$di['dedupe_key']=$dedupe;
        foreach($di as $k=>$v)if(is_string($v)&&binaryField($k))$di[$k]=bin2hex($v);
        ksort($di);
        if(!is_string($r['event_digest'])||!hash_equals($r['event_digest'],hash('sha256',packJson([$r['created_actor'],$di]),true)))
            throw new Fault(409,'Credential provenance event integrity rejected.');
    }
    private static function exportedSelection(Context $ctx,array $v,array $pin):array{
        $db=$ctx->db;$org=requireId($v['org']);$branch=requireId($v['branch']);$node=requireId($v['node']);$seed=$v['seed_sha256'];
        $cols='id,org_id,unit_id,event_kind,event_details,trace_id,occurred_at,dedupe_key,result_code,entity_id,event_digest,created_actor';
        $base=$db->all("SELECT $cols FROM audit_events WHERE org_id=? AND unit_id=? AND entity_id=? AND event_kind='EXPORT' AND result_code='BRANCH_FRESH_SEED_EXPORTED' AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.sha256'))=? LIMIT 2",
            [bytes($org),bytes($branch),bytes($node),$seed]);
        if(count($base)!==1)throw new Fault(409,'Exact seed export provenance unavailable.');
        $d=unpackJson($base[0]['event_details']);$expiry=$d['expires_at']??null;
        if(!is_int($expiry)||$expiry<=0)throw new Fault(409,'Seed export expiry evidence missing.');
        $export=['purpose'=>'MRASIM_BRANCH_FRESH_SEED','branch'=>$v['branch'],'recipient_node'=>$v['node'],'sha256'=>$seed,
            'root_key_sha256'=>$pin['root_key_sha256'],'expires_at'=>$expiry,'write_authority'=>false,'replication_enabled'=>false];
        self::eventIntegrity($base[0],$export,null);
        $recorded=(new DateTimeImmutable($base[0]['occurred_at'],new DateTimeZone('UTC')))->getTimestamp();
        if($v['issued_at']<$recorded||$expiry<=$recorded)throw new Fault(409,'Credential challenge predates seed export.');
        $key=self::selectionKey($v['org'],$v['branch'],$v['node'],$seed);
        $r=$db->one("SELECT $cols FROM audit_events WHERE org_id=? AND unit_id=? AND entity_id=? AND event_kind='EXPORT' AND result_code='BRANCH_FRESH_SEED_SELECTION_V1' AND dedupe_key=?",
            [bytes($org),bytes($branch),bytes($node),bytes($key)]);
        if(!$r)throw new Fault(409,'Exact seed staff selection evidence missing; prepare a new verified fresh seed.');
        $details=unpackJson($r['event_details']);
        $grants=self::credentialList($details['grant_bindings']??null,true,true);$roles=self::credentialList($details['role_bindings']??null,true,true);
        $expected=['v'=>1,'purpose'=>'MRASIM_BRANCH_FRESH_SEED_SELECTION','org'=>$v['org'],'branch'=>$v['branch'],'recipient_node'=>$v['node'],
            'seed_sha256'=>$seed,'root_key_sha256'=>$pin['root_key_sha256'],'grant_bindings'=>$grants,'role_bindings'=>$roles];
        self::eventIntegrity($r,$expected,$key);
        return $expected;
    }
    private static function verifyCentralSelection(Context $ctx,array $v,array $proof):void{
        $db=$ctx->db;$org=requireId($v['org']);$branch=requireId($v['branch']);$user=requireId($v['user']);
        $u=$db->get('users',$user);if(!$u||$u['state']!=='ACTIVE')throw new Fault(403,'Active selected central staff user required.');
        $roles=[];
        foreach($v['role_ids'] as $id){
            $role=$db->get('roles',requireId($id));
            if(!$role||$role['org_id']!==$org||$role['state']!=='ACTIVE'||$role['audience']!=='STAFF'||$role['scope_allowed']!=='UNIT_ONLY'||$role['unit_kind_allowed']!=='BRANCH')
                throw new Fault(403,'Current branch-local staff role rejected.');
            $perms=$db->all('SELECT permission_code,state FROM role_permissions WHERE org_id=? AND role_id=?',[bytes($org),bytes($role['id'])]);
            if(!in_array(BranchFreshSeed::credentialRoleBinding($id,$perms),$proof['role_bindings'],true))throw new Fault(409,'Current role permissions differ from verified exported seed.');
            $roles[$id]=false;
        }
        $now=utc();
        foreach($v['grant_ids'] as $id){
            $g=$db->get('role_grants',requireId($id));$role=$g?hex($g['role_id']):null;
            if(!$g||$g['org_id']!==$org||$g['unit_id']!==$branch||$g['user_id']!==$user||$g['state']!=='ACTIVE'||$g['audience']!=='STAFF'||$g['scope_mode']!=='UNIT'||
                $g['supplier_id']!==null||$g['parent_grant_id']!==null||!array_key_exists($role,$roles)||$g['valid_from']>$now||($g['valid_to']!==null&&$g['valid_to']<=$now))
                throw new Fault(403,'Current selected branch staff grant rejected.');
            $binding=BranchFreshSeed::credentialGrantBinding(['id'=>$id,'user_id'=>$v['user'],'role_id'=>$role,'unit_id'=>$v['branch'],
                'valid_from'=>$g['valid_from'],'valid_to'=>$g['valid_to'],'seat_no'=>$g['seat_no']===null?null:(int)$g['seat_no']]);
            if(!in_array($binding,$proof['grant_bindings'],true))throw new Fault(409,'Selected grant absent from exact exported seed.');
            $roles[$role]=true;
        }
        if(in_array(false,$roles,true))throw new Fault(403,'Each selected role requires a matching grant.');
    }
    /** Owner-only, scoped signing of the node's exact local credential request. */
    public static function authorizeCredential(array $config,array $input,string $csrf):array{
        self::fields($input,['org','challenge_wire','confirm_local_credential']);$org=self::id($input['org']);
        if($input['confirm_local_credential']!==true||!is_string($input['challenge_wire'])||strlen($input['challenge_wire'])>32768)
            throw new Fault(422,'Explicit local credential authorization required.');
        $nodeWire=$input['challenge_wire'];
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($org,$nodeWire){
            $verified=self::credentialRequest($ctx,$org,$nodeWire);$v=$verified['request'];$body=$verified['body'];
            return $ctx->db->tx(requireId($org),function()use($ctx,$dir,$v,$body,$nodeWire,$verified){
                self::credentialTime($v);$pin=self::pinnedIdentity($ctx);
                if($pin===null||hash_equals(self::publicKey($pin['root_public_key']),$verified['node_key']))throw new Fault(409,'Independent existing root signer required.');
                $proof=self::exportedSelection($ctx,$v,$pin);self::verifyCentralSelection($ctx,$v,$proof);
                $key=self::credentialKey($v['org'],$v['node'],$v['challenge']);$requestHash=hash('sha256',$nodeWire);
                $prior=$ctx->db->one("SELECT id,org_id,unit_id,event_kind,event_details,trace_id,occurred_at,dedupe_key,result_code,entity_id,event_digest,created_actor FROM audit_events WHERE dedupe_key=?",[bytes($key)]);
                if($prior!==null){
                    $p=unpackJson($prior['event_details']);
                    if($prior['org_id']!==requireId($v['org'])||$prior['unit_id']!==requireId($v['branch'])||$prior['entity_id']!==requireId($v['user'])||
                        $prior['event_kind']!=='DOMAIN_ACTION'||$prior['result_code']!=='BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1'||($p['request_sha256']??null)!==$requestHash)
                        throw new Fault(409,'Conflicting credential challenge replay.');
                }
                $secret=self::secret($ctx,$dir);
                try{
                    self::credentialTime($v);
                    $wire=packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$secret))]);
                    $sha=hash('sha256',$wire);
                    $summary=['v'=>1,'org'=>$v['org'],'branch'=>$v['branch'],'node'=>$v['node'],'seed_sha256'=>$v['seed_sha256'],'user'=>$v['user'],
                        'role_ids'=>$v['role_ids'],'grant_ids'=>$v['grant_ids'],'challenge_sha256'=>hash('sha256',$v['challenge']),
                        'request_sha256'=>$requestHash,'authorization_sha256'=>$sha,'expires_at'=>$v['expires_at'],'login_enabled'=>false];
                    if($prior!==null)self::eventIntegrity($prior,$summary,$key);
                    else audit($ctx->db,'DOMAIN_ACTION',requireId($v['org']),requireId($v['branch']),$ctx->actor,$summary,
                        ['entity_id'=>requireId($v['user']),'result_code'=>'BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1','dedupe_key'=>$key]);
                    self::credentialTime($v);
                    return ['state'=>'CREDENTIAL_AUTHORIZED','login_enabled'=>false,'org'=>$v['org'],'branch'=>$v['branch'],'node'=>$v['node'],'seed_sha256'=>$v['seed_sha256'],
                        'user'=>$v['user'],'role_ids'=>$v['role_ids'],'grant_ids'=>$v['grant_ids'],'username'=>$v['username'],'expires_at'=>$v['expires_at'],
                        'sha256'=>$sha,'filename'=>'mrasim-branch-credential-'.$v['user'].'.mrasimcred','wire'=>$wire];
                }finally{sodium_memzero($secret);}
            });
        });
    }

    /** Root signer stays private to these explicit owner-only operations. */
    public static function issueBranchBinding(array $config,array $input,string $csrf):array{
        self::fields($input,['org','request_wire','confirm_binding']);$org=self::id($input['org']);
        if($input['confirm_binding']!==true||!is_string($input['request_wire'])||strlen($input['request_wire'])>32768)throw new Fault(422,'Explicit binding confirmation required.');
        require_once __DIR__.'/../sync/BranchCentralEnrollment.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($input){
            $secret=self::secret($ctx,$dir);try{return BranchCentralEnrollment::issueBinding($ctx,$secret,$input['request_wire']);}finally{sodium_memzero($secret);}
        });
    }
    public static function activateCentralTopology(array $config,array $input,string $csrf):array{
        self::fields($input,['org','candidate_sha256','binding_proofs','confirm_center_fence']);$org=self::id($input['org']);
        if($input['confirm_center_fence']!==true||!is_string($input['candidate_sha256'])||!is_array($input['binding_proofs'])||count($input['binding_proofs'])>128)
            throw new Fault(422,'Explicit central fence confirmation and all exact proofs required.');
        require_once __DIR__.'/../sync/BranchCentralEnrollment.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($input){
            $secret=self::secret($ctx,$dir);try{return BranchCentralEnrollment::activateCenter($ctx,$secret,$input['candidate_sha256'],$input['binding_proofs']);}finally{sodium_memzero($secret);}
        });
    }
    public static function issueBranchGrant(array $config,array $input,string $csrf):array{
        self::fields($input,['org','node','confirm_grant']);$org=self::id($input['org']);$node=self::id($input['node']);
        if($input['confirm_grant']!==true)throw new Fault(422,'Explicit grant confirmation required.');
        require_once __DIR__.'/../sync/BranchCentralEnrollment.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($node){
            $runtime=BranchRuntimeBootstrap::verifiedFor($ctx->db);
            if(!$runtime)throw new Fault(409,'Verified center runtime required.');
            $secret=self::secret($ctx,$dir);try{return BranchCentralEnrollment::issueGrant($ctx,$secret,$runtime,$node);}finally{sodium_memzero($secret);}
        },true);
    }

    public static function issueBranchLease(array $config,array $input,string $csrf):array{
        self::fields($input,['org','receipt_wire','confirm_lease']);$org=self::id($input['org']);
        if($input['confirm_lease']!==true||!is_string($input['receipt_wire'])||strlen($input['receipt_wire'])>32768)
            throw new Fault(422,'Explicit bounded offline lease confirmation required.');
        require_once __DIR__.'/../sync/BranchOfflineLeaseIssuer.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($input){
            $runtime=BranchRuntimeBootstrap::verifiedFor($ctx->db);
            if(!$runtime)throw new Fault(409,'Verified center runtime required.');
            $secret=self::secret($ctx,$dir);
            try{return BranchOfflineLeaseIssuer::issue($ctx,$secret,$runtime,$input['receipt_wire']);}finally{sodium_memzero($secret);}
        },true);
    }

    public static function renewBranchLease(array $config,array $input,string $csrf):array{
        self::fields($input,['org','receipt_wire','previous_lease_sha256','confirm_renewal']);$org=self::id($input['org']);
        if($input['confirm_renewal']!==true||!is_string($input['receipt_wire'])||strlen($input['receipt_wire'])>32768||
            !is_string($input['previous_lease_sha256'])||!preg_match('/\A[a-f0-9]{64}\z/D',$input['previous_lease_sha256']))
            throw new Fault(422,'Explicit exact predecessor renewal confirmation required.');
        require_once __DIR__.'/../sync/BranchOfflineLeaseIssuer.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($input){
            $runtime=BranchRuntimeBootstrap::verifiedFor($ctx->db);
            if(!$runtime)throw new Fault(409,'Verified center runtime required.');
            $secret=self::secret($ctx,$dir);
            try{return BranchOfflineLeaseIssuer::renew($ctx,$secret,$runtime,$input['receipt_wire'],$input['previous_lease_sha256']);}finally{sodium_memzero($secret);}
        },true);
    }

    /** Explicit owner-authorized invitation; central password/session never leaves center. */
    public static function authorizeExternalAccess(array $config,array $input,string $csrf):array{
        self::fields($input,['org','confirm_external_access','action','node','user','username','audience','previous_sha256']);
        $org=self::id($input['org']);
        if($input['confirm_external_access']!==true)throw new Fault(422,'Explicit external access authorization required.');
        unset($input['org'],$input['confirm_external_access']);
        require_once __DIR__.'/../sync/BranchExternalAccessIssuer.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($input){
            $runtime=BranchRuntimeBootstrap::verifiedFor($ctx->db);
            if(!$runtime)throw new Fault(409,'Verified center runtime required.');
            $secret=self::secret($ctx,$dir);
            try{return BranchExternalAccessIssuer::issue($ctx,$secret,$runtime,$input);}finally{sodium_memzero($secret);}
        },true);
    }

    /** Owner-only safe selection; never serializes signed invitation wires. */
    public static function externalAccessOptions(array $config,string $org,string $csrf):array{
        self::id($org);
        require_once __DIR__.'/../sync/BranchExternalAccessIssuer.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir){
            $runtime=BranchRuntimeBootstrap::verifiedFor($ctx->db);
            if(!$runtime)throw new Fault(409,'Verified center runtime required.');
            return BranchExternalAccessIssuer::options($ctx,$runtime);
        },true);
    }

    /** Explicit exact existing wire download only; never issues a successor. */
    public static function reexportExternalAccess(array $config,array $input,string $csrf):array{
        self::fields($input,['org','confirm_reexport','node','user','sha256']);$org=self::id($input['org']);
        if($input['confirm_reexport']!==true)throw new Fault(422,'Explicit existing invitation re-export confirmation required.');
        unset($input['org'],$input['confirm_reexport']);
        require_once __DIR__.'/../sync/BranchExternalAccessIssuer.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($input){
            $runtime=BranchRuntimeBootstrap::verifiedFor($ctx->db);
            if(!$runtime)throw new Fault(409,'Verified center runtime required.');
            return BranchExternalAccessIssuer::reexport($ctx,$runtime,$input);
        },true);
    }

    /** Exact selected owner recovery; node proof and current authority are
     * independently verified by the scoped signer. No generic signing. */
    public static function recoverExternalAccess(array $config,array $input,string $csrf):array{
        self::fields($input,['org','proof_wire','confirm_recovery','expected_node','expected_user','expected_prior_issue_sha256']);
        $org=self::id($input['org']);
        if($input['confirm_recovery']!==true||!is_string($input['proof_wire'])||strlen($input['proof_wire'])>32768)
            throw new Fault(422,'Explicit exact branch external recovery proof required.');
        $proof=$input['proof_wire'];unset($input['org'],$input['proof_wire'],$input['confirm_recovery']);
        require_once __DIR__.'/../sync/BranchExternalAccessIssuer.php';
        return self::maintenance($config,$org,$csrf,function(Context $ctx,string $dir)use($proof,$input){
            $runtime=BranchRuntimeBootstrap::verifiedFor($ctx->db);
            if(!$runtime)throw new Fault(409,'Verified center runtime required.');
            $secret=self::secret($ctx,$dir);
            try{return BranchExternalAccessIssuer::recover($ctx,$secret,$runtime,$proof,$input);}finally{sodium_memzero($secret);}
        },true);
    }
}

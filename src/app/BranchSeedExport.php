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
    private static function maintenance(array $config,string $expectedOrg,string $csrf,callable $fn):array{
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
            $db=new Database($config);migrationAssertActive($db);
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
                $expires=time()+600;
                try{$wire=BranchFreshSeed::export($ctx->db,$org,$branch,$node,$key,$secret,$expires);}
                catch(InvalidArgumentException $e){throw new Fault(409,$e->getMessage());}
                $digest=hash('sha256',$wire);$identity=self::publicIdentity($org,$secret);
                $ctx->db->tx(hex2bin($org),function()use($ctx,$org,$branch,$node,$digest,$expires,$identity){
                    audit($ctx->db,'EXPORT',hex2bin($org),hex2bin($branch),$ctx->actor,[
                        'purpose'=>'MRASIM_BRANCH_FRESH_SEED','branch'=>$branch,'recipient_node'=>$node,'sha256'=>$digest,
                        'root_key_sha256'=>$identity['root_key_sha256'],'expires_at'=>$expires,'write_authority'=>false,'replication_enabled'=>false
                    ],['result_code'=>'BRANCH_FRESH_SEED_EXPORTED','entity_id'=>hex2bin($node)]);
                });
                return $identity+['branch'=>$branch,'recipient_node'=>$node,'expires_at'=>$expires,'sha256'=>$digest,
                    'filename'=>'mrasim-branch-fresh-'.$branch.'-'.$node.'.seed','wire'=>$wire,'write_authority'=>false,'replication_enabled'=>false];
            }finally{sodium_memzero($secret);}
        });
    }
}

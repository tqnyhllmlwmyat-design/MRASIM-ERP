<?php
declare(strict_types=1);
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchAuthorityState.php';
require_once __DIR__.'/BranchCentralFence.php';
require_once __DIR__.'/BranchRuntimeBarrier.php';
require_once __DIR__.'/BranchIntentSchema.php';

require_once __DIR__."/BranchInitialInstallMarker.php";

/**
 * INTERNAL owner-authorized maintenance-only topology candidate producer.
 * The caller must hold the exclusive application maintenance lock. It stages
 * an encrypted *pending* candidate, never a runtime file or authority marker.
 * No API should publish the private runtime, binding or declaration returned
 * by loadForActivation; only the separate guarded fence activation may release
 * the exact committed proof after stageAndBind succeeds.
 */
final class BranchCentralTopology
{
    private const NAME='central-topology.pending.json';
    private const RESULT='BRANCH_CENTRAL_TOPOLOGY_PREPARED_V1';
    private const AAD='MRASIM:central-topology-candidate:v1:';
    private const MAX=12_000_000;
    private const BUSINESS=['suppliers','catalog_items','bookings','calendar_blocks','documents','document_lines','work_orders','work_order_lines','approvals','financial_accounts','financial_operations','ledger_entries','attachments','notifications','complaints'];
    private static function fail(string $m):never{throw new InvalidArgumentException($m);}
    private static function fields(array $a,array $expected):void{$keys=array_keys($a);sort($keys);sort($expected);if($keys!==$expected)self::fail('Unexpected central candidate fields.');}
    private static function id(mixed $v):string{if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))self::fail('Invalid central topology id.');return $v;}
    private static function decode(string $s):array{try{$v=json_decode($s,true,20,JSON_THROW_ON_ERROR);}catch(JsonException){self::fail('Invalid central candidate JSON.');}if(!is_array($v)||packJson($v)!==$s)self::fail('Noncanonical central candidate.');return $v;}
    private static function b64(mixed $v,int $max):string{if(!is_string($v)||strlen($v)>4*(int)ceil($max/3)||($raw=base64_decode($v,true))===false||$raw===''||strlen($raw)>$max||base64_encode($raw)!==$v)self::fail('Invalid central candidate encoding.');return $raw;}
    private static function storage(array $c):string{
        $s=$c['storage']??null;
        if(!is_string($s)||is_link($s)||!is_dir($s)||!is_string($dir=realpath($s)))self::fail('Private candidate storage unavailable.');
        $norm=static fn(string $v)=>PHP_OS_FAMILY==='Windows'?strtolower(rtrim(str_replace('\\','/',$v),'/')):rtrim($v,'/');
        $public=realpath(__DIR__.'/../public');
        if($norm($dir)!==$norm($s)||($public&&($norm($dir)===$norm($public)||str_starts_with($norm($dir),$norm($public).'/'))))self::fail('Unsafe candidate storage.');
        if(PHP_OS_FAMILY!=='Windows'&&((fileperms($dir)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($dir)!==posix_geteuid())))self::fail('Candidate storage permissions unsafe.');
        return $dir;
    }
    private static function readFile(string $path,int $max,bool $private=false):string{
        $real=realpath($path);$public=realpath(__DIR__.'/../public');
        $norm=static fn(string $v)=>PHP_OS_FAMILY==='Windows'?strtolower(str_replace('\\','/',$v)):str_replace('\\','/',$v);
        if(!$real||is_link($path)||!is_file($path)||!is_readable($path)||$norm($real)!==$norm($path)||($public&&str_starts_with($norm($real),$norm($public).'/'))||filesize($path)>$max||
            ($private&&PHP_OS_FAMILY!=='Windows'&&((fileperms($path)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($path)!==posix_geteuid()))))
            self::fail('Trusted local TLS or candidate file unavailable.');
        $s=file_get_contents($path,false,null,0,$max+1);if(!is_string($s)||$s===''||strlen($s)>$max)self::fail('Trusted local file read rejected.');return $s;
    }
    private static function tls(array $c,string $endpoint):array{
        $dir=self::storage($c);
        // Windows config uses DataRoot/storage and Caddy uses DataRoot/server.crt
        // and server.key; a real direct CA must be provisioned independently.
        // Optional trusted local config paths never come from web input.
        $base=dirname($dir);
        $leafPath=$c['branch_tls_leaf']??$base.'/server.crt';$keyPath=$c['branch_tls_key']??$base.'/server.key';$caPath=$c['branch_tls_ca']??$base.'/server-ca.crt';
        $port=$c['branch_tls_port']??43790;
        if(!is_string($leafPath)||!is_string($keyPath)||!is_string($caPath)||!is_int($port)||$port<1||$port>65535)self::fail('Trusted TLS configuration invalid.');
        $u=parse_url($endpoint);
        if(!is_array($u)||($u['scheme']??null)!=='https'||!is_string($host=$u['host']??null)||!preg_match('/\A[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\z/D',$host)||
            $host==='localhost'||str_contains($host,'..')||str_starts_with($host,'127.')||$host==='0.0.0.0'||($u['port']??443)!==$port||
            ($u['path']??null)!=='/branch-sync.php'||isset($u['user'])||isset($u['pass'])||isset($u['query'])||isset($u['fragment'])||
            $endpoint!=='https://'.$host.':'.$port.'/branch-sync.php')self::fail('Central endpoint must match configured HTTPS listener and non-loopback host.');
        if(filter_var($host,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4)===false&&filter_var($host,FILTER_VALIDATE_DOMAIN,FILTER_FLAG_HOSTNAME)===false)self::fail('Invalid central TLS host.');
        $leaf=self::readFile($leafPath,1048576);$ca=self::readFile($caPath,1048576);$keyPem=self::readFile($keyPath,65536,true);
        try{
            $x=@openssl_x509_read($leaf);$a=@openssl_x509_read($ca);$k=@openssl_pkey_get_private($keyPem);
            if(!$x||!$a||!$k||!openssl_x509_check_private_key($x,$k))self::fail('Central TLS key does not match configured leaf.');
            $cert=openssl_x509_parse($x);$authority=openssl_x509_parse($a);$now=time();
            foreach([$cert,$authority] as $v)if(!is_array($v)||($v['validFrom_time_t']??PHP_INT_MAX)>$now||($v['validTo_time_t']??0)<=$now)self::fail('Central TLS certificate expired or not yet valid.');
            if(!str_contains((string)($authority['extensions']['basicConstraints']??''),'CA:TRUE')||
                !str_contains((string)($cert['extensions']['basicConstraints']??''),'CA:FALSE')||
                openssl_x509_verify($a,openssl_pkey_get_public($a))!==1||
                openssl_x509_verify($x,openssl_pkey_get_public($a))!==1||
                !in_array(openssl_x509_checkpurpose($x,X509_PURPOSE_SSL_SERVER,[$caPath]),[true,1],true))
                self::fail('Central TLS certificate is not a server leaf signed by the configured root CA.');
            $san=(string)($cert['extensions']['subjectAltName']??'');$match=false;
            $ip=filter_var($host,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4);
            foreach(explode(',',$san) as $entry){
                $entry=trim($entry);
                if($ip!==false&&str_starts_with($entry,'IP Address:')&&inet_pton(substr($entry,11))===inet_pton($host))$match=true;
                if($ip===false&&str_starts_with($entry,'DNS:')&&strtolower(substr($entry,4))===$host)$match=true;
            }
            if(!$match)self::fail('Central TLS SAN does not match endpoint host; a proper LAN certificate is required.');
            $fingerprint=openssl_x509_fingerprint($x,'sha256');
            if(!is_string($fingerprint)||!preg_match('/\A[a-f0-9]{64}\z/D',$fingerprint))self::fail('Invalid central TLS leaf fingerprint.');
            return ['endpoint'=>$endpoint,'leaf'=>$leaf,'ca'=>$ca,'certificate_sha256'=>$fingerprint,'ca_sha256'=>hash('sha256',$ca)];
        }finally{sodium_memzero($keyPem);}
    }
    private static function physical(Database $db):array{
        if(!$db->mysql||$db->inManagedTransaction()||$db->pdo->inTransaction())self::fail('Central candidate requires an independent maintenance connection.');
        $r=$db->one('SELECT VERSION() AS version,@@server_uuid AS server_uuid,DATABASE() AS database_name,@@SESSION.foreign_key_checks AS fk,@@SESSION.unique_checks AS uq,@@SESSION.sql_mode AS sql_mode');
        if(!preg_match('/\A8\.4\./',(string)$r['version'])||!preg_match('/\A[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\z/D',(string)$r['server_uuid'])||
            !preg_match('/\A[a-zA-Z0-9_]{1,64}\z/D',(string)$r['database_name'])||(int)$r['fk']!==1||(int)$r['uq']!==1||
            !preg_match('/(?:^|,)STRICT_(?:TRANS_TABLES|ALL_TABLES)(?:,|$)/',(string)$r['sql_mode']))self::fail('Verified physical MySQL 8.4 strict identity required.');
        // Accept only the exact historical 21 business tables or the exact
        // current 21+3 verified technical schema. Never repair or widen here.
        if(!in_array(BranchIntentSchema::status($db),['LEGACY','CURRENT'],true))self::fail('Complete verified physical schema required.');
        return ['server_uuid'=>$r['server_uuid'],'database_name'=>$r['database_name']];
    }
    private static function registrations(Database $db,string $org):array{
        $orgRaw=hex2bin($org);$units=$db->all('SELECT id,org_id,parent_id,unit_kind,state FROM org_units ORDER BY id LIMIT 1025');$active=[];$root=false;
        if(count($units)>1024)self::fail('Topology exceeds supported bound.');
        foreach($units as $u){
            if($u['org_id']!==$orgRaw)self::fail('Foreign organization topology.');
            if($u['id']===$orgRaw){if($u['unit_kind']!=='ORG'||$u['parent_id']!==null||$u['state']!=='ACTIVE')self::fail('Active organization root required.');$root=true;continue;}
            if($u['unit_kind']!=='BRANCH'||$u['parent_id']!==$orgRaw)self::fail('Nested or unsupported branch topology.');
            if($u['state']==='ACTIVE')$active[hex($u['id'])]=true;
        }
        if(!$root||!$active||count($active)>128)self::fail('At least one bounded active direct branch required.');
        $records=$db->all("SELECT id,org_id,unit_id,event_kind,event_details,trace_id,occurred_at,dedupe_key,result_code,entity_id,event_digest,created_actor FROM audit_events WHERE result_code='BRANCH_NODE_STAGED' LIMIT 129");
        if(count($records)!==count($active))self::fail('Exactly one registered node required for every active direct branch.');
        $map=[];$seenNodes=[];$seenKeys=[];
        foreach($records as $r){
            $d=unpackJson($r['event_details']);self::fields($d,['org','branch','node','public_key','state','write_authority','replication_enabled']);
            $b=self::id($d['branch']);$n=self::id($d['node']);$key=self::b64($d['public_key'],SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES);
            $dedupe=hash('sha256','MRASIM:branch-node:v1:'.$org.':'.$n,true);
            $expected=['org'=>$org,'branch'=>$b,'node'=>$n,'public_key'=>base64_encode($key),'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
            $a=$d;$e=$expected;ksort($a);ksort($e);
            if($a!==$e||strlen($key)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||!isset($active[$b])||$b===$n||$n===$org||isset($active[$n])||isset($map[$b])||isset($seenNodes[$n])||isset($seenKeys[hash('sha256',$key)])||
                $r['org_id']!==$orgRaw||$r['unit_id']!==hex2bin($b)||$r['entity_id']!==hex2bin($n)||$r['dedupe_key']!==$dedupe||$r['event_kind']!=='MIGRATION_EVENT'||
                !preg_match('/\Auser:([a-f0-9]{32})\z/D',$r['created_actor'],$actor))self::fail('Staged branch registration rejected.');
            // Independent reconstruction of trusted registration audit integrity.
            $digest=['id'=>$r['id'],'org_id'=>$orgRaw,'unit_id'=>hex2bin($b),'event_kind'=>'MIGRATION_EVENT','event_details'=>$expected,'trace_id'=>$r['trace_id'],'occurred_at'=>$r['occurred_at'],'dedupe_key'=>$dedupe,'result_code'=>'BRANCH_NODE_STAGED','entity_id'=>hex2bin($n)];
            foreach($digest as $f=>$v)if(is_string($v)&&binaryField($f))$digest[$f]=bin2hex($v);ksort($digest);
            if(!hash_equals($r['event_digest'],hash('sha256',packJson([$r['created_actor'],$digest]),true)))self::fail('Staged branch registration integrity failed.');
            $now=utc();
            if(!$db->one("SELECT g.id FROM role_grants g JOIN users u ON u.id=g.user_id AND u.state='ACTIVE' JOIN roles r ON r.org_id=g.org_id AND r.id=g.role_id AND r.audience=g.audience AND r.state='ACTIVE' JOIN role_permissions p ON p.org_id=g.org_id AND p.role_id=g.role_id AND p.permission_code='*' AND p.state='ENABLED' WHERE g.org_id=? AND g.unit_id=? AND g.user_id=? AND g.audience='STAFF' AND g.state='ACTIVE' AND g.valid_from<=? AND (g.valid_to IS NULL OR g.valid_to>?) LIMIT 1",
                [bytes($orgRaw),bytes($orgRaw),bytes(hex2bin($actor[1])),$now,$now]))self::fail('Registered node owner is no longer verifiable.');
            // Reject a key that cannot be converted to a valid cryptographic peer identity.
            try{sodium_crypto_sign_ed25519_pk_to_curve25519($key);}catch(Throwable){self::fail('Invalid registered Ed25519 peer key.');}
            $map[$b]=['node'=>$n,'public'=>$key];$seenNodes[$n]=true;$seenKeys[hash('sha256',$key)]=true;
        }
        if(count($map)!==count($active))self::fail('Incomplete or ambiguous branch topology.');
        ksort($map,SORT_STRING);return $map;
    }
    private static function fresh(Database $db,string $org):void{
        // Pre-activation only: serializable maintenance transaction must still
        // have no intent/receipt/heartbeat history. Never clear prior records.
        BranchIntentSchema::assertFreshEmpty($db);
        foreach(self::BUSINESS as $t)if($db->one("SELECT id FROM `$t` ORDER BY id LIMIT 1")!==null)self::fail('Business rows require migration before independent topology preparation.');
        $initial=BranchInitialInstallMarker::verifiedId($db,requireId($org));$initialFilter=$initial===null?'':' AND id<>?';
        $historyArgs=$initial===null?[]:[bytes($initial)];
        if($db->one("SELECT id FROM audit_events WHERE entity_code IN ('T07','T08','T09','T10','T11','T12','T13','T14','T15','T16','T17','T18','T19','T20','T22') OR event_kind='COMMAND_INTAKE' OR (event_kind='MIGRATION_EVENT' AND COALESCE(result_code,'')<>'BRANCH_NODE_STAGED'".$initialFilter.") OR (event_kind='COMMAND_RESULT' AND (COALESCE(result_code,'')<>'SUCCESS' OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.action')),'') NOT IN ('org.update','settings.setup','branch.save','branch.move','role.save','grant.save','grant.revoke','user.state','settings.branchNode'))) LIMIT 1",$historyArgs)!==null)
            self::fail('Business, authority or other migration history requires verified migration.');
        if(BranchRuntimeIdentity::exists($db->config)||BranchRuntimeBarrier::durableMarker($db)||BranchCentralFence::markerPresent($db))self::fail('Runtime already staged or active; dedicated recovery required.');
    }
    private static function signed(array $v,string $root,?string $node=null):string{
        $body=packJson($v);$f=['body'=>base64_encode($body)];
        if($node===null)$f['sig']=base64_encode(sodium_crypto_sign_detached($body,$root));
        else{$f['issuer_sig']=base64_encode(sodium_crypto_sign_detached($body,$root));$f['node_sig']=base64_encode(sodium_crypto_sign_detached($body,$node));}
        return packJson($f);
    }
    private static function issue(string $org,string $root,array $map,array $tls,array $physical):array{
        $rootPublic=sodium_crypto_sign_publickey_from_secretkey($root);$central=hex(newId());$pair=sodium_crypto_sign_keypair();$secret=sodium_crypto_sign_secretkey($pair);$pub=sodium_crypto_sign_publickey($pair);
        try{
            $branches=[];foreach($map as $branch=>$r){if(hash_equals($rootPublic,$r['public'])||hash_equals($pub,$r['public'])||$r['node']===$central||$branch===$central)self::fail('Central and branch identities must be distinct.');$branches[]=['branch'=>$branch,'node'=>$r['node'],'epoch'=>1];}
            $manifest=self::signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$org,'revision'=>1,'central_node'=>$central,'branches'=>$branches],$root);
            $hash=hash('sha256',$manifest);$peers=[];
            foreach($map as $b=>$r){
                $profile=self::signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$org,'manifest_sha256'=>$hash,'revision'=>1,'sender'=>$r['node'],'recipient'=>$central,'partition'=>$b,'epoch'=>1,
                    'sender_public_key'=>base64_encode($r['public']),'recipient_public_key'=>base64_encode($pub),'endpoint'=>$tls['endpoint'],'certificate_sha256'=>$tls['certificate_sha256'],'ca_sha256'=>$tls['ca_sha256']],$root);
                $peers[]=['wire'=>$profile,'ca'=>base64_encode($tls['ca']),'leaf'=>base64_encode($tls['leaf'])];
            }
            $runtime=['v'=>1,'org'=>$org,'node'=>$central,'root_public'=>base64_encode($rootPublic),'node_secret'=>base64_encode($secret),'manifest'=>$manifest,'peers'=>$peers];
            $binding=self::signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$org,'revision'=>1,'node'=>$central,'partition'=>$org,'epoch'=>1,'node_public_key'=>base64_encode($pub),
                'server_uuid'=>$physical['server_uuid'],'database_name'=>$physical['database_name'],'manifest_sha256'=>$hash,'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false],$root,$secret);
            $proof=self::signed(['v'=>1,'purpose'=>'MRASIM_CENTER_FENCE_DECLARATION','org'=>$org,'revision'=>1,'manifest_sha256'=>$hash,'central_node'=>$central,'server_uuid'=>$physical['server_uuid'],'database_name'=>$physical['database_name'],
                'center_binding_sha256'=>hash('sha256',$binding),'fence_id'=>hex(newId()),'declaration'=>'CENTRAL_PARTITION_ONLY'],$root,$secret);
            return ['v'=>1,'runtime'=>$runtime,'binding_wire'=>$binding,'proof_wire'=>$proof];
        }finally{sodium_memzero($secret);sodium_memzero($pair);}
    }
    private static function dual(string $wire,string $root,string $pub):array{
        if(strlen($wire)>16384)self::fail('Central signed evidence too large.');
        $f=self::decode($wire);self::fields($f,['body','issuer_sig','node_sig']);$body=self::b64($f['body'],16384);
        $s1=self::b64($f['issuer_sig'],SODIUM_CRYPTO_SIGN_BYTES);$s2=self::b64($f['node_sig'],SODIUM_CRYPTO_SIGN_BYTES);
        if(strlen($s1)!==SODIUM_CRYPTO_SIGN_BYTES||strlen($s2)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($s1,$body,$root)||!sodium_crypto_sign_verify_detached($s2,$body,$pub))self::fail('Central candidate dual signature rejected.');
        return self::decode($body);
    }
    private static function verify(array $v,string $org,string $root,array $map,array $tls,array $physical):BranchRuntimeIdentity{
        self::fields($v,['v','runtime','binding_wire','proof_wire']);if($v['v']!==1||!is_array($v['runtime'])||!is_string($v['binding_wire'])||!is_string($v['proof_wire']))self::fail('Invalid central candidate format.');
        $id=BranchRuntimeIdentity::validate($v['runtime']);$pub=$id->nodePublic();$central=$id->node();$m=$id->authority();$hash=hash('sha256',$id->manifestWire());
        if($id->organization()!==$org||$id->partition()!==$org||!hash_equals($id->rootPublic(),$root)||$m->revision()!==1||count($id->peers())!==count($map)||isset($map[$central]))self::fail('Candidate authority scope mismatch.');
        foreach($map as $b=>$r){
            $peer=$id->peers()[$r['node']]??null;
            if(!$peer||$m->writer($b)!==$r['node']||$peer['profile']->partition()!==$b||!hash_equals($peer['profile']->peerKey(),$r['public'])||$peer['profile']->endpoint()!==$tls['endpoint']||
                $peer['profile']->certificatePin()!==$tls['certificate_sha256']||!hash_equals($peer['ca'],$tls['ca'])||!hash_equals($peer['leaf'],$tls['leaf']))self::fail('Candidate peer topology or TLS identity no longer matches.');
        }
        $binding=self::dual($v['binding_wire'],$root,$pub);
        $expected=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$org,'revision'=>1,'node'=>$central,'partition'=>$org,'epoch'=>1,'node_public_key'=>base64_encode($pub),'server_uuid'=>$physical['server_uuid'],'database_name'=>$physical['database_name'],'manifest_sha256'=>$hash,'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
        if($binding!==$expected)self::fail('Candidate physical central binding mismatch.');
        $proof=self::dual($v['proof_wire'],$root,$pub);
        $expectedProof=['v'=>1,'purpose'=>'MRASIM_CENTER_FENCE_DECLARATION','org'=>$org,'revision'=>1,'manifest_sha256'=>$hash,'central_node'=>$central,'server_uuid'=>$physical['server_uuid'],'database_name'=>$physical['database_name'],'center_binding_sha256'=>hash('sha256',$v['binding_wire']),'fence_id'=>self::id($proof['fence_id']??null),'declaration'=>'CENTRAL_PARTITION_ONLY'];
        if($proof!==$expectedProof)self::fail('Candidate private fence declaration mismatch.');
        return $id;
    }
    private static function path(array $config):string{return self::storage($config).'/'.self::NAME;}
    private static function write(array $config,string $org,array $v):void{
        $path=self::path($config);if(file_exists($path)||is_link($path))self::fail('Candidate already exists.');
        $raw=packJson($v);if(strlen($raw)>self::MAX/2)self::fail('Candidate too large.');
        $key=localKey($config,'central-topology-candidate-v1');$nonce=random_bytes(SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES);
        try{$cipher=sodium_crypto_aead_xchacha20poly1305_ietf_encrypt($raw,self::AAD.$org,$nonce,$key);}
        finally{sodium_memzero($raw);sodium_memzero($key);}
        $frame=packJson(['v'=>1,'nonce'=>base64_encode($nonce),'ciphertext'=>base64_encode($cipher)]);
        $old=umask(0077);$f=null;
        try{$f=@fopen($path,'xb');if(!$f)self::fail('Cannot create candidate file exclusively.');
            if(PHP_OS_FAMILY!=='Windows'&&!chmod($path,0600))self::fail('Cannot protect candidate file.');
            if(fwrite($f,$frame)!==strlen($frame)||!fflush($f)||(function_exists('fsync')&&!fsync($f)))self::fail('Incomplete private candidate; manual recovery required.');
        }finally{if(is_resource($f))fclose($f);umask($old);}
    }
    private static function read(array $config,string $org):array{
        $raw=self::readFile(self::path($config),self::MAX,true);$frame=self::decode($raw);self::fields($frame,['v','nonce','ciphertext']);$nonce=self::b64($frame['nonce'],SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES);
        if($frame['v']!==1||strlen($nonce)!==SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES)self::fail('Candidate encryption frame invalid.');
        $key=localKey($config,'central-topology-candidate-v1');$plain=null;
        try{$plain=sodium_crypto_aead_xchacha20poly1305_ietf_decrypt(self::b64($frame['ciphertext'],self::MAX),self::AAD.$org,$nonce,$key);if(!is_string($plain))self::fail('Candidate authentication rejected.');return ['value'=>self::decode($plain),'sha256'=>hash('sha256',$raw)];}
        finally{sodium_memzero($key);if(is_string($plain))sodium_memzero($plain);}
    }
    private static function pinKey(string $org):string{return hash('sha256','MRASIM:central-topology-candidate:v1:'.$org,true);}
    private static function pinRecord(Database $db,string $org):?array{
        $rows=$db->all("SELECT id,org_id,unit_id,entity_id,event_kind,event_details,trace_id,occurred_at,dedupe_key,result_code,event_digest,created_actor FROM audit_events WHERE org_id=? AND (result_code=? OR dedupe_key=?) LIMIT 2",[bytes(hex2bin($org)),self::RESULT,bytes(self::pinKey($org))]);
        if(!$rows)return null;if(count($rows)!==1)self::fail('Multiple candidate pins detected.');
        $r=$rows[0];if($r['org_id']!==hex2bin($org)||$r['unit_id']!==hex2bin($org)||$r['event_kind']!=='DOMAIN_ACTION'||$r['result_code']!==self::RESULT||$r['dedupe_key']!==self::pinKey($org)||!preg_match('/\Auser:[a-f0-9]{32}\z/D',$r['created_actor']))self::fail('Candidate pin metadata invalid.');
        return $r;
    }
    private static function pinDetails(string $org,array $v,BranchRuntimeIdentity $id,array $tls,string $hash):array{
        return ['org'=>$org,'revision'=>1,'central_node'=>$id->node(),'central_key_sha256'=>hash('sha256',$id->nodePublic()),'root_key_sha256'=>hash('sha256',$id->rootPublic()),'manifest_sha256'=>hash('sha256',$id->manifestWire()),'binding_sha256'=>hash('sha256',$v['binding_wire']),'declaration_sha256'=>hash('sha256',$v['proof_wire']),'candidate_sha256'=>$hash,'endpoint'=>$tls['endpoint'],'certificate_sha256'=>$tls['certificate_sha256'],'ca_sha256'=>$tls['ca_sha256'],'state'=>'PREPARED_NOT_ACTIVATED'];
    }
    private static function checkPin(array $r,array $details,string $org):void{
        $actual=unpackJson($r['event_details']);$a=$actual;$e=$details;ksort($a);ksort($e);
        if($a!==$e||$r['entity_id']!==hex2bin($details['central_node']))self::fail('Candidate differs from durable public pin.');
        $digest=['id'=>$r['id'],'org_id'=>hex2bin($org),'unit_id'=>hex2bin($org),'event_kind'=>'DOMAIN_ACTION','event_details'=>$details,'trace_id'=>$r['trace_id'],'occurred_at'=>$r['occurred_at'],'dedupe_key'=>self::pinKey($org),'result_code'=>self::RESULT,'entity_id'=>hex2bin($details['central_node'])];
        foreach($digest as $f=>$val)if(is_string($val)&&binaryField($f))$digest[$f]=bin2hex($val);ksort($digest);
        if(!hash_equals($r['event_digest'],hash('sha256',packJson([$r['created_actor'],$digest]),true)))self::fail('Candidate pin audit integrity rejected.');
    }
    private static function summary(array $v,BranchRuntimeIdentity $id,array $details):array{
        $peers=[];$index=0;foreach($id->peers() as $node=>$p){
            // RuntimeIdentity already validates every entry and preserves the
            // authenticated input order when constructing its peer map.
            $entry=$v['runtime']['peers'][$index++]??null;
            if(!is_array($entry))self::fail('Candidate peer missing.');
            $peers[]=['node'=>$node,'branch'=>$p['profile']->partition()]+$entry;
        }
        // No private binding or declaration, no central secret, no DB path.
        return ['org'=>$id->organization(),'revision'=>1,'central_node'=>$id->node(),'central_public_key'=>base64_encode($id->nodePublic()),'central_key_sha256'=>$details['central_key_sha256'],'root_public_key'=>base64_encode($id->rootPublic()),'root_key_sha256'=>$details['root_key_sha256'],'manifest_wire'=>$id->manifestWire(),'manifest_sha256'=>$details['manifest_sha256'],'candidate_sha256'=>$details['candidate_sha256'],'endpoint'=>$details['endpoint'],'peers'=>$peers,'state'=>'PREPARED_NOT_ACTIVATED','write_authority'=>false,'replication_enabled'=>false];
    }
    public static function prepare(Database $db,string $org,string $rootSecret,string $endpoint,string $actor):array{
        self::id($org);if(strlen($rootSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||!preg_match('/\Auser:[a-f0-9]{32}\z/D',$actor))self::fail('Trusted owner preparation required.');
        $root=sodium_crypto_sign_publickey_from_secretkey($rootSecret);$physical=self::physical($db);$tls=self::tls($db->config,$endpoint);
        $db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        return $db->tx(hex2bin($org),function()use($db,$org,$rootSecret,$root,$tls,$physical,$actor){
            self::fresh($db,$org);$map=self::registrations($db,$org);$pin=self::pinRecord($db,$org);$path=self::path($db->config);
            if($pin&&!file_exists($path))self::fail('Previously pinned candidate file missing; restore exact file.');
            if(!file_exists($path)&&!is_link($path)){
                $value=self::issue($org,$rootSecret,$map,$tls,$physical);self::verify($value,$org,$root,$map,$tls,$physical);self::write($db->config,$org,$value);
            }
            $c=self::read($db->config,$org);$v=$c['value'];$id=self::verify($v,$org,$root,$map,$tls,$physical);$details=self::pinDetails($org,$v,$id,$tls,$c['sha256']);
            if($pin)self::checkPin($pin,$details,$org);
            else audit($db,'DOMAIN_ACTION',hex2bin($org),hex2bin($org),$actor,$details,['result_code'=>self::RESULT,'entity_id'=>hex2bin($id->node()),'dedupe_key'=>self::pinKey($org)]);
            return self::summary($v,$id,$details);
        });
    }
    /** INTERNAL only, before final runtime publication, under the caller's
     * exclusive maintenance lock. Revalidates physical identity, topology,
     * TLS and freshness. A partial activation requires dedicated recovery,
     * never reopening legacy application writes or replacing the candidate. */
    public static function loadForActivation(Database $db,string $org,string $rootPublic):array{
        self::id($org);if(strlen($rootPublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)self::fail('Pinned root public key required.');
        $physical=self::physical($db);$db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        return $db->tx(hex2bin($org),function()use($db,$org,$rootPublic,$physical){
            self::fresh($db,$org);$pin=self::pinRecord($db,$org);if(!$pin)self::fail('Candidate not durably pinned.');
            $d=unpackJson($pin['event_details']);$endpoint=$d['endpoint']??null;if(!is_string($endpoint))self::fail('Candidate endpoint pin missing.');
            $tls=self::tls($db->config,$endpoint);$map=self::registrations($db,$org);$c=self::read($db->config,$org);
            $v=$c['value'];$id=self::verify($v,$org,$rootPublic,$map,$tls,$physical);self::checkPin($pin,self::pinDetails($org,$v,$id,$tls,$c['sha256']),$org);
            return $v+['candidate_sha256'=>$c['sha256']];
        });
    }
}

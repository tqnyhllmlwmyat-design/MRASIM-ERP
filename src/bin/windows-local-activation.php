<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows')exit(2);
require_once __DIR__.'/../sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/../sync/BranchImportedSeedEvidence.php';

function localReject():never{throw new InvalidArgumentException('Local activation rejected.');}
function localFields(array $v,array $expected):void{$k=array_keys($v);sort($k);sort($expected);if($k!==$expected)localReject();}
function localJson(string $wire,int $max):array{
    if(strlen($wire)>$max)localReject();$v=json_decode($wire,true,20,JSON_THROW_ON_ERROR);
    if(!is_array($v)||packJson($v)!==$wire)localReject();return $v;
}
function activationPublicKey(mixed $v,int $length):string{
    if(!is_string($v)||($raw=base64_decode($v,true))===false||strlen($raw)!==$length||base64_encode($raw)!==$v)localReject();
    return $raw;
}
function localDigest(mixed $v):string{if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))localReject();return $v;}
function localFile(string $path,int $max):string{
    if(!is_file($path)||is_link($path)||filesize($path)>$max)localReject();
    $s=file_get_contents($path,false,null,0,$max+1);if(!is_string($s)||strlen($s)>$max)localReject();return $s;
}
function exactFile(string $path,int $max,string $sha):string{
    $wire=localFile($path,$max);if(!hash_equals(localDigest($sha),hash('sha256',$wire)))localReject();return $wire;
}
function exclusiveFile(string $path,string $bytes):void{
    if(file_exists($path)||is_link($path))localReject();
    $f=@fopen($path,'xb');if(!$f)localReject();
    try{if(fwrite($f,$bytes)!==strlen($bytes)||!fflush($f)||(function_exists('fsync')&&!fsync($f)))localReject();}
    finally{fclose($f);}
}
function exactRuntime(BranchRuntimeIdentity $a,BranchRuntimeIdentity $b):void{
    if($a->organization()!==$b->organization()||$a->node()!==$b->node()||$a->partition()!==$b->partition()||
       !hash_equals($a->rootPublic(),$b->rootPublic())||!hash_equals($a->nodeSecret(),$b->nodeSecret())||
       $a->manifestWire()!==$b->manifestWire()||array_keys($a->peers())!==array_keys($b->peers()))localReject();
    foreach($a->peers() as $id=>$p){
        $q=$b->peers()[$id];if($p['wire_sha256']!==$q['wire_sha256']||$p['ca']!==$q['ca']||$p['leaf']!==$q['leaf']||$p['spki']!==$q['spki'])localReject();
    }
}
function localConfig(string $storage,string $secret,string $password):array{
    return ['db_dsn'=>'mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4','db_user'=>'mrasim_app','db_password'=>$password,'storage'=>$storage,'secret'=>$secret];
}
function preparationJournal(string $storage,array $context,?array $files):?array{
    $path=$storage.'/branch-activation-preparation.json';$key=$storage.'/app.key';$runtime=$storage.'/branch-runtime.json';
    if(!file_exists($path)&&!is_link($path)){
        if(file_exists($key)||is_link($key)||file_exists($runtime)||is_link($runtime))localReject();
        return null;
    }
    $p=localJson(localFile($path,8192),8192);
    localFields($p,array_merge(array_keys($context),['topology_sha256','lease_sha256','app_key_sha256']));
    foreach($context as $name=>$value)if($p[$name]!==$value)localReject();
    foreach(['topology_sha256','lease_sha256','app_key_sha256'] as $name)localDigest($p[$name]);
    if($files!==null&&($p['topology_sha256']!==$files['topology_sha256']||$p['lease_sha256']!==$files['lease_sha256']))localReject();
    $secret=localFile($key,64);
    if(!preg_match('/\A[a-f0-9]{64}\z/D',$secret)||!hash_equals($p['app_key_sha256'],hash('sha256',$secret)))localReject();
    return ['journal'=>$p,'secret'=>$secret];
}
function validateTopology(string $wire,array $context,string $rootPublic,string $nodeSecret,string $centerPublic):array{
    $p=localJson($wire,4194304);
    localFields($p,['v','purpose','org','branch','node','central_node','root_public_key','root_key_sha256','central_public_key','central_key_sha256','manifest_wire','manifest_sha256','peer','candidate_sha256','state','write_authority','replication_enabled']);
    if($p['v']!==1||$p['purpose']!=='MRASIM_BRANCH_TOPOLOGY_CANDIDATE'||$p['org']!==$context['org']||$p['branch']!==$context['branch']||$p['node']!==$context['node']||
       $p['root_public_key']!==base64_encode($rootPublic)||$p['root_key_sha256']!==$context['root_key_sha256']||
       $p['central_public_key']!==base64_encode($centerPublic)||$p['central_key_sha256']!==$context['central_key_sha256']||
       $p['state']!=='PREPARED_NOT_ACTIVATED'||$p['write_authority']!==false||$p['replication_enabled']!==false||
       !is_string($p['manifest_wire'])||!hash_equals(localDigest($p['manifest_sha256']),hash('sha256',$p['manifest_wire']))||!is_array($p['peer']))localReject();
    // The central private candidate digest is metadata only, not a branch trust anchor.
    localDigest($p['candidate_sha256']);
    $value=['v'=>1,'org'=>$context['org'],'node'=>$context['node'],'root_public'=>base64_encode($rootPublic),
        'node_secret'=>base64_encode($nodeSecret),'manifest'=>$p['manifest_wire'],'peers'=>[$p['peer']]];
    $runtime=BranchRuntimeIdentity::validate($value);
    $peer=$runtime->peers()[$context['node']]??null;
    if($runtime->partition()!==$context['branch']||$runtime->authority()->writer($context['org'])!==$p['central_node']||
       !$peer||$peer['profile']->recipient()!==$p['central_node']||!hash_equals($peer['profile']->peerKey(),$centerPublic))localReject();
    return ['identity'=>$runtime,'value'=>$value];
}
function certWindow(BranchRuntimeIdentity $runtime,int $leaseExpiry):void{
    $peer=$runtime->peers()[$runtime->node()];$now=time();
    foreach(['ca','leaf'] as $key){$cert=openssl_x509_parse($peer[$key]);
        if(!is_array($cert)||!is_int($cert['validFrom_time_t']??null)||!is_int($cert['validTo_time_t']??null)||
           $cert['validFrom_time_t']>$now||$cert['validTo_time_t']<=$now||$leaseExpiry>$cert['validTo_time_t'])localReject();}
}
function verifiedBoundResult(array $config,BranchRuntimeIdentity $expected,array $summary,array $journal):array{
    // A fresh independent connection must bind the source fence AND sender
    // journal through the real native preflight entry point before success.
    $fresh=new Database($config);
    $guard=BranchRuntimeBootstrap::preflightBranch($fresh);
    exactRuntime($expected,$guard->identity());
    if($guard->mode()!=='BRANCH_ACTIVE'||$guard->leaseExpiry()!==$summary['expires_at']||!($guard->sender() instanceof BranchRuntimeSender)||
       $summary['state']!=='LOCAL_ACTIVE'||$summary['write_authority']!==true||$summary['replication_enabled']!==false||$summary['session_created']!==false||
       $summary['lease_sha256']!==$journal['lease_sha256']||$fresh->one("SELECT id FROM auth_records WHERE credential_kind='SESSION' LIMIT 1"))localReject();
    return $summary+['topology_sha256'=>$journal['topology_sha256'],'quarantine_retained'=>true,'service_started'=>false,'bootstrap_verified'=>true,'sender_bound'=>true];
}

$q=null;$nodeSecret=null;$prepared=null;$lock=null;$code=1;$phase='request';
try{
    if($argc!==2||!in_array($argv[1],['activation-preflight','activation-commit','activation-status','release-verify'],true))localReject();
    $action=$argv[1];$q=json_decode(stream_get_contents(STDIN,65537),true,12,JSON_THROW_ON_ERROR);
    if(!is_array($q))localReject();
    $fields=['rootPublicKey','centralPublicKey','centralFingerprint','org','branch','node','nodePublicKey','seedSha256','dataRoot'];
    if($action==='release-verify')$fields=array_merge($fields,['localIp','certificateRequired']);
    elseif($action!=='activation-status')$fields=array_merge($fields,['topologyPath','topologySha256','leasePath','leaseSha256']);
    localFields($q,$fields);foreach($q as $k=>$v)if($k==='certificateRequired'?!is_bool($v):!is_string($v))localReject();
    $phase='quarantine';$root=realpath($q['dataRoot']);$default=realpath(getenv('LOCALAPPDATA').'/MRASIM');
    if(!$root||!$default||strcasecmp($root,$default)!==0||localFile($root.'/branch-seed.pending',32)!=='STAGED'||
       localFile($root.'/recovery.pending',64)!=='BRANCH_SEED_STAGED'||($action!=='release-verify'&&file_exists($root.'/installation.json'))||file_exists($root.'/connected-workstation.json')||
       file_exists($root.'/installation.json.pending'))localReject();
    $storage=realpath($root.'/storage');
    if(!$storage||is_link($root.'/storage')||file_exists($storage.'/.migration-quarantine')||is_link($storage.'/.migration-quarantine'))localReject();
    $lockPath=$storage.'/.maintenance.lock';if(is_link($lockPath))localReject();
    $lock=fopen($lockPath,'c+b');if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))localReject();
    $phase='keys';$rootPublic=activationPublicKey($q['rootPublicKey'],32);$centerPublic=activationPublicKey($q['centralPublicKey'],32);$nodePublic=activationPublicKey($q['nodePublicKey'],32);
    if(!hash_equals(hash('sha256',$centerPublic),localDigest($q['centralFingerprint'])))localReject();
    $private=json_decode(localFile(getenv('LOCALAPPDATA').'/MRASIM-BranchIdentity/branch-node.json',4096),true,8,JSON_THROW_ON_ERROR);
    localFields($private,['org','branch','node','public_key','secret','state','write_authority']);
    if($private['state']!=='STAGED'||$private['write_authority']!==false||$private['org']!==$q['org']||$private['branch']!==$q['branch']||
       $private['node']!==$q['node']||$private['public_key']!==$q['nodePublicKey'])localReject();
    $nodeSecret=activationPublicKey($private['secret'],64);unset($private);
    if(!hash_equals($nodePublic,sodium_crypto_sign_publickey_from_secretkey($nodeSecret)))localReject();
    $password=getenv('MRASIM_DB_PASSWORD');if(!is_string($password)||!preg_match('/\A[a-f0-9]{64}\z/D',$password))localReject();
    $context=['v'=>1,'org'=>$q['org'],'branch'=>$q['branch'],'node'=>$q['node'],'seed_sha256'=>localDigest($q['seedSha256']),
        'root_key_sha256'=>hash('sha256',$rootPublic),'central_key_sha256'=>hash('sha256',$centerPublic)];
    $files=in_array($action,['activation-status','release-verify'],true)?null:['topology_sha256'=>localDigest($q['topologySha256']),'lease_sha256'=>localDigest($q['leaseSha256'])];
    $phase='journal';$prepared=preparationJournal($storage,$context,$files);
    $config=localConfig($storage,$prepared['secret']??'',$password);
    $phase='database';$db=new Database($config);
    $actual=$db->one('SELECT @@datadir AS root,@@server_uuid AS server_uuid,DATABASE() AS database_name');
    if(!$actual||!($dbRoot=realpath($actual['root']))||!($expectedRoot=realpath($root.'/mysql-data'))||strcasecmp($dbRoot,$expectedRoot)!==0||$actual['database_name']!=='mrasim')localReject();
    migrationAssertNotRetired($db);
    $active=BranchLocalRuntimeActivation::markerPresent($db);
    if($active&&$prepared===null)localReject();
    $phase='seed-marker';$seed=BranchImportedSeedEvidence::verify($db,$context['org'],$context['node'],$rootPublic,$nodePublic,$context['seed_sha256'],!$active);
    if($seed['branch']!==$context['branch'])localReject();
    $phase='receipt';$proof=new BranchLocalActivationProof($db,$context['org'],$rootPublic,$context['node'],$nodePublic,$nodeSecret,$centerPublic,$context['seed_sha256']);
    if($proof->current()===null)localReject();
    if(in_array($action,['activation-status','release-verify'],true)){
        if(!$prepared)$result=['state'=>'NOT_PREPARED'];
        elseif(!$active){
            if(BranchRuntimeIdentity::exists($config)){
                $stored=BranchRuntimeIdentity::load($config);if(!$stored||$stored->organization()!==$context['org']||$stored->node()!==$context['node']||
                   $stored->partition()!==$context['branch']||!hash_equals($stored->rootPublic(),$rootPublic)||!hash_equals($stored->nodeSecret(),$nodeSecret)||
                   !hash_equals($stored->peers()[$context['node']]['profile']->peerKey(),$centerPublic))localReject();
            }
            $result=['state'=>'PREPARATION_PENDING'];
        }else{
            $stored=BranchRuntimeIdentity::load($config);if(!$stored)localReject();
            if($stored->organization()!==$context['org']||$stored->node()!==$context['node']||$stored->partition()!==$context['branch']||
               !hash_equals($stored->rootPublic(),$rootPublic)||!hash_equals($stored->nodeSecret(),$nodeSecret)||
               !hash_equals($stored->peers()[$context['node']]['profile']->peerKey(),$centerPublic))localReject();
            $summary=(new BranchLocalRuntimeActivation($db,$stored,$context['seed_sha256']))->loadAndBind();
            $phase='sender-preflight';$result=verifiedBoundResult($config,$stored,$summary,$prepared['journal']);
        }
    }else{
        $phase='topology';$topology=validateTopology(exactFile($q['topologyPath'],4194304,$files['topology_sha256']),$context,$rootPublic,$nodeSecret,$centerPublic);
        $phase='lease';$leaseWire=exactFile($q['leasePath'],32768,$files['lease_sha256']);
        $identity=$topology['identity'];
        if($prepared!==null&&BranchRuntimeIdentity::exists($config)){
            $priorRuntime=BranchRuntimeIdentity::load($config);if(!$priorRuntime)localReject();
            exactRuntime($identity,$priorRuntime);
        }
        $engine=new BranchLocalRuntimeActivation($db,$identity,$context['seed_sha256']);
        if(!$active){
            // Pure shared cryptographic and exact principal verification. No app key
            // or runtime file is created until explicit native activation commit.
            $review=$engine->inspectLease($leaseWire);$phase='certificate';certWindow($identity,$review['expires_at']);
        }elseif($action==='activation-preflight')localReject(); // verify via status/replay instead
        if($action==='activation-preflight'){
            $peer=$identity->peers()[$context['node']]['profile'];
            $review['state']='LEASE_VERIFIED_FOR_ACTIVATION';
            $result=$review+['topology_sha256'=>$files['topology_sha256'],'seed_sha256'=>$context['seed_sha256'],
                'server_uuid'=>$actual['server_uuid'],'database_name'=>$actual['database_name'],'endpoint'=>$peer->endpoint(),'certificate_sha256'=>$peer->certificatePin()];
        }else{
            if(!$prepared){
                if($active)localReject();
                $phase='key-preparation';$secret=bin2hex(random_bytes(32));
                // Record exact input hashes and key hash before key creation. If
                // interrupted between files, preserve evidence and fail closed.
                $j=$context+$files+['app_key_sha256'=>hash('sha256',$secret)];
                exclusiveFile($storage.'/branch-activation-preparation.json',packJson($j));
                exclusiveFile($storage.'/app.key',$secret);
                $prepared=preparationJournal($storage,$context,$files);
                if($prepared===null)localReject();
                sodium_memzero($secret);
            }
            $phase='runtime-identity';$config=localConfig($storage,$prepared['secret'],$password);
            if(BranchRuntimeIdentity::exists($config)){
                $stored=BranchRuntimeIdentity::load($config);if(!$stored)localReject();
                exactRuntime($identity,$stored);
            }else{
                if($active)localReject();
                $stored=BranchRuntimeIdentity::stage($config,$topology['value']);
                exactRuntime($identity,$stored);
            }
            $phase='activation-commit';$commitDb=new Database($config);
            $summary=(new BranchLocalRuntimeActivation($commitDb,$stored,$context['seed_sha256']))->activate($leaseWire);
            certWindow($stored,$summary['expires_at']);
            $phase='sender-preflight';$result=verifiedBoundResult($config,$stored,$summary,$prepared['journal']);
        }
    }
    if($action==='release-verify'){
        $phase='release-review';
        if(($result['state']??null)!=='LOCAL_ACTIVE'||!preg_match('/\A(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)/',$q['localIp'])||!filter_var($q['localIp'],FILTER_VALIDATE_IP,FILTER_FLAG_IPV4))localReject();
        $org=$db->get('org_units',requireId($context['org']));$branch=$db->get('org_units',requireId($context['branch']));
        if(!$org||!$branch||$org['state']!=='ACTIVE'||$branch['state']!=='ACTIVE'||$branch['org_id']!==$org['id']||$branch['parent_id']!==$org['id'])localReject();
        $result['org_name']=$org['display_name'];$result['branch_name']=$branch['display_name'];$result['local_ip']=$q['localIp'];
        if($q['certificateRequired']){
            $leaf=openssl_x509_read(localFile($root.'/server.crt',32768));$ca=openssl_x509_read(localFile($root.'/server-ca.crt',32768));
            if(!$leaf||!$ca||openssl_x509_verify($ca,$ca)!==1||openssl_x509_verify($leaf,$ca)!==1)localReject();
            $parsed=openssl_x509_parse($leaf);$now=time();
            if(!is_array($parsed)||($parsed['validFrom_time_t']??PHP_INT_MAX)>$now||($parsed['validTo_time_t']??0)<=$now||
               !in_array('IP Address:'.$q['localIp'],array_map('trim',explode(',',(string)($parsed['extensions']['subjectAltName']??''))),true))localReject();
            $pin=openssl_x509_fingerprint($leaf,'sha256',true);if(!is_string($pin)||strlen($pin)!==32)localReject();
            $result['pin']=base64_encode($pin);
        }
    }
    // Never clear isolation or publish ordinary installation from this helper.
    if(localFile($root.'/branch-seed.pending',32)!=='STAGED'||localFile($root.'/recovery.pending',64)!=='BRANCH_SEED_STAGED'||
       ($action!=='release-verify'&&file_exists($root.'/installation.json'))||file_exists($root.'/connected-workstation.json'))localReject();
    echo packJson($result).PHP_EOL;$code=0;
}catch(Throwable $e){
    // Fixed phase and code location only: no exception message, SQL, key, path or signed body.
    $trace=$e->getTrace();$site=$e->getFile();$line=$e->getLine();
    if($e instanceof InvalidArgumentException&&$trace&&($trace[0]['function']??null)==='localReject'){$site=$trace[0]['file']??$site;$line=$trace[0]['line']??$line;}
    fwrite(STDERR,'ACTIVATION_REJECTED '.$phase.' '.basename($site).':'.$line.' '.get_class($e).PHP_EOL);
}
finally{
    if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}
    if(is_string($nodeSecret))sodium_memzero($nodeSecret);
    if(isset($prepared['secret'])&&is_string($prepared['secret']))sodium_memzero($prepared['secret']);
    unset($config,$topology,$password,$q,$private);
}
exit($code);

<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows')exit(2);
require_once __DIR__.'/../sync/BranchFreshSeed.php';
$secret=null;$private=null;
try{
    if($argc!==2||!in_array($argv[1],['preflight','import'],true))throw new RuntimeException();
    $request=json_decode(stream_get_contents(STDIN,16385),true,8,JSON_THROW_ON_ERROR);
    if(!is_array($request))throw new RuntimeException();
    $expected=['seedPath','rootPublicKey','rootFingerprint','seedSha256','org','branch','node','publicKey'];
    if($argv[1]==='import')$expected[]='dataRoot';
    $actual=array_keys($request);sort($actual);sort($expected);
    if($actual!==$expected)throw new RuntimeException();
    foreach($request as $value)if(!is_string($value))throw new RuntimeException();
    $rootPublic=base64_decode($request['rootPublicKey'],true);
    if(!is_string($rootPublic)||strlen($rootPublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||base64_encode($rootPublic)!==$request['rootPublicKey']||
       !hash_equals(hash('sha256',$rootPublic),$request['rootFingerprint']))throw new RuntimeException();
    $identity=getenv('LOCALAPPDATA').'/MRASIM-BranchIdentity/branch-node.json';
    if(!is_file($identity)||is_link($identity)||filesize($identity)>4096)throw new RuntimeException();
    $private=json_decode(file_get_contents($identity),true,8,JSON_THROW_ON_ERROR);
    $fields=array_keys($private);sort($fields);
    if($fields!==['branch','node','org','public_key','secret','state','write_authority']||
       $private['state']!=='STAGED'||$private['write_authority']!==false||
       $private['org']!==$request['org']||$private['branch']!==$request['branch']||$private['node']!==$request['node']||
       $private['public_key']!==$request['publicKey'])throw new RuntimeException();
    $secret=base64_decode($private['secret'],true);
    if(!is_string($secret)||strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||base64_encode($secret)!==$private['secret']||
       base64_encode(sodium_crypto_sign_publickey_from_secretkey($secret))!==$private['public_key'])throw new RuntimeException();
    unset($private);
    $file=$request['seedPath'];
    if(!is_file($file)||is_link($file)||filesize($file)>524288)throw new RuntimeException();
    $wire=file_get_contents($file,false,null,0,524289);
    if(!is_string($wire)||strlen($wire)>524288)throw new RuntimeException();
    $args=[$wire,$request['seedSha256'],$request['org'],$request['branch'],$request['node'],$secret,$rootPublic];
    // This is the identical pure verifier reused by the transactional import.
    $summary=BranchFreshSeed::preflight(...$args);
    if($argv[1]==='import'){
        $root=realpath($request['dataRoot']);
        $default=realpath(getenv('LOCALAPPDATA').'/MRASIM');
        if(!$root||!$default||strcasecmp($root,$default)!==0||
           !is_file($root.'/branch-seed.pending')||!is_file($root.'/recovery.pending')||
           file_exists($root.'/installation.json')||file_exists($root.'/connected-workstation.json'))throw new RuntimeException();
        $password=getenv('MRASIM_DB_PASSWORD');
        if(!is_string($password)||!preg_match('/\A[a-f0-9]{64}\z/D',$password))throw new RuntimeException();
        $db=new Database(['db_dsn'=>'mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4','db_user'=>'mrasim_app','db_password'=>$password]);
        $server=$db->one('SELECT @@datadir AS root,DATABASE() AS db');
        $dbRoot=realpath($server['root']);$expectedRoot=realpath($root.'/mysql-data');
        if(!$dbRoot||!$expectedRoot||strcasecmp($dbRoot,$expectedRoot)!==0||$server['db']!=='mrasim')throw new RuntimeException();
        if($db->one('SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema=DATABASE() LIMIT 1')!==null)throw new RuntimeException();
        $db->install(); // exact schema only, never initializeMrasim or provision an owner
        BranchIntentSchema::ensure($db); // setup-only scoped DDL before staged seed commit
        BranchFreshSeed::import($db,...$args);
        $summary+=['state'=>'IMPORTED','write_authority'=>false,'replication_enabled'=>false];
    }
    echo packJson($summary).PHP_EOL;
}catch(Throwable $e){
    fwrite(STDERR,"Branch seed validation or staging rejected.".PHP_EOL);
    exit(1);
}finally{
    if(is_string($secret))sodium_memzero($secret);
    unset($private,$args,$wire,$password);
}

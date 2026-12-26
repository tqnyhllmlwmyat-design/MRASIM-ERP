<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Core.php';
function canonical(string $wire):array{$v=json_decode($wire,true,16,JSON_THROW_ON_ERROR);if(!is_array($v)||packJson($v)!==$wire)throw new RuntimeException();return $v;}
function signed(string $wire,string $pub,string $sig='sig'):array{
 $f=canonical($wire);$body=base64_decode($f['body'],true);$signature=base64_decode($f[$sig],true);
 if(!sodium_crypto_sign_verify_detached($signature,$body,$pub))throw new RuntimeException();
 return canonical($body);
}
try{
 $kind=$argv[1];$wire=file_get_contents($argv[2]);$identity=json_decode(file_get_contents($argv[3]),true,12,JSON_THROW_ON_ERROR);
 $status=json_decode(file_get_contents($argv[4]),true,12,JSON_THROW_ON_ERROR);
 if(hash('sha256',$wire)!==$argv[5])throw new RuntimeException();
 $nodePublic=base64_decode($identity['public_key'],true);
 if($kind==='physical'){
  $p=signed($wire,$nodePublic);
  $fields=['v','purpose','org','branch','node','node_public_key','root_key_sha256','seed_sha256','server_uuid','database_name','issued_at','expires_at','request_id'];
  if(array_keys($p)!==$fields||$p['v']!==1||$p['purpose']!=='MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST'||
     $p['org']!==$status['org']||$p['branch']!==$status['branch']||$p['node']!==$status['node']||$p['node_public_key']!==$status['node_public_key']||
     $p['root_key_sha256']!==$status['root_key_sha256']||$p['seed_sha256']!==$status['seed_sha256']||$p['server_uuid']!==$status['physical']['server_uuid']||
     $p['database_name']!==$status['physical']['database_name']||$p['expires_at']<=$p['issued_at']||$p['expires_at']-$p['issued_at']>900||
     !preg_match('/\A[a-f0-9]{32}\z/D',$p['request_id']))throw new RuntimeException();
 }elseif($kind==='binding'){
  $p=canonical($wire);
  if(array_keys($p)!==['bindingWire','summary','summarySha256']||hash('sha256',packJson($p['summary']))!==$p['summarySha256'])throw new RuntimeException();
  $b=signed($p['bindingWire'],$nodePublic,'node_sig');
  if(signed($p['bindingWire'],base64_decode($argv[6],true),'issuer_sig')!==$b||$b['org']!==$status['org']||$b['partition']!==$status['branch']||
     $b['server_uuid']!==$status['physical']['server_uuid']||$p['summary']['state']!=='STAGED'||$p['summary']['write_authority']!==false||$p['summary']['replication_enabled']!==false)throw new RuntimeException();
 }elseif($kind==='receipt'){
  $p=signed($wire,$nodePublic);
  if($p['purpose']!=='MRASIM_BRANCH_LOCAL_ACCEPTANCE'||$p['state']!=='ACTIVATION_RECORDED'||$p['org']!==$identity['org']||$p['partition']!==$identity['branch']||
     $p['node']!==$identity['node']||$p['seed_sha256']!==$status['seed_sha256']||$p['server_uuid']!==$status['physical']['server_uuid']||
     $p['login_enabled']!==false||$p['write_authority']!==false||$p['replication_enabled']!==false||isset($p['username'])||isset($p['challenge'])||isset($p['password']))throw new RuntimeException();
 }else throw new RuntimeException();
 echo "PASS verified exact canonical public $kind wire and SHA256\n";
}catch(Throwable $e){fwrite(STDERR,'Public proof verification failed'.PHP_EOL);exit(1);}

<?php
declare(strict_types=1);
// SYNTHETIC EXTERNAL OWNER PREPARATION ONLY. Never connects to a database,
// reads local branch private files or mutates the installed branch. Verifies
// public visible/exchanged artifacts before the existing signing fixtures run.
require_once __DIR__.'/../../src/app/BranchNodeRegistration.php';
function fixtureRead(string $file,int $max=131072):string{
 if(!is_file($file)||is_link($file)||filesize($file)>$max)throw new RuntimeException();$r=file_get_contents($file);if(!is_string($r)||$r==='')throw new RuntimeException();return $r;
}
function fixtureJson(string $wire,bool $canonical=false):array{$v=json_decode($wire,true,20,JSON_THROW_ON_ERROR);if(!is_array($v)||($canonical&&packJson($v)!==$wire))throw new RuntimeException();return $v;}
function fixtureKey(mixed $v,int $bytes):string{if(!is_string($v)||($b=base64_decode($v,true))===false||strlen($b)!==$bytes||base64_encode($b)!==$v)throw new RuntimeException();return $b;}
function fixtureFields(array $v,array $expected):void{$k=array_keys($v);sort($k);sort($expected);if($k!==$expected)throw new RuntimeException();}
function fixtureIdentity(string $file):array{
 $n=fixtureJson(fixtureRead($file,4096));fixtureFields($n,['org','branch','node','public_key','proof']);
 $wire=BranchNodeRegistration::challenge($n['org'],$n['branch'],$n['node'],$n['public_key']);
 if(!sodium_crypto_sign_verify_detached(fixtureKey($n['proof'],64),$wire,fixtureKey($n['public_key'],32)))throw new RuntimeException();return $n;
}
function fixtureSigned(string $wire,string $pub,string $field='sig'):array{
 $frame=fixtureJson($wire,true);$body=base64_decode($frame['body']??'',true);if(!is_string($body)||!sodium_crypto_sign_verify_detached(fixtureKey($frame[$field]??null,64),$body,$pub))throw new RuntimeException();return fixtureJson($body,true);
}
function fixtureTime(array $v,int $limit):void{if(!is_int($v['issued_at']??null)||!is_int($v['expires_at']??null)||$v['issued_at']>time()||$v['expires_at']<=time()||$v['expires_at']-$v['issued_at']>$limit)throw new RuntimeException();}
try{
 if(PHP_SAPI!=='cli'||$argc<3)throw new RuntimeException();$action=$argv[1];$n=fixtureIdentity($argv[2]);$pub=fixtureKey($n['public_key'],32);
 if($action==='identity'){
  if($argc!==3)throw new RuntimeException();echo 'PUBLIC_IDENTITY_VERIFIED'.PHP_EOL;
 }elseif($action==='physical'){
  if($argc!==7)throw new RuntimeException();$wire=fixtureRead($argv[3]);$p=fixtureSigned($wire,$pub);
  fixtureFields($p,['v','purpose','org','branch','node','node_public_key','root_key_sha256','seed_sha256','server_uuid','database_name','issued_at','expires_at','request_id']);fixtureTime($p,900);
  if($p['v']!==1||$p['purpose']!=='MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST'||$p['org']!==$n['org']||$p['branch']!==$n['branch']||$p['node']!==$n['node']||$p['node_public_key']!==$n['public_key']||$p['root_key_sha256']!==$argv[4]||$p['seed_sha256']!==$argv[5]||hash('sha256',$wire)!==$argv[6]||!preg_match('/\A[a-f0-9-]{36}\z/D',$p['server_uuid'])||$p['database_name']!=='mrasim')throw new RuntimeException();
  echo packJson(['org'=>$p['org'],'branch'=>$p['branch'],'node'=>$p['node'],'node_public_key'=>$p['node_public_key'],'root_key_sha256'=>$p['root_key_sha256'],'seed_sha256'=>$p['seed_sha256'],'physical'=>['server_uuid'=>$p['server_uuid'],'database_name'=>$p['database_name']]]).PHP_EOL;
 }elseif($action==='credential'){
  if($argc!==6)throw new RuntimeException();$wire=fixtureRead($argv[3]);$p=fixtureSigned($wire,$pub);fixtureTime($p,900);
  fixtureFields($p,['v','purpose','org','branch','node','seed_sha256','user','role_ids','grant_ids','username','challenge','issued_at','expires_at']);
  if($p['v']!==1||$p['purpose']!=='MRASIM_BRANCH_LOCAL_CREDENTIAL_AUTHORIZATION'||$p['org']!==$n['org']||$p['branch']!==$n['branch']||$p['node']!==$n['node']||$p['seed_sha256']!==$argv[4]||$p['user']!==$argv[5]||$p['username']!=='localqa'||count($p['role_ids'])!==1||count($p['grant_ids'])!==1)throw new RuntimeException();
  echo 'PUBLIC_CREDENTIAL_REQUEST_VERIFIED'.PHP_EOL;
 }else throw new RuntimeException();
}catch(Throwable $e){fwrite(STDERR,'Synthetic external owner public verification rejected'.PHP_EOL);exit(1);}

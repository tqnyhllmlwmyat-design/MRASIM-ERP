<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Core.php';
function rootWire(array $body,string $key):string{$b=packJson($body);return packJson(['body'=>base64_encode($b),'sig'=>base64_encode(sodium_crypto_sign_detached($b,$key))]);}
try{
 $root=file_get_contents($argv[1]);$prior=file_get_contents($argv[2]);$out=$argv[3];
 $frame=json_decode($prior,true,12,JSON_THROW_ON_ERROR);
 $raw=base64_decode($frame['body'],true);if(!sodium_crypto_sign_verify_detached(base64_decode($frame['sig'],true),$raw,sodium_crypto_sign_publickey_from_secretkey($root)))throw new RuntimeException();
 $lease=json_decode($raw,true,12,JSON_THROW_ON_ERROR);
 $v=array_replace($lease,['purpose'=>'MRASIM_BRANCH_OFFLINE_LEASE_RENEWAL','issued_at'=>time(),'expires_at'=>time()+180,'lease_id'=>hex(newId())]);
 $v['previous_lease_sha256']=hash('sha256',$prior);$v['sequence']=2;
 $save=static function(string $n,string $wire)use($out){file_put_contents($out.DIRECTORY_SEPARATOR.$n,$wire);return hash('sha256',$wire);};
 $wrong=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
 echo packJson(['sha256'=>$save('renewed.mrasimlease',rootWire($v,$root)),
  'wrongSha256'=>$save('wrong-renewal.mrasimlease',rootWire($v,$wrong)),
  'scopeSha256'=>$save('scope-renewal.mrasimlease',rootWire(array_replace($v,['partition'=>$v['org']]),$root))]).PHP_EOL;
 sodium_memzero($root);sodium_memzero($wrong);
}catch(Throwable $e){fwrite(STDERR,'Synthetic renewal fixture failed'.PHP_EOL);exit(1);}

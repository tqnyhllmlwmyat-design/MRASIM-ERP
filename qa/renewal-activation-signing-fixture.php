<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Core.php';
function signLease(array $body,string $secret):string{
 $raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$secret))]);
}
try{
 $root=file_get_contents($argv[1]);$rootPub=sodium_crypto_sign_publickey_from_secretkey($root);
 $binding=json_decode(file_get_contents($argv[2]),true,16,JSON_THROW_ON_ERROR);$manifestWire=$binding['manifestWire'];
 $manifest=json_decode(base64_decode(json_decode($manifestWire,true)['body']),true);
 $receiptWire=file_get_contents($argv[3]);$receipt=json_decode(base64_decode(json_decode($receiptWire,true)['body']),true);
 $node=json_decode(file_get_contents($argv[4]),true);$centerPublic=base64_decode($argv[5],true);$out=$argv[6];
 $key=openssl_pkey_new(['private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA]);
 $csr=openssl_csr_new(['commonName'=>'center.example.invalid'],$key);$crt=openssl_csr_sign($csr,null,$key,2);$pem='';openssl_x509_export($crt,$pem);
 if(!$pem)throw new RuntimeException();
 $profile=['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$receipt['org'],'manifest_sha256'=>hash('sha256',$manifestWire),'revision'=>$receipt['revision'],'sender'=>$receipt['node'],'recipient'=>$manifest['central_node'],
  'partition'=>$receipt['partition'],'epoch'=>$receipt['epoch'],'sender_public_key'=>$node['public_key'],'recipient_public_key'=>base64_encode($centerPublic),'endpoint'=>'https://center.example.invalid:43790/branch-sync.php',
  'certificate_sha256'=>openssl_x509_fingerprint($crt,'sha256'),'ca_sha256'=>hash('sha256',$pem)];
 $profileWire=signLease($profile,$root);
 $topology=['v'=>1,'purpose'=>'MRASIM_BRANCH_TOPOLOGY_CANDIDATE','org'=>$receipt['org'],'branch'=>$receipt['partition'],'node'=>$receipt['node'],'central_node'=>$manifest['central_node'],
  'root_public_key'=>base64_encode($rootPub),'root_key_sha256'=>hash('sha256',$rootPub),'central_public_key'=>base64_encode($centerPublic),'central_key_sha256'=>hash('sha256',$centerPublic),
  'manifest_wire'=>$manifestWire,'manifest_sha256'=>hash('sha256',$manifestWire),'peer'=>['wire'=>$profileWire,'ca'=>base64_encode($pem),'leaf'=>base64_encode($pem)],
  'candidate_sha256'=>hash('sha256','synthetic center private candidate pin'),'state'=>'PREPARED_NOT_ACTIVATED','write_authority'=>false,'replication_enabled'=>false];
 $lease=['v'=>1,'purpose'=>'MRASIM_BRANCH_OFFLINE_LEASE','org'=>$receipt['org'],'partition'=>$receipt['partition'],'node'=>$receipt['node'],'revision'=>$receipt['revision'],'epoch'=>$receipt['epoch'],
  'manifest_sha256'=>hash('sha256',$manifestWire),'receipt_sha256'=>hash('sha256',$receiptWire),'seed_sha256'=>$receipt['seed_sha256'],'grant_sha256'=>$receipt['grant_sha256'],
  'center_fence_sha256'=>$receipt['center_fence_sha256'],'profile_sha256'=>hash('sha256',$profileWire),'server_uuid'=>$receipt['server_uuid'],'database_name'=>$receipt['database_name'],
  'user'=>$receipt['user'],'role_ids'=>$receipt['role_ids'],'grant_ids'=>$receipt['grant_ids'],'issued_at'=>time(),'expires_at'=>time()+240,'lease_id'=>hex(newId())];
 $save=function(string $name,string $wire)use($out){file_put_contents($out.DIRECTORY_SEPARATOR.$name,$wire);return hash('sha256',$wire);};
 $result=['topologySha256'=>$save('branch.mrasimtopology',packJson($topology)),'leaseSha256'=>$save('branch.mrasimlease',signLease($lease,$root))];
 $bad=$topology;$bad['peer']['leaf']=base64_encode('invalid certificate');
 $result['badTopologySha256']=$save('bad.mrasimtopology',packJson($bad));
 $result['expiredLeaseSha256']=$save('expired.mrasimlease',signLease(array_replace($lease,['issued_at'=>time()-120,'expires_at'=>time()-1]),$root));
 $wrong=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
 $result['wrongLeaseSha256']=$save('wrong.mrasimlease',signLease($lease,$wrong));sodium_memzero($wrong);
 $result['otherLeaseSha256']=$save('other.mrasimlease',signLease(array_replace($lease,['lease_id'=>hex(newId())]),$root));
 echo packJson($result).PHP_EOL;sodium_memzero($root);
}catch(Throwable $e){fwrite(STDERR,'Synthetic local lease fixture failed'.PHP_EOL);exit(1);}

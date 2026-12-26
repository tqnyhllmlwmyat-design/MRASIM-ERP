<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchAuthorityManifest.php';
if(!is_file(__DIR__.'/BranchPeerProfile.php'))throw new RuntimeException('RED: signed peer TLS profile not implemented');
require_once __DIR__.'/BranchPeerProfile.php';
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function reject(callable $f,string $label):void{try{$f();}catch(InvalidArgumentException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected reject: $label");}
function testKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signWire(array $v,string $sk):string{$raw=packJson($v);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
$org=hex(newId());$branch=hex(newId());$central=hex(newId());$node=hex(newId());$root=testKey();$source=testKey();$target=testKey();
$rootPk=sodium_crypto_sign_publickey_from_secretkey($root);$spk=sodium_crypto_sign_publickey_from_secretkey($source);$tpk=sodium_crypto_sign_publickey_from_secretkey($target);
$manifestWire=signWire(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$org,'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>$branch,'node'=>$node,'epoch'=>1]]],$root);
$ca='synthetic public CA bytes';
$v=['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$org,'manifest_sha256'=>hash('sha256',$manifestWire),'revision'=>1,'sender'=>$node,'recipient'=>$central,'partition'=>$branch,'epoch'=>1,
 'sender_public_key'=>base64_encode($spk),'recipient_public_key'=>base64_encode($tpk),'endpoint'=>'https://central.example.invalid:43790/branch-sync.php','certificate_sha256'=>str_repeat('a',64),'ca_sha256'=>hash('sha256',$ca)];
$wire=signWire($v,$root);
$p=BranchPeerProfile::verify($wire,$manifestWire,$rootPk,$org,$node,$spk);
check($p->endpoint()===$v['endpoint']&&$p->peerKey()===$tpk&&$p->certificatePin()===$v['certificate_sha256'],'outbound profile exact destination, peer and TLS pin');
$q=BranchPeerProfile::verify($wire,$manifestWire,$rootPk,$org,$central,$tpk);
check($q->peerKey()===$spk&&$q->sender()===$node,'central profile binds incoming sender');
$p->verifyCa($ca);check(true,'exact configured CA bytes accepted');
reject(fn()=>$p->verifyCa('different CA'),'wrong CA rejected');
reject(fn()=>BranchPeerProfile::verify($wire,$manifestWire,$rootPk,$org,$node,$tpk),'wrong local node key refused');
reject(fn()=>BranchPeerProfile::verify($wire,$manifestWire,$rootPk,$org,hex(newId()),$spk),'unregistered local node refused');
reject(fn()=>BranchPeerProfile::verify($wire,$manifestWire,sodium_crypto_sign_publickey_from_secretkey(testKey()),$org,$node,$spk),'untrusted issuer refused');
$t=$v;$t['manifest_sha256']=str_repeat('0',64);reject(fn()=>BranchPeerProfile::verify(signWire($t,$root),$manifestWire,$rootPk,$org,$node,$spk),'wrong topology digest refused');
$t=$v;$t['epoch']=2;reject(fn()=>BranchPeerProfile::verify(signWire($t,$root),$manifestWire,$rootPk,$org,$node,$spk),'wrong authority epoch refused');
$t=$v;$t['endpoint']='http://central.example.invalid/branch-sync.php';reject(fn()=>BranchPeerProfile::verify(signWire($t,$root),$manifestWire,$rootPk,$org,$node,$spk),'plaintext endpoint refused');
$t=$v;$t['endpoint']='https://user:password@central.example.invalid/branch-sync.php';reject(fn()=>BranchPeerProfile::verify(signWire($t,$root),$manifestWire,$rootPk,$org,$node,$spk),'endpoint credentials refused');
$t=$v;$t['endpoint']='https://central.example.invalid/other.php';reject(fn()=>BranchPeerProfile::verify(signWire($t,$root),$manifestWire,$rootPk,$org,$node,$spk),'unexpected endpoint refused');
$t=$v;$t['certificate_sha256']='not-a-sha';reject(fn()=>BranchPeerProfile::verify(signWire($t,$root),$manifestWire,$rootPk,$org,$node,$spk),'invalid certificate pin refused');
$priv=openssl_pkey_new(['private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA]);
$csr=openssl_csr_new(['commonName'=>'central.example.invalid'],$priv,['digest_alg'=>'sha256']);
$certificate=openssl_csr_sign($csr,null,$priv,1,['digest_alg'=>'sha256']);
$pem='';openssl_x509_export($certificate,$pem);
$profile=$v;$profile['certificate_sha256']=openssl_x509_fingerprint($pem,'sha256');$profile['ca_sha256']=hash('sha256',$pem);
$native=BranchPeerProfile::verify(signWire($profile,$root),$manifestWire,$rootPk,$org,$node,$spk);
$native->verifyCa($pem);
check(str_starts_with($native->attachmentSpkiPin($pem),'sha256//')&&$native->attachmentEndpoint()==='https://central.example.invalid:43790/branch-attachment','verified leaf derives attachment SPKI and fixed endpoint');
reject(fn()=>$p->attachmentSpkiPin($pem),'unmatched leaf cannot supply attachment pin');
echo "Signed peer profile contract passed; no activation.\n";

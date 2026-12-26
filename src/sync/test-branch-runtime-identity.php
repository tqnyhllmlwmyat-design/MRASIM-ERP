<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
if(!is_file(__DIR__.'/BranchRuntimeIdentity.php'))throw new RuntimeException('RED: private runtime identity not implemented');
require_once __DIR__.'/BranchRuntimeIdentity.php';
function ok(bool $v,string $s):void{if(!$v)throw new RuntimeException($s);echo "PASS $s\n";}
function bad(callable $f,string $s):void{try{$f();}catch(Throwable $e){echo "PASS $s\n";return;}throw new RuntimeException('Expected refusal: '.$s);}
function sk():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function pk(string $s):string{return sodium_crypto_sign_publickey_from_secretkey($s);}
function sign(array $v,string $s):string{$b=packJson($v);return packJson(['body'=>base64_encode($b),'sig'=>base64_encode(sodium_crypto_sign_detached($b,$s))]);}
$dir=sys_get_temp_dir().'/mrasim-runtime-'.bin2hex(random_bytes(8));mkdir($dir,0700);$cfg=['storage'=>$dir,'secret'=>bin2hex(random_bytes(32))];
$o=hex(newId());$c=hex(newId());$b=hex(newId());$n=hex(newId());$b2=hex(newId());$n2=hex(newId());$root=sk();$center=sk();$node=sk();$node2=sk();
$m=sign(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$o,'revision'=>1,'central_node'=>$c,'branches'=>[['branch'=>$b,'node'=>$n,'epoch'=>1],['branch'=>$b2,'node'=>$n2,'epoch'=>1]]],$root);
$k=openssl_pkey_new(['private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA]);$csr=openssl_csr_new(['commonName'=>'center.example.invalid'],$k);$cert=openssl_csr_sign($csr,null,$k,1);$pem='';openssl_x509_export($cert,$pem);
$peer=function($branch,$sender,$secret)use($o,$c,$root,$center,$m,$pem,$cert){return ['wire'=>sign(['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$o,'manifest_sha256'=>hash('sha256',$m),'revision'=>1,'sender'=>$sender,'recipient'=>$c,'partition'=>$branch,'epoch'=>1,'sender_public_key'=>base64_encode(pk($secret)),'recipient_public_key'=>base64_encode(pk($center)),'endpoint'=>'https://center.example.invalid:43790/branch-sync.php','certificate_sha256'=>openssl_x509_fingerprint($cert,'sha256'),'ca_sha256'=>hash('sha256',$pem)],$root),'ca'=>base64_encode($pem),'leaf'=>base64_encode($pem)];};
$p1=$peer($b,$n,$node);$p2=$peer($b2,$n2,$node2);
$v=['v'=>1,'org'=>$o,'node'=>$c,'root_public'=>base64_encode(pk($root)),'node_secret'=>base64_encode($center),'manifest'=>$m,'peers'=>[$p1,$p2]];
try{
  ok(BranchRuntimeIdentity::load($cfg)===null,'no private runtime file leaves standalone mode');
  $bad=$v;$bad['peers']=[$p1];bad(fn()=>BranchRuntimeIdentity::validate($bad),'center must have every signed branch profile');
  $bad=$v;$bad['peers']=[$p1,$p1];bad(fn()=>BranchRuntimeIdentity::validate($bad),'duplicate sender rejected');
  $bad=$v;$bad['node_secret']=base64_encode($node);bad(fn()=>BranchRuntimeIdentity::validate($bad),'wrong local key and node rejected');
  $bad=$v;$bad['root_public']=base64_encode(pk(sk()));bad(fn()=>BranchRuntimeIdentity::validate($bad),'wrong root key rejected');
  $bad=$v;$bad['peers'][0]['ca']=base64_encode('wrong');bad(fn()=>BranchRuntimeIdentity::validate($bad),'incorrect signed CA rejected');
  $bad=$v;$bad['peers'][0]['leaf']=base64_encode('wrong');bad(fn()=>BranchRuntimeIdentity::validate($bad),'incorrect signed leaf rejected');
  $local=$v;$local['node']=$n;$local['node_secret']=base64_encode($node);$local['peers']=[$p1];
  $l=BranchRuntimeIdentity::validate($local);ok($l->partition()===$b&&count($l->peers())===1,'branch only sees its own pinned center profile');
  $local['peers'][]=$p2;bad(fn()=>BranchRuntimeIdentity::validate($local),'branch cannot receive another branch profile');
  $id=BranchRuntimeIdentity::stage($cfg,$v);
  ok($id->partition()===$o&&count($id->peers())===2,'center complete signed profiles validated and staged');
  $file=$dir.'/branch-runtime.json';$raw=file_get_contents($file);
  ok(!str_contains($raw,base64_encode($center))&&!str_contains($raw,$m),'private node secret and envelope not plaintext on disk');
  $restored=BranchRuntimeIdentity::load($cfg);ok($restored->organization()===$o&&$restored->node()===$c&&hash_equals($restored->nodeSecret(),$center),'same local secret decrypts verified exact identity');
  bad(fn()=>BranchRuntimeIdentity::stage($cfg,$v),'immutable runtime file cannot be overwritten');
  $wrong=$cfg;$wrong['secret']=bin2hex(random_bytes(32));bad(fn()=>BranchRuntimeIdentity::load($wrong),'different app key cannot decrypt copied runtime');
  $frame=json_decode($raw,true);$cipher=base64_decode($frame['ciphertext']);$cipher[0]=chr(ord($cipher[0])^1);$frame['ciphertext']=base64_encode($cipher);file_put_contents($file,packJson($frame));bad(fn()=>BranchRuntimeIdentity::load($cfg),'tampered ciphertext rejected');
  unlink($file);file_put_contents($dir.'/target',$raw);symlink($dir.'/target',$file);bad(fn()=>BranchRuntimeIdentity::load($cfg),'redirected private file rejected');
}finally{foreach(glob($dir.'/*')?:[] as $f)unlink($f);rmdir($dir);}

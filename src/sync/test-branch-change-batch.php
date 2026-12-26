<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchAuthorityManifest.php';
if(!is_file(__DIR__.'/BranchChangeBatch.php'))throw new RuntimeException('RED: signed branch change batch not implemented');
require_once __DIR__.'/BranchChangeBatch.php';
function pass(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function reject(callable $f,string $label):void{try{$f();}catch(InvalidArgumentException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function wire(array $body,string $key):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$key))]);}
function id(string $c):string{return str_repeat($c,32);}
$org=id('1');$a=id('2');$b=id('3');$central=id('4');$na=id('5');$nb=id('6');$record=id('7');$batch=id('8');
$root=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$sender=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$senderPk=sodium_crypto_sign_publickey_from_secretkey($sender);
$manifest=BranchAuthorityManifest::verify(wire(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$org,'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>$a,'node'=>$na,'epoch'=>1],['branch'=>$b,'node'=>$nb,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),$org);
$ch=['table'=>'catalog_items','id'=>$record,'op'=>'INSERT','before_version'=>0,'after_version'=>1,'row'=>['id'=>$record,'org_id'=>$org,'unit_id'=>$a,'row_version'=>1,'name'=>'قاعة تجريبية']];
$data=['v'=>1,'purpose'=>'MRASIM_BRANCH_CHANGE_BATCH','org'=>$org,'sender'=>$na,'recipient'=>$central,'partition'=>$a,'epoch'=>1,'seq'=>1,'batch_id'=>$batch,'previous_sha256'=>null,'changes'=>[$ch]];
$raw=BranchChangeBatch::sign($data,$sender);
$v=BranchChangeBatch::verify($raw,$senderPk,$manifest,$central,$na);
pass($v['batch_id']===$batch&&$v['seq']===1&&$v['changes'][0]['row']['name']==='قاعة تجريبية','signed batch verifies exact payload');
reject(fn()=>BranchChangeBatch::verify($raw,sodium_crypto_sign_publickey(sodium_crypto_sign_keypair()),$manifest,$central,$na),'wrong signing key rejected');
reject(fn()=>BranchChangeBatch::verify($raw,$senderPk,$manifest,$nb,$na),'wrong recipient rejected');
reject(fn()=>BranchChangeBatch::verify($raw,$senderPk,$manifest,$central,$nb),'wrong expected sender rejected');
$t=$data;$t['sender']=$nb;reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$nb),'writer cannot claim another partition');
$t=$data;$t['epoch']=2;reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'stale or future epoch rejected');
$t=$data;$t['seq']=2;reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'noninitial sequence requires predecessor hash');
$t=$data;$t['changes'][0]['row']['unit_id']=$b;reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'direct foreign branch row rejected');
$t=$data;$t['changes'][0]['row']['org_id']=id('9');reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'foreign row organization rejected');
$t=$data;$t['changes'][0]['table']='auth_records';reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'credentials cannot be sent as business changes');
$t=$data;$t['changes'][0]['row']['secret_digest']='secret';reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'private secret field rejected rather than silently dropped');
$t=$data;$t['changes'][0]['after_version']=3;reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'invalid version transition rejected');
$t=$data;$t['changes'][0]['row']['id']=id('9');reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'row key mismatch rejected');
$t=$data;$t['changes'][0]['op']='DELETE';$t['changes'][0]['before_version']=1;$t['changes'][0]['after_version']=2;$t['changes'][0]['row']=null;reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'non-detail delete rejected');
$t=$data;$t['changes']=[];reject(fn()=>BranchChangeBatch::verify(wire($t,$sender),$senderPk,$manifest,$central,$na),'empty batch rejected');
$t=$data;$t['seq']=2;$t['previous_sha256']=hash('sha256',$raw);$t['changes'][0]['op']='UPDATE';$t['changes'][0]['before_version']=1;$t['changes'][0]['after_version']=2;$t['changes'][0]['row']['row_version']=2;
$v=BranchChangeBatch::verify(BranchChangeBatch::sign($t,$sender),$senderPk,$manifest,$central,$na);
pass($v['seq']===2&&$v['previous_sha256']===hash('sha256',$raw),'ordered update with previous packet digest');
echo "Signed change batch contract passed (validation only; no receipt or application).\n";

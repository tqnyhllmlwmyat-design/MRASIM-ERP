<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchChangeBatch.php';
if(!is_file(__DIR__.'/BranchBatchInbox.php'))throw new RuntimeException('RED: atomic change inbox not implemented');
require_once __DIR__.'/BranchBatchInbox.php';
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function rejected(callable $f,string $label):void{try{$f();}catch(InvalidArgumentException|Fault $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected reject: $label");}
function testKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
$db=new Database(['db_dsn'=>'sqlite::memory:']);$db->install();
$org=newId();$a=newId();$rid=newId();$central=hex(newId());$na=hex(newId());$root=testKey();$source=testKey();$receiver=testKey();$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);
$db->tx(null,function()use($db,$org,$a){
 $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG','display_name'=>'Test org','public_slug'=>'inbox-test','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 $db->insert('org_units',['id'=>$a,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'A','state'=>'ACTIVE'],'fixture');
});
$manifest=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
$base=['v'=>1,'purpose'=>'MRASIM_BRANCH_CHANGE_BATCH','org'=>hex($org),'sender'=>$na,'recipient'=>$central,'partition'=>hex($a),'epoch'=>1,'seq'=>1,'batch_id'=>hex(newId()),'previous_sha256'=>null,'changes'=>[['table'=>'catalog_items','id'=>hex($rid),'op'=>'INSERT','before_version'=>0,'after_version'=>1,'row'=>['id'=>hex($rid),'org_id'=>hex($org),'unit_id'=>hex($a),'row_version'=>1,'name'=>'Initial hall','item_code'=>'INBOX','item_kind'=>'HALL','state'=>'ACTIVE']]]];
$w1=BranchChangeBatch::sign($base,$source);
$calls=0;$fail=false;
// Isolated test sink, not the product's replica apply engine.
$apply=function(array $batch)use($db,&$calls,&$fail){
 $calls++;
 foreach($batch['changes'] as $change){
  $r=$change['row'];$id=requireId($r['id']);
  if($change['op']==='INSERT')$db->insert('catalog_items',['id'=>$id,'org_id'=>requireId($r['org_id']),'unit_id'=>requireId($r['unit_id']),'item_code'=>$r['item_code'],'name'=>$r['name'],'item_kind'=>$r['item_kind'],'state'=>$r['state']],'fixture:replica');
  else $db->update('catalog_items',$db->get('catalog_items',$id),['name'=>$r['name']],'fixture:replica');
 }
 if($fail)throw new RuntimeException('simulated failure after applying rows');
};
$inbox=new BranchBatchInbox($db,$manifest,$central,$receiver);
$receipt1=$inbox->accept($w1,$sourcePk,$na,$apply);
check($db->get('catalog_items',$rid)['name']==='Initial hall','first batch applies and commits');
$r=json_decode($receipt1,true,12,JSON_THROW_ON_ERROR);$raw=base64_decode($r['body'],true);$sig=base64_decode($r['sig'],true);$decoded=json_decode($raw,true,12,JSON_THROW_ON_ERROR);
check(sodium_crypto_sign_verify_detached($sig,$raw,sodium_crypto_sign_publickey_from_secretkey($receiver))&&$decoded['wire_sha256']===hash('sha256',$w1)&&$decoded['status']==='APPLIED','receipt bound to exact committed batch and receiver key');
check($inbox->accept($w1,$sourcePk,$na,$apply)===$receipt1&&$calls===1,'identical replay returns prior receipt without reapplying');
$t=$base;$t['changes'][0]['row']['name']='Conflict';rejected(fn()=>$inbox->accept(BranchChangeBatch::sign($t,$source),$sourcePk,$na,$apply),'changed replay refused');
check($db->get('catalog_items',$rid)['name']==='Initial hall','changed replay leaves committed row');
$t=$base;$t['seq']=2;$t['batch_id']=hex(newId());$t['previous_sha256']=hash('sha256',$w1);$t['changes'][0]['op']='UPDATE';$t['changes'][0]['before_version']=1;$t['changes'][0]['after_version']=2;$t['changes'][0]['row']['row_version']=2;$t['changes'][0]['row']['name']='Updated hall';
$w2=BranchChangeBatch::sign($t,$source);
$gap=$t;$gap['seq']=3;$gap['batch_id']=hex(newId());$gap['previous_sha256']=hash('sha256',$w2);rejected(fn()=>$inbox->accept(BranchChangeBatch::sign($gap,$source),$sourcePk,$na,$apply),'unreceived predecessor refused');
$wrong=$t;$wrong['previous_sha256']=str_repeat('a',64);rejected(fn()=>$inbox->accept(BranchChangeBatch::sign($wrong,$source),$sourcePk,$na,$apply),'wrong predecessor digest refused');
$fail=true;
try{$inbox->accept($w2,$sourcePk,$na,$apply);throw new LogicException('failure missing');}catch(RuntimeException $e){if($e->getMessage()!=='simulated failure after applying rows')throw $e;}
check($db->get('catalog_items',$rid)['name']==='Initial hall'&&(int)$db->get('catalog_items',$rid)['row_version']===1,'apply failure rolls entire transaction back');
$fail=false;
$receipt2=$inbox->accept($w2,$sourcePk,$na,$apply);
check($db->get('catalog_items',$rid)['name']==='Updated hall'&&(int)$db->get('catalog_items',$rid)['row_version']===2,'successful retry commits after rollback');
$reopened=new BranchBatchInbox($db,$manifest,$central,$receiver);
$n=$calls;check($reopened->accept($w2,$sourcePk,$na,$apply)===$receipt2&&$calls===$n,'receipt durable across inbox instance restart');
echo "Atomic inbox contract passed. Test sink only; no production receiver activation.\n";

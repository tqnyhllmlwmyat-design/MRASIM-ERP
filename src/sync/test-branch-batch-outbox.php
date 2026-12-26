<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchChangeBatch.php';
if(!is_file(__DIR__.'/BranchBatchInbox.php')||!is_file(__DIR__.'/BranchBatchOutbox.php'))throw new RuntimeException('RED: durable signed change outbox not implemented');
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchBatchOutbox.php';
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function rejected(callable $f,string $label):void{try{$f();}catch(InvalidArgumentException|Fault $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function testKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
$org=newId();$a=newId();$central=hex(newId());$na=hex(newId());$root=testKey();$source=testKey();$receiver=testKey();
$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);$receiverPk=sodium_crypto_sign_publickey_from_secretkey($receiver);
$dbs=[new Database(['db_dsn'=>'sqlite::memory:','secret'=>bin2hex(random_bytes(32))]),new Database(['db_dsn'=>'sqlite::memory:','secret'=>bin2hex(random_bytes(32))])];[$from,$to]=$dbs;
foreach($dbs as $db){
 $db->install();$db->tx(null,function()use($db,$org,$a){
  $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG','display_name'=>'Test org','public_slug'=>'outbox-test','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
  $db->insert('org_units',['id'=>$a,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'A','state'=>'ACTIVE'],'fixture');
 });
}
$m=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
$out=new BranchBatchOutbox($from,$m,$na,$central,$source,1);$in=new BranchBatchInbox($to,$m,$central,$receiver);
function change(string $org,string $branch,string $id,string $code):array{return ['table'=>'catalog_items','id'=>hex($id),'op'=>'INSERT','before_version'=>0,'after_version'=>1,'row'=>['id'=>hex($id),'org_id'=>hex($org),'unit_id'=>hex($branch),'row_version'=>1,'name'=>$code,'item_code'=>$code,'item_kind'=>'HALL','state'=>'ACTIVE']];}
$id1=newId();$id2=newId();$batch1=hex(newId());$batch2=hex(newId());$c1=change($org,$a,$id1,'ONE');$c2=change($org,$a,$id2,'TWO');
try{$from->tx($org,function()use($from,$out,$org,$a,$id1,$batch1,$c1){
 $from->insert('catalog_items',['id'=>$id1,'org_id'=>$org,'unit_id'=>$a,'item_kind'=>'HALL','item_code'=>'ONE','name'=>'ONE','state'=>'ACTIVE'],'fixture');
 $out->enqueue($batch1,[$c1]);
 throw new RuntimeException('simulated business rollback');
});throw new LogicException('rollback missing');}catch(RuntimeException $e){if($e->getMessage()!=='simulated business rollback')throw $e;}
check($out->pending()===[]&&!$from->get('catalog_items',$id1),'business rollback removes outbox and row atomically');
$w1=$from->tx($org,function()use($from,$out,$org,$a,$id1,$batch1,$c1){
 $from->insert('catalog_items',['id'=>$id1,'org_id'=>$org,'unit_id'=>$a,'item_kind'=>'HALL','item_code'=>'ONE','name'=>'ONE','state'=>'ACTIVE'],'fixture');
 return $out->enqueue($batch1,[$c1]);
});
check($out->pending()===[$w1],'committed event durably queued');
$v1=BranchChangeBatch::verify($w1,$sourcePk,$m,$central,$na);check($v1['seq']===1&&$v1['previous_sha256']===null,'rolled-back sequence safely reused');
check($out->enqueue($batch1,[$c1])===$w1,'same batch id and changes return same packet');
$changed=$c1;$changed['row']['name']='Changed';rejected(fn()=>$out->enqueue($batch1,[$changed]),'same batch id with changed payload rejected');
$w2=$out->enqueue($batch2,[$c2]);$v2=BranchChangeBatch::verify($w2,$sourcePk,$m,$central,$na);
check($v2['seq']===2&&$v2['previous_sha256']===hash('sha256',$w1),'next sequence chained to prior wire');
$reopened=new BranchBatchOutbox($from,$m,$na,$central,$source,1);check($reopened->pending()===[$w1,$w2],'pending survives object restart and remains ordered');
$apply=function(array $v)use($to){foreach($v['changes'] as $c){$r=$c['row'];$to->insert('catalog_items',['id'=>requireId($r['id']),'org_id'=>requireId($r['org_id']),'unit_id'=>requireId($r['unit_id']),'name'=>$r['name'],'item_code'=>$r['item_code'],'item_kind'=>$r['item_kind'],'state'=>$r['state']],'fixture:receiver');}};
$receipt1=$in->accept($w1,$sourcePk,$na,$apply);
$fake=signed(['status'=>'APPLIED'],$receiver);rejected(fn()=>$out->acknowledge($fake,$receiverPk),'malformed receipt refused');
rejected(fn()=>$out->acknowledge($receipt1,$sourcePk),'receipt signed by wrong peer refused');
$out->acknowledge($receipt1,$receiverPk);check($out->pending()===[$w2]&&$to->get('catalog_items',$id1)!==null,'verified receipt clears only corresponding batch');
$out->acknowledge($receipt1,$receiverPk);check($out->pending()===[$w2],'identical receipt replay idempotent');
$receipt2=$in->accept($w2,$sourcePk,$na,$apply);$out->acknowledge($receipt2,$receiverPk);
check($reopened->pending()===[]&&$to->get('catalog_items',$id2)!==null,'both queued packets delivered and acknowledged');
echo "Durable signed outbox/inbox contract passed; synthetic engineering sink, not production network.\n";

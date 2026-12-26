<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchBatchOutbox.php';
if(!is_file(__DIR__.'/BranchCatalogReplica.php'))throw new RuntimeException('RED: strict catalog replica applier not implemented');
require_once __DIR__.'/BranchCatalogReplica.php';
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function rejected(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function testKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function openDb(string $port):Database{
 if(!ctype_digit($port))throw new RuntimeException('MySQL test endpoint missing');
 return new Database(['secret'=>bin2hex(random_bytes(32)),'db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);
}
$from=openDb((string)getenv('SYNC_QA_PORT_A'));$to=openDb((string)getenv('SYNC_QA_PORT_B'));
check($from->one('SELECT @@server_uuid AS s')['s']!==$to->one('SELECT @@server_uuid AS s')['s'],'two physical database servers');
$org=newId();$a=newId();$central=hex(newId());$na=hex(newId());$root=testKey();$source=testKey();$receiver=testKey();
$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);$receiverPk=sodium_crypto_sign_publickey_from_secretkey($receiver);
foreach([$from,$to] as $db){
 $db->install();$db->tx(null,function()use($db,$org,$a){
  $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG2','display_name'=>'Replica org','public_slug'=>'catalog-replica-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
  $db->insert('org_units',['id'=>$a,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'A','state'=>'ACTIVE'],'fixture');
 });
}
$m=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
$from->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$from->get($t,$id)),$org,$na,1,1));
$to->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$to->get($t,$id)),$org,$central,1,1));
$applier=new BranchCatalogReplica($to,$m,$central);$out=new BranchBatchOutbox($from,$m,$na,$central,$source,1);$in=new BranchBatchInbox($to,$m,$central,$receiver);
$id=newId();
$w1=$from->tx($org,function()use($from,$out,$org,$a,$id){
 $r=$from->insert('catalog_items',['id'=>$id,'org_id'=>$org,'unit_id'=>$a,'item_kind'=>'HALL','item_code'=>'HALL-REPLICA','name'=>'قاعة أولى','state'=>'ACTIVE','base_price'=>'1250.2500','currency_code'=>'USD','price_unit'=>'FIXED','price_rules'=>['version'=>1]],'user:fixture');
 return $out->enqueue(hex(newId()),[BranchCatalogReplica::change(null,$r)]);
});
check($to->get('catalog_items',$id)===null,'destination remains unchanged while disconnected');
rejected(fn()=>$to->tx($org,fn()=>$to->insert('catalog_items',['id'=>$id,'org_id'=>$org,'unit_id'=>$a,'item_kind'=>'HALL','item_code'=>'BYPASS','name'=>'not allowed','state'=>'ACTIVE'],'fixture')),'central business write into branch denied');
$receipt=$in->accept($w1,$sourcePk,$na,$applier->apply(...));$out->acknowledge($receipt,$receiverPk);
check(BranchCatalogReplica::encode($from->get('catalog_items',$id))===BranchCatalogReplica::encode($to->get('catalog_items',$id)),'signed replica insert exact full catalog row');
check((string)$to->get('catalog_items',$id)['base_price']==='1250.2500','decimal precision retained');
check($in->accept($w1,$sourcePk,$na,$applier->apply(...))===$receipt&&(int)$to->get('catalog_items',$id)['row_version']===1,'duplicate packet has no duplicate effect');
$w2=$from->tx($org,function()use($from,$out,$id){
 $old=$from->get('catalog_items',$id);$new=$from->update('catalog_items',$old,['name'=>'قاعة معدلة','base_price'=>'1251.2500'],'user:fixture');
 return $out->enqueue(hex(newId()),[BranchCatalogReplica::change($old,$new)]);
});
$receipt2=$in->accept($w2,$sourcePk,$na,$applier->apply(...));$out->acknowledge($receipt2,$receiverPk);
check(BranchCatalogReplica::encode($from->get('catalog_items',$id))===BranchCatalogReplica::encode($to->get('catalog_items',$id))&&$out->pending()===[],'signed replica update converges and acknowledged queue empty');
$v=BranchChangeBatch::verify($w2,$sourcePk,$m,$central,$na);$v['changes'][0]['row']['name']='Not through inbox';
rejected(fn()=>$applier->apply($v),'replica applier refuses invocation outside managed transaction');
echo "Actual MySQL catalog replication engineering fixture passed; no UI pairing/network activation yet.\n";

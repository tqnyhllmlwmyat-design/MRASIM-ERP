<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchCatalogReplica.php';
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchBatchOutbox.php';
if(!is_file(__DIR__.'/BranchMutationJournal.php')||!method_exists(Database::class,'bindBranchMutationJournal'))throw new RuntimeException('RED: automatic transactional mutation journal not integrated');
require_once __DIR__.'/BranchMutationJournal.php';
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function rejected(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function testKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function openDb(string $port):Database{return new Database(['secret'=>bin2hex(random_bytes(32)),'db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);}
$from=openDb((string)getenv('SYNC_QA_PORT_A'));$to=openDb((string)getenv('SYNC_QA_PORT_B'));
$org=newId();$a=newId();$central=hex(newId());$na=hex(newId());$root=testKey();$source=testKey();$receiver=testKey();
$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);$receiverPk=sodium_crypto_sign_publickey_from_secretkey($receiver);
foreach([$from,$to] as $db){
 $db->install();$db->tx(null,function()use($db,$org,$a){
  $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG4','display_name'=>'Journal org','public_slug'=>'journal-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
  $db->insert('org_units',['id'=>$a,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'A','state'=>'ACTIVE'],'fixture');
 });
}
$m=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
$out=new BranchBatchOutbox($from,$m,$na,$central,$source,1);$in=new BranchBatchInbox($to,$m,$central,$receiver);
$applier=new BranchCatalogReplica($to,$m,$central);
$journal=new BranchMutationJournal($out,function(string $table,?array $old,?array $new):array{
 if($table!=='catalog_items'||$new===null)throw new Fault(409,'No replica codec for this table.');
 return BranchCatalogReplica::change($old,$new);
});
rejected(fn()=>$from->bindBranchMutationJournal($journal),'journal cannot bind without authority fence');
$from->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$from->get($t,$id)),$org,$na,1,1));
$to->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$to->get($t,$id)),$org,$central,1,1));
$from->bindBranchMutationJournal($journal);
rejected(fn()=>$from->bindBranchMutationJournal($journal),'journal binding cannot be replaced');
function add(Database $db,string $org,string $unit,string $code):array{return $db->insert('catalog_items',['org_id'=>$org,'unit_id'=>$unit,'item_kind'=>'HALL','item_code'=>$code,'name'=>$code,'state'=>'ACTIVE'],'user:fixture');}
$ids=$from->tx($org,function()use($from,$org,$a){
 $x=add($from,$org,$a,'JOURNAL-A');
 try{$from->tx($org,function()use($from,$org,$a){add($from,$org,$a,'JOURNAL-ROLLBACK-INNER');throw new RuntimeException('nested rollback');});}catch(RuntimeException $e){if($e->getMessage()!=='nested rollback')throw $e;}
 $y=$from->tx($org,fn()=>add($from,$org,$a,'JOURNAL-B'));
 $from->update('catalog_items',$x,['name'=>'JOURNAL-A UPDATED'],'user:fixture');
 return [$x['id'],$y['id']];
});
$pending=$out->pending();check(count($pending)===1,'outer business transaction automatically generates one durable batch');
$v=BranchChangeBatch::verify($pending[0],$sourcePk,$m,$central,$na);
check(count($v['changes'])===3&&$v['changes'][0]['id']===hex($ids[0])&&$v['changes'][1]['id']===hex($ids[1])&&$v['changes'][2]['id']===hex($ids[0])&&$v['changes'][2]['op']==='UPDATE','nested failed change removed and successful order preserved');
check(!$from->one("SELECT id FROM catalog_items WHERE org_id=? AND item_code='JOURNAL-ROLLBACK-INNER'",[bytes($org)]),'failed nested business row not stored');
$receipt=$in->accept($pending[0],$sourcePk,$na,$applier->apply(...));$out->acknowledge($receipt,$receiverPk);
check($to->get('catalog_items',$ids[0])['name']==='JOURNAL-A UPDATED'&&$to->get('catalog_items',$ids[1])['name']==='JOURNAL-B'&&$out->pending()===[],'actual automated journal packet applies in transaction order');
rejected(fn()=>$from->tx($org,function()use($from,$org,$a){
 add($from,$org,$a,'JOURNAL-UNSUPPORTED');
 $from->insert('suppliers',['org_id'=>$org,'managing_unit_id'=>$a,'supplier_code'=>'UNSUPPORTED','supplier_name'=>'Test','service_tags'=>[],'state'=>'ACTIVE'],'user:fixture');
}),'unsupported business codec fails closed');
check(!$from->one("SELECT id FROM catalog_items WHERE org_id=? AND item_code='JOURNAL-UNSUPPORTED'",[bytes($org)])&&$out->pending()===[],'unsupported operation rolls back all rows and packet');
$from->tx($org,function()use($from,$org,$a){add($from,$org,$a,'JOURNAL-NEXT');});
$p=$out->pending();check(count($p)===1&&BranchChangeBatch::verify($p[0],$sourcePk,$m,$central,$na)['seq']===2,'journal resumes cleanly after rollback, no leaked changes');
echo "Automatic transaction journal MySQL engineering contract passed. No runtime activation or GUI acceptance yet.\n";

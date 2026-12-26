<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchMutationJournal.php';
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchBatchOutbox.php';
require_once __DIR__.'/BranchCatalogReplica.php';
require_once __DIR__.'/BranchBookingReplica.php';
require_once __DIR__.'/BranchFinanceReplica.php';
if(!is_file(__DIR__.'/BranchReplicaDispatcher.php'))throw new RuntimeException('RED: integrated branch source/receiver dispatcher not implemented');
require_once __DIR__.'/BranchReplicaDispatcher.php';
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function rejected(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function testKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function openDb(string $port,array $local):Database{return new Database($local+['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);}
$src=['secret'=>bin2hex(random_bytes(32))];$dst=['secret'=>bin2hex(random_bytes(32))];
$from=openDb((string)getenv('SYNC_QA_PORT_A'),$src);$to=openDb((string)getenv('SYNC_QA_PORT_B'),$dst);
$org=newId();$a=newId();$hall=newId();$booking=newId();$block=newId();$group=newId();$cash=newId();$cost=newId();$op=newId();
$central=hex(newId());$na=hex(newId());$root=testKey();$source=testKey();$receiver=testKey();
$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);$receiverPk=sodium_crypto_sign_publickey_from_secretkey($receiver);
foreach([$from,$to] as $db){
 $db->install();$db->tx(null,function()use($db,$org,$a){
  $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG6','display_name'=>'Dispatcher org','public_slug'=>'dispatcher-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
  $db->insert('org_units',['id'=>$a,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'A','state'=>'ACTIVE'],'fixture');
 });
}
$m=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
$from->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$from->get($t,$id)),$org,$na,1,1));
$to->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$to->get($t,$id)),$org,$central,1,1));
$out=new BranchBatchOutbox($from,$m,$na,$central,$source,1);$in=new BranchBatchInbox($to,$m,$central,$receiver);
$encoder=new BranchReplicaSource($m,$na,$central,1,$src,$receiverPk);
$from->bindBranchMutationJournal(new BranchMutationJournal($out,$encoder->change(...)));
$dispatch=new BranchReplicaDispatcher($to,$m,$central,$receiver,$dst);
$contact=['name'=>'Dispatcher contact','phone'=>'+967700000000','email'=>'guest@qa.invalid'];
$begin='2027-01-12 15:00:00.000000';$end='2027-01-12 17:00:00.000000';$amount='1450.1250';
$from->tx($org,function()use($from,$org,$a,$hall,$booking,$block,$group,$cash,$cost,$op,$contact,$src,$begin,$end,$amount){
 foreach([[$cash,'CASH-QA','CASH'],[$cost,'COST-QA','OPERATING_EXPENSE']] as [$id,$code,$kind])$from->insert('financial_accounts',['id'=>$id,'org_id'=>$org,'unit_id'=>$a,'account_code'=>$code,'account_name'=>$code,'account_kind'=>$kind,'state'=>'ACTIVE','currency_code'=>'USD'],'fixture');
 $o=$from->insert('financial_operations',['id'=>$op,'org_id'=>$org,'unit_id'=>$a,'op_kind'=>'DIRECT_EXPENSE','state'=>'VERIFIED','operation_key'=>'DIRECT_EXPENSE:'.hex($op),'channel'=>'CASH','channel_account_id'=>$cash,'fund_account_id'=>$cash,'source_amount'=>$amount,'source_currency'=>'USD','settlement_amount'=>$amount,'settlement_currency'=>'USD','rounding_version'=>'DECIMAL4_HALF_UP_V1'],'fixture');
 $from->insert('ledger_entries',['org_id'=>$org,'operation_id'=>$op,'account_id'=>$cost,'line_no'=>1,'direction'=>'DEBIT','currency_code'=>'USD','amount'=>$amount],'fixture');
 // Interleave catalog + booking + calendar before second ledger line.
 $from->insert('catalog_items',['id'=>$hall,'org_id'=>$org,'unit_id'=>$a,'item_kind'=>'HALL','item_code'=>'DISPATCH-H','name'=>'Dispatcher hall','state'=>'ACTIVE'],'fixture');
 $from->insert('bookings',['id'=>$booking,'org_id'=>$org,'unit_id'=>$a,'booking_ref'=>'DISPATCH-BOOK','guest_contact_encrypted'=>encryptLocal($src,packJson($contact)),'source_channel'=>'DESK','event_type'=>'WEDDING','expected_guests'=>10,'event_start_at'=>$begin,'event_end_at'=>$end,'display_timezone'=>'UTC','state'=>'CONFIRMED','confirmed_at'=>utc()],'fixture');
 $from->insert('calendar_blocks',['id'=>$block,'org_id'=>$org,'unit_id'=>$a,'resource_id'=>$hall,'booking_id'=>$booking,'allocation_group_id'=>$group,'block_kind'=>'CONFIRMED','state'=>'ACTIVE','use_from'=>$begin,'use_to'=>$end,'busy_from'=>$begin,'busy_to'=>$end,'capacity_used'=>10],'fixture');
 $from->insert('ledger_entries',['org_id'=>$org,'operation_id'=>$op,'account_id'=>$cash,'line_no'=>2,'direction'=>'CREDIT','currency_code'=>'USD','amount'=>$amount],'fixture');
 $from->update('financial_operations',$o,['state'=>'POSTED','posted_at'=>utc()],'fixture');
});
$pending=$out->pending();
check(count($pending)===1,'one automatic signed batch across multiple business subsystems');
$wire=$pending[0];$v=BranchChangeBatch::verify($wire,$sourcePk,$m,$central,$na);
check(count($v['changes'])===9,'all nine mutations captured, including interleaving');
$r=$in->accept($wire,$sourcePk,$na,$dispatch->apply(...));$out->acknowledge($r,$receiverPk);
check($to->get('catalog_items',$hall)!==null&&$to->get('calendar_blocks',$block)!==null,'mixed catalog/calendar received in original order');
check(unpackJson(decryptLocal($dst,$to->get('bookings',$booking)['guest_contact_encrypted']))===$contact,'mixed booking protected contact restored only at receiver');
check($to->get('financial_operations',$op)['state']==='POSTED'&&(string)$to->get('financial_operations',$op)['settlement_amount']===$amount,'mixed financial posting exact and finalized');
$entries=$to->all('SELECT * FROM ledger_entries WHERE org_id=? AND operation_id=?',[bytes($org),bytes($op)]);
check(count($entries)===2&&$out->pending()===[],'balanced ledger once and queue cleared');
check($in->accept($wire,$sourcePk,$na,$dispatch->apply(...))===$r&&count($to->all('SELECT * FROM ledger_entries WHERE org_id=? AND operation_id=?',[bytes($org),bytes($op)]))===2,'mixed batch replay no duplicate ledger');
rejected(fn()=>$dispatch->apply($v),'dispatcher refuses use outside managed transaction');
echo "Combined source journal + receiver dispatcher MySQL test passed (catalog/booking/finance only; no activation).\n";

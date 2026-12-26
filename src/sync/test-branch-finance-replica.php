<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchBatchOutbox.php';
require_once __DIR__.'/BranchCatalogReplica.php';
if(!is_file(__DIR__.'/BranchFinanceReplica.php'))throw new RuntimeException('RED: strict finance replica applier not implemented');
require_once __DIR__.'/BranchFinanceReplica.php';
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function rejected(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function testKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function openDb(string $port):Database{
 if(!ctype_digit($port))throw new RuntimeException('MySQL test endpoint missing');
 return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]);
}
$from=openDb((string)getenv('SYNC_QA_PORT_A'));$to=openDb((string)getenv('SYNC_QA_PORT_B'));
check($from->one('SELECT @@server_uuid AS s')['s']!==$to->one('SELECT @@server_uuid AS s')['s'],'two distinct real MySQL servers');
$org=newId();$a=newId();$b=newId();$foreign=newId();$central=hex(newId());$na=hex(newId());$nb=hex(newId());$root=testKey();$source=testKey();$receiver=testKey();
$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);$receiverPk=sodium_crypto_sign_publickey_from_secretkey($receiver);
foreach([$from,$to] as $db){
 $db->install();$db->tx(null,function()use($db,$org,$a,$b,$foreign){
  $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'FINQA','display_name'=>'Finance QA org','public_slug'=>'finance-replica-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
  foreach([[$a,'A'],[$b,'B']] as [$unit,$code])$db->insert('org_units',['id'=>$unit,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
  $db->insert('financial_accounts',['id'=>$foreign,'org_id'=>$org,'unit_id'=>$b,'account_code'=>'FOREIGN','account_name'=>'Other branch cash','account_kind'=>'CASH','state'=>'ACTIVE','currency_code'=>'USD'],'fixture');
 });
}
$m=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1],['branch'=>hex($b),'node'=>$nb,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
$from->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$from->get($t,$id)),$org,$na,1,1));
$to->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$to->get($t,$id)),$org,$central,1,1));
$applier=new BranchFinanceReplica($to,$m,$central);$out=new BranchBatchOutbox($from,$m,$na,$central,$source,1);$in=new BranchBatchInbox($to,$m,$central,$receiver);
$cash=newId();$cost=newId();$euro=newId();$op=newId();$l1=newId();$l2=newId();$actor='user:fixture';$amount='90071992547.1234';
$w1=$from->tx($org,function()use($from,$out,$org,$a,$cash,$cost,$euro,$op,$l1,$l2,$actor,$amount){
 $changes=[];
 foreach([[$cash,'CASH-QA','CASH','USD'],[$cost,'EXP-QA','OPERATING_EXPENSE','USD'],[$euro,'EUR-QA','CASH','EUR']] as [$id,$code,$kind,$currency]){
  $r=$from->insert('financial_accounts',['id'=>$id,'org_id'=>$org,'unit_id'=>$a,'account_name'=>$code,'account_code'=>$code,'account_kind'=>$kind,'state'=>'ACTIVE','currency_code'=>$currency],$actor);
  $changes[]=BranchFinanceReplica::change('financial_accounts',null,$r);
 }
 $o=$from->insert('financial_operations',['id'=>$op,'org_id'=>$org,'unit_id'=>$a,'op_kind'=>'DIRECT_EXPENSE','state'=>'VERIFIED','operation_key'=>'DIRECT_EXPENSE:'.hex($op),'channel'=>'CASH','channel_account_id'=>$cash,'fund_account_id'=>$cash,'source_amount'=>$amount,'source_currency'=>'USD','settlement_amount'=>$amount,'settlement_currency'=>'USD','rounding_version'=>'DECIMAL4_HALF_UP_V1'],$actor);
 $changes[]=BranchFinanceReplica::change('financial_operations',null,$o);
 foreach([[$l1,$cost,'DEBIT',1],[$l2,$cash,'CREDIT',2]] as [$id,$account,$direction,$line]){
  $r=$from->insert('ledger_entries',['id'=>$id,'org_id'=>$org,'operation_id'=>$op,'account_id'=>$account,'line_no'=>$line,'direction'=>$direction,'currency_code'=>'USD','amount'=>$amount],$actor);
  $changes[]=BranchFinanceReplica::change('ledger_entries',null,$r);
 }
 $posted=$from->update('financial_operations',$o,['state'=>'POSTED','posted_at'=>utc()],$actor);
 $changes[]=BranchFinanceReplica::change('financial_operations',$o,$posted);
 return $out->enqueue(hex(newId()),$changes);
});
check($to->get('financial_operations',$op)===null,'central is unchanged while branch disconnected');
$receipt=$in->accept($w1,$sourcePk,$na,$applier->apply(...));$out->acknowledge($receipt,$receiverPk);
foreach(['financial_accounts'=>[$cash,$cost,$euro],'financial_operations'=>[$op],'ledger_entries'=>[$l1,$l2]] as $table=>$ids)foreach($ids as $id)
 check(BranchFinanceReplica::encode($table,$from->get($table,$id))===BranchFinanceReplica::encode($table,$to->get($table,$id)),'full finance schema read-back '.$table);
check((string)$to->get('ledger_entries',$l1)['amount']===$amount,'large amount retains exact four decimals');
check($out->pending()===[]&&$in->accept($w1,$sourcePk,$na,$applier->apply(...))===$receipt,'verified receipt replay acknowledged without duplicate effects');
function countEntries(Database $db,string $op):int{return (int)$db->one('SELECT COUNT(*) AS c FROM ledger_entries WHERE operation_id=?',[bytes($op)])['c'];}
check(countEntries($to,$op)===2&&(int)$to->get('financial_operations',$op)['row_version']===2,'original operation posted once and exactly two rows');
// Test independently signed adversarial successor packets. On refusal no inbox receipt or rows survive;
// a valid successor at the same sequence must still work.
$v=BranchChangeBatch::verify($w1,$sourcePk,$m,$central,$na);
$base=$v;$base['seq']=2;$base['previous_sha256']=hash('sha256',$w1);
function attempt(array $changes,array $base,string $secret,BranchBatchInbox $in,string $sourcePk,string $sender,BranchFinanceReplica $applier):void{
 $v=$base;$v['batch_id']=hex(newId());$v['changes']=$changes;
 $in->accept(BranchChangeBatch::sign($v,$secret),$sourcePk,$sender,$applier->apply(...));
}
$insertOp=$v['changes'][3];$line1=$v['changes'][4];$line2=$v['changes'][5];$post=$v['changes'][6];
function newPosting(string $id,array $op,array $l1,array $l2,array $post):array{
 foreach([&$op,&$post] as &$c){$c['id']=hex($id);$c['row']['id']=hex($id);$c['row']['operation_key']='DIRECT_EXPENSE:'.hex($id);}unset($c);
 foreach([&$l1,&$l2] as &$c){$c['id']=hex(newId());$c['row']['id']=$c['id'];$c['row']['operation_id']=hex($id);}unset($c);
 return [$op,$l1,$l2,$post];
}
$bad=newId();$evil=newPosting($bad,$insertOp,$line1,$line2,$post);$evil[2]['row']['amount']='90071992547.1233';
rejected(fn()=>attempt($evil,$base,$source,$in,$sourcePk,$na,$applier),'one ten-thousandth imbalance rejected');
check($to->get('financial_operations',$bad)===null&&countEntries($to,$bad)===0,'imbalance rolls back entire signed batch');
$wrongTotal=newId();$evil=newPosting($wrongTotal,$insertOp,$line1,$line2,$post);
$evil[1]['row']['amount']='90071992547.1233';$evil[2]['row']['amount']='90071992547.1233';
rejected(fn()=>attempt($evil,$base,$source,$in,$sourcePk,$na,$applier),'balanced posting with wrong operation amount rejected');
check($to->get('financial_operations',$wrongTotal)===null,'wrong total rolls back entire signed batch');
$bad2=newId();$evil=newPosting($bad2,$insertOp,$line1,$line2,$post);unset($evil[2]);$evil=array_values($evil);
rejected(fn()=>attempt($evil,$base,$source,$in,$sourcePk,$na,$applier),'partial POSTED operation without counterpart rejected');
check($to->get('financial_operations',$bad2)===null,'partial posting rollback');
$bad3=newId();$evil=newPosting($bad3,$insertOp,$line1,$line2,$post);$evil[2]['row']['account_id']=hex($foreign);
rejected(fn()=>attempt($evil,$base,$source,$in,$sourcePk,$na,$applier),'foreign branch ledger account rejected');
check($to->get('financial_operations',$bad3)===null,'foreign posting rollback');
$bad4=newId();$evil=newPosting($bad4,$insertOp,$line1,$line2,$post);$evil[2]['row']['account_id']=hex($euro);
rejected(fn()=>attempt($evil,$base,$source,$in,$sourcePk,$na,$applier),'wrong account currency rejected');
$evil=newPosting(newId(),$insertOp,$line1,$line2,$post);array_pop($evil);
rejected(fn()=>attempt($evil,$base,$source,$in,$sourcePk,$na,$applier),'ledger rows without POSTED final operation rejected');
$extra1=$line1;$extra2=$line2;
foreach([&$extra1,&$extra2] as &$c){$c['id']=hex(newId());$c['row']['id']=$c['id'];$c['row']['line_no']+=2;}unset($c);
rejected(fn()=>attempt([$extra1,$extra2],$base,$source,$in,$sourcePk,$na,$applier),'already posted operation cannot acquire additional balanced ledger rows');
check(countEntries($to,$op)===2,'original ledger unchanged after all rejections');
$badAccount=$from->get('financial_accounts',$cash);$badAccount['credentials_ref']='synthetic-private-ref';
rejected(fn()=>BranchFinanceReplica::change('financial_accounts',null,$badAccount),'protected credentials refused before transport');
$badAccount=$from->get('financial_accounts',$cash);$badAccount['bank_fingerprint']=random_bytes(32);
rejected(fn()=>BranchFinanceReplica::encode('financial_accounts',$badAccount),'protected bank fingerprint refused before transport');
$badOp=$from->get('financial_operations',$op);$badOp['beneficiary_snapshot_ref']='synthetic-private-ref';
rejected(fn()=>BranchFinanceReplica::encode('financial_operations',$badOp),'protected beneficiary reference refused before transport');
$badOp=$from->get('financial_operations',$op);$badOp['reversal_of_unique']=newId();
rejected(fn()=>BranchFinanceReplica::encode('financial_operations',$badOp),'generated reversal binding must match derived value');
$wrongAccount=$v['changes'][0];$wrongAccount['op']='UPDATE';$wrongAccount['before_version']=1;$wrongAccount['after_version']=2;$wrongAccount['row']['row_version']=2;$wrongAccount['row']['currency_code']='EUR';
rejected(fn()=>attempt([$wrongAccount],$base,$source,$in,$sourcePk,$na,$applier),'currency of existing account immutable');
rejected(fn()=>$applier->apply($v),'replica refused outside managed inbox transaction');
$w2=$from->tx($org,function()use($from,$out,$cash,$actor){
 $old=$from->get('financial_accounts',$cash);$new=$from->update('financial_accounts',$old,['account_name'=>'Renamed cash'],$actor);
 return $out->enqueue(hex(newId()),[BranchFinanceReplica::change('financial_accounts',$old,$new)]);
});
$r2=$in->accept($w2,$sourcePk,$na,$applier->apply(...));$out->acknowledge($r2,$receiverPk);
check($to->get('financial_accounts',$cash)['account_name']==='Renamed cash'&&$out->pending()===[],'valid successor after rejected packets commits and acknowledges');
// The actual source reversal uses opposite ledger directions and the same exact
// account/amount references. Interleave a catalog mutation to exercise the
// dispatch API without validating a partially constructed financial posting.
$reversal=newId();$hall=newId();
$w3=$from->tx($org,function()use($from,$out,$org,$a,$op,$reversal,$hall,$amount,$cash,$cost,$actor){
 $o=$from->insert('financial_operations',['id'=>$reversal,'org_id'=>$org,'unit_id'=>$a,'op_kind'=>'REVERSAL','source_op_id'=>$op,
   'state'=>'APPROVED','operation_key'=>'REVERSAL:'.hex($reversal),'channel'=>'INTERNAL','source_amount'=>$amount,'source_currency'=>'USD',
   'settlement_amount'=>$amount,'settlement_currency'=>'USD','rounding_version'=>'DECIMAL4_HALF_UP_V1'],$actor);
 $changes=[BranchFinanceReplica::change('financial_operations',null,$o)];
 $first=$from->insert('ledger_entries',['org_id'=>$org,'operation_id'=>$reversal,'account_id'=>$cost,'line_no'=>1,'direction'=>'CREDIT','currency_code'=>'USD','amount'=>$amount],$actor);
 $changes[]=BranchFinanceReplica::change('ledger_entries',null,$first);
 $r=$from->insert('catalog_items',['id'=>$hall,'org_id'=>$org,'unit_id'=>$a,'item_kind'=>'HALL','item_code'=>'INTERLEAVED','name'=>'Interleaved fixture','state'=>'ACTIVE'],$actor);
 $changes[]=BranchCatalogReplica::change(null,$r);
 $second=$from->insert('ledger_entries',['org_id'=>$org,'operation_id'=>$reversal,'account_id'=>$cash,'line_no'=>2,'direction'=>'DEBIT','currency_code'=>'USD','amount'=>$amount],$actor);
 $changes[]=BranchFinanceReplica::change('ledger_entries',null,$second);
 $posted=$from->update('financial_operations',$o,['state'=>'POSTED','posted_at'=>utc()],$actor);
 $changes[]=BranchFinanceReplica::change('financial_operations',$o,$posted);
 return $out->enqueue(hex(newId()),$changes);
});
$catalog=new BranchCatalogReplica($to,$m,$central);
$dispatch=function(array $batch)use($catalog,$applier):void{
 foreach($batch['changes'] as $change){
  if(BranchFinanceReplica::supports($change['table']))$applier->applyRow($batch,$change);
  else{$part=$batch;$part['changes']=[$change];$catalog->apply($part);}
 }
 $applier->finishBatch($batch);
};
$r3=$in->accept($w3,$sourcePk,$na,$dispatch);$out->acknowledge($r3,$receiverPk);
$reverseRow=$to->get('financial_operations',$reversal);
check($reverseRow['reversal_of_unique']===$op&&$reverseRow['state']==='POSTED','derived reversal column computed by MySQL, not supplied to SQL');
check(BranchFinanceReplica::encode('financial_operations',$reverseRow)===BranchFinanceReplica::encode('financial_operations',$from->get('financial_operations',$reversal)),'exact full reversal row including derived source binding');
check(countEntries($to,$reversal)===2&&$to->get('catalog_items',$hall)!==null&&$out->pending()===[],'mixed dispatcher preserves ordering and defers balance check until complete batch');
check($in->accept($w3,$sourcePk,$na,$dispatch)===$r3&&countEntries($to,$reversal)===2,'mixed reversal duplicate no additional entries');
$notInPacket=$v['changes'][1];$notInPacket['op']='UPDATE';$notInPacket['before_version']=1;$notInPacket['after_version']=2;
$notInPacket['row']['row_version']=2;$notInPacket['row']['account_name']='Unsigned dispatcher substitution';
rejected(fn()=>$to->tx($org,fn()=>$applier->applyRow($v,$notInPacket)),'mixed dispatcher cannot apply a row absent from verified packet');
check($to->get('financial_accounts',$cost)['account_name']==='EXP-QA','unsigned substitution has no effect');
echo "Actual MySQL signed finance replica passed; engineering fixture only, no network/UI activation.\n";

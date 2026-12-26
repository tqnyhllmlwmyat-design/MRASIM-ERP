<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/../app/Booking.php';
require_once __DIR__.'/../app/Operations.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchBatchOutbox.php';
if(!is_file(__DIR__.'/BranchOperationsReplica.php'))throw new RuntimeException('RED: strict operations replica applier not implemented');
require_once __DIR__.'/BranchOperationsReplica.php';

function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function rejected(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function testKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $key):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$key))]);}
function openDb(string $port):Database{
 if(!ctype_digit($port))throw new RuntimeException('MySQL test endpoint missing');
 return new Database(['secret'=>bin2hex(random_bytes(32)),'db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);
}
$from=openDb((string)getenv('SYNC_QA_PORT_A'));$to=openDb((string)getenv('SYNC_QA_PORT_B'));
check($from->one('SELECT @@server_uuid AS s')['s']!==$to->one('SELECT @@server_uuid AS s')['s'],'distinct physical MySQL stores');
$org=newId();$a=newId();$b=newId();$booking=newId();$foreignBooking=newId();$cash=newId();$foreignCash=newId();$reviewer=newId();$requester=newId();
$central=hex(newId());$na=hex(newId());$nb=hex(newId());$root=testKey();$source=testKey();$receiver=testKey();
$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);$receiverPk=sodium_crypto_sign_publickey_from_secretkey($receiver);
foreach([$from,$to] as $db){
 $db->install();$db->tx(null,function()use($db,$org,$a,$b,$booking,$foreignBooking,$cash,$foreignCash,$reviewer,$requester){
  $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG4','display_name'=>'Operations replica org','public_slug'=>'operations-replica-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
  foreach([[$a,'A',$booking],[$b,'B',$foreignBooking]] as [$unit,$code,$id]){
   $db->insert('org_units',['id'=>$unit,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
   $db->insert('bookings',['id'=>$id,'org_id'=>$org,'unit_id'=>$unit,'booking_ref'=>'OPS-BOOK-'.$code,'source_channel'=>'DESK','event_type'=>'WEDDING','display_timezone'=>'UTC','state'=>'CONFIRMED'],'fixture');
  }
  foreach([[$a,$cash],[$b,$foreignCash]] as [$unit,$id])$db->insert('financial_accounts',['id'=>$id,'org_id'=>$org,'unit_id'=>$unit,'account_code'=>'CASH-QA','account_name'=>'Cash QA','account_kind'=>'CASH','currency_code'=>'USD','state'=>'ACTIVE'],'fixture');
  $db->insert('users',['id'=>$requester,'display_name'=>'Maker QA','state'=>'ACTIVE'],'fixture');
  $db->insert('users',['id'=>$reviewer,'display_name'=>'Reviewer QA','state'=>'ACTIVE'],'fixture');
 });
}
$m=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1],['branch'=>hex($b),'node'=>$nb,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
$from->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$from->get($t,$id)),$org,$na,1,1));
$to->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$to->get($t,$id)),$org,$central,1,1));
$applier=new BranchOperationsReplica($to,$m,$central);
$out=new BranchBatchOutbox($from,$m,$na,$central,$source,1);$in=new BranchBatchInbox($to,$m,$central,$receiver);
$actor='user:'.hex($requester);$supplier=newId();$doc=newId();$line=newId();$replacement=newId();$work=newId();$task=newId();$newTask=newId();$approval=newId();$delivery=newId();$series=newId();
$future='2027-04-03 16:00:00.000000';$issued='2026-12-26 00:00:10.000000';
$w1=$from->tx($org,function()use($from,$out,$org,$a,$booking,$supplier,$doc,$series,$line,$work,$task,$actor,$future){
 $s=$from->insert('suppliers',['id'=>$supplier,'org_id'=>$org,'managing_unit_id'=>$a,'supplier_code'=>'OP-QA','supplier_name'=>'Synthetic operations supplier','state'=>'ACTIVE','service_tags'=>['TASK'],'business_contact'=>['phone'=>'synthetic']],'fixture');
 $d=$from->insert('documents',['id'=>$doc,'org_id'=>$org,'unit_id'=>$a,'booking_id'=>$booking,'doc_kind'=>'QUOTE','series_id'=>$series,'revision_no'=>1,'state'=>'DRAFT','currency_code'=>'USD','total_amount'=>'25.1250','due_at'=>$future,'template_version'=>'1','party_snapshot'=>['version'=>'1'],'terms_snapshot'=>['version'=>'1']],$actor);
 $l=$from->insert('document_lines',['id'=>$line,'org_id'=>$org,'document_id'=>$doc,'line_no'=>1,'line_kind'=>'SERVICE','description_snapshot'=>'Original draft service','unit_code'=>'ITEM','quantity'=>'1.000','unit_price'=>'25.1250','net_amount'=>'25.1250'],$actor);
 $w=$from->insert('work_orders',['id'=>$work,'org_id'=>$org,'unit_id'=>$a,'booking_id'=>$booking,'order_no'=>'OP-ORDER-QA','work_kind'=>'INTERNAL_TASK','title'=>'Synthetic task','specification'=>'Synthetic requirements','state'=>'DRAFT','due_at'=>$future],$actor);
 $t=$from->insert('work_order_lines',['id'=>$task,'org_id'=>$org,'work_order_id'=>$work,'line_no'=>1,'line_kind'=>'SERVICE','description'=>'Old task','unit_code'=>'ITEM','quantity_ordered'=>'1.000','state'=>'OPEN'],$actor);
 return $out->enqueue(hex(newId()),[BranchOperationsReplica::change('suppliers',null,$s),BranchOperationsReplica::change('documents',null,$d),BranchOperationsReplica::change('document_lines',null,$l),BranchOperationsReplica::change('work_orders',null,$w),BranchOperationsReplica::change('work_order_lines',null,$t)]);
});
check($to->get('documents',$doc)===null&&$to->get('work_orders',$work)===null,'target unchanged before delivery');
$r1=$in->accept($w1,$sourcePk,$na,$applier->apply(...));$out->acknowledge($r1,$receiverPk);
foreach([['suppliers',$supplier],['documents',$doc],['document_lines',$line],['work_orders',$work],['work_order_lines',$task]] as [$table,$id])check(BranchOperationsReplica::publicRow($table,$to->get($table,$id))===BranchOperationsReplica::publicRow($table,$from->get($table,$id)),'exact complete replica '.$table);
check($in->accept($w1,$sourcePk,$na,$applier->apply(...))===$r1&&(int)$to->get('documents',$doc)['row_version']===1,'duplicate signed replay has no effect');
$w2=$from->tx($org,function()use($from,$out,$org,$doc,$line,$replacement,$work,$task,$newTask,$actor){
 $old=$from->get('document_lines',$line);$oldT=$from->get('work_order_lines',$task);
 $from->deleteEditableLines('document_lines',$org,$doc,$actor);$from->deleteEditableLines('work_order_lines',$org,$work,$actor);
 $l=$from->insert('document_lines',['id'=>$replacement,'org_id'=>$org,'document_id'=>$doc,'line_no'=>1,'line_kind'=>'SERVICE','description_snapshot'=>'New draft service','unit_code'=>'ITEM','quantity'=>'1.250','unit_price'=>'20.1000','net_amount'=>'25.1250'],$actor);
 $t=$from->insert('work_order_lines',['id'=>$newTask,'org_id'=>$org,'work_order_id'=>$work,'line_no'=>1,'line_kind'=>'SERVICE','description'=>'New task','unit_code'=>'ITEM','quantity_ordered'=>'1.250','state'=>'OPEN'],$actor);
 return $out->enqueue(hex(newId()),[BranchOperationsReplica::change('document_lines',$old,null),BranchOperationsReplica::change('work_order_lines',$oldT,null),BranchOperationsReplica::change('document_lines',null,$l),BranchOperationsReplica::change('work_order_lines',null,$t)]);
});
$r2=$in->accept($w2,$sourcePk,$na,$applier->apply(...));$out->acknowledge($r2,$receiverPk);
check($to->get('document_lines',$line)===null&&$to->get('work_order_lines',$task)===null,'editable child deletion applied as atomic replacement');
check((int)$to->one("SELECT COUNT(*) n FROM audit_events WHERE org_id=? AND event_kind='PURGE' AND record_version=2 AND entity_id IN (?,?)",[bytes($org),bytes($line),bytes($task)])['n']===2,'exact durable tombstone per deleted child');
check($to->get('document_lines',$replacement)['quantity']==='1.250'&&$to->get('document_lines',$replacement)['unit_price']==='20.1000','decimal scale preserved');
$beforeIssue=BranchChangeBatch::verify($w2,$sourcePk,$m,$central,$na);
$fake=$beforeIssue;$fake['seq']=3;$fake['batch_id']=hex(newId());$fake['previous_sha256']=hash('sha256',$w2);
$copy=BranchOperationsReplica::publicRow('document_lines',$to->get('document_lines',$replacement));$copy['id']=hex($line);$copy['line_no']=2;
$fake['changes']=[['table'=>'document_lines','id'=>hex($line),'op'=>'INSERT','before_version'=>0,'after_version'=>1,'row'=>$copy]];
rejected(fn()=>$in->accept(BranchChangeBatch::sign($fake,$source),$sourcePk,$na,$applier->apply(...)),'tombstone resurrection refused even while draft parent editable');

$w3=$from->tx($org,function()use($from,$out,$org,$a,$doc,$replacement,$work,$approval,$requester,$reviewer,$actor,$issued){
 $old=$from->get('documents',$doc);$party=['version'=>'1'];$terms=['version'=>'1','currency_code'=>'USD'];$number='QT-A-2026-000001';
 $digest=hash('sha256',packJson(['number'=>$number,'issued_at'=>$issued,'kind'=>'QUOTE','revision'=>1,'due_at'=>$old['due_at'],'currency'=>'USD','total_amount'=>'25.1250','party'=>$party,'terms'=>$terms,'lines'=>[bookingDocIssuedLineData($from->get('document_lines',$replacement))]]),true);
 $d=$from->update('documents',$old,['state'=>'ISSUED','issuer_year'=>2026,'number_seq'=>1,'document_no'=>$number,'issued_at'=>$issued,'party_snapshot'=>$party,'terms_snapshot'=>$terms,'content_digest'=>$digest],$actor);
 $oldW=$from->get('work_orders',$work);$w=$from->update('work_orders',$oldW,['state'=>'ISSUED','issued_at'=>$issued],$actor);
 $p=$from->insert('approvals',['id'=>$approval,'org_id'=>$org,'unit_id'=>$a,'target_document_id'=>$doc,'decision_kind'=>'QUOTE_ACCEPT','chain_id'=>newId(),'step_no'=>1,'attempt_no'=>1,'is_final_step'=>1,'target_version'=>$d['row_version'],'subject_digest'=>$digest,'policy_snapshot'=>['version'=>'1','acceptance'=>'STAFF_RECORD'],'request_summary'=>['document_no'=>$number,'document_kind'=>'QUOTE','evidence_id'=>null],'requested_by_user_id'=>$requester,'decided_by_user_id'=>$reviewer,'state'=>'APPROVED','decided_at'=>$issued,'authorized_amount'=>'25.1250','currency_code'=>'USD'],$actor);
 return $out->enqueue(hex(newId()),[BranchOperationsReplica::change('documents',$old,$d),BranchOperationsReplica::change('work_orders',$oldW,$w),BranchOperationsReplica::change('approvals',null,$p)]);
});
$r3=$in->accept($w3,$sourcePk,$na,$applier->apply(...));$out->acknowledge($r3,$receiverPk);
check($to->get('documents',$doc)['document_no']==='QT-A-2026-000001'&&hash_equals($from->get('documents',$doc)['content_digest'],$to->get('documents',$doc)['content_digest']),'issued numbering and binary source content digest preserved');
check(hash_equals($to->get('documents',$doc)['content_digest'],$to->get('approvals',$approval)['subject_digest']),'document acceptance is bound to exact issued content');
$v=BranchChangeBatch::verify($w3,$sourcePk,$m,$central,$na);
function forged(array $prior,string $wire,array $changes,string $secret):string{
 $prior['seq']++;$prior['batch_id']=hex(newId());$prior['previous_sha256']=hash('sha256',$wire);$prior['changes']=$changes;
 return BranchChangeBatch::sign($prior,$secret);
}
$issuedRow=BranchOperationsReplica::publicRow('documents',$to->get('documents',$doc));$issuedRow['row_version']=3;$issuedRow['document_no']='QT-A-2026-000099';
$edit=['table'=>'documents','id'=>hex($doc),'op'=>'UPDATE','before_version'=>2,'after_version'=>3,'row'=>$issuedRow];
rejected(fn()=>$in->accept(forged($v,$w3,[$edit],$source),$sourcePk,$na,$applier->apply(...)),'forged signed issued numbering change rejected');
$edit=['table'=>'document_lines','id'=>hex($replacement),'op'=>'DELETE','before_version'=>1,'after_version'=>2,'row'=>null];
rejected(fn()=>$in->accept(forged($v,$w3,[$edit],$source),$sourcePk,$na,$applier->apply(...)),'delete of issued document line rejected');
$edit=$v['changes'][2];$edit['id']=hex(newId());$edit['row']['id']=$edit['id'];$edit['row']['chain_id']=hex(newId());$edit['row']['subject_digest']=str_repeat('a',64);
rejected(fn()=>$in->accept(forged($v,$w3,[$edit],$source),$sourcePk,$na,$applier->apply(...)),'forged acceptance digest mismatch rejected');
$edit=['table'=>'document_lines','id'=>hex($line),'op'=>'INSERT','before_version'=>0,'after_version'=>1,'row'=>BranchOperationsReplica::publicRow('document_lines',$from->get('document_lines',$replacement))];$edit['row']['id']=hex($line);$edit['row']['line_no']=2;
rejected(fn()=>$in->accept(forged($v,$w3,[$edit],$source),$sourcePk,$na,$applier->apply(...)),'tombstoned child cannot be recreated');
$edit=$v['changes'][1];$edit['row']['booking_id']=hex($foreignBooking);$edit['before_version']=2;$edit['after_version']=3;$edit['row']['row_version']=3;
rejected(fn()=>$in->accept(forged($v,$w3,[$edit],$source),$sourcePk,$na,$applier->apply(...)),'signed cross-branch parent rejected');
$secretRow=$from->get('suppliers',$supplier);$secretRow['beneficiary_ref']='synthetic-private-ref';
rejected(fn()=>BranchOperationsReplica::publicRow('suppliers',$secretRow),'non-null private beneficiary reference fails closed');
rejected(fn()=>$applier->apply($v),'outside managed transaction refused');
$w4=$from->tx($org,function()use($from,$out,$org,$a,$work,$newTask,$delivery,$requester,$actor,$issued){
 $a0=$from->get('work_orders',$work);$a1=$from->update('work_orders',$a0,['state'=>'IN_PROGRESS'],$actor);
 $l0=$from->get('work_order_lines',$newTask);$l1=$from->update('work_order_lines',$l0,['state'=>'SUBMITTED'],$actor);
 $summary=['version'=>1,'work_order_id'=>hex($work),'order_no'=>$a1['order_no'],'title'=>$l1['description'],'quantity'=>'1.250','proofs'=>[],'note'=>'synthetic','delivered_at'=>$issued];
 $p=$from->insert('approvals',['id'=>$delivery,'org_id'=>$org,'unit_id'=>$a,'target_line_id'=>$newTask,'decision_kind'=>'DELIVERY_ACCEPT','chain_id'=>newId(),'step_no'=>1,'attempt_no'=>1,'is_final_step'=>1,'target_version'=>$l1['row_version'],'subject_digest'=>workDeliveryDigest($a1,$l1,$summary),'policy_snapshot'=>['version'=>1,'independent_receiver'=>true],'request_summary'=>$summary,'requested_by_user_id'=>$requester,'state'=>'PENDING','submitted_quantity'=>'1.250','evidence_delivered_at'=>$issued],$actor);
 $a2=$from->update('work_orders',$a1,['state'=>'SUBMITTED'],$actor);
 return $out->enqueue(hex(newId()),[BranchOperationsReplica::change('work_orders',$a0,$a1),BranchOperationsReplica::change('work_order_lines',$l0,$l1),BranchOperationsReplica::change('approvals',null,$p),BranchOperationsReplica::change('work_orders',$a1,$a2)]);
});
$r4=$in->accept($w4,$sourcePk,$na,$applier->apply(...));$out->acknowledge($r4,$receiverPk);
check($to->get('work_orders',$work)['state']==='SUBMITTED'&&$to->get('approvals',$delivery)['state']==='PENDING','ordered work submit and linked approval converge');
$v4=BranchChangeBatch::verify($w4,$sourcePk,$m,$central,$na);$p=$to->get('approvals',$delivery);$wire=BranchOperationsReplica::publicRow('approvals',$p);$wire['state']='APPROVED';$wire['decided_by_user_id']=hex($requester);$wire['decided_at']=$issued;$wire['row_version']=2;
$bad=['table'=>'approvals','id'=>hex($delivery),'op'=>'UPDATE','before_version'=>1,'after_version'=>2,'row'=>$wire];
rejected(fn()=>$in->accept(forged($v4,$w4,[$bad],$source),$sourcePk,$na,$applier->apply(...)),'self-approved independent work inspection rejected');
$bad=$v4['changes'][2];$bad['id']=hex(newId());$bad['row']['id']=$bad['id'];$bad['row']['chain_id']=hex(newId());$bad['row']['state']='APPROVED';$bad['row']['policy_snapshot']='{"version": 1}';$bad['row']['decided_by_user_id']=hex($requester);$bad['row']['decided_at']=$issued;
rejected(fn()=>$in->accept(forged($v4,$w4,[$bad],$source),$sourcePk,$na,$applier->apply(...)),'direct manufactured delivery decision rejected');
check($out->pending()===[]&&$to->get('approvals',$delivery)['state']==='PENDING','all legitimate batches acknowledged and failed packets make no change');
$cashApproval=newId();
$w5=$from->tx($org,function()use($from,$out,$org,$a,$work,$newTask,$delivery,$reviewer,$cash,$cashApproval,$requester,$actor,$issued){
 $p0=$from->get('approvals',$delivery);$p1=$from->update('approvals',$p0,['state'=>'APPROVED','decided_at'=>$issued,'decided_by_user_id'=>$reviewer,'accepted_quantity'=>'1.250'],$actor);
 $l0=$from->get('work_order_lines',$newTask);$l1=$from->update('work_order_lines',$l0,['state'=>'ACCEPTED','checked_at'=>$issued],$actor);
 $w0=$from->get('work_orders',$work);$w1=$from->update('work_orders',$w0,['state'=>'DELIVERED','completed_at'=>$issued],$actor);
 $l2=$from->update('work_order_lines',$l1,['state'=>'CLOSED'],$actor);$w2=$from->update('work_orders',$w1,['state'=>'CLOSED','closed_at'=>$issued],$actor);
 $summary=['version'=>1,'account_id'=>hex($cash),'account_name'=>'Cash QA','currency'=>'USD','from'=>'2026-12-25 12:00:00.000000','to'=>$issued,'counted_amount'=>'0.0000','book_balance'=>'0.0000','period_debit'=>'0.0000','period_credit'=>'0.0000','difference'=>'0.0000','reason'=>''];
 $c=$from->insert('approvals',['id'=>$cashApproval,'org_id'=>$org,'unit_id'=>$a,'target_unit_id'=>$a,'decision_kind'=>'CASH_CLOSE','chain_id'=>newId(),'step_no'=>1,'attempt_no'=>1,'is_final_step'=>1,'target_version'=>1,'subject_digest'=>finCashDigest($summary),'policy_snapshot'=>['version'=>1,'independent_reviewer'=>true],'request_summary'=>$summary,'requested_by_user_id'=>$requester,'state'=>'PENDING','authorized_amount'=>'0.0000','currency_code'=>'USD'],$actor);
 return $out->enqueue(hex(newId()),[BranchOperationsReplica::change('approvals',$p0,$p1),BranchOperationsReplica::change('work_order_lines',$l0,$l1),BranchOperationsReplica::change('work_orders',$w0,$w1),BranchOperationsReplica::change('work_order_lines',$l1,$l2),BranchOperationsReplica::change('work_orders',$w1,$w2),BranchOperationsReplica::change('approvals',null,$c)]);
});
$r5=$in->accept($w5,$sourcePk,$na,$applier->apply(...));$out->acknowledge($r5,$receiverPk);
check($to->get('work_orders',$work)['state']==='CLOSED'&&$to->get('work_order_lines',$newTask)['state']==='CLOSED'&&$to->get('approvals',$delivery)['state']==='APPROVED','independently approved work closure converges');
check($to->get('approvals',$cashApproval)['target_unit_id']===$a,'same branch cash-close request replicated');
$v5=BranchChangeBatch::verify($w5,$sourcePk,$m,$central,$na);
$bad=$v5['changes'][5];$bad['id']=hex(newId());$bad['row']['id']=$bad['id'];$bad['row']['chain_id']=hex(newId());
$summary=unpackJson($bad['row']['request_summary']);$summary['account_id']=hex($foreignCash);$bad['row']['request_summary']=packJson($summary);$bad['row']['subject_digest']=hex(finCashDigest($summary));
rejected(fn()=>$in->accept(forged($v5,$w5,[$bad],$source),$sourcePk,$na,$applier->apply(...)),'foreign cash account rejected even with valid signed digest');
$bad=$v5['changes'][5];$bad['id']=hex(newId());$bad['row']['id']=$bad['id'];$bad['row']['chain_id']=hex(newId());$bad['row']['decision_kind']='UNIT_MOVE';
rejected(fn()=>$in->accept(forged($v5,$w5,[$bad],$source),$sourcePk,$na,$applier->apply(...)),'central-only unit-move approval not loosened');
$old=$to->get('work_orders',$work);$wire=BranchOperationsReplica::publicRow('work_orders',$old);$wire['title']='Changed after closure';$wire['row_version']=(int)$old['row_version']+1;
$bad=['table'=>'work_orders','id'=>hex($work),'op'=>'UPDATE','before_version'=>(int)$old['row_version'],'after_version'=>$wire['row_version'],'row'=>$wire];
rejected(fn()=>$in->accept(forged($v5,$w5,[$bad],$source),$sourcePk,$na,$applier->apply(...)),'closed work order tampering refused');

$draft=$to->get('documents',$doc);$new=BranchOperationsReplica::publicRow('documents',$draft);$new['id']=hex(newId());$new['series_id']=hex(newId());$new['row_version']=1;$new['state']='DRAFT';foreach(['issuer_year','number_seq','document_no','issued_at','content_digest'] as $key)$new[$key]=null;
$bad1=['table'=>'documents','id'=>$new['id'],'op'=>'INSERT','before_version'=>0,'after_version'=>1,'row'=>$new];
$new['state']='ISSUED';$new['issuer_year']=2026;$new['number_seq']=99;$new['document_no']='QT-A-2026-000099';$new['issued_at']=$issued;$new['content_digest']=str_repeat('3',64);$new['row_version']=2;
$bad2=['table'=>'documents','id'=>$new['id'],'op'=>'UPDATE','before_version'=>1,'after_version'=>2,'row'=>$new];
rejected(fn()=>$in->accept(forged($v5,$w5,[$bad1,$bad2],$source),$sourcePk,$na,$applier->apply(...)),'empty fabricated issued document and numbering gap rejected atomically');
check($to->get('documents',requireId($new['id']))===null,'rejected issue rolls back preceding draft insertion');
$nextWork=newId();$nextLine=newId();
$w6=$from->tx($org,function()use($from,$out,$org,$a,$booking,$supplier,$nextWork,$nextLine,$reviewer,$actor,$future,$issued){
 $s0=$from->get('suppliers',$supplier);$s1=$from->update('suppliers',$s0,['state'=>'ARCHIVED'],$actor);$s2=$from->update('suppliers',$s1,['state'=>'ACTIVE'],$actor);
 $w0=$from->insert('work_orders',['id'=>$nextWork,'org_id'=>$org,'unit_id'=>$a,'booking_id'=>$booking,'order_no'=>'OP-ORDER-QA-2','work_kind'=>'INTERNAL_TASK','title'=>'Reassignable task','specification'=>'Synthetic','state'=>'ISSUED','issued_at'=>$issued,'due_at'=>$future],$actor);
 $l=$from->insert('work_order_lines',['id'=>$nextLine,'org_id'=>$org,'work_order_id'=>$nextWork,'line_no'=>1,'line_kind'=>'TASK','description'=>'Reassignable task','unit_code'=>'ITEM','quantity_ordered'=>'1.000','state'=>'OPEN'],$actor);
 $w1=$from->update('work_orders',$w0,['state'=>'IN_PROGRESS'],$actor);$w2=$from->update('work_orders',$w1,['assignee_user_id'=>$reviewer],$actor);
 return $out->enqueue(hex(newId()),[BranchOperationsReplica::change('suppliers',$s0,$s1),BranchOperationsReplica::change('suppliers',$s1,$s2),BranchOperationsReplica::change('work_orders',null,$w0),BranchOperationsReplica::change('work_order_lines',null,$l),BranchOperationsReplica::change('work_orders',$w0,$w1),BranchOperationsReplica::change('work_orders',$w1,$w2)]);
});
$r6=$in->accept($w6,$sourcePk,$na,$applier->apply(...));$out->acknowledge($r6,$receiverPk);
check($to->get('suppliers',$supplier)['state']==='ACTIVE'&&(int)$to->get('suppliers',$supplier)['row_version']===3,'valid supplier reactivation converges');
check($to->get('work_orders',$nextWork)['assignee_user_id']===$reviewer&&(int)$to->get('work_orders',$nextWork)['row_version']===3,'valid active internal reassignment converges');
$v6=BranchChangeBatch::verify($w6,$sourcePk,$m,$central,$na);$badRow=BranchOperationsReplica::publicRow('work_order_lines',$to->get('work_order_lines',$nextLine));$badRow['state']='CLOSED';$badRow['row_version']=2;
$bad=['table'=>'work_order_lines','id'=>hex($nextLine),'op'=>'UPDATE','before_version'=>1,'after_version'=>2,'row'=>$badRow];
rejected(fn()=>$in->accept(forged($v6,$w6,[$bad],$source),$sourcePk,$na,$applier->apply(...)),'unfinished required internal line closure refused');
echo "Actual MySQL operations replica fixture passed; no UI or network activation claim.\n";

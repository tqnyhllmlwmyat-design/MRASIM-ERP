<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchBatchOutbox.php';
require_once __DIR__.'/BranchContactSeal.php';
if(!is_file(__DIR__.'/BranchBookingReplica.php'))throw new RuntimeException('RED: booking/calendar replica applier not implemented');
require_once __DIR__.'/BranchBookingReplica.php';
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function rejected(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function testKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function openDb(string $port,array $secret):Database{return new Database($secret+['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);}
$srcConfig=['secret'=>bin2hex(random_bytes(32))];$dstConfig=['secret'=>bin2hex(random_bytes(32))];
$from=openDb((string)getenv('SYNC_QA_PORT_A'),$srcConfig);$to=openDb((string)getenv('SYNC_QA_PORT_B'),$dstConfig);
$org=newId();$a=newId();$b=newId();$hall=newId();$otherHall=newId();$booking=newId();$block=newId();$group=newId();
$central=hex(newId());$na=hex(newId());$nb=hex(newId());$root=testKey();$source=testKey();$receiver=testKey();
$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);$receiverPk=sodium_crypto_sign_publickey_from_secretkey($receiver);
foreach([$from,$to] as $db){
 $db->install();$db->tx(null,function()use($db,$org,$a,$b,$hall,$otherHall){
  $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG3','display_name'=>'Booking replica org','public_slug'=>'booking-replica-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
  foreach([[$a,'A',$hall],[$b,'B',$otherHall]] as [$unit,$code,$rid]){
   $db->insert('org_units',['id'=>$unit,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
   $db->insert('catalog_items',['id'=>$rid,'org_id'=>$org,'unit_id'=>$unit,'item_kind'=>'HALL','item_code'=>'H-'.$code,'name'=>$code,'state'=>'ACTIVE'],'fixture');
  }
 });
}
$m=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1],['branch'=>hex($b),'node'=>$nb,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
$from->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$from->get($t,$id)),$org,$na,1,1));
$to->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$to->get($t,$id)),$org,$central,1,1));
$out=new BranchBatchOutbox($from,$m,$na,$central,$source,1);$in=new BranchBatchInbox($to,$m,$central,$receiver);
$apply=new BranchBookingReplica($to,$m,$central,$receiver,$dstConfig);
$scope=['org'=>hex($org),'sender'=>$na,'recipient'=>$central,'partition'=>hex($a),'epoch'=>1];
$contact=['name'=>'Synthetic booking party','phone'=>'+967700000000','email'=>'guest@qa.invalid'];
$begin='2027-01-12 17:00:00.000000';$end='2027-01-12 19:00:00.000000';
$w1=$from->tx($org,function()use($from,$out,$org,$a,$hall,$booking,$block,$group,$contact,$srcConfig,$receiverPk,$scope,$begin,$end){
 $record=$from->insert('bookings',['id'=>$booking,'org_id'=>$org,'unit_id'=>$a,'booking_ref'=>'BOOK-REPLICA-QA','guest_contact_encrypted'=>encryptLocal($srcConfig,packJson($contact)),
   'source_channel'=>'DESK','event_type'=>'WEDDING','expected_guests'=>45,'event_start_at'=>$begin,'event_end_at'=>$end,'display_timezone'=>'UTC','state'=>'CONFIRMED','deposit_required'=>'0.0000','deposit_currency'=>'USD','confirmed_at'=>utc()],'user:fixture');
 $allocation=$from->insert('calendar_blocks',['id'=>$block,'org_id'=>$org,'unit_id'=>$a,'resource_id'=>$hall,'booking_id'=>$booking,'allocation_group_id'=>$group,'block_kind'=>'CONFIRMED','state'=>'ACTIVE',
    'use_from'=>$begin,'use_to'=>$end,'busy_from'=>$begin,'busy_to'=>$end,'capacity_used'=>45],'user:fixture');
 return $out->enqueue(hex(newId()),[
 BranchBookingReplica::change('bookings',null,$record,$srcConfig,$receiverPk,$scope),
 BranchBookingReplica::change('calendar_blocks',null,$allocation,$srcConfig,$receiverPk,$scope),
 ]);
});
$v=BranchChangeBatch::verify($w1,$sourcePk,$m,$central,$na);
check($to->get('bookings',$booking)===null&&$to->get('calendar_blocks',$block)===null,'booking and allocation absent until reconnection');
check(!str_contains(packJson($v),$contact['name'])&&!str_contains(packJson($v),$contact['email'])&&isset($v['changes'][0]['contact_box'])&&!array_key_exists('guest_contact_encrypted',$v['changes'][0]['row']),'contact transmitted only sealed, never source cipher/plaintext');
$r1=$in->accept($w1,$sourcePk,$na,$apply->apply(...));$out->acknowledge($r1,$receiverPk);
$br=$to->get('bookings',$booking);$cr=$to->get('calendar_blocks',$block);
check(BranchBookingReplica::publicRow('bookings',$br)===BranchBookingReplica::publicRow('bookings',$from->get('bookings',$booking))&&BranchBookingReplica::publicRow('calendar_blocks',$cr)===BranchBookingReplica::publicRow('calendar_blocks',$from->get('calendar_blocks',$block)),'booking and reservation interval exactly replicate atomically');
check(unpackJson(decryptLocal($dstConfig,$br['guest_contact_encrypted']))===$contact&&$br['guest_contact_encrypted']!==$from->get('bookings',$booking)['guest_contact_encrypted'],'guest contact reencrypted under distinct receiving app key');
check($in->accept($w1,$sourcePk,$na,$apply->apply(...))===$r1&&(int)$to->get('bookings',$booking)['row_version']===1,'booking replay idempotent');
$bad=$v;$bad['seq']=2;$bad['batch_id']=hex(newId());$bad['previous_sha256']=hash('sha256',$w1);$bad['changes']=[$v['changes'][1]];
$bad['changes'][0]['id']=hex(newId());$bad['changes'][0]['row']['id']=$bad['changes'][0]['id'];$bad['changes'][0]['row']['allocation_group_id']=hex(newId());
rejected(fn()=>$in->accept(BranchChangeBatch::sign($bad,$source),$sourcePk,$na,$apply->apply(...)),'overlapping confirmed reservation rejected even in signed batch');
$bad['changes'][0]['row']['resource_id']=hex($otherHall);
rejected(fn()=>$in->accept(BranchChangeBatch::sign($bad,$source),$sourcePk,$na,$apply->apply(...)),'foreign allocation resource rejected');
$w2=$from->tx($org,function()use($from,$out,$booking,$block,$srcConfig,$receiverPk,$scope){
 $old=$from->get('bookings',$booking);$record=$from->update('bookings',$old,['state'=>'CANCELLED','cancelled_at'=>utc()],'user:fixture');
 $prior=$from->get('calendar_blocks',$block);$allocation=$from->update('calendar_blocks',$prior,['state'=>'RELEASED','released_at'=>utc()],'user:fixture');
 return $out->enqueue(hex(newId()),[BranchBookingReplica::change('bookings',$old,$record,$srcConfig,$receiverPk,$scope),BranchBookingReplica::change('calendar_blocks',$prior,$allocation,$srcConfig,$receiverPk,$scope)]);
});
$r2=$in->accept($w2,$sourcePk,$na,$apply->apply(...));$out->acknowledge($r2,$receiverPk);
check($to->get('bookings',$booking)['state']==='CANCELLED'&&$to->get('calendar_blocks',$block)['state']==='RELEASED'&&$out->pending()===[],'booking cancellation and allocation release converge as atomic batch after rejected conflicting packets');
echo "MySQL booking/calendar + sealed contact pilot passed, not UI or product activation.\n";

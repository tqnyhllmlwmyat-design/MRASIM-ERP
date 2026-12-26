<?php
declare(strict_types=1);
// Engineering remote authority regression, not a product acceptance / UI claim.
// Two real disposable MySQL stores. Public availability and booking action are
// exact product functions, while generated rows and signed handoff are fixtures.
require_once __DIR__.'/../src/app/Auth.php';
require_once __DIR__.'/../src/app/Booking.php';
require_once __DIR__.'/../src/sync/BranchReplicaDispatcher.php';
require_once __DIR__.'/../src/sync/BranchWriteFence.php';
require_once __DIR__.'/../src/sync/BranchBatchInbox.php';
require_once __DIR__.'/../src/sync/BranchBatchOutbox.php';
function ck(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function keypair():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function pub(string $sk):string{return sodium_crypto_sign_publickey_from_secretkey($sk);}
function sig(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function openDB(string $port):Database{return new Database(['secret'=>bin2hex(random_bytes(32)),'db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);}
$branchDb=openDB((string)getenv('SYNC_QA_PORT_A'));$centralDb=openDB((string)getenv('SYNC_QA_PORT_B'));
ck($branchDb->one('SELECT @@server_uuid s')['s']!==$centralDb->one('SELECT @@server_uuid s')['s'],'two actual distinct disposable physical database servers');
$org=newId();$unit=newId();$hall=newId();$customer=newId();$booking=newId();$block=newId();$group=newId();
$center=hex(newId());$branch=hex(newId());$rk=keypair();$bk=keypair();$ckey=keypair();
$initialPublication=utc();
foreach([$branchDb,$centralDb] as $db){
 $db->install();$db->tx(null,function()use($db,$org,$unit,$hall,$initialPublication){
  $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'GAPQA','display_name'=>'Synthetic organization','state'=>'ACTIVE','public_slug'=>'availability-gap-qa','public_listing'=>1,'timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30,'booking_policy'=>['modules'=>['customers'=>true,'suppliers'=>true]]],'fixture');
  $db->insert('org_units',['id'=>$unit,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Synthetic branch A','state'=>'ACTIVE','public_listing'=>1],'fixture');
  $db->insert('catalog_items',['id'=>$hall,'org_id'=>$org,'unit_id'=>$unit,'item_kind'=>'HALL','item_code'=>'HALL-QA','name'=>'Synthetic published hall','state'=>'ACTIVE','is_public'=>1,'published_at'=>$initialPublication,'created_at'=>$initialPublication,'capacity'=>100],'fixture');
 });
}
$centralDb->tx($org,fn()=>$centralDb->insert('users',['id'=>$customer,'display_name'=>'Synthetic Customer','email_normalized'=>'customer@qa.invalid','state'=>'ACTIVE'],'fixture'));
$from=time()+86400*7;$to=$from+3600;
$data=['resource_id'=>hex($hall),'start'=>gmdate('Y-m-d\TH:i:s\Z',$from),'end'=>gmdate('Y-m-d\TH:i:s\Z',$to),'expected_guests'=>10];
$response=function(Database $db)use($data):array{$_SESSION=[];return bookingAvailability(new Context($db),$data);};
$available=fn(Database $db):bool=>$response($db)['available'];
$remoteUnknown=function(Database $db)use($response):bool{
 $v=$response($db);return $v['available']===false&&($v['authority_status']??null)==='REMOTE_UNVERIFIED'&&is_string($v['reason']??null)&&$v['reason']!==''&&isset($v['timezone'],$v['start'],$v['end'],$v['capacity']);
};
$public=function(Database $db)use($hall):bool{$_SESSION=[];return in_array(hex($hall),array_column((new Context($db))->publicInfo()['items'],'id'),true);};
$legacy=$response($centralDb);ck($legacy['available']===true&&!array_key_exists('authority_status',$legacy),'unfenced same-store existing boolean response shape unchanged');
$m=BranchAuthorityManifest::verify(sig(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$center,'branches'=>[['branch'=>hex($unit),'node'=>$branch,'epoch'=>1]]],$rk),pub($rk),hex($org));
$branchDb->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$branchDb->get($t,$id)),$org,$branch,1,1));
$centralDb->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$centralDb->get($t,$id)),$org,$center,1,1));
$out=new BranchBatchOutbox($branchDb,$m,$branch,$center,$bk,1);$in=new BranchBatchInbox($centralDb,$m,$center,$ckey);
$applier=new BranchReplicaDispatcher($centralDb,$m,$center,$ckey,$centralDb->config);
$scope=['org'=>hex($org),'sender'=>$branch,'recipient'=>$center,'partition'=>hex($unit),'epoch'=>1];
ck($remoteUnknown($centralDb)&&$available($branchDb)&&$public($centralDb)&&$public($branchDb),'remote-authoritative central slot is unverified while local authority keeps real availability');
$w1=$branchDb->tx($org,function()use($branchDb,$out,$org,$unit,$hall,$booking,$block,$group,$scope,$ckey,$from,$to){
 // Engineering-only local confirmed booking fixture under exact branch fence,
 // one atomic signed outbox batch. No center business row mutation.
 $record=$branchDb->insert('bookings',['id'=>$booking,'org_id'=>$org,'unit_id'=>$unit,'booking_ref'=>'SYNTHETIC-GAP-QA','guest_contact_encrypted'=>encryptLocal($branchDb->config,packJson(['name'=>'Synthetic guest','phone'=>'+967700000000','email'=>'guest@qa.invalid'])),'source_channel'=>'DESK','event_type'=>'WEDDING','expected_guests'=>10,'event_start_at'=>utc($from),'event_end_at'=>utc($to),'display_timezone'=>'UTC','state'=>'CONFIRMED','deposit_required'=>'0.0000','deposit_currency'=>'USD','confirmed_at'=>utc()],'fixture');
 $allocation=$branchDb->insert('calendar_blocks',['id'=>$block,'org_id'=>$org,'unit_id'=>$unit,'resource_id'=>$hall,'booking_id'=>$booking,'allocation_group_id'=>$group,'block_kind'=>'CONFIRMED','state'=>'ACTIVE','use_from'=>utc($from),'use_to'=>utc($to),'busy_from'=>utc($from),'busy_to'=>utc($to),'capacity_used'=>10],'fixture');
 return $out->enqueue(hex(newId()),[BranchBookingReplica::change('bookings',null,$record,$branchDb->config,pub($ckey),$scope),BranchBookingReplica::change('calendar_blocks',null,$allocation,$branchDb->config,pub($ckey),$scope)]);
});
ck($centralDb->get('bookings',$booking)===null&&count($out->pending())===1,'disconnected branch outbox pending; central has no booking replica yet');
ck(!$available($branchDb)&&$remoteUnknown($centralDb),'disconnected central never claims available while authoritative branch slot occupied');
$_SESSION=[];$session=$centralDb->tx($org,fn()=>authCreateSession($centralDb,$centralDb->get('users',$customer),false));authActivateSession($session);$ctx=new Context($centralDb);ck($ctx->user['id']===$customer,'genuine customer authorized in central local session, not an external credential replication');
$before=(int)$centralDb->one('SELECT COUNT(*) n FROM bookings')['n'];
try{$centralDb->tx($org,fn()=>bookingAction($ctx,'booking.create',null,null,$data+['draft'=>true]));throw new RuntimeException('Center accepted branch-owned booking unexpectedly');}
catch(Fault $e){ck($e->status===403&&str_contains($e->getMessage(),'مرجعية كتابة'),'real central customer booking action fails exact branch authority fence (not UI bypass)');}
ck((int)$centralDb->one('SELECT COUNT(*) n FROM bookings')['n']===$before,'failed central customer write has no persisted booking');
$receipt=$in->accept($w1,pub($bk),$branch,$applier->apply(...));$out->acknowledge($receipt,pub($ckey));
ck($remoteUnknown($centralDb)&&!$available($branchDb)&&$out->pending()===[],'signed reconnect acknowledges queue, central replica still not an authoritative availability check');
ck($in->accept($w1,pub($bk),$branch,$applier->apply(...))===$receipt&&(int)$centralDb->one('SELECT COUNT(*) n FROM bookings')['n']===1,'repeat batch cannot double-create booking');
$w2=$branchDb->tx($org,function()use($branchDb,$out,$hall){
 $old=$branchDb->get('catalog_items',$hall);$new=$branchDb->update('catalog_items',$old,['is_public'=>0,'published_at'=>null],'fixture');
 return $out->enqueue(hex(newId()),[BranchCatalogReplica::change($old,$new)]);
});
ck(!$public($branchDb)&&$public($centralDb)&&$remoteUnknown($centralDb),'disconnected stale publication remains browse-only without authoritative availability');
$receipt2=$in->accept($w2,pub($bk),$branch,$applier->apply(...));$out->acknowledge($receipt2,pub($ckey));
ck(!$public($branchDb)&&!$public($centralDb)&&$out->pending()===[],'signed unpublication converges across stores');
$expired=openDB((string)getenv('SYNC_QA_PORT_A'));$expiry=time()+2;
$expired->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$expired->get($t,$id)),$org,$branch,1,1,$expiry));
while(time()<$expiry)usleep(100000);
ck(!$expired->locallyAuthoritativeCatalog($expired->get('catalog_items',$hall)),'expired local branch lease cannot claim local authority through read helper');
ck(!$centralDb->locallyAuthoritativeCatalog($centralDb->get('catalog_items',$hall)),'central fence rejects remote ownership irrespective of publication state');
echo "ENGINEERING REMOTE AUTHORITY CONTRACT ONLY: safe unknown status, same-store unchanged, branch-local authoritative checks and existing fences. No new routing or installer.\n";

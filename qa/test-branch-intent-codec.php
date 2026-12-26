<?php
declare(strict_types=1);
// Engineering codec regression. No user data, live endpoint or packaging.
require_once __DIR__.'/../src/app/Core.php';
require_once __DIR__.'/../src/sync/BranchIntentCodec.php';
function ck(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function deny(callable $f,string $label):void{try{$f();}catch(InvalidArgumentException|Fault){echo "PASS $label\n";return;}throw new RuntimeException('Expected refusal: '.$label);}
function kp():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function pub(string $s):string{return sodium_crypto_sign_publickey_from_secretkey($s);}
$center=kp();$branch=kp();$other=kp();$now=time();$id=hex(newId());$scope=['org'=>hex(newId()),'partition'=>hex(newId()),'node'=>hex(newId()),'center'=>hex(newId()),'epoch'=>1,'manifest_sha256'=>hash('sha256','fixture manifest'),'profile_sha256'=>hash('sha256','fixture profile')];
$request=['unit_id'=>$scope['partition'],'resource_id'=>hex(newId()),'resource_ids'=>[],'start'=>'2027-01-15T10:00:00Z','end'=>'2027-01-15T11:00:00Z','expected_guests'=>12,'event_type'=>'WEDDING','package_id'=>hex(newId()),'extras'=>[['item_id'=>hex(newId()),'quantity'=>'2.000']],'requirements'=>'sealed requirements','note'=>'sealed note','customer_name'=>'private guest','phone'=>'+967700000000','email'=>'guest@qa.invalid'];
$request['resource_ids']=[$request['resource_id']];
$w=BranchIntentCodec::makeIntent($scope,$id,'STOP_WHEN_UNVERIFIED',1,$now,$now+30,$request,$center,pub($branch));
$body=BranchIntentCodec::intent($w,$scope,pub($center));
ck($body['id']===$id&&$body['mode']==='STOP_WHEN_UNVERIFIED'&&$body['expires_at']===$now+30,'signed intent exact identity, mode and live TTL');
ck(!str_contains(packJson($body),'private guest')&&!str_contains(packJson($body),'sealed requirements')&&!str_contains(packJson($body),'guest@qa.invalid'),'all private fields sealed, absent from signed public body');
ck(BranchIntentCodec::openIntent($w,$scope,pub($center),$branch)===$request,'exact sealed selections/contact/requirements round trip only matching branch');
deny(fn()=>BranchIntentCodec::openIntent($w,$scope,pub($center),$other),'wrong recipient cannot open');
deny(fn()=>BranchIntentCodec::intent($w,$scope,pub($other)),'wrong center signer denied');
$bad=$scope;$bad['partition']=hex(newId());deny(fn()=>BranchIntentCodec::intent($w,$bad,pub($center)),'wrong branch scope denied');
$bad=$scope;$bad['org']=hex(newId());deny(fn()=>BranchIntentCodec::intent($w,$bad,pub($center)),'wrong organization scope denied');
$frame=unpackJson($w);$frame['sig']=base64_encode(str_repeat("\x00",64));deny(fn()=>BranchIntentCodec::intent(packJson($frame),$scope,pub($center)),'tampered signature denied');
deny(fn()=>BranchIntentCodec::assertDispatch($body,$now+31,'STOP_WHEN_UNVERIFIED',1),'late STOP dispatch denied');
deny(fn()=>BranchIntentCodec::assertDispatch($body,$now,'PENDING_REQUEST',2),'new mode/version cannot activate stale request');
deny(fn()=>BranchIntentCodec::makeIntent($scope,$id,'STOP_WHEN_UNVERIFIED',1,$now,$now+31,$request,$center,pub($branch)),'STOP TTL bounded');
$pv=BranchIntentCodec::makeIntent($scope,hex(newId()),'PENDING_REQUEST',3,$now,$now+86400,$request,$center,pub($branch));ck(BranchIntentCodec::intent($pv,$scope,pub($center))['expires_at']===$now+86400,'explicit durable pending TTL');
$hash=hash('sha256',$w);$ack=BranchIntentCodec::makeReceipt($scope,$id,$hash,'RECEIVED_UNCONFIRMED',$now+10,$now+3600,null,'SLOT_CHECKED',$branch);
$a=BranchIntentCodec::receipt($ack,$scope,pub($branch));ck($a['state']==='RECEIVED_UNCONFIRMED'&&$a['booking_id']===null&&$a['intent_sha256']===$hash,'live signed receipt never claims booking or confirmation');
deny(fn()=>BranchIntentCodec::makeReceipt($scope,$id,$hash,'CONFIRMED',$now+10,$now+3600,hex(newId()),'SLOT_CHECKED',$branch),'protocol has no confirmed state');
deny(fn()=>BranchIntentCodec::makeReceipt($scope,$id,$hash,'UNDER_REVIEW',$now+10,$now+3600,null,'STAFF_ACCEPTED',$branch),'under review receipt requires exact booking identity');
$booking=hex(newId());$accepted=BranchIntentCodec::makeReceipt($scope,$id,$hash,'UNDER_REVIEW',$now+20,$now+3600,$booking,'STAFF_ACCEPTED',$branch);
ck(BranchIntentCodec::receipt($accepted,$scope,pub($branch))['booking_id']===$booking,'signed staff result binds real booking ID without confirmed state');
deny(fn()=>BranchIntentCodec::receipt($ack,$scope,pub($center)),'center cannot forge branch receipt');
$pull=BranchIntentCodec::makePull($scope,hex(newId()),$now,[$ack],$branch);$pr=BranchIntentCodec::pull($pull,$scope,pub($branch),$now);
ck(count($pr['receipts'])===1&&$pr['receipts'][0]===$ack,'signed branch pull carries exact receipt wire');
$reply=BranchIntentCodec::makeReply($scope,$pr['nonce'],hash('sha256',$pull),$now,'STOP_WHEN_UNVERIFIED',1,[$w],[hash('sha256',$ack)],$center);
$rr=BranchIntentCodec::reply($reply,$scope,pub($center),$pr['nonce'],hash('sha256',$pull),$now);
ck($rr['intents']===[$w]&&$rr['ack_receipts']===[hash('sha256',$ack)],'signed center exchange binds exact pull and returned wires');
deny(fn()=>BranchIntentCodec::reply($reply,$scope,pub($center),hex(newId()),hash('sha256',$pull),$now),'stale reply nonce denied');
deny(fn()=>BranchIntentCodec::pull($pull,$scope,pub($branch),$now+61),'expired heartbeat rejected');
$maxRequest=$request;
$maxRequest['requirements']=implode("\n",array_fill(0,6,str_repeat('ح',499))); // 2999 chars, six valid lines
$maxRequest['note']=str_repeat('🎊',4000);
$maxRequest['extras']=array_map(fn($i)=>['item_id'=>hex(newId()),'quantity'=>'999.999'],range(1,30));
$maxRequest['resource_ids']=array_merge([$request['resource_id']],array_map(fn($i)=>hex(newId()),range(1,15)));
$maxWire=BranchIntentCodec::makeIntent($scope,hex(newId()),'PENDING_REQUEST',3,$now,$now+86400,$maxRequest,$center,pub($branch));
$maxReply=BranchIntentCodec::makeReply($scope,$pr['nonce'],hash('sha256',$pull),$now,'PENDING_REQUEST',3,[$maxWire],[hash('sha256',$ack)],$center);
$maxRead=BranchIntentCodec::reply($maxReply,$scope,pub($center),$pr['nonce'],hash('sha256',$pull),$now);
ck(BranchIntentCodec::openIntent($maxRead['intents'][0],$scope,pub($center),$branch)===$maxRequest,'full valid multilingual requirements/note, 30 extras and 16 resources survive nested signed reply without truncation');
ck(strlen($maxWire)>32768&&strlen($maxWire)<=65536&&strlen($maxReply)<=131072&&BranchIntentCodec::MAX_WIRE===32768,'large typed reply only bounded separately from existing policy ingress');
deny(fn()=>BranchIntentCodec::makePull($scope,hex(newId()),$now,[$maxWire],$branch),'large intent cannot enlarge pull/receipt ingress');
deny(fn()=>BranchIntentCodec::reply(str_repeat('x',131073),$scope,pub($center),$pr['nonce'],hash('sha256',$pull),$now),'typed reply beyond dedicated bound rejected');
deny(fn()=>BranchIntentCodec::intent(str_repeat('x',65537),$scope,pub($center)),'typed inner intent beyond dedicated bound rejected');

$worst=$maxRequest;$worst['requirements']=implode("\n",array_merge(array_fill(0,5,str_repeat('🎊',499)),[str_repeat('🎊',500)]));
$worst['customer_name']=str_repeat('🎊',160);$worst['phone']=str_repeat('🎊',48);
$worst['email']=str_repeat('a',64).'@'.str_repeat('b',63).'.'.str_repeat('c',63).'.'.str_repeat('d',56).'.test';
$worst['event_type']=str_repeat('A',40);$worst['extras']=array_map(fn($x)=>['item_id'=>$x['item_id'],'quantity'=>'999999999.999'],$worst['extras']);
$worstWire=BranchIntentCodec::makeIntent($scope,hex(newId()),'PENDING_REQUEST',3,$now,$now+86400,$worst,$center,pub($branch));
$worstReply=BranchIntentCodec::makeReply($scope,$pr['nonce'],hash('sha256',$pull),$now,'PENDING_REQUEST',3,[$worstWire],array_map(fn($i)=>hash('sha256','ack'.$i),range(1,4)),$center);
$decodedWorst=BranchIntentCodec::reply($worstReply,$scope,pub($center),$pr['nonce'],hash('sha256',$pull),$now);
ck(BranchIntentCodec::openIntent($decodedWorst['intents'][0],$scope,pub($center),$branch)===$worst&&strlen($worstWire)<=65536&&strlen($worstReply)<=131072,'all max four-byte Unicode fields and 4 ack digests roundtrip exact bounded wire');
echo 'SYNTHETIC max-four-byte packet lengths inner='.strlen($worstWire).' reply='.strlen($worstReply)."\n";
$rare=$worst;$rare['note']=str_repeat("\u{2028}",4000);
deny(fn()=>BranchIntentCodec::makeIntent($scope,hex(newId()),'PENDING_REQUEST',3,$now,$now+86400,$rare,$center,pub($branch)),'exceptional escaped Unicode over byte budget denied before any queue insertion');
echo "Typed intent codec engineering contract only; no booking write or deployment.\n";

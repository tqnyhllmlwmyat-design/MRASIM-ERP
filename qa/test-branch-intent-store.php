<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Core.php';
require_once __DIR__.'/../src/sync/BranchIntentCodec.php';
require_once __DIR__.'/../src/sync/BranchIntentStore.php';
function ck(bool $ok,string $s):void{if(!$ok)throw new RuntimeException($s);echo "PASS $s\n";}
function deny(callable $f,string $s):void{try{$f();}catch(InvalidArgumentException|Fault|PDOException){echo "PASS $s\n";return;}throw new RuntimeException('Expected refusal: '.$s);}
function keypair():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function pub(string $s):string{return sodium_crypto_sign_publickey_from_secretkey($s);}
function db(string $p):Database{return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$p;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]);}
$a=db((string)getenv('SYNC_QA_PORT_A'));$b=db((string)getenv('SYNC_QA_PORT_B'));$org=newId();$unit=newId();$owner=newId();$now=time();$center=keypair();$branch=keypair();$scope=['org'=>hex($org),'partition'=>hex($unit),'node'=>hex(newId()),'center'=>hex(newId()),'epoch'=>1,'manifest_sha256'=>hash('sha256','test-manifest'),'profile_sha256'=>hash('sha256','test-profile')];
foreach([$a,$b] as $d){$d->install();$d->tx(null,function()use($d,$org,$unit){
 $d->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'INTENTQA','display_name'=>'Synthetic','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 $d->insert('org_units',['id'=>$unit,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Synthetic branch','state'=>'ACTIVE'],'fixture');
});}
ck($a->one('SELECT @@server_uuid s')['s']!==$b->one('SELECT @@server_uuid s')['s'],'actual two independent MySQL intent stores');
deny(fn()=>$a->tx($org,fn()=>BranchIntentStore::ensure($a)),'schema creation never in business transaction');
ck(BranchIntentStore::existingShapeValid($a)&&!BranchIntentStore::installed($a),'legacy schema has no technical tables yet');
$a->pdo->exec("CREATE TABLE mrasim_booking_intents_v1 (malicious INT PRIMARY KEY) ENGINE=InnoDB");
ck(!BranchIntentStore::existingShapeValid($a),'malformed present technical table refused');
try{BranchIntentStore::ensure($a);throw new RuntimeException('malformed table unexpectedly accepted');}catch(Fault $e){ck($e->status===503,'existing malformed technical shape blocks all additions');}
ck((int)$a->one("SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name LIKE 'mrasim_booking_%_v1'")['n']===1,'malformed test did not add other tables');
$a->pdo->exec('DROP TABLE mrasim_booking_intents_v1'); // disposable test-only
try{BranchIntentStore::ensure($a);}catch(Throwable $e){
 foreach(BranchIntentStore::tableNames() as $tn){
  echo 'SYNTHETIC DDL metadata '.$tn.' '.packJson([
  'columns'=>$a->all('SELECT COLUMN_NAME n,COLUMN_TYPE t,IS_NULLABLE nullable,CHARACTER_SET_NAME cs,COLLATION_NAME coll,COLUMN_DEFAULT def,EXTRA extra,GENERATION_EXPRESSION gen FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? ORDER BY ORDINAL_POSITION',[$tn]),
  'indexes'=>$a->all('SELECT INDEX_NAME name,COLUMN_NAME n,NON_UNIQUE u,COLLATION dir,SUB_PART part,INDEX_TYPE typ,IS_VISIBLE visible,EXPRESSION expr FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name=? ORDER BY INDEX_NAME,SEQ_IN_INDEX',[$tn]),
  'constraints'=>$a->all('SELECT tc.CONSTRAINT_TYPE typ,tc.ENFORCED enforced,cc.CHECK_CLAUSE clause FROM information_schema.TABLE_CONSTRAINTS tc LEFT JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME WHERE tc.TABLE_SCHEMA=DATABASE() AND tc.TABLE_NAME=?',[$tn])
  ])."\n";
 }
 throw $e;
}
BranchIntentStore::ensure($a);BranchIntentStore::ensure($b);
$a->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 MODIFY wire MEDIUMTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL');
ck(!BranchIntentStore::installed($a)&&!BranchIntentStore::existingShapeValid($a),'present same-type wrong wire charset/collation rejected');
$a->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 MODIFY wire MEDIUMTEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL');
ck(BranchIntentStore::installed($a),'restoring exact declared technical collation accepted');
$a->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 ADD KEY forged_idx (owner_id)');
ck(!BranchIntentStore::installed($a),'unexpected secondary index shape rejected');
$a->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 DROP INDEX forged_idx,DROP INDEX intent_queue');
ck(!BranchIntentStore::installed($a),'missing declared queue index rejected');
$a->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 ADD KEY intent_queue(org_id,unit_id,node_id,state,submit_expires_at)');
ck(BranchIntentStore::installed($a),'exact queue index restored');
$a->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 ADD CONSTRAINT qa_wrong_check CHECK (mode_version>0)');
ck(!BranchIntentStore::installed($a),'undeclared check constraint rejected');
$a->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 DROP CHECK qa_wrong_check');
$a->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 MODIFY review_expires_at BIGINT UNSIGNED GENERATED ALWAYS AS (issued_at+1) STORED');
ck(!BranchIntentStore::installed($a),'undeclared generated column rejected despite same declared type');
$a->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 MODIFY review_expires_at BIGINT UNSIGNED NULL');
ck(BranchIntentStore::installed($a),'exact non-generated constraint shape restored');
$checkName=$a->one("SELECT CONSTRAINT_NAME n FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CHECK_CLAUSE LIKE '%STOP_WHEN_UNVERIFIED%'")['n'];
if(!is_string($checkName)||!preg_match('/\A[a-zA-Z0-9_]{1,64}\z/D',$checkName))throw new RuntimeException('Synthetic exact check name missing.');
$a->pdo->exec("ALTER TABLE mrasim_booking_intents_v1 DROP CHECK ".$checkName.", ADD CONSTRAINT ".$checkName." CHECK (mode IN ('PENDING_REQUEST','STOP_WHEN_UNVERIFIED '))");
ck(!BranchIntentStore::installed($a),'same-name same-count check changed literal rejected');
$a->pdo->exec("ALTER TABLE mrasim_booking_intents_v1 DROP CHECK ".$checkName.", ADD CONSTRAINT ".$checkName." CHECK (mode IN ('PENDING_REQUEST','STOP_WHEN_UNVERIFIED'))");
ck(BranchIntentStore::installed($a),'exact check literal restored');



$b->pdo->exec('DROP TABLE mrasim_booking_peer_heartbeat_v1'); // empty disposable table, simulate interrupted additive migration
ck(BranchIntentStore::existingShapeValid($b)&&!BranchIntentStore::installed($b),'known valid partial technical schema detected');
BranchIntentStore::ensure($b);ck(BranchIntentStore::installed($b),'repeat additive initialization completes only missing known table');
ck(count(MRASIM_ENTITIES)===21&&(int)$a->one("SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name LIKE 'mrasim_booking_%_v1'")['n']===3,'additive technical tables, idempotent initializer and 21 business entities intact');
$sa=new BranchIntentStore($a);$sb=new BranchIntentStore($b);
$hall=hex(newId());$req=['unit_id'=>hex($unit),'resource_id'=>$hall,'resource_ids'=>[$hall],'start'=>'2027-01-15T10:00:00Z','end'=>'2027-01-15T11:00:00Z','expected_guests'=>2,'event_type'=>'WEDDING','package_id'=>null,'extras'=>[],'requirements'=>'private requirements','note'=>'private note','customer_name'=>'private guest','phone'=>'+967700000000','email'=>'guest@qa.invalid'];
$id=hex(newId());$wire=BranchIntentCodec::makeIntent($scope,$id,'STOP_WHEN_UNVERIFIED',1,$now,$now+30,$req,$center,pub($branch));$v=BranchIntentCodec::intent($wire,$scope,pub($center));$sha=hash('sha256',$wire);$requestDigest=hash('sha256','fixture request input');
try{$a->tx($org,function()use($sa,$scope,$v,$wire,$owner,$requestDigest){$sa->create($scope,$v,$wire,hex($owner),$requestDigest);throw new RuntimeException('rollback fixture');});}catch(RuntimeException $e){ck($e->getMessage()==='rollback fixture','controlled rollback');}
ck($sa->get($scope,$id)===null,'intent insertion atomic rollback no rows');
$a->tx($org,fn()=>$sa->create($scope,$v,$wire,hex($owner),$requestDigest));$r=$sa->get($scope,$id);
ck($r['state']==='CONTACTING'&&$r['owner_id']===hex($owner)&&!str_contains($r['wire'],'private guest'),'center live intent contacting, owner bound, no plaintext');
ck($sa->pending($scope,$now,'STOP_WHEN_UNVERIFIED',1)===[$wire]&&$sa->pending($scope,$now+31,'STOP_WHEN_UNVERIFIED',1)===[],'short live queue expires; no late dispatch');
deny(fn()=>$a->tx($org,fn()=>$sa->create($scope,$v,$wire,hex($owner),hash('sha256','changed'))),'same intent id cannot change canonical input digest');
$b->tx($org,fn()=>$sb->receive($scope,$v,$wire));$b->tx($org,fn()=>$sb->receive($scope,$v,$wire));
ck($sb->get($scope,$id)['owner_id']===null,'branch receives same intent id only, never center credential or owner identity');
$ack=BranchIntentCodec::makeReceipt($scope,$id,$sha,'RECEIVED_UNCONFIRMED',$now+10,$now+300,null,'SLOT_CHECKED',$branch);$ar=BranchIntentCodec::receipt($ack,$scope,pub($branch));
$b->tx($org,fn()=>$sb->appendReceipt($scope,$ar,$ack,true));$a->tx($org,fn()=>$sa->appendReceipt($scope,$ar,$ack,false));
ck($sa->effective($sa->get($scope,$id),$now+31)==='RECEIVED_UNCONFIRMED'&&$sb->get($scope,$id)['booking_id']===null,'timely signed ACK reconciles even after 30s, no booking yet');
$b->tx($org,fn()=>$sb->appendReceipt($scope,$ar,$ack,true));$a->tx($org,fn()=>$sa->appendReceipt($scope,$ar,$ack,false));
ck($sb->unsentReceipts($scope)===[$ack],'duplicate ACK one exact retry wire');
$b->tx($org,fn()=>$sb->ackReceipt($scope,hash('sha256',$ack),$now+40));ck($sb->unsentReceipts($scope)===[],'signed exchange acknowledgement marks exact receipt delivered');
$bad=$ar;$bad['intent_sha256']=hash('sha256','wrong intent');deny(fn()=>$a->tx($org,fn()=>$sa->appendReceipt($scope,$bad,$ack,false)),'wrong digest receipt rejected');
$id2=hex(newId());$w2=BranchIntentCodec::makeIntent($scope,$id2,'STOP_WHEN_UNVERIFIED',1,$now,$now+30,$req,$center,pub($branch));$v2=BranchIntentCodec::intent($w2,$scope,pub($center));$a->tx($org,fn()=>$sa->create($scope,$v2,$w2,hex($owner),$requestDigest));
$late=BranchIntentCodec::makeReceipt($scope,$id2,hash('sha256',$w2),'RECEIVED_UNCONFIRMED',$now+31,$now+300,null,'SLOT_CHECKED',$branch);
deny(fn()=>$a->tx($org,fn()=>$sa->appendReceipt($scope,BranchIntentCodec::receipt($late,$scope,pub($branch)),$late,false)),'late live acknowledgement cannot revive expired request');
ck($sa->effective($sa->get($scope,$id2),$now+31)==='EXPIRED','unanswered STOP expired without pending');
$pendingId=hex(newId());$pw=BranchIntentCodec::makeIntent($scope,$pendingId,'PENDING_REQUEST',2,$now,$now+86400,$req,$center,pub($branch));$pv=BranchIntentCodec::intent($pw,$scope,pub($center));$a->tx($org,fn()=>$sa->create($scope,$pv,$pw,hex($owner),$requestDigest));
ck($sa->pending($scope,$now+3600,'PENDING_REQUEST',2)===[$pw]&&$sa->pending($scope,$now+3600,'STOP_WHEN_UNVERIFIED',3)===[],'durable pending retry survives disconnection but never old mode version');
$booking=hex(newId());$final=BranchIntentCodec::makeReceipt($scope,$id,$sha,'UNDER_REVIEW',$now+60,$now+300,$booking,'STAFF_ACCEPTED',$branch);$f=BranchIntentCodec::receipt($final,$scope,pub($branch));
deny(fn()=>$b->tx($org,fn()=>$sb->appendReceipt($scope,$f,$final,true)),'branch cannot sign local under-review result without actual booking row');
$b->tx($org,function()use($b,$org,$unit,$booking,$sb,$scope,$f,$final){
 $b->insert('bookings',['id'=>requireId($booking),'org_id'=>$org,'unit_id'=>$unit,'booking_ref'=>'SYNTHETIC-INTENT-QA','source_channel'=>'DESK','event_type'=>'WEDDING','display_timezone'=>'UTC','state'=>'UNDER_REVIEW'],'fixture');
 $sb->appendReceipt($scope,$f,$final,true);
});$a->tx($org,fn()=>$sa->appendReceipt($scope,$f,$final,false));
ck($sa->get($scope,$id)['state']==='UNDER_REVIEW'&&$sa->get($scope,$id)['booking_id']===$booking,'signed staff outcome only UNDER_REVIEW, booking identity retained');
$rejected=BranchIntentCodec::makeReceipt($scope,$id,$sha,'REJECTED',$now+70,null,null,'STAFF_REJECTED',$branch);
deny(fn()=>$a->tx($org,fn()=>$sa->appendReceipt($scope,BranchIntentCodec::receipt($rejected,$scope,pub($branch)),$rejected,false)),'terminal state cannot be overwritten');
$pull=BranchIntentCodec::makePull($scope,hex(newId()),$now,[],$branch);$pr=BranchIntentCodec::pull($pull,$scope,pub($branch),$now);
$reply=BranchIntentCodec::makeReply($scope,$pr['nonce'],hash('sha256',$pull),$now,'STOP_WHEN_UNVERIFIED',1,[],[],$center);
$a->tx($org,fn()=>$sa->writeHeartbeat($scope,$pull,$reply,$now,$now));
$a->tx($org,fn()=>$sa->writeHeartbeat($scope,$pull,$reply,$now,$now+30));
ck((int)$sa->heartbeat($scope)['seen_at']===$now,'identical heartbeat replay never refreshes liveness');
$conflicting=BranchIntentCodec::makePull($scope,hex(newId()),$now,[],$branch);
deny(fn()=>$a->tx($org,fn()=>$sa->writeHeartbeat($scope,$conflicting,$reply,$now,$now+1)),'conflicting same-time heartbeat cannot refresh record');
echo "Technical intent journal regression only, no physical/native or business booking acceptance.\n";

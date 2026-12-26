<?php
declare(strict_types=1);
if(!is_file(__DIR__.'/../src/sync/BranchGlobalPolicy.php'))throw new RuntimeException('RED: branch global policy codec absent');
require_once __DIR__.'/../src/sync/BranchGlobalPolicy.php';
require_once __DIR__.'/../src/sync/BranchCenterLeaseGate.php';
require_once __DIR__.'/../src/app/Manage.php';
require_once __DIR__.'/../src/app/BranchSyncManual.php';
require_once __DIR__.'/../src/app/BranchSyncStatus.php';
require_once __DIR__.'/../src/app/BranchSeedExport.php';
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
if(!method_exists(BranchRuntimeSender::class,'synchronize'))throw new RuntimeException('RED: verified network policy pull absent');
require_once __DIR__.'/../src/sync/BranchLocalCredential.php';
require_once __DIR__.'/../src/sync/BranchLocalRuntimeActivation.php';
require_once __DIR__.'/../src/sync/BranchBatchNetwork.php';
require_once __DIR__.'/../src/sync/BranchAttachmentSpool.php';
if(!is_file(__DIR__.'/../src/sync/BranchCenterLeaseGate.php'))throw new RuntimeException('RED: central runtime lease gate missing');
require_once __DIR__.'/../src/sync/BranchOfflineLeaseIssuer.php';
require_once __DIR__.'/../src/app/BranchIntentApplication.php';
require_once __DIR__.'/../src/app/bootstrap.php';
function ck(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function deny(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected refusal: $label");}
function config(string $port,string $path):array{
 if(!ctype_digit($port))throw new RuntimeException('QA port missing.');
 mkdir($path,0700,true);return ['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32)),'storage'=>$path];
}
function keypair():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function pub(string $sk):string{return sodium_crypto_sign_publickey_from_secretkey($sk);}
function sig(array $v,string $root,?string $node=null):string{
 $b=packJson($v);return $node===null?packJson(['body'=>base64_encode($b),'sig'=>base64_encode(sodium_crypto_sign_detached($b,$root))]):packJson(['body'=>base64_encode($b),'issuer_sig'=>base64_encode(sodium_crypto_sign_detached($b,$root)),'node_sig'=>base64_encode(sodium_crypto_sign_detached($b,$node))]);
}
function physical(Database $d):array{return $d->one('SELECT @@server_uuid server_uuid,DATABASE() database_name');}
function binding(string $org,string $node,string $partition,string $manifest,string $pk,Database $db):array{
 return ['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$org,'revision'=>1,'node'=>$node,'partition'=>$partition,'epoch'=>1,'node_public_key'=>base64_encode($pk)]+physical($db)+['manifest_sha256'=>hash('sha256',$manifest),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
}
$old=umask(0077);$dir=sys_get_temp_dir().'/mrasim-lease-issuer-'.bin2hex(random_bytes(8));$cc=config((string)getenv('SYNC_QA_PORT_A'),$dir.'/center/storage');$lc=config((string)getenv('SYNC_QA_PORT_B'),$dir.'/local/storage');umask($old);
$a=new Database($cc);$b=new Database($lc);$a->install();$b->install();startAppSession($cc);
ck(physical($a)['server_uuid']!==physical($b)['server_uuid'],'two independent physical MySQL stores');
$org=newId();$branch=newId();$sibling=newId();$siblingNode=hex(newId());$siblingKey=keypair();$owner=newId();$staff=newId();$ownerRole=newId();$staffRole=newId();$staffGrant=newId();$perm=newId();$o=hex($org);$br=hex($branch);$cn=hex(newId());$bn=hex(newId());
$center=keypair();$node=keypair();$wrong=keypair();
$browserManifest=getenv('SYNC_QA_BROWSER_MANIFEST')?:'';$browserMode=$browserManifest!=='';
$browserOwnerPassword='Fixture-owner-'.bin2hex(random_bytes(12)).'!';$browserCustomerPassword='Fixture-customer-'.bin2hex(random_bytes(12)).'!';
$a->tx(null,function()use($a,$org,$branch,$sibling,$owner,$staff,$ownerRole,$staffRole,$staffGrant,$perm){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'LEASEQA','display_name'=>'Offline lease test','public_slug'=>'off-lease-gate-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30,'public_listing'=>1,'public_contact'=>['private'=>'CENTRAL-CONTACT-NOT-SYNCED'],'booking_policy'=>['version'=>'1','modules'=>['customers'=>true,'suppliers'=>true],'is_demo'=>false,'deployment_mode'=>'central-private','deposit_mode'=>'PERCENT','deposit_value'=>10,'unknown'=>'CENTRAL-UNKNOWN-NOT-SYNCED'],'approval_policy'=>['version'=>1,'separate_maker_reviewer_executor'=>true,'notification_preferences'=>['email_sender'=>'CENTRAL-CHANNEL-NOT-SYNCED']]],'fixture');
 $a->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Branch A','state'=>'ACTIVE','public_listing'=>1],'fixture');
 $a->insert('org_units',['id'=>$sibling,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'B','display_name'=>'Sibling not replicated','state'=>'ACTIVE','public_listing'=>1],'fixture');
 foreach([[$owner,'Owner'],[$staff,'Selected staff']] as [$id,$name])$a->insert('users',['id'=>$id,'display_name'=>$name,'state'=>'ACTIVE']+($id===$owner?['email_normalized'=>'owner@qa.invalid']:[]),'fixture');
 foreach([[$ownerRole,'OWNER','ORG','WITH_SUBTREE','*',newId(),$owner,$org,'SUBTREE',newId()],[$staffRole,'BRANCH_STAFF','BRANCH','UNIT_ONLY','bookings',$perm,$staff,$branch,'UNIT',$staffGrant]] as [$r,$code,$kind,$scope,$permission,$pid,$usr,$unit,$mode,$gid]){
  $a->insert('roles',['id'=>$r,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>$scope,'unit_kind_allowed'=>$kind,'state'=>'ACTIVE'],'fixture');
  $a->insert('role_permissions',['id'=>$pid,'org_id'=>$org,'role_id'=>$r,'permission_code'=>$permission,'state'=>'ENABLED'],'fixture');
  $a->insert('role_grants',['id'=>$gid,'org_id'=>$org,'unit_id'=>$unit,'user_id'=>$usr,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>$mode,'valid_from'=>utc(),'valid_to'=>$usr===$staff?utc(time()+7200):null,'state'=>'ACTIVE'],'fixture');
 }
 $a->insert('role_permissions',['org_id'=>$org,'role_id'=>$staffRole,'permission_code'=>'operations','state'=>'ENABLED'],'fixture');
});
if($browserMode)$a->tx($org,fn()=>authSetPassword($a,$owner,$browserOwnerPassword,'fixture'));
if(getenv('ANDROID_TARGET_AUTHORITY_QA')==='1'){
    require __DIR__.'/../src/sync/test-android-target-authority.php';
    $standalone=$runTarget($cc,$o);
    ck(count($standalone)===3&&in_array($o,array_column($standalone,'id'),true)&&in_array($br,array_column($standalone,'id'),true)&&in_array(hex($sibling),array_column($standalone,'id'),true),'standalone real MySQL retains prior export target scope');
}
$ownerSession=authCreateSession($a,$a->get('users',$owner),false);authActivateSession($ownerSession);$csrf=$_SESSION['csrf'];$ctx=new Context($a);
$np=base64_encode(pub($node));$proof=base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge($o,$br,$bn,$np),$node));
$a->tx($org,fn()=>BranchNodeRegistration::stage($ctx,['branch'=>$br,'node'=>$bn,'public_key'=>$np,'proof'=>$proof]));
$snp=base64_encode(pub($siblingKey));$sp=base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge($o,hex($sibling),$siblingNode,$snp),$siblingKey));
$a->tx($org,fn()=>BranchNodeRegistration::stage($ctx,['branch'=>hex($sibling),'node'=>$siblingNode,'public_key'=>$snp,'proof'=>$sp]));
$seedResult=BranchSeedExport::export($cc,['org'=>$o,'branch'=>$br,'node'=>$bn,'confirm_fresh_only'=>true],$csrf);
$rootPub=base64_decode($seedResult['root_public_key']);$seed=$seedResult['sha256'];
// Synthetic test obtains private fixture signer only to build signed topology/grant.
// Production helper receives it only from the owner's scoped internal closure.
$record=unpackJson(file_get_contents($cc['storage'].'/organization-seed-signer.json'));
$plain=decryptLocal($cc,base64_decode($record['encrypted_secret']));$root=substr($plain,16);sodium_memzero($plain);
BranchFreshSeed::import($b,$seedResult['wire'],$seed,$o,$br,$bn,$node,$rootPub);
$b->tx($org,fn()=>$b->update('org_units',$b->get('org_units',$org),['booking_policy'=>['is_demo'=>false,'deployment_mode'=>'local-only'],'approval_policy'=>['notification_preferences'=>['email_sender'=>'local-only']]],'fixture'));
$helper=new BranchLocalCredential($b,$o,$br,$bn,$seed,$rootPub,pub($node));
$challenge=$helper->prepare(hex($staff),[hex($staffRole)],[hex($staffGrant)],'lease-local-staff');
$auth=BranchSeedExport::authorizeCredential($cc,['org'=>$o,'challenge_wire'=>sig($challenge,$node),'confirm_local_credential'=>true],$csrf);
$helper->stage($auth['wire'],'Local-lease-test-password-2026!');
$manifest=sig(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$o,'revision'=>1,'central_node'=>$cn,'branches'=>[['branch'=>$br,'node'=>$bn,'epoch'=>1],['branch'=>hex($sibling),'node'=>$siblingNode,'epoch'=>1]]],$root);
$cb=binding($o,$cn,$o,$manifest,pub($center),$a);$cw=sig($cb,$root,$center);
$lb=binding($o,$bn,$br,$manifest,pub($node),$b);$lw=sig($lb,$root,$node);
$cs=new BranchAuthorityState($a,$o,$rootPub,$cn,pub($center));$cs->stage($manifest,$cw);
$ls=new BranchAuthorityState($b,$o,$rootPub,$bn,pub($node),$seed);$staged=$ls->stage($manifest,$lw);
$fence=sig(['v'=>1,'purpose'=>'MRASIM_CENTER_FENCE_DECLARATION','org'=>$o,'revision'=>1,'manifest_sha256'=>hash('sha256',$manifest),'central_node'=>$cn]+physical($a)+['center_binding_sha256'=>hash('sha256',$cw),'fence_id'=>hex(newId()),'declaration'=>'CENTRAL_PARTITION_ONLY'],$root,$center);
$tls=$dir.'/tls';mkdir($tls,0700);$q=escapeshellarg($tls);
exec('openssl req -x509 -newkey rsa:2048 -nodes -keyout '.$q.'/key.pem -out '.$q.'/cert.pem -days 1 -subj /CN=localhost -addext "subjectAltName=DNS:localhost" 2>/dev/null',$unused,$status);
ck($status===0,'synthetic TLS certificate generated');
$proc=proc_open(['python3',__DIR__.'/../src/sync/test-branch-runtime-receiver-peer.py',$tls,__DIR__.'/../src/sync/test-branch-runtime-receiver-worker.php'],
 [0=>['pipe','r'],1=>['file',$tls.'/peer.out','a'],2=>['file',$tls.'/peer.err','a']],$pipes);
if(!is_resource($proc))throw new RuntimeException('TLS fixture unavailable');
register_shutdown_function(static function()use($proc){if(is_resource($proc)){proc_terminate($proc);proc_close($proc);}});
fclose($pipes[0]);for($i=0;$i<100&&!is_file($tls.'/port');$i++)usleep(50000);
ck(is_file($tls.'/port'),'actual TLS peer ready');
$endpoint='https://localhost:'.trim(file_get_contents($tls.'/port')).'/branch-sync.php';
$pem=file_get_contents($tls.'/cert.pem');$cert=openssl_x509_read($pem);
$profile=sig(['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$o,'manifest_sha256'=>hash('sha256',$manifest),'revision'=>1,'sender'=>$bn,'recipient'=>$cn,'partition'=>$br,'epoch'=>1,
 'sender_public_key'=>base64_encode(pub($node)),'recipient_public_key'=>base64_encode(pub($center)),'endpoint'=>$endpoint,'certificate_sha256'=>openssl_x509_fingerprint($cert,'sha256'),'ca_sha256'=>hash('sha256',$pem)],$root);
$runtimeBase=['v'=>1,'org'=>$o,'root_public'=>base64_encode($rootPub),'manifest'=>$manifest,'peers'=>[['wire'=>$profile,'ca'=>base64_encode($pem),'leaf'=>base64_encode($pem)]]];
$siblingBody=unpackJson(base64_decode(unpackJson($profile)['body']));$siblingBody['sender']=$siblingNode;$siblingBody['partition']=hex($sibling);$siblingBody['sender_public_key']=base64_encode(pub($siblingKey));$siblingProfile=sig($siblingBody,$root);
$centralBase=$runtimeBase;$centralBase['peers'][]=['wire'=>$siblingProfile,'ca'=>base64_encode($pem),'leaf'=>base64_encode($pem)];
$centerId=BranchRuntimeIdentity::stage($cc,$centralBase+['node'=>$cn,'node_secret'=>base64_encode($center)]);
$localId=BranchRuntimeIdentity::stage($lc,$runtimeBase+['node'=>$bn,'node_secret'=>base64_encode($node)]);
$guard=new BranchCentralFence($a,$o,$rootPub,$cn,pub($center),$center);$actualFence=$guard->stageAndBind($manifest,$cw,$fence);
$centerDb=new Database($cc);$runtime=BranchRuntimeBootstrap::open($centerDb);
file_put_contents($tls.'/fixture.json',packJson(['db'=>$cc]));chmod($tls.'/fixture.json',0600);
ck($runtime!==null&&$runtime->mode()==='CENTRAL_FENCED','actual center runtime verifies durable fence and peer profile');
authActivateSession($ownerSession);$centerCtx=new Context($centerDb);
$grant=['v'=>1,'purpose'=>'MRASIM_BRANCH_ACTIVATION_GRANT','org'=>$o,'revision'=>1,'node'=>$bn,'partition'=>$br,'epoch'=>1]+physical($b)+[
 'staged_summary_sha256'=>hash('sha256',packJson($staged)),'seed_sha256'=>$seed,'center_fence_sha256'=>hash('sha256',$actualFence),'expires_at'=>time()+300,'grant_id'=>hex(newId()),'state'=>'GRANT_STAGED','write_authority'=>false,'replication_enabled'=>false];
$grantWire=sig($grant,$root);
// Actual root-signed grant and exact coordinator marker contract, synthetic owner fixture.
$centerDb->tx($org,fn()=>audit($centerDb,'DOMAIN_ACTION',$org,$branch,$centerCtx->actor,['org'=>$o,'branch'=>$br,'node'=>$bn,'seed_sha256'=>$seed,'grant_wire'=>$grantWire,'grant_sha256'=>hash('sha256',$grantWire),'expires_at'=>$grant['expires_at']],
 ['result_code'=>'BRANCH_CENTER_GRANT_ISSUED_V1','entity_id'=>requireId($bn),'dedupe_key'=>hash('sha256',packJson(['MRASIM:center-enrollment:v1','BRANCH_CENTER_GRANT_ISSUED_V1',$o,$bn]),true)]));
(new BranchActivationGrant($b,$o,$rootPub,$bn,pub($node),pub($center),$seed))->stage($manifest,$cw,$actualFence,$grantWire,$seed);
$accept=new BranchLocalActivationProof($b,$o,$rootPub,$bn,pub($node),$node,pub($center),$seed);
$r=$accept->accept($auth['wire']);$receiptWire=$accept->receiptWire();
ck($r['state']==='ACTIVATION_RECORDED'&&$r['login_enabled']===false,'actual durable node-signed receipt before activation');


$boundManifest=$guard->boundManifest();$boundFence=$guard->boundFence();
$leaseGate=new BranchCenterLeaseGate($a,$centerId,$boundManifest,$actualFence);
$respond=fn(string $wire):string=>BranchGlobalPolicy::respond($a,$centerId,$boundManifest,$boundFence,$leaseGate,$wire);
// Before actual root lease issuance, a cryptographically valid enrolled node
// still cannot read global policy. No HTTP body can substitute a lease.
$preBody=['v'=>1,'purpose'=>'MRASIM_BRANCH_GLOBAL_POLICY_REQUEST_V1','org'=>$o,'partition'=>$br,'node'=>$bn,'center'=>$cn,'epoch'=>1,
 'manifest_sha256'=>hash('sha256',$manifest),'profile_sha256'=>hash('sha256',$profile),'nonce'=>hex(newId()),'issued_at'=>time()];
deny(fn()=>$respond(sig($preBody,$node)),'valid node signed request before root lease denied');
$result=BranchOfflineLeaseIssuer::issue($centerCtx,$root,$runtime,$receiptWire,getenv('ANDROID_TARGET_AUTHORITY_QA')==='1'?45:($browserMode?1800:600));
file_put_contents(dirname($lc['storage']).'/branch-seed.pending','STAGED');
file_put_contents(dirname($lc['storage']).'/recovery.pending','BRANCH_SEED_STAGED');
$activation=new BranchLocalRuntimeActivation($b,$localId,$seed);
$activation->activate($result['wire']);
$localFence=$activation->boundFence();$sender=BranchRuntimeSender::bind($b,$localId,$localFence);
unlink(dirname($lc['storage']).'/branch-seed.pending');unlink(dirname($lc['storage']).'/recovery.pending');
$request=fn()=>BranchGlobalPolicy::request($localId,$localFence);
$apply=fn(string $req,string $snapshot)=>BranchGlobalPolicy::apply($b,$localId,$req,$snapshot);
$read=fn()=>new Context($b);
authClearSession();
ck($read()->publicInfo()['org']===null,'initial fresh branch publication remains fail closed');
[$hall,$offer,$extra]=$b->tx($org,function()use($b,$org,$branch){
 $common=['org_id'=>$org,'unit_id'=>$branch,'state'=>'ACTIVE','is_public'=>1,'published_at'=>utc(),'currency_code'=>'USD'];
 return [
 $b->insert('catalog_items',$common+['item_kind'=>'HALL','item_code'=>'LOCAL-HALL','name'=>'Local Hall','capacity'=>150,'base_price'=>'100.00','price_unit'=>'FIXED'],'fixture'),
 $b->insert('catalog_items',$common+['item_kind'=>'SERVICE','item_code'=>'LOCAL-OFFER','name'=>'Local Offer','description'=>'Synthetic published package','base_price'=>'100.00','price_unit'=>'ITEM','price_rules'=>['version'=>1,'offering'=>'OFFER']],'fixture'),
 $b->insert('catalog_items',$common+['item_kind'=>'SERVICE','item_code'=>'LOCAL-EXTRA','name'=>'Local Extra','description'=>'Synthetic published extra','base_price'=>'12.00','price_unit'=>'ITEM','price_rules'=>['version'=>1,'offering'=>'EXTRA']],'fixture')];
});
$hallId=$hall['id'];$offerId=$offer['id'];$extraId=$extra['id'];
$req=$request();$snapshot=$respond($req);$body=unpackJson(base64_decode(unpackJson($snapshot)['body']));
ck(!str_contains(packJson($body),'CENTRAL-CONTACT')&&!str_contains(packJson($body),'CENTRAL-UNKNOWN')&&!str_contains(packJson($body),'CENTRAL-CHANNEL')&&!str_contains(packJson($body),'central-private')&&!str_contains(packJson($body),hex($staff))&&!str_contains(packJson($body),hex($sibling)),'response excludes unapproved fields, sibling and auth identities');
$firstSync=$sender->synchronize(1);$first=$firstSync['policy'];
echo 'Synthetic first sync safe summary '.packJson($firstSync)."\n";
ck($firstSync['delivered']===1&&$firstSync['retry']===0&&$firstSync['pending']===0&&$centerDb->get('catalog_items',$hallId)!==null,'actual HTTPS policy-first synchronization then signed business receipt');
$localDb=new Database($lc);$localRuntime=BranchRuntimeBootstrap::open($localDb);$localSender=$localRuntime->sender();
$centerRuntime=BranchRuntimeBootstrap::verifiedFor($centerDb);
ck($localRuntime->mode()==='BRANCH_ACTIVE'&&$centerRuntime->mode()==='CENTRAL_FENCED','verified independent runtime identities');
$localStaff=$localDb->tx($org,fn()=>authCreateSession($localDb,$localDb->get('users',$staff),false));
$c=newId();$c2=newId();$centerDb->tx($org,function()use($centerDb,$c,$c2){
 foreach([[$c,'Synthetic Central Customer','customer@qa.invalid','+967700000000'],[$c2,'Other Central Customer','other@qa.invalid','+967700000002']] as [$uid,$n,$e,$phone])$centerDb->insert('users',['id'=>$uid,'display_name'=>$n,'email_normalized'=>$e,'phone_e164'=>$phone,'state'=>'ACTIVE'],'fixture');
});
if($browserMode){
 $centerDb->tx($org,fn()=>authSetPassword($centerDb,$c,$browserCustomerPassword,'fixture'));
 if(!str_starts_with($browserManifest,sys_get_temp_dir().'/')||file_exists($browserManifest)||is_link($browserManifest)||!is_dir(dirname($browserManifest)))throw new RuntimeException('Private new temp fixture manifest path required');
 $stop=$browserManifest.'.stop';
 $manifestInfo=['center'=>$cc,'branch'=>$lc,'org_slug'=>'off-lease-gate-qa','branch_id'=>$br,'hall_id'=>hex($hallId),'offer_id'=>hex($offerId),'extra_id'=>hex($extraId),
 'owner'=>['login'=>'owner@qa.invalid','password'=>$browserOwnerPassword],'customer'=>['login'=>'customer@qa.invalid','password'=>$browserCustomerPassword],
 'staff'=>['login'=>'lease-local-staff','password'=>'Local-lease-test-password-2026!'],'stop_file'=>$stop];
 $f=fopen($browserManifest,'x');if(!$f)throw new RuntimeException('Private manifest creation failed');chmod($browserManifest,0600);fwrite($f,packJson($manifestInfo));fclose($f);
 echo "PASS browser fixture ready (private manifest, no credentials in output)\n";
 authClearSession();session_write_close();$until=time()+1100;while(time()<$until&&!is_file($stop))usleep(250000);
 if(!is_file($stop))throw new RuntimeException('Browser fixture timed out');echo "PASS browser fixture shutdown\n";exit;
}
$customer=$centerDb->tx($org,fn()=>authCreateSession($centerDb,$centerDb->get('users',$c),false));
$otherCustomer=$centerDb->tx($org,fn()=>authCreateSession($centerDb,$centerDb->get('users',$c2),false));
$call=function(Database $db,array $session,string $action,array $data,?string $id=null,?string $requestId=null):array{
 authActivateSession($session);$_SERVER['HTTP_X_CSRF_TOKEN']=$_SESSION['csrf'];
 return runAction(new Context($db),['action'=>$action,'data'=>$data,'id'=>$id,'requestId'=>$requestId??hex(newId())]);
};
$readList=function(Database $db,array $session):array{authActivateSession($session);return BranchIntentApplication::list(new Context($db));};
$proj=function(Database $db,array $session,string $unit):array{authActivateSession($session);return BranchIntentApplication::projection(new Context($db),$unit);};
$pull=function()use($localSender){authClearSession();sleep(1);return $localSender->exchangeBookingIntents();};
$centerScope=BranchIntentCodec::runtimeScope($centerRuntime->identity(),$bn);$branchScope=BranchIntentCodec::runtimeScope($localRuntime->identity(),$bn);
$centerStore=new BranchIntentStore($centerDb);$branchStore=new BranchIntentStore($localDb);
ck($proj($centerDb,$ownerSession,$br)['mode']==='STOP_WHEN_UNVERIFIED','legacy default mode safely STOP');
deny(fn()=>$call($centerDb,$customer,'branch.remoteBookingMode',['unit_id'=>$br,'mode'=>'PENDING_REQUEST']),'customer cannot change owner branch mode');
$mode=$call($centerDb,$ownerSession,'branch.remoteBookingMode',['unit_id'=>$br,'mode'=>'PENDING_REQUEST']);
ck($mode['mode']==='PENDING_REQUEST'&&$proj($centerDb,$customer,$br)['can_submit_intent']===true,'owner pending mode and actual customer eligibility');
$start=gmdate('Y-m-d\TH:i:s\Z',time()+86400*7);$end=gmdate('Y-m-d\TH:i:s\Z',time()+86400*7+3600);
$data=['unit_id'=>$br,'resource_id'=>hex($hallId),'start'=>$start,'end'=>$end,'expected_guests'=>12,'event_type'=>'WEDDING','customer_name'=>'Synthetic central guest','phone'=>'+967700000001','email'=>'guest@qa.invalid','requirements'=>'synthetic private requirements','note'=>'synthetic note','package_id'=>hex($offerId),'extras'=>[['item_id'=>hex($extraId),'quantity'=>'2.000']]];
$rid=hex(newId());$firstIntent=$call($centerDb,$customer,'intent.create',$data,null,$rid);$intentId=$firstIntent['id'];
ck($firstIntent['state']==='PENDING'&&$firstIntent['booking_id']===null&&$branchStore->get($branchScope,$intentId)===null,'central disconnected pending no remote business write');
ck($call($centerDb,$customer,'intent.create',$data,null,$rid)['id']===$intentId,'same authenticated request id duplicate remains single intent');
deny(fn()=>$call($centerDb,$customer,'intent.create',array_replace($data,['note'=>'different']),null,$rid),'same request id conflicting intent denied');
ck($readList($centerDb,$otherCustomer)['items']===[],'other customer cannot read center intent');
$pull();$incoming=$branchStore->get($branchScope,$intentId);ck($incoming&&$incoming['state']==='RECEIVED_UNCONFIRMED'&&$incoming['booking_id']===null,'actual pinned HTTPS pull and authoritative check creates technical receipt only');
ck($centerStore->get($centerScope,$intentId)['state']==='PENDING','before receipt return center remains pending');
$pull();$listed=$readList($centerDb,$customer);ck(count($listed['items'])===1&&$listed['items'][0]['state']==='RECEIVED_UNCONFIRMED'&&$listed['items'][0]['booking_id']===null,'signed ACK returned, center received-unconfirmed, no booking yet');
$branchList=$readList($localDb,$localStaff);$bi=$branchList['items'][0];ck($bi['id']===$intentId&&$bi['can_decide']===true,'local authorized staff sees exact acknowledged review request');
$detail=$bi['request_detail']??null;
ck(is_array($detail)&&$detail['package']['id']===hex($offerId)&&$detail['package']['name']==='Local Offer'&&$detail['extras']===[['id'=>hex($extraId),'name'=>'Local Extra','quantity'=>'2.000']]&&$detail['requirements']===$data['requirements']&&$detail['note']===$data['note']&&$detail['customer_name']===$data['customer_name']&&$detail['phone']===$data['phone']&&$detail['email']===$data['email'],'branch authorized reviewer sees exact sealed request details before decision');
$centerOwn=$readList($centerDb,$customer)['items'][0];ck(array_key_exists('request_detail',$centerOwn)&&$centerOwn['request_detail']===null&&!str_contains(packJson($centerOwn),'Synthetic central guest')&&!str_contains(packJson($centerOwn),'synthetic private requirements'),'center customer owns summary only, no branch-decrypted private projection');
ck($readList($centerDb,$ownerSession)['scope']==='NONE'&&$readList($centerDb,$otherCustomer)['items']===[],'unrelated central owner/customer cannot see private request review details');

deny(fn()=>$call($centerDb,$ownerSession,'intent.decide',['decision'=>'ACCEPT','expected_digest'=>$bi['expected_digest']],$intentId),'central owner cannot decide branch-owned intent');
$accepted=$call($localDb,$localStaff,'intent.decide',['decision'=>'ACCEPT','expected_digest'=>$bi['expected_digest']],$intentId);
ck($accepted['state']==='UNDER_REVIEW'&&is_string($accepted['booking_id'])&&$localDb->get('bookings',requireId($accepted['booking_id']))['state']==='UNDER_REVIEW','real authorized local staff creates UNDER_REVIEW booking, not confirmed');
$localBook=$localDb->get('bookings',requireId($accepted['booking_id']));ck($localBook['customer_user_id']===null&&str_contains(decryptLocal($lc,$localBook['guest_contact_encrypted']),'Synthetic central guest'),'guest contact encrypted under branch key, no central identity credential copied');
$details=unpackJson($localBook['policy_snapshot']);ck($details['selected_package']['id']===hex($offerId)&&$details['selected_extras'][0]['id']===hex($extraId)&&$details['selected_extras'][0]['quantity']==='2.000'&&$details['requirements']===$data['requirements']&&$localBook['note']===$data['note'],'authoritative booking retains exact published package, quantity, requirements and note');
$again=$call($localDb,$localStaff,'intent.decide',['decision'=>'ACCEPT','expected_digest'=>$bi['expected_digest']],$intentId);ck($again['booking_id']===$accepted['booking_id'],'staff retry cannot create another booking');
$pull();$listed=$readList($centerDb,$customer);ck($listed['items'][0]['state']==='UNDER_REVIEW'&&$listed['items'][0]['booking_id']===$accepted['booking_id'],'central signed receipt reflects actual branch-local under-review booking');
$bigData=array_replace($data,['requirements'=>implode("\n",array_fill(0,6,str_repeat('ح',499))),'note'=>str_repeat('🎊',4000)]);
$large=$call($centerDb,$customer,'intent.create',$bigData);
ck(strlen($centerStore->get($centerScope,$large['id'])['wire'])>32768,'valid multilingual intent stored above old wire cap');
$pull();$pull();$largeItems=$readList($localDb,$localStaff)['items'];$largeRow=array_values(array_filter($largeItems,fn($x)=>$x['id']===$large['id']))[0];
ck($largeRow['state']==='RECEIVED_UNCONFIRMED'&&$largeRow['request_detail']['requirements']===$bigData['requirements']&&$largeRow['request_detail']['note']===$bigData['note'],'actual pinned TLS large signed nested response and scoped review retain exact Unicode text');
$call($localDb,$localStaff,'intent.decide',['decision'=>'REJECT','expected_digest'=>$largeRow['expected_digest']],$large['id']);$pull();
ck($centerStore->get($centerScope,$large['id'])['state']==='REJECTED','large typed request actual staff decision reconciles');
$call($centerDb,$ownerSession,'branch.remoteBookingMode',['unit_id'=>$br,'mode'=>'STOP_WHEN_UNVERIFIED']);$pull();
ck($proj($centerDb,$customer,$br)['freshness']==='CURRENT'&&$proj($centerDb,$customer,$br)['can_submit_intent']===true,'fresh authenticated heartbeat enables contacting STOP, not confirmed availability');
$live=$call($centerDb,$customer,'intent.create',$data);ck($live['state']==='CONTACTING'&&$live['booking_id']===null,'STOP short live request initially unconfirmed');
$pull();$pull();
$liveRow=$centerStore->get($centerScope,$live['id']);ck($liveRow['state']==='RECEIVED_UNCONFIRMED'&&$liveRow['booking_id']===null,'timely actual live branch check signed ACK, no automatic staff booking');
$wrongScope=$centerScope;$wrongScope['partition']=hex($sibling);ck($centerStore->get($wrongScope,$live['id'])===null,'wrong branch cannot read technical intent');
$beforeCount=(int)$localDb->one('SELECT COUNT(*) n FROM bookings')['n'];
$block=$call($localDb,$localStaff,'calendar.block',['resource_id'=>hex($hallId),'start'=>$start,'end'=>$end,'reason'=>'Synthetic competing operational blackout']);
$reviewItems=$readList($localDb,$localStaff)['items'];$reviewItem=array_values(array_filter($reviewItems,fn($x)=>$x['id']===$live['id']))[0];
$race=$call($localDb,$localStaff,'intent.decide',['decision'=>'ACCEPT','expected_digest'=>$reviewItem['expected_digest']],$live['id']);
ck($race['state']==='REJECTED'&&$race['booking_id']===null&&(int)$localDb->one('SELECT COUNT(*) n FROM bookings')['n']===$beforeCount,'authoritative calendar changed after ACK: staff acceptance rejects with no booking creation');
$pull();$conflicting=$call($centerDb,$customer,'intent.create',$data);ck($conflicting['state']==='CONTACTING','fresh STOP is connectivity not availability');
$pull();$pull();ck($centerStore->get($centerScope,$conflicting['id'])['state']==='REJECTED','actual branch blocked slot signed rejection');
$unanswered=$call($centerDb,$customer,'intent.create',$data);
ck($unanswered['state']==='CONTACTING','unanswered STOP initially contacting only');
sleep(BranchIntentCodec::HEARTBEAT_FRESH+2);
$stale=$proj($centerDb,$customer,$br);ck($stale['freshness']==='STALE'&&$stale['can_submit_intent']===false,'disconnected STOP stale disables new submission');
deny(fn()=>$call($centerDb,$customer,'intent.create',$data),'stale STOP rejected rather than queued');
ck($centerStore->effective($centerStore->get($centerScope,$unanswered['id']),time())==='EXPIRED','short unanswered STOP expires with no late branch state');
$call($centerDb,$ownerSession,'branch.remoteBookingMode',['unit_id'=>$br,'mode'=>'PENDING_REQUEST']);
$pending=$call($centerDb,$customer,'intent.create',$data);ck($pending['state']==='PENDING'&&$branchStore->get($branchScope,$pending['id'])===null,'owner pending mode permits explicit nonconfirmed offline queue');
$pull();$pull();ck($centerStore->get($centerScope,$pending['id'])['state']==='REJECTED'&&$branchStore->get($branchScope,$unanswered['id'])===null,'reconnect checks branch occupancy and never delivers expired STOP');
echo "Actual signed HTTPS intent UI-action domain engineering proof; no physical or installed UI acceptance.\n";

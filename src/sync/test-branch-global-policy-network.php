<?php
declare(strict_types=1);
if(!is_file(__DIR__.'/BranchGlobalPolicy.php'))throw new RuntimeException('RED: branch global policy codec absent');
require_once __DIR__.'/BranchGlobalPolicy.php';
require_once __DIR__.'/BranchCenterLeaseGate.php';
require_once __DIR__.'/../app/Manage.php';
require_once __DIR__.'/../app/BranchSyncManual.php';
require_once __DIR__.'/../app/BranchSyncStatus.php';
require_once __DIR__.'/../app/BranchSeedExport.php';
require_once __DIR__.'/BranchRuntimeBootstrap.php';
if(!method_exists(BranchRuntimeSender::class,'synchronize'))throw new RuntimeException('RED: verified network policy pull absent');
require_once __DIR__.'/BranchLocalCredential.php';
require_once __DIR__.'/BranchLocalRuntimeActivation.php';
require_once __DIR__.'/BranchBatchNetwork.php';
require_once __DIR__.'/BranchAttachmentSpool.php';
if(!is_file(__DIR__.'/BranchCenterLeaseGate.php'))throw new RuntimeException('RED: central runtime lease gate missing');
require_once __DIR__.'/BranchOfflineLeaseIssuer.php';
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
$a->tx(null,function()use($a,$org,$branch,$sibling,$owner,$staff,$ownerRole,$staffRole,$staffGrant,$perm){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'LEASEQA','display_name'=>'Offline lease test','public_slug'=>'off-lease-gate-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30,'public_listing'=>1,'public_contact'=>['private'=>'CENTRAL-CONTACT-NOT-SYNCED'],'booking_policy'=>['version'=>'1','modules'=>['customers'=>true,'suppliers'=>true],'is_demo'=>false,'deployment_mode'=>'central-private','deposit_mode'=>'PERCENT','deposit_value'=>10,'unknown'=>'CENTRAL-UNKNOWN-NOT-SYNCED'],'approval_policy'=>['version'=>1,'separate_maker_reviewer_executor'=>true,'notification_preferences'=>['email_sender'=>'CENTRAL-CHANNEL-NOT-SYNCED']]],'fixture');
 $a->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Branch A','state'=>'ACTIVE','public_listing'=>1],'fixture');
 $a->insert('org_units',['id'=>$sibling,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'B','display_name'=>'Sibling not replicated','state'=>'ACTIVE','public_listing'=>1],'fixture');
 foreach([[$owner,'Owner'],[$staff,'Selected staff']] as [$id,$name])$a->insert('users',['id'=>$id,'display_name'=>$name,'state'=>'ACTIVE'],'fixture');
 foreach([[$ownerRole,'OWNER','ORG','WITH_SUBTREE','*',newId(),$owner,$org,'SUBTREE',newId()],[$staffRole,'BRANCH_STAFF','BRANCH','UNIT_ONLY','bookings',$perm,$staff,$branch,'UNIT',$staffGrant]] as [$r,$code,$kind,$scope,$permission,$pid,$usr,$unit,$mode,$gid]){
  $a->insert('roles',['id'=>$r,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>$scope,'unit_kind_allowed'=>$kind,'state'=>'ACTIVE'],'fixture');
  $a->insert('role_permissions',['id'=>$pid,'org_id'=>$org,'role_id'=>$r,'permission_code'=>$permission,'state'=>'ENABLED'],'fixture');
  $a->insert('role_grants',['id'=>$gid,'org_id'=>$org,'unit_id'=>$unit,'user_id'=>$usr,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>$mode,'valid_from'=>utc(),'valid_to'=>$usr===$staff?utc(time()+7200):null,'state'=>'ACTIVE'],'fixture');
 }
});
if(getenv('ANDROID_TARGET_AUTHORITY_QA')==='1'){
    require __DIR__.'/test-android-target-authority.php';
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
$proc=proc_open(['python3',__DIR__.'/test-branch-runtime-receiver-peer.py',$tls,__DIR__.'/test-branch-runtime-receiver-worker.php'],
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
$result=BranchOfflineLeaseIssuer::issue($centerCtx,$root,$runtime,$receiptWire,getenv('ANDROID_TARGET_AUTHORITY_QA')==='1'?45:600);
file_put_contents(dirname($lc['storage']).'/branch-seed.pending','STAGED');
file_put_contents(dirname($lc['storage']).'/recovery.pending','BRANCH_SEED_STAGED');
$activation=new BranchLocalRuntimeActivation($b,$localId,$seed);
$activation->activate($result['wire']);
$localFence=$activation->boundFence();$sender=BranchRuntimeSender::bind($b,$localId,$localFence);
unlink(dirname($lc['storage']).'/branch-seed.pending');unlink(dirname($lc['storage']).'/recovery.pending');
$request=fn()=>BranchGlobalPolicy::request($localId,$localFence,2);
$apply=fn(string $req,string $snapshot)=>BranchGlobalPolicy::apply($b,$localId,$req,$snapshot);
$read=fn()=>new Context($b);
authClearSession();
ck($read()->publicInfo()['org']===null,'initial fresh branch publication remains fail closed');
$hall=$b->tx($org,fn()=>$b->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'LOCAL-HALL','name'=>'Local Hall','state'=>'ACTIVE','is_public'=>1,'published_at'=>utc()],'fixture'));
$hallId=$hall['id'];
$req=$request();$snapshot=$respond($req);$body=unpackJson(base64_decode(unpackJson($snapshot)['body']));
ck(!str_contains(packJson($body),'CENTRAL-CONTACT')&&!str_contains(packJson($body),'CENTRAL-UNKNOWN')&&!str_contains(packJson($body),'CENTRAL-CHANNEL')&&!str_contains(packJson($body),'central-private')&&!str_contains(packJson($body),hex($staff))&&!str_contains(packJson($body),hex($sibling)),'response excludes unapproved fields, sibling and auth identities');
$firstSync=$sender->synchronize(1);$first=$firstSync['policy'];
ck($firstSync['delivered']===1&&$firstSync['retry']===0&&$firstSync['pending']===0&&$centerDb->get('catalog_items',$hallId)!==null,'actual HTTPS policy-first synchronization then signed business receipt');
$reopen=function(bool $expectedCustomer,bool $expectedSupplier,int $count)use($lc,$org){
    authClearSession();$freshDb=new Database($lc);$rt=BranchRuntimeBootstrap::open($freshDb);
    ck($rt&&$rt->mode()==='BRANCH_ACTIVE'&&moduleFlags($freshDb->get('org_units',$org))===['customers'=>$expectedCustomer,'suppliers'=>$expectedSupplier]&&
       count((new Context($freshDb))->publicInfo()['items'])===$count&&$rt->sender()->policyStatus()['status']==='APPLIED','fresh verified branch bootstrap preserves signed global policy projection');
};
$reopen(true,true,1);
$freshCenter=new Database($cc);$freshRuntime=BranchRuntimeBootstrap::open($freshCenter);
ck($freshRuntime&&$freshRuntime->mode()==='CENTRAL_FENCED','fresh center bootstrap still verifies after actual policy and business pull');
$localStaffSession=$b->tx($org,fn()=>authCreateSession($b,$b->get('users',$staff),false));
ck($first['status']==='APPLIED'&&moduleFlags($b->get('org_units',$org))===['customers'=>true,'suppliers'=>true],'first authenticated policy snapshot enables exact modules');
$pub=$read()->publicInfo();ck($pub['org']!==null&&count($pub['branches'])===1&&count($pub['items'])===1&&$pub['items'][0]['id']===hex($hallId),'actual public landing shows only matching listed branch and local catalog');
ck($b->get('org_units',$sibling)===null,'no other branch data imported');
$rootAfter=$b->get('org_units',$org);
ck(unpackJson($rootAfter['booking_policy'])['deployment_mode']==='local-only'&&unpackJson($rootAfter['booking_policy'])['is_demo']===false&&unpackJson($rootAfter['approval_policy'])['notification_preferences']['email_sender']==='local-only'&&($rootAfter['public_contact']===null||!str_contains($rootAfter['public_contact'],'CENTRAL-CONTACT')),'local setup/channel settings and identity/contact preserved');
$markers=fn()=>(int)$b->one("SELECT COUNT(*) n FROM audit_events WHERE result_code='BRANCH_GLOBAL_POLICY_APPLIED_V1'")['n'];
$n=$markers();$req2=$request();$ck2=$apply($req2,$respond($req2));ck($ck2['status']==='UNCHANGED'&&$markers()===$n,'same version pair and digest idempotent for fresh nonce');
deny(fn()=>$apply($req2,$snapshot),'old response cannot answer fresh request nonce');
$forged=$body;$forged['policy']['hold_minutes']=31;$forged['policy_sha256']=hash('sha256',packJson($forged['policy']));
deny(fn()=>$apply($req,sig($forged,$center)),'same signed version pair with conflicting digest rejected');
$mal=$body;$mal['policy']['booking_policy']['private_key']='do-not-import';$mal['policy_sha256']=hash('sha256',packJson($mal['policy']));
deny(fn()=>$apply($req,sig($mal,$center)),'signed unknown nested policy field rejected');
deny(fn()=>$apply($req,sig($body,$wrong)),'wrong center signer rejected');
$wrongTarget=$body;$wrongTarget['partition']=hex($sibling);deny(fn()=>$apply($req,sig($wrongTarget,$center)),'signed cross-branch response rejected');
$oldReq=unpackJson(base64_decode(unpackJson($req)['body']));$oldReq['issued_at']=time()-200;
deny(fn()=>$respond(sig($oldReq,$node)),'stale request time rejected');
deny(fn()=>$respond(sig(unpackJson(base64_decode(unpackJson($req)['body'])),$wrong)),'wrong node signature rejected');
$badReq=unpackJson(base64_decode(unpackJson($req)['body']));$badReq['profile_sha256']=str_repeat('0',64);deny(fn()=>$respond(sig($badReq,$node)),'wrong root signed peer profile scope rejected');
$pendingHall=$b->tx($org,fn()=>$b->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'POLICY-PENDING','name'=>'Pending while policy not verified','state'=>'ACTIVE'],'fixture'));
$centerDb->tx($org,fn()=>$centerDb->update('role_permissions',$centerDb->get('role_permissions',$perm),['state'=>'REVOKED'],'fixture'));
deny(fn()=>$respond($request()),'current central grant policy revocation blocks read');
$refused=$sender->synchronize(1);ck($refused['policy']['status']==='RETRY'&&$refused['delivered']===0&&$refused['retry']===1&&$refused['pending']===1&&$centerDb->get('catalog_items',$pendingHall['id'])===null,'actual HTTPS revoked lease policy blocks outgoing queued business without false success');
$centerDb->tx($org,fn()=>$centerDb->update('role_permissions',$centerDb->get('role_permissions',$perm),['state'=>'ENABLED'],'fixture'));
// Existing center portal account fixture: verifies the shared revocation
// helper preserves org.update behavior. Independent local topology remains
// staff-only; this does not provision or claim a branch customer account.
$customer=newId();$centerDb->tx($org,fn()=>$centerDb->insert('users',['id'=>$customer,'display_name'=>'Synthetic customer','state'=>'ACTIVE'],'fixture'));
$customerSession=$centerDb->tx($org,fn()=>authCreateSession($centerDb,$centerDb->get('users',$customer),false));
authActivateSession($ownerSession);$centerCtx=new Context($centerDb);
$centerDb->tx($org,fn()=>orgSave($centerCtx,['customers'=>false,'suppliers'=>false,'hold_minutes'=>50,'deposit_percent'=>25]));
$offReq=$request();$offSnap=$respond($offReq);$offSync=$sender->synchronize(1);$off=$offSync['policy'];authClearSession();
ck($offSync['delivered']===1&&$offSync['pending']===0,'verified restored policy authorizes delivery of preserved queued data');
ck($off['status']==='APPLIED'&&moduleFlags($b->get('org_units',$org))===['customers'=>false,'suppliers'=>false]&&$read()->publicInfo()['org']===null,'actual module disable closes local customer landing and supplier flag');
ck($b->get('catalog_items',$hallId)['name']==='Local Hall'&&$b->get('users',$staff)['state']==='ACTIVE'&&$b->get('role_grants',$staffGrant)['state']==='ACTIVE','local catalog, staff and exact grant unchanged by disabled portals');
ck($centerDb->get('auth_records',requireId($customerSession['id']))['state']==='REVOKED','existing center customer session revoked by shared helper');
authActivateSession($localStaffSession);ck($read()->user['id']===$staff&&$b->get('auth_records',requireId($localStaffSession['id']))['state']==='ACTIVE','actual local staff session remains authorized when both portals disabled');authClearSession();
ck((int)$b->get('org_units',$org)['hold_minutes']===50&&unpackJson($b->get('org_units',$org)['booking_policy'])['deposit_percent']===25,'whitelisted root booking policy synchronized');
$reopen(false,false,0);
deny(fn()=>$apply($req,$snapshot),'older version pair rejected after newer policy');
authActivateSession($ownerSession);$centerCtx=new Context($centerDb);
$centerDb->tx($org,fn()=>orgSave($centerCtx,['customers'=>true,'suppliers'=>true]));
$onReq=$request();$onSnap=$respond($onReq);$onPull=$sender->pullGlobalPolicy();ck($onPull['status']==='APPLIED','actual trusted HTTPS re-enabled policy pull');authClearSession();
ck(moduleFlags($b->get('org_units',$org))===['customers'=>true,'suppliers'=>true]&&count($read()->publicInfo()['items'])===1,'re-enable via actual center org action restores local public read');
$reopen(true,true,1);
$centerDb->tx($org,fn()=>$centerDb->update('org_units',$centerDb->get('org_units',$branch),['public_listing'=>0],'fixture'));
$branchReq=$request();$branchSnap=$respond($branchReq);$pull=$sender->pullGlobalPolicy();ck($pull['status']==='APPLIED','actual HTTPS branch-only visibility pull');
$hidden=$read()->publicInfo();ck($hidden['org']!==null&&$hidden['branches']===[]&&$hidden['items']===[],'independent branch row version hides only its local public listing');
$n=$markers();$centerDb->tx($org,fn()=>$centerDb->update('org_units',$centerDb->get('org_units',$sibling),['public_listing'=>0],'fixture'));
$otherReq=$request();ck($apply($otherReq,$respond($otherReq))['status']==='UNCHANGED'&&$markers()===$n,'sibling row version has no effect on matching branch projection');
$centerDb->tx($org,fn()=>$centerDb->update('org_units',$centerDb->get('org_units',$branch),['public_listing'=>1],'fixture'));
$showReq=$request();$showSnap=$respond($showReq);$pull=$sender->pullGlobalPolicy();ck($pull['status']==='APPLIED','actual HTTPS branch-only visibility restore');
ck(count($read()->publicInfo()['items'])===1,'branch-only re-enable updates exact matching listing');
$marker=$b->one("SELECT * FROM audit_events WHERE result_code='BRANCH_GLOBAL_POLICY_APPLIED_V1' ORDER BY reason_code DESC LIMIT 1");$saved=$marker['event_details'];$tamper=unpackJson($saved);$tamper['policy_sha256']=str_repeat('0',64);
$edit=$b->pdo->prepare('UPDATE audit_events SET event_details=? WHERE id=?');$edit->bindValue(1,packJson($tamper));$edit->bindValue(2,$marker['id'],PDO::PARAM_LOB);$edit->execute();
$lastReq=$request();deny(fn()=>$apply($lastReq,$respond($lastReq)),'tampered signed durable marker denied');
$edit->bindValue(1,$saved);$edit->execute();
ck($apply($lastReq,$respond($lastReq))['status']==='UNCHANGED','restored authentic durable marker accepted');
ck((int)$b->one("SELECT COUNT(*) n FROM audit_events WHERE result_code='BRANCH_BATCH_OUT_PENDING_V1'")['n']===2,'central policy changes never re-enter outgoing journal');
deny(fn()=>$b->tx($org,fn()=>$b->update('org_units',$b->get('org_units',$org),['public_listing'=>0],'fixture:ordinary')),'ordinary local update of global root still fenced');
deny(fn()=>$b->tx($org,fn()=>$b->update('org_units',$b->get('org_units',$branch),['public_listing'=>0],'fixture:ordinary')),'ordinary local branch listing modification still fenced');
$rawHttp=function(string $path,string $wire)use($endpoint,$tls,$pem):int{
    $u=substr($endpoint,0,-strlen('/branch-sync.php')).$path;
    $ctx=stream_context_create(['ssl'=>['verify_peer'=>true,'verify_peer_name'=>true,'cafile'=>$tls.'/cert.pem',
        'peer_fingerprint'=>['sha256'=>openssl_x509_fingerprint($pem,'sha256')]],'http'=>['method'=>'POST',
        'header'=>"Content-Type: application/json\r\n",'content'=>$wire,'timeout'=>8,'ignore_errors'=>true,'follow_location'=>0]]);
    $f=fopen($u,'rb',false,$ctx);if(!$f)throw new RuntimeException('Fixture HTTP unavailable.');
    $meta=stream_get_meta_data($f);fclose($f);preg_match('~^HTTP/\d(?:\.\d)? (\d{3})~',$meta['wrapper_data'][0]??'',$m);return (int)($m[1]??0);
};
$good=$request();$gb=unpackJson(base64_decode(unpackJson($good)['body']));
ck($rawHttp('/branch-policy.php',$good)===200,'actual fixed TLS policy route accepts exact current signed request');
ck($rawHttp('/branch-policy.php?x=1',$good)===404,'actual TLS policy query path denied');
ck($rawHttp('/branch-policy.php',sig($gb,$wrong))===403,'actual TLS policy wrong node key denied');
$gb['issued_at']=time()-200;ck($rawHttp('/branch-policy.php',sig($gb,$node))===403,'actual TLS policy stale node request denied');
$manualDb=new Database($lc);$manualRuntime=BranchRuntimeBootstrap::open($manualDb);
authActivateSession($localStaffSession);$manualCtx=new Context($manualDb);$csrf=$_SESSION['csrf'];
$status=branchSyncStatus($manualCtx);
ck($status['global_policy']['status']==='APPLIED'&&$status['manual_sync_allowed']===true&&!str_contains(packJson($status),'snapshot_wire'),'actual staff status exposes only safe last applied policy metadata');
$mr=branchSyncManual($manualCtx,['org'=>$o],$csrf);
ck($mr['policy']['status']==='UNCHANGED'&&$mr['policy']['verified_at']!==null&&$mr['delivered']===0&&$mr['pending']===0,'actual authenticated manual sync verifies policy first on released runtime');
authClearSession();
$offlineHall=$b->tx($org,fn()=>$b->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'POLICY-OFFLINE','name'=>'Offline policy retry fixture','state'=>'ACTIVE'],'fixture'));
proc_terminate($proc);proc_close($proc);
$offline=$sender->synchronize(1);
ck($offline['policy']['status']==='RETRY'&&$offline['delivered']===0&&$offline['pending']===1&&$centerDb->get('catalog_items',$offlineHall['id'])===null,
   'actual offline center retains encrypted queue and does not claim current policy');
ck($sender->policyStatus()['status']==='APPLIED','last verified applied policy remains local evidence independent of connectivity');
if(getenv('ANDROID_TARGET_AUTHORITY_QA')==='1')require __DIR__.'/test-android-target-authority.php';
echo "Global policy HTTPS actual dual MySQL contract passed.\n";

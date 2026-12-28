<?php
declare(strict_types=1);
require_once __DIR__.'/../app/BranchSeedExport.php';
require_once __DIR__.'/BranchRuntimeBootstrap.php';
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
$org=newId();$branch=newId();$owner=newId();$staff=newId();$ownerRole=newId();$staffRole=newId();$staffGrant=newId();$perm=newId();$o=hex($org);$br=hex($branch);$cn=hex(newId());$bn=hex(newId());
$center=keypair();$node=keypair();$wrong=keypair();
$a->tx(null,function()use($a,$org,$branch,$owner,$staff,$ownerRole,$staffRole,$staffGrant,$perm){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'LEASEQA','display_name'=>'Offline lease test','public_slug'=>'off-lease-gate-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 $a->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Branch A','state'=>'ACTIVE'],'fixture');
 foreach([[$owner,'Owner'],[$staff,'Selected staff']] as [$id,$name])$a->insert('users',['id'=>$id,'display_name'=>$name,'state'=>'ACTIVE'],'fixture');
 foreach([[$ownerRole,'OWNER','ORG','WITH_SUBTREE','*',newId(),$owner,$org,'SUBTREE',newId()],[$staffRole,'BRANCH_STAFF','BRANCH','UNIT_ONLY','bookings',$perm,$staff,$branch,'UNIT',$staffGrant]] as [$r,$code,$kind,$scope,$permission,$pid,$usr,$unit,$mode,$gid]){
  $a->insert('roles',['id'=>$r,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>$scope,'unit_kind_allowed'=>$kind,'state'=>'ACTIVE'],'fixture');
  $a->insert('role_permissions',['id'=>$pid,'org_id'=>$org,'role_id'=>$r,'permission_code'=>$permission,'state'=>'ENABLED'],'fixture');
  $a->insert('role_grants',['id'=>$gid,'org_id'=>$org,'unit_id'=>$unit,'user_id'=>$usr,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>$mode,'valid_from'=>utc(),'valid_to'=>$usr===$staff?utc(time()+7200):null,'state'=>'ACTIVE'],'fixture');
 }
});
$ownerSession=authCreateSession($a,$a->get('users',$owner),false);authActivateSession($ownerSession);$csrf=$_SESSION['csrf'];$ctx=new Context($a);
$np=base64_encode(pub($node));$proof=base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge($o,$br,$bn,$np),$node));
$a->tx($org,fn()=>BranchNodeRegistration::stage($ctx,['branch'=>$br,'node'=>$bn,'public_key'=>$np,'proof'=>$proof]));
$seedResult=BranchSeedExport::export($cc,['org'=>$o,'branch'=>$br,'node'=>$bn,'confirm_fresh_only'=>true],$csrf);
$rootPub=base64_decode($seedResult['root_public_key']);$seed=$seedResult['sha256'];
// Synthetic test obtains private fixture signer only to build signed topology/grant.
// Production helper receives it only from the owner's scoped internal closure.
$record=unpackJson(file_get_contents($cc['storage'].'/organization-seed-signer.json'));
$plain=decryptLocal($cc,base64_decode($record['encrypted_secret']));$root=substr($plain,16);sodium_memzero($plain);
BranchFreshSeed::import($b,$seedResult['wire'],$seed,$o,$br,$bn,$node,$rootPub);
$helper=new BranchLocalCredential($b,$o,$br,$bn,$seed,$rootPub,pub($node));
$challenge=$helper->prepare(hex($staff),[hex($staffRole)],[hex($staffGrant)],'lease-local-staff');
$auth=BranchSeedExport::authorizeCredential($cc,['org'=>$o,'challenge_wire'=>sig($challenge,$node),'confirm_local_credential'=>true],$csrf);
$helper->stage($auth['wire'],'Local-lease-test-password-2026!');
$manifest=sig(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$o,'revision'=>1,'central_node'=>$cn,'branches'=>[['branch'=>$br,'node'=>$bn,'epoch'=>1]]],$root);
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
ck(is_file($tls.'/port'),'actual local TLS peer ready');
$endpoint='https://localhost:'.trim(file_get_contents($tls.'/port')).'/branch-sync.php';
$pem=file_get_contents($tls.'/cert.pem');$cert=openssl_x509_read($pem);
$profile=sig(['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$o,'manifest_sha256'=>hash('sha256',$manifest),'revision'=>1,'sender'=>$bn,'recipient'=>$cn,'partition'=>$br,'epoch'=>1,
 'sender_public_key'=>base64_encode(pub($node)),'recipient_public_key'=>base64_encode(pub($center)),'endpoint'=>$endpoint,'certificate_sha256'=>openssl_x509_fingerprint($cert,'sha256'),'ca_sha256'=>hash('sha256',$pem)],$root);
$runtimeBase=['v'=>1,'org'=>$o,'root_public'=>base64_encode($rootPub),'manifest'=>$manifest,'peers'=>[['wire'=>$profile,'ca'=>base64_encode($pem),'leaf'=>base64_encode($pem)]]];
BranchRuntimeIdentity::stage($cc,$runtimeBase+['node'=>$cn,'node_secret'=>base64_encode($center)]);
$localId=BranchRuntimeIdentity::stage($lc,$runtimeBase+['node'=>$bn,'node_secret'=>base64_encode($node)]);
$guard=new BranchCentralFence($a,$o,$rootPub,$cn,pub($center),$center);$actualFence=$guard->stageAndBind($manifest,$cw,$fence);
$centerDb=new Database($cc);$runtime=BranchRuntimeBootstrap::open($centerDb);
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

// Adversarial fixture only: a node with its own signing key can manufacture
// packets even before activation. Locally mark synthetic unit active solely
// so actual attachment codec can make valid signed bytes; center must refuse.
$b->tx($org,fn()=>$b->update('org_units',$b->get('org_units',$branch),['state'=>'ACTIVE'],'fixture:adversarial'));
$call=fn($method,$type,$path,$wire,$tlsFlag=true)=>$runtime->receiver()->handle($method,$type,$path,$wire,$tlsFlag);
$boundManifest=$guard->boundManifest();$boundFence=$guard->boundFence();
$gateOriginal=new BranchCenterLeaseGate($a,$runtime->identity(),$boundManifest,$actualFence);
$profiles=array_column($runtime->identity()->peers(),'profile');
$unboundDb=new Database($cc);
deny(fn()=>new BranchRuntimeReceiver($unboundDb,$boundManifest,$cn,$center,$boundFence,$profiles,$gateOriginal),'unbound DB cannot reuse verified center fence');
$equivalent=new BranchWriteFence($boundManifest,new BranchOwnership($org,fn($t,$id)=>$a->get($t,$id)),$org,$cn,1,1);
deny(fn()=>new BranchRuntimeReceiver($a,$boundManifest,$cn,$center,$equivalent,$profiles,$gateOriginal),'equivalent but unbound central fence refused');
deny(fn()=>new BranchRuntimeReceiver($a,$boundManifest,$cn,$wrong,$boundFence,$profiles,$gateOriginal),'wrong center signing key refused');
deny(fn()=>new BranchRuntimeReceiver($a,$boundManifest,$cn,$center,$boundFence,[$localId->peers()[$bn]['profile']],$gateOriginal),'source-local profile refused');
$otherManifest=sig(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$o,'revision'=>1,'central_node'=>$cn,'branches'=>[['branch'=>$br,'node'=>$bn,'epoch'=>1],['branch'=>hex(newId()),'node'=>hex(newId()),'epoch'=>1]]],$root);
$otherBody=unpackJson(base64_decode(unpackJson($profile)['body']));$otherBody['manifest_sha256']=hash('sha256',$otherManifest);
$otherProfile=BranchPeerProfile::verify(sig($otherBody,$root),$otherManifest,$rootPub,$o,$cn,pub($center));
deny(fn()=>new BranchRuntimeReceiver($a,$boundManifest,$cn,$center,$boundFence,[$otherProfile],$gateOriginal),'same revision different signed profile manifest refused');
$outbox=new BranchBatchOutbox($b,$localId->authority(),$bn,$cn,$node,1);
$hall=$b->tx($org,fn()=>$b->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'LEASE-HALL','name'=>'Lease gate hall','state'=>'ACTIVE'],'fixture'));
$hallId=$hall['id'];$wire=$outbox->enqueue(hex(newId()),[BranchCatalogReplica::change(null,$hall)]);
$png=base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTJ8AAAAASUVORK5CYII=');
$key=bin2hex(random_bytes(24));mkdir($lc['storage'].'/files',0700);file_put_contents($lc['storage'].'/files/'.$key,$png);
$att=$b->tx($org,fn()=>$b->insert('attachments',['org_id'=>$org,'unit_id'=>$branch,'target_item_id'=>$hallId,'storage_key'=>$key,'file_purpose'=>'HALL_MEDIA','access_class'=>'PUBLIC_ASSET','original_name'=>'qa.png','verified_mime'=>'image/png','size_bytes'=>strlen($png),'sha256_digest'=>hash('sha256',$png,true),'state'=>'CLEAN','scan_at'=>utc(),'state_reason'=>'TYPE_AND_SIZE_VALIDATED'],'fixture'));
$spool=new BranchAttachmentSpool($b,$localId->authority(),$bn,$cn,1,$node,pub($center));
$tid=$b->tx($org,fn()=>$spool->prepare($att));
$body=unpackJson(base64_decode(unpackJson($wire)['body']));$forged=$body;$forged['sender']=hex(newId());
ck($call('POST','application/json','/branch-sync.php',BranchChangeBatch::sign($forged,$wrong))['status']===403,'unenrolled signed sender refused');
ck($call('POST','application/json','/branch-sync.php',BranchChangeBatch::sign($body,$wrong))['status']===403,'known sender wrong signature refused');
$awire=$outbox->enqueue(hex(newId()),[BranchAttachmentReplica::change(null,$att,$tid,['org'=>$o,'sender'=>$bn,'recipient'=>$cn,'partition'=>$br,'epoch'=>1])]);
$p=$spool->forPendingBatch($outbox,$awire)[0];$delivery=new BranchAttachmentDelivery($localId->authority(),$bn,$cn,$node,pub($center));
$publish=$delivery->publicationRequest($p);
ck($call('GET','application/json','/branch-sync.php',$wire)['status']===405,'wrong method refused');
ck($call('POST','text/plain','/branch-sync.php',$wire)['status']===415,'wrong type refused');
ck($call('POST','application/json','/branch-sync.php',$wire,false)['status']===403,'untrusted TLS refused');
ck($call('POST','application/json','/branch-sync.php?x=1',$wire)['status']===404,'query path refused');
ck($call('POST','application/json','/branch-sync.php',str_repeat('A',1048577))['status']===413,'oversized body refused');
ck($call('POST','application/json','/branch-sync.php','{')['status']===400,'malformed body refused');
$input=fopen('php://temp','w+b');fwrite($input,$wire);rewind($input);
ck($runtime->receiver()->handleStream('POST','application/json','/branch-sync.php',$input,true,'1048577')['status']===413&&ftell($input)===0,'oversized declared stream refused before reading');
ck($runtime->receiver()->handleStream('POST','application/json','/branch-sync.php',$input,true,'-1')['status']===400&&ftell($input)===0,'invalid stream length refused');
ck($runtime->receiver()->handleStream('POST','application/json','/branch-sync.php',$input,false,(string)strlen($wire))['status']===403&&ftell($input)===0,'untrusted TLS refused before stream read');fclose($input);
ck($call('POST','application/json','/branch-sync.php',$wire)['status']===403,'valid signed branch batch denied before lease');
foreach([['begin',$p['manifest']],['chunk',$p['chunks'][0]],['publish',$publish]] as [$action,$raw])
 ck($call('POST','application/json','/branch-attachment/'.$action,$raw)['status']===403,'valid attachment '.$action.' denied before lease');
ck($centerDb->get('catalog_items',$hallId)===null&&$centerDb->get('attachments',$att['id'])===null,'prelease rejected without business writes');
$result=BranchOfflineLeaseIssuer::issue($centerCtx,$root,$runtime,$receiptWire,25);
$lease=unpackJson(base64_decode(unpackJson($result['wire'])['body']));
ck($lease['expires_at']>time()+2,'root issued actual live lease');
$event=$centerDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_OFFLINE_LEASE_ISSUED_V1'");
$normal=$event['event_details'];$tampered=unpackJson($normal);$tampered['lease_sha256']=str_repeat('0',64);
$edit=$centerDb->pdo->prepare('UPDATE audit_events SET event_details=? WHERE id=?');$edit->bindValue(1,packJson($tampered));$edit->bindValue(2,$event['id'],PDO::PARAM_LOB);$edit->execute();
ck($call('POST','application/json','/branch-sync.php',$wire)['status']===403,'tampered durable lease marker denied');
$edit->bindValue(1,$normal);$edit->execute();
// Test-only direct corruption of signed marker/row, recomputing the audit
// digest so exact runtime-context validation (not only hash failure) is tested.
function fixtureLeaseMarker(Database $db,array $row,array $details):void{
 $d=['id'=>$row['id'],'org_id'=>$row['org_id'],'unit_id'=>$row['unit_id'],'event_kind'=>$row['event_kind'],'event_details'=>$details,
     'trace_id'=>$row['trace_id'],'occurred_at'=>$row['occurred_at'],'result_code'=>$row['result_code'],'entity_id'=>$row['entity_id'],'dedupe_key'=>$row['dedupe_key']];
 foreach($d as $k=>$v)if(is_string($v)&&binaryField($k))$d[$k]=hex($v);ksort($d);
 $h=hash('sha256',packJson([$row['created_actor'],$d]),true);
 $q=$db->pdo->prepare('UPDATE audit_events SET event_details=?,event_digest=? WHERE id=?');$q->bindValue(1,packJson($details));$q->bindValue(2,$h,PDO::PARAM_LOB);$q->bindValue(3,$row['id'],PDO::PARAM_LOB);$q->execute();
}
$originalMarker=BranchOfflineLeaseIssuer::verifiedLeaseChain($centerDb,$o,$br,$bn,$rootPub)[0]['marker'];
foreach(['profile_sha256','grant_sha256','receipt_sha256'] as $wrongField){
 $badLease=$lease;$badLease[$wrongField]=str_repeat('b',64);$badMarker=$originalMarker;
 $badMarker['lease_wire']=sig($badLease,$root);$badMarker['lease_sha256']=hash('sha256',$badMarker['lease_wire']);
 fixtureLeaseMarker($centerDb,$event,$badMarker);
 ck($call('POST','application/json','/branch-sync.php',$wire)['status']===403,'root-signed mismatched lease '.$wrongField.' refused');
}
fixtureLeaseMarker($centerDb,$event,$originalMarker);
$centerDb->tx($org,fn()=>$centerDb->update('role_permissions',$centerDb->get('role_permissions',$perm),['state'=>'REVOKED'],'fixture'));
ck($call('POST','application/json','/branch-sync.php',$wire)['status']===403,'current central permission revocation denies lease packet');
$centerDb->tx($org,fn()=>$centerDb->update('role_permissions',$centerDb->get('role_permissions',$perm),['state'=>'ENABLED'],'fixture'));
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$staffGrant),['state'=>'REVOKED'],'fixture'));
ck($call('POST','application/json','/branch-attachment/begin',$p['manifest'])['status']===403,'current central revoked staff grant denies attachment');
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$staffGrant),['state'=>'ACTIVE'],'fixture'));
ck($call('POST','application/json','/branch-sync.php',$awire)['status']===409,'in-order predecessor and materialization still required');
file_put_contents($tls.'/fixture.json',packJson(['db'=>$cc]));chmod($tls.'/fixture.json',0600);
$sourceProfile=$localId->peers()[$bn]['profile'];
$https=new BranchAttachmentHttps($sourceProfile->attachmentEndpoint(),$tls.'/cert.pem',$sourceProfile->attachmentSpkiPin($pem));
$net=new BranchBatchNetwork($outbox,$endpoint,openssl_x509_fingerprint($cert,'sha256'),$tls.'/cert.pem',pub($center),fn($pending)=>$delivery->deliverPending($spool,$outbox,$pending,$https));
$flushed=$net->flush(2);
ck($flushed===['delivered'=>2,'retry'=>0,'pending'=>0],'actual TLS receiver verifies lease and applies exact two MySQL batches including attachment');
ck($centerDb->get('catalog_items',$hallId)['name']==='Lease gate hall'&&$centerDb->get('attachments',$att['id'])['sha256_digest']===$att['sha256_digest'],'exact central catalog and attachment committed');
ck($call('POST','application/json','/branch-sync.php',$wire)['status']===200,'idempotent replay accepted during live lease');
$lastAck=$centerDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_BATCH_APPLIED_V1' ORDER BY occurred_at DESC,id DESC LIMIT 1");
$ackOriginal=$lastAck['event_details'];$ackBad=unpackJson($ackOriginal);$ackBody=unpackJson(base64_decode(unpackJson($ackBad['receipt'])['body']));
$ackBad['receipt']=sig($ackBody,$wrong);
$edit->bindValue(1,packJson($ackBad));$edit->bindValue(2,$lastAck['id'],PDO::PARAM_LOB);$edit->execute();
deny(fn()=>BranchRuntimeBootstrap::open(new Database($cc)),'fresh center bootstrap refuses tampered latest applied receipt');
ck($call('POST','application/json','/branch-sync.php',$awire)['status']===409,'exact replay independently refuses tampered stored receipt');
$conflictId=substr(hash('sha256','build47:rejected-batch:'.hash('sha256',$awire),true),0,16);
$conflict=$centerDb->get('sync_conflicts',$conflictId);
ck($conflict!==null&&$conflict['state']==='OPEN','verified rejected packet recorded durably');
$priorAttempts=(int)(unpackJson($conflict['local_payload'])['attempts']??1);
ck($call('POST','application/json','/branch-sync.php',$awire)['status']===409,'second rejection returns no receipt');
$conflict=$centerDb->get('sync_conflicts',$conflictId);
ck(unpackJson($conflict['local_payload'])['attempts']===$priorAttempts+1,'repeated rejection deduplicated and counted');
$edit->bindValue(1,$ackOriginal);$edit->execute();
ck($call('POST','application/json','/branch-sync.php',$awire)['status']===200,'restored receipt is verifiably accepted');
$conflict=$centerDb->get('sync_conflicts',$conflictId);
ck($conflict['state']==='RESOLVED_REMOTE'&&$conflict['resolution_strategy']==='SIGNED_RECEIPT','conflict resolved only after authentic receipt');
$next=$b->tx($org,fn()=>$b->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'LEASE-NEXT','name'=>'Expiry gate hall','state'=>'ACTIVE'],'fixture'));
$nextWire=$outbox->enqueue(hex(newId()),[BranchCatalogReplica::change(null,$next)]);
$gate=new BranchCenterLeaseGate($centerDb,$runtime->identity(),$runtime->identity()->authority(),$runtime->centralEvidence()['fenceWire']);
$inbox=new BranchBatchInbox($centerDb,$runtime->identity()->authority(),$cn,$center);
$dispatcher=new BranchReplicaDispatcher($centerDb,$runtime->identity()->authority(),$cn,$center,$cc);
$centerProfile=$runtime->identity()->peers()[$bn]['profile'];
$ran=false;
deny(function()use($inbox,$nextWire,$node,$bn,$dispatcher,$gate,$centerProfile,$lease,&$ran){
 $inbox->acceptAuthorized($nextWire,pub($node),$bn,function($batch)use($dispatcher,$lease,&$ran){
  $dispatcher->apply($batch);$ran=true;
  while(time()<=$lease['expires_at'])usleep(100000);
 },$gate,$centerProfile);
},'expiry between apply and precommit gate rolls back business row and receipt');
ck($ran&&$centerDb->get('catalog_items',$next['id'])===null&&$outbox->pending()===[$nextWire],'in-flight expiry rollback preserves exact source pending packet');
ck($call('POST','application/json','/branch-sync.php',$nextWire)['status']===403,'new signed batch refused after lease expiry');
ck($call('POST','application/json','/branch-sync.php',$wire)['status']===403,'prior receipt replay refused after lease expiry');
ck($call('POST','application/json','/branch-attachment/publish',$publish)['status']===403,'attachment publication refused after lease expiry');
$renewed=BranchOfflineLeaseIssuer::renew($centerCtx,$root,$runtime,$receiptWire,$result['sha256'],30);
$successor=unpackJson(base64_decode(unpackJson($renewed['wire'])['body']));
ck(($successor['sequence']??0)===2&&$successor['previous_lease_sha256']===$result['sha256'],'owner issued exact root-signed successor after expiry');
ck($net->flush(1)===['delivered'=>1,'retry'=>0,'pending'=>0]&&$centerDb->get('catalog_items',$next['id'])['name']==='Expiry gate hall','fresh TLS runtime accepts latest verified successor and exact pending batch');
$renewEvent=$centerDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_OFFLINE_LEASE_RENEWED_V1'");
$oldRenew=$renewEvent['event_details'];$badRenew=unpackJson($oldRenew);$badRenew['previous_lease_sha256']=str_repeat('1',64);
$edit->bindValue(1,packJson($badRenew));$edit->bindValue(2,$renewEvent['id'],PDO::PARAM_LOB);$edit->execute();
ck($call('POST','application/json','/branch-sync.php',$nextWire)['status']===403,'tampered successor never falls back to initial lease');
$edit->bindValue(1,$oldRenew);$edit->execute();
ck($call('POST','application/json','/branch-sync.php',$nextWire)['status']===200,'verified successor replay works after restoring exact marker');
$branchFence=new BranchWriteFence($localId->authority(),new BranchOwnership($org,fn($t,$id)=>$b->get($t,$id)),$org,$bn,1,1);
$b->bindBranchWriteFence($branchFence);
deny(fn()=>new BranchRuntimeReceiver($b,$localId->authority(),$cn,$center,$branchFence,$profiles,$gateOriginal),'actual branch fence cannot host center receiver');
$direct=new BranchRuntimeReceiver($a,$boundManifest,$cn,$center,$boundFence,$profiles,$gateOriginal);
$a->bindBranchMutationJournal(new BranchMutationJournal($outbox,fn()=>throw new RuntimeException('fixture unexpected mutation')));
ck($direct->handle('POST','application/json','/branch-sync.php',$wire,true)['status']===503,'receiver refuses after source journal bound');
// Synthetic receipt-history scale fixture only: create cryptographically
// valid scoped receipt journal markers, not business rows or fake UI proof.
// They demonstrate that valid ongoing stream is not counted in authority cap.
$centerDb->tx($org,function()use($centerDb,$org,$branch,$o,$br,$bn,$cn,$center){
 for($seq=4;$seq<=4103;$seq++){
  $id=hex(newId());$hash=hash('sha256','fixture-receipt-history-'.$seq);
  $receipt=sig(['v'=>1,'purpose'=>'MRASIM_BRANCH_CHANGE_RECEIPT','org'=>$o,'sender'=>$cn,'recipient'=>$bn,'partition'=>$br,'epoch'=>1,
      'seq'=>$seq,'batch_id'=>$id,'wire_sha256'=>$hash,'status'=>'APPLIED'],$center);
  audit($centerDb,'MIGRATION_EVENT',$org,$branch,'sync-inbox:'.$cn,['sender'=>$bn,'recipient'=>$cn,'partition'=>$br,'epoch'=>1,
      'seq'=>$seq,'batch_id'=>$id,'wire_sha256'=>$hash,'receipt'=>$receipt],
      ['entity_id'=>requireId($id),'result_code'=>'BRANCH_BATCH_APPLIED_V1','dedupe_key'=>hash('sha256',packJson(['MRASIM:branch:inbox:v1',$o,$bn,$cn,$br,1,$seq]),true)]);
 }
});
ck((int)$centerDb->one("SELECT COUNT(*) n FROM audit_events WHERE result_code='BRANCH_BATCH_APPLIED_V1'")['n']>4096&&BranchRuntimeBootstrap::open(new Database($cc))->mode()==='CENTRAL_FENCED','fresh center bootstrap accepts >4096 exact scoped signed inbox history markers without authority cap false failure');
$centerDb->tx($org,fn()=>audit($centerDb,'MIGRATION_EVENT',$org,$branch,'fixture:unknown',['synthetic'=>true],['result_code'=>'UNKNOWN_MIGRATION_FIXTURE']));
deny(fn()=>BranchRuntimeBootstrap::open(new Database($cc)),'unknown migration remains refused despite large known inbox history');
echo "CENTRAL LEASE RECEIVER CONTRACT PASSED\n";

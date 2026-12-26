<?php
declare(strict_types=1);
require_once __DIR__.'/../app/BranchSeedExport.php';
require_once __DIR__.'/BranchRuntimeBootstrap.php';
require_once __DIR__.'/BranchLocalCredential.php';
require_once __DIR__.'/BranchLocalRuntimeActivation.php';
if(!is_file(__DIR__.'/BranchOfflineLeaseIssuer.php'))throw new RuntimeException('RED: central offline lease issuance not implemented');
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
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'LEASEQA','display_name'=>'Offline lease test','public_slug'=>'offline-lease-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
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
$key=openssl_pkey_new(['private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA]);$csr=openssl_csr_new(['commonName'=>'center.example.invalid'],$key);$cert=openssl_csr_sign($csr,null,$key,1);$pem='';openssl_x509_export($cert,$pem);
$profile=sig(['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$o,'manifest_sha256'=>hash('sha256',$manifest),'revision'=>1,'sender'=>$bn,'recipient'=>$cn,'partition'=>$br,'epoch'=>1,
 'sender_public_key'=>base64_encode(pub($node)),'recipient_public_key'=>base64_encode(pub($center)),'endpoint'=>'https://center.example.invalid:43790/branch-sync.php','certificate_sha256'=>openssl_x509_fingerprint($cert,'sha256'),'ca_sha256'=>hash('sha256',$pem)],$root);
$runtimeBase=['v'=>1,'org'=>$o,'root_public'=>base64_encode($rootPub),'manifest'=>$manifest,'peers'=>[['wire'=>$profile,'ca'=>base64_encode($pem),'leaf'=>base64_encode($pem)]]];
BranchRuntimeIdentity::stage($cc,$runtimeBase+['node'=>$cn,'node_secret'=>base64_encode($center)]);
$localId=BranchRuntimeIdentity::stage($lc,$runtimeBase+['node'=>$bn,'node_secret'=>base64_encode($node)]);
$guard=new BranchCentralFence($a,$o,$rootPub,$cn,pub($center),$center);$actualFence=$guard->stageAndBind($manifest,$cw,$fence);
$centerDb=new Database($cc);$runtime=BranchRuntimeBootstrap::open($centerDb);
ck($runtime!==null&&$runtime->mode()==='CENTRAL_FENCED','actual center runtime verifies durable fence and peer profile');
authActivateSession($ownerSession);$centerCtx=new Context($centerDb);
$grant=['v'=>1,'purpose'=>'MRASIM_BRANCH_ACTIVATION_GRANT','org'=>$o,'revision'=>1,'node'=>$bn,'partition'=>$br,'epoch'=>1]+physical($b)+[
 'staged_summary_sha256'=>hash('sha256',packJson($staged)),'seed_sha256'=>$seed,'center_fence_sha256'=>hash('sha256',$actualFence),'expires_at'=>time()+8,'grant_id'=>hex(newId()),'state'=>'GRANT_STAGED','write_authority'=>false,'replication_enabled'=>false];
$grantWire=sig($grant,$root);
// Actual root-signed grant and exact coordinator marker contract, synthetic owner fixture.
$centerDb->tx($org,fn()=>audit($centerDb,'DOMAIN_ACTION',$org,$branch,$centerCtx->actor,['org'=>$o,'branch'=>$br,'node'=>$bn,'seed_sha256'=>$seed,'grant_wire'=>$grantWire,'grant_sha256'=>hash('sha256',$grantWire),'expires_at'=>$grant['expires_at']],
 ['result_code'=>'BRANCH_CENTER_GRANT_ISSUED_V1','entity_id'=>requireId($bn),'dedupe_key'=>hash('sha256',packJson(['MRASIM:center-enrollment:v1','BRANCH_CENTER_GRANT_ISSUED_V1',$o,$bn]),true)]));
(new BranchActivationGrant($b,$o,$rootPub,$bn,pub($node),pub($center),$seed))->stage($manifest,$cw,$actualFence,$grantWire,$seed);
$accept=new BranchLocalActivationProof($b,$o,$rootPub,$bn,pub($node),$node,pub($center),$seed);
$r=$accept->accept($auth['wire']);$receiptWire=$accept->receiptWire();
ck($r['state']==='ACTIVATION_RECORDED'&&$r['login_enabled']===false,'actual durable node-signed receipt before activation');
sleep(max(0,$grant['expires_at']-time()+1));
ck(time()>=$grant['expires_at']&&$r['accepted_at']<$grant['expires_at'],'historical signed grant expired only after durable acceptance');
$issue=fn(string $wire,int $ttl=86400)=>BranchOfflineLeaseIssuer::issue($centerCtx,$root,$runtime,$wire,$ttl);
deny(fn()=>BranchOfflineLeaseIssuer::issue(new Context($a),$root,$runtime,$receiptWire),'unverified runtime object/DB binding refused');
deny(fn()=>BranchOfflineLeaseIssuer::issue($centerCtx,$wrong,$runtime,$receiptWire),'wrong root secret refused');
deny(fn()=>$issue(sig($r,$wrong)),'foreign node receipt signature refused');
deny(fn()=>$issue($receiptWire,86401),'overlong offline lease refused');
foreach(['partition'=>$o,'node'=>$cn,'revision'=>2,'epoch'=>2,'server_uuid'=>physical($a)['server_uuid'],'database_name'=>'other','seed_sha256'=>str_repeat('a',64),'grant_sha256'=>str_repeat('a',64),'center_fence_sha256'=>str_repeat('a',64),'grant_id'=>hex(newId()),'credential_authorization_sha256'=>str_repeat('a',64),'permission_snapshot_sha256'=>str_repeat('a',64),'role_ids'=>[hex($ownerRole)],'accepted_at'=>$grant['expires_at']] as $field=>$value)
 deny(fn()=>$issue(sig(array_replace($r,[$field=>$value]),$node)),'node signed altered receipt '.$field.' refused');
$centerDb->tx($org,fn()=>$centerDb->update('role_permissions',$centerDb->get('role_permissions',$perm),['state'=>'REVOKED'],'fixture'));
deny(fn()=>$issue($receiptWire),'current central permission drift refused');
$centerDb->tx($org,fn()=>$centerDb->update('role_permissions',$centerDb->get('role_permissions',$perm),['state'=>'ENABLED'],'fixture'));
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$staffGrant),['state'=>'REVOKED'],'fixture'));
deny(fn()=>$issue($receiptWire),'current central revoked grant refused');
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$staffGrant),['state'=>'ACTIVE'],'fixture'));
ck(!$centerDb->one("SELECT id FROM audit_events WHERE result_code='BRANCH_OFFLINE_LEASE_ISSUED_V1'"),'all refusals leave lease journal untouched');
$renewalMode=getenv('QA_LEASE_MODE')==='renewal';
$result=$issue($receiptWire,$renewalMode?12:86400);
ck($result['state']==='LEASE_ISSUED'&&$result['sha256']===hash('sha256',$result['wire']),'root offline lease issued');
$frame=unpackJson($result['wire']);$raw=base64_decode($frame['body']);$lease=unpackJson($raw);
ck(sodium_crypto_sign_verify_detached(base64_decode($frame['sig']),$raw,$rootPub)&&$lease['receipt_sha256']===hash('sha256',$receiptWire)&&$lease['profile_sha256']===hash('sha256',$profile),'exact root signature, receipt and profile digest');
ck($lease['expires_at']-$lease['issued_at']<=7200&&$lease['expires_at']>$lease['issued_at'],'lease bounded by current earlier staff grant validity');
ck($issue($receiptWire,60)===$result&&(int)$centerDb->one("SELECT COUNT(*) n FROM audit_events WHERE result_code='BRANCH_OFFLINE_LEASE_ISSUED_V1'")['n']===1,'initial lease replay immutable and deterministic');
ck(BranchOfflineLeaseIssuer::assertCurrentPolicy($centerDb,$lease,$rootPub,$r['credential_authorization_sha256'],$r['permission_snapshot_sha256'])>time(),'receiver current policy helper accepts signed lease');
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$staffGrant),['state'=>'REVOKED'],'fixture'));
deny(fn()=>BranchOfflineLeaseIssuer::assertCurrentPolicy($centerDb,$lease,$rootPub,$r['credential_authorization_sha256'],$r['permission_snapshot_sha256']),'receiver current policy immediately refuses revoked grant despite unexpired lease');
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$staffGrant),['state'=>'ACTIVE'],'fixture'));
deny(fn()=>$issue(sig(array_replace($r,['alias_sha256'=>str_repeat('b',64)]),$node)),'changed node receipt after initial lease refused');
$event=$centerDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_OFFLINE_LEASE_ISSUED_V1'");
ck(unpackJson($event['event_details'])['lease_wire']===$result['wire']&&!str_contains($event['event_details'],$receiptWire)&&!str_contains($event['event_details'],$r['alias_sha256'])&&!str_contains($event['event_details'],$r['credential_id']),'lease audit keeps root-signed lease wire only, omits receipt and credential/alias evidence');
$visible=safeRow('audit_events',$event);ck(!isset($visible['event_details']['lease_wire'])&&$visible['event_details']['lease_sha256']===$result['sha256'],'direct audit serialization excludes server-only signed lease wire');
$rootDir=dirname($lc['storage']);file_put_contents($rootDir.'/branch-seed.pending','STAGED');file_put_contents($rootDir.'/recovery.pending','BRANCH_SEED_STAGED');
$activation=new BranchLocalRuntimeActivation($b,$localId,$seed);$activated=$activation->activate($result['wire']);
ck($activated['state']==='LOCAL_ACTIVE'&&$b->get('users',$staff)['state']==='ACTIVE','actual isolated local runtime verifier accepts exact root-issued lease');
ck($centerDb->get('org_units',$branch)['state']==='ACTIVE'&&$centerDb->get('users',$staff)['state']==='ACTIVE','central existing authority/state unchanged');
echo "OFFLINE LEASE ISSUANCE AND LOCAL VERIFIER CONTRACT PASSED\n";
if($renewalMode){
 sleep(max(0,$lease['expires_at']-time()+1));
 deny(fn()=>$issue($receiptWire),'expired initial lease is not renewed by initial issue');
 $renew=fn(string $prev,int $ttl=3600,?string $wire=null)=>BranchOfflineLeaseIssuer::renew($centerCtx,$root,$runtime,$wire??$receiptWire,$prev,$ttl);
 deny(fn()=>$renew(str_repeat('a',64)),'unknown predecessor renewal refused');
 deny(fn()=>$renew($result['sha256'],86401),'overlong renewal refused');
 deny(fn()=>$renew($result['sha256'],3600,sig(array_replace($r,['alias_sha256'=>str_repeat('d',64)]),$node)),'different node receipt cannot renew');
 $centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$staffGrant),['state'=>'REVOKED'],'fixture'));
 deny(fn()=>$renew($result['sha256']),'revoked current grant cannot renew expired lease');
 $centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$staffGrant),['state'=>'ACTIVE'],'fixture'));
 $successor=$renew($result['sha256']);$sFrame=unpackJson($successor['wire']);$sRaw=base64_decode($sFrame['body']);$sLease=unpackJson($sRaw);
 ck($successor['state']==='LEASE_RENEWED'&&$sLease['purpose']==='MRASIM_BRANCH_OFFLINE_LEASE_RENEWAL'&&$sLease['sequence']===2&&$sLease['previous_lease_sha256']===$result['sha256']&&sodium_crypto_sign_verify_detached(base64_decode($sFrame['sig']),$sRaw,$rootPub),'root signs exact sequence-two successor after initial expiry');
 ck($sLease['issued_at']>$lease['issued_at']&&$sLease['expires_at']>$lease['expires_at']&&$sLease['expires_at']-$sLease['issued_at']<=86400,'successor time is monotonic and bounded');
 foreach(['org','partition','node','revision','epoch','manifest_sha256','receipt_sha256','seed_sha256','grant_sha256','center_fence_sha256','profile_sha256','server_uuid','database_name','user','role_ids','grant_ids'] as $field)
  ck($sLease[$field]===$lease[$field],'successor immutable '.$field);
 $chain=BranchOfflineLeaseIssuer::verifiedLeaseChain($centerDb,$o,$br,$bn,$rootPub);
 ck(count($chain)===2&&$chain[1]['marker']['lease_sha256']===$successor['sha256']&&$chain[1]['lease']===$sLease,'receiver verified latest exact lease chain');
 ck($renew($result['sha256'],120)===$successor&&(int)$centerDb->one("SELECT COUNT(*) n FROM audit_events WHERE result_code='BRANCH_OFFLINE_LEASE_RENEWED_V1'")['n']===1,'same predecessor retry idempotent, no replacement');
 ck(BranchOfflineLeaseIssuer::assertCurrentPolicy($centerDb,$sLease,$rootPub,$r['credential_authorization_sha256'],$r['permission_snapshot_sha256'])>time(),'shared policy gate accepts current successor');
 sleep(1);
 $third=$renew($successor['sha256'],86400);$chain=BranchOfflineLeaseIssuer::verifiedLeaseChain($centerDb,$o,$br,$bn,$rootPub);
 ck(count($chain)===3&&$chain[2]['lease']['sequence']===3&&$chain[2]['marker']['lease_sha256']===$third['sha256']&&$chain[2]['lease']['previous_lease_sha256']===$successor['sha256'],'next exact successor extends bounded chain');
 deny(fn()=>$renew($result['sha256']),'stale predecessor cannot replace later lease');
 ck($renew($successor['sha256'])===$third,'latest predecessor retry returns exact current successor');
 sleep(1);
 deny(fn()=>$renew($third['sha256'],86400),'current staff grant cap prevents extension beyond its validity');
 $latest=$centerDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_OFFLINE_LEASE_RENEWED_V1' AND JSON_EXTRACT(event_details,'$.sequence')=3");
 ck(!isset(safeRow('audit_events',$latest)['event_details']['lease_wire']),'successor wire hidden from generic audit serialization');
 deny(fn()=>$centerDb->tx($org,function()use($centerDb,$org,$branch,$centerCtx,$bn,$o,$br,$rootPub){
   audit($centerDb,'DOMAIN_ACTION',$org,$branch,$centerCtx->actor,['v'=>1,'sequence'=>5],['result_code'=>'BRANCH_OFFLINE_LEASE_RENEWED_V1','entity_id'=>requireId($bn),'dedupe_key'=>random_bytes(32)]);
   BranchOfflineLeaseIssuer::verifiedLeaseChain($centerDb,$o,$br,$bn,$rootPub);
 }),'malformed/gapped successor marker rejected and rolled back');
 deny(fn()=>$centerDb->tx($org,function()use($centerDb,$latest,$o,$br,$bn,$rootPub){
   $centerDb->pdo->prepare("UPDATE audit_events SET result_code='ALTERED_LEASE_MARKER' WHERE id=UNHEX(?)")->execute([hex($latest['id'])]);
   BranchOfflineLeaseIssuer::verifiedLeaseChain($centerDb,$o,$br,$bn,$rootPub);
 }),'changed latest result-code cannot silently hide successor marker');
 deny(fn()=>$centerDb->tx($org,function()use($centerDb,$latest,$o,$br,$bn,$rootPub){
   $centerDb->pdo->prepare("UPDATE audit_events SET reason_code='unexpected' WHERE id=UNHEX(?)")->execute([hex($latest['id'])]);
   BranchOfflineLeaseIssuer::verifiedLeaseChain($centerDb,$o,$br,$bn,$rootPub);
 }),'unexpected marker reason-code rejected');
 deny(fn()=>$centerDb->tx($org,function()use($centerDb,$o,$br,$bn,$rootPub){
   $centerDb->pdo->prepare("DELETE FROM audit_events WHERE result_code='BRANCH_OFFLINE_LEASE_ISSUED_V1' AND entity_id=UNHEX(?)")->execute([$bn]);
   BranchOfflineLeaseIssuer::verifiedLeaseChain($centerDb,$o,$br,$bn,$rootPub);
 }),'orphan successors without initial marker refused');
 ck(count(BranchOfflineLeaseIssuer::verifiedLeaseChain($centerDb,$o,$br,$bn,$rootPub))===3,'valid chain preserved after rejected malformed marker');
 echo "CENTRAL LEASE SUCCESSOR CHAIN CONTRACT PASSED\n";
}

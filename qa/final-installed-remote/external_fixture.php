<?php
declare(strict_types=1);
require_once __DIR__.'/fixture_scope.php';
$installed=qaInstalled();$private=qaPrivate();
$manifestOut=qaManifest('QA_EXTERNAL_UI_MANIFEST','external-manifest.json');
ob_start(); // CLI fixture prints evidence while switching synthetic authenticated sessions.
require_once $installed.'/app/BranchSeedExport.php';
require_once $installed.'/sync/BranchRuntimeBootstrap.php';
require_once $installed.'/sync/BranchLocalCredential.php';
require_once $installed.'/sync/BranchLocalRuntimeActivation.php';
if(!is_file($installed.'/sync/BranchOfflineLeaseIssuer.php'))throw new RuntimeException('RED: central offline lease issuance not implemented');
require_once $installed.'/sync/BranchOfflineLeaseIssuer.php';
function ck(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function deny(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected refusal: $label");}
function config(string $port,string $path):array{return qaConfig($port,$path);}
function keypair():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function pub(string $sk):string{return sodium_crypto_sign_publickey_from_secretkey($sk);}
function sig(array $v,string $root,?string $node=null):string{
 $b=packJson($v);return $node===null?packJson(['body'=>base64_encode($b),'sig'=>base64_encode(sodium_crypto_sign_detached($b,$root))]):packJson(['body'=>base64_encode($b),'issuer_sig'=>base64_encode(sodium_crypto_sign_detached($b,$root)),'node_sig'=>base64_encode(sodium_crypto_sign_detached($b,$node))]);
}
function physical(Database $d):array{return $d->one('SELECT @@server_uuid server_uuid,DATABASE() database_name');}
function binding(string $org,string $node,string $partition,string $manifest,string $pk,Database $db):array{
 return ['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$org,'revision'=>1,'node'=>$node,'partition'=>$partition,'epoch'=>1,'node_public_key'=>base64_encode($pk)]+physical($db)+['manifest_sha256'=>hash('sha256',$manifest),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
}
$old=umask(0077);$dir=$private.'/mrasim-lease-issuer-'.bin2hex(random_bytes(8));$cc=config((string)getenv('SYNC_QA_PORT_A'),$dir.'/center/storage');$lc=config((string)getenv('SYNC_QA_PORT_B'),$dir.'/local/storage');umask($old);
$a=new Database($cc);$b=new Database($lc);require_once $installed.'/sync/BranchIntentSchema.php';qaSchema($a);qaSchema($b);startAppSession($cc);
ck(physical($a)['server_uuid']!==physical($b)['server_uuid'],'two independent physical MySQL stores');
$org=newId();$branch=newId();$owner=newId();$staff=newId();$ownerRole=newId();$staffRole=newId();$staffGrant=newId();$perm=newId();$o=hex($org);$br=hex($branch);$cn=hex(newId());$bn=hex(newId());
$center=keypair();$node=keypair();$wrong=keypair();
$customer=newId();$supplierUser=newId();$supplierId=newId();$supplierRole=newId();$supplierGrant=newId();$supplierPermission=newId();$otherCustomer=newId();
$a->tx(null,function()use($a,$org,$branch,$owner,$staff,$ownerRole,$staffRole,$staffGrant,$perm,$customer,$supplierUser,$supplierId,$supplierRole,$supplierGrant,$supplierPermission,$otherCustomer){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'LEASEQA','display_name'=>'Offline lease test','public_slug'=>'offline-lease-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30,'public_listing'=>1,'booking_policy'=>['modules'=>['customers'=>true,'suppliers'=>true]]],'fixture');
 $a->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Branch A','state'=>'ACTIVE','public_listing'=>1],'fixture');
 foreach([[$owner,'Owner'],[$staff,'Selected staff'],[$customer,'Local external customer'],[$otherCustomer,'Other customer'],[$supplierUser,'Local supplier user']] as [$id,$name])$a->insert('users',['id'=>$id,'display_name'=>$name,'state'=>'ACTIVE'],'fixture');
 $a->update('users',$a->get('users',$owner),['email_normalized'=>authNormalizedEmail('fixture-center-owner')],'fixture');
 authSetPassword($a,$owner,'Fixture-owner-password-!2026','fixture');
 $a->update('users',$a->get('users',$customer),['email_normalized'=>authNormalizedEmail('fixture-central-customer')],'fixture');
 authSetPassword($a,$customer,'Fixture-central-only-!2026','fixture');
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
$tls=$dir.'/tls';$tlsInfo=qaStartTls($tls);$pem=$tlsInfo['pem'];$cert=openssl_x509_read($pem);if(!$cert)throw new RuntimeException('Private TLS fixture certificate unreadable.');
$profile=sig(['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$o,'manifest_sha256'=>hash('sha256',$manifest),'revision'=>1,'sender'=>$bn,'recipient'=>$cn,'partition'=>$br,'epoch'=>1,
 'sender_public_key'=>base64_encode(pub($node)),'recipient_public_key'=>base64_encode(pub($center)),'endpoint'=>$tlsInfo['endpoint'],'certificate_sha256'=>openssl_x509_fingerprint($cert,'sha256'),'ca_sha256'=>hash('sha256',$pem)],$root);
$runtimeBase=['v'=>1,'org'=>$o,'root_public'=>base64_encode($rootPub),'manifest'=>$manifest,'peers'=>[['wire'=>$profile,'ca'=>base64_encode($pem),'leaf'=>base64_encode($pem)]]];
BranchRuntimeIdentity::stage($cc,$runtimeBase+['node'=>$cn,'node_secret'=>base64_encode($center)]);
$localId=BranchRuntimeIdentity::stage($lc,$runtimeBase+['node'=>$bn,'node_secret'=>base64_encode($node)]);
$guard=new BranchCentralFence($a,$o,$rootPub,$cn,pub($center),$center);$actualFence=$guard->stageAndBind($manifest,$cw,$fence);
$centerDb=new Database($cc);$runtime=BranchRuntimeBootstrap::open($centerDb);
file_put_contents($tls.'/fixture.json',packJson(['db'=>$cc]));
ck($runtime!==null&&$runtime->mode()==='CENTRAL_FENCED','actual center runtime verifies durable fence and peer profile');
authActivateSession($ownerSession);$centerCtx=new Context($centerDb);
$grant=['v'=>1,'purpose'=>'MRASIM_BRANCH_ACTIVATION_GRANT','org'=>$o,'revision'=>1,'node'=>$bn,'partition'=>$br,'epoch'=>1]+physical($b)+[
 'staged_summary_sha256'=>hash('sha256',packJson($staged)),'seed_sha256'=>$seed,'center_fence_sha256'=>hash('sha256',$actualFence),'expires_at'=>time()+600,'grant_id'=>hex(newId()),'state'=>'GRANT_STAGED','write_authority'=>false,'replication_enabled'=>false];
$grantWire=sig($grant,$root);
// Actual root-signed grant and exact coordinator marker contract, synthetic owner fixture.
$centerDb->tx($org,fn()=>audit($centerDb,'DOMAIN_ACTION',$org,$branch,$centerCtx->actor,['org'=>$o,'branch'=>$br,'node'=>$bn,'seed_sha256'=>$seed,'grant_wire'=>$grantWire,'grant_sha256'=>hash('sha256',$grantWire),'expires_at'=>$grant['expires_at']],
 ['result_code'=>'BRANCH_CENTER_GRANT_ISSUED_V1','entity_id'=>requireId($bn),'dedupe_key'=>hash('sha256',packJson(['MRASIM:center-enrollment:v1','BRANCH_CENTER_GRANT_ISSUED_V1',$o,$bn]),true)]));
(new BranchActivationGrant($b,$o,$rootPub,$bn,pub($node),pub($center),$seed))->stage($manifest,$cw,$actualFence,$grantWire,$seed);
$accept=new BranchLocalActivationProof($b,$o,$rootPub,$bn,pub($node),$node,pub($center),$seed);
$r=$accept->accept($auth['wire']);$receiptWire=$accept->receiptWire();
ck($r['state']==='ACTIVATION_RECORDED'&&$r['login_enabled']===false,'actual durable node-signed receipt before activation');
$result=BranchOfflineLeaseIssuer::issue($centerCtx,$root,$runtime,$receiptWire,1800);
ck($result['state']==='LEASE_ISSUED'&&$result['sha256']===hash('sha256',$result['wire']),'root offline lease issued');
$rootDir=dirname($lc['storage']);file_put_contents($rootDir.'/branch-seed.pending','STAGED');file_put_contents($rootDir.'/recovery.pending','BRANCH_SEED_STAGED');
$activation=new BranchLocalRuntimeActivation($b,$localId,$seed);$activated=$activation->activate($result['wire']);
ck($activated['state']==='LOCAL_ACTIVE'&&$b->get('users',$staff)['state']==='ACTIVE','actual isolated local runtime verifier accepts exact root-issued lease');
ck($centerDb->get('org_units',$branch)['state']==='ACTIVE'&&$centerDb->get('users',$staff)['state']==='ACTIVE','central existing authority/state unchanged');
echo "OFFLINE LEASE ISSUANCE AND LOCAL VERIFIER CONTRACT PASSED\n";
// Fixture provisioning completes verified branch activation; actual UI actions start later.
unlink($rootDir.'/branch-seed.pending');unlink($rootDir.'/recovery.pending');
$branchDb=new Database($lc);$branchRuntime=BranchRuntimeBootstrap::open($branchDb);
ck($branchRuntime?->mode()==='BRANCH_ACTIVE','fixture verified branch runtime');
$branchDb->tx($org,fn()=>$branchDb->insert('suppliers',['id'=>$supplierId,'org_id'=>$org,'managing_unit_id'=>$branch,'supplier_code'=>'TEST-EXTERNAL','supplier_name'=>'Test supplier','state'=>'ACTIVE','service_tags'=>['TASK']],'user:'.hex($staff)));
$delivered=$branchRuntime->sender()->synchronize(16);echo 'DIAG '.packJson(['stage'=>'SIGNED_SYNC_RESULT','policy'=>$delivered['policy']['status']??null,'intent'=>$delivered['intent']['status']??null,'delivered'=>$delivered['delivered']??null,'retry'=>$delivered['retry']??null,'pending'=>$delivered['pending']??null])."\n";
ck(($delivered['policy']['status']??null)==='APPLIED'&&$delivered['delivered']===1&&$delivered['retry']===0&&$centerDb->get('suppliers',$supplierId)!==null,'actual pinned HTTPS supplier replica and initial policy verified');
$centerDb->tx($org,function()use($centerDb,$org,$branch,$supplierId,$supplierUser,$supplierRole,$supplierGrant,$supplierPermission,$centerCtx){
    $centerDb->insert('roles',['id'=>$supplierRole,'org_id'=>$org,'role_code'=>'LOCAL_SUPPLIER','label'=>'Local supplier','audience'=>'SUPPLIER','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],$centerCtx->actor);
    $centerDb->insert('role_permissions',['id'=>$supplierPermission,'org_id'=>$org,'role_id'=>$supplierRole,'permission_code'=>'portal','state'=>'ENABLED'],$centerCtx->actor);
    $centerDb->insert('role_grants',['id'=>$supplierGrant,'org_id'=>$org,'unit_id'=>$branch,'user_id'=>$supplierUser,'role_id'=>$supplierRole,'audience'=>'SUPPLIER','supplier_id'=>$supplierId,'scope_mode'=>'UNIT','valid_from'=>utc(),'valid_to'=>utc(time()+1800),'state'=>'ACTIVE'],$centerCtx->actor);
});



// Fixture publishes only already verified branch runtime and initial signed
// policy. User-facing enrollment, download, redemption and sign-in happen in browser.
ck(moduleFlags($branchDb->get('org_units',$org))===['customers'=>true,'suppliers'=>true],'fixture exact initial policy applied');
ck($branchDb->get('users',$customer)===null&&$branchDb->get('users',$supplierUser)===null,'fixture no external branch account or invitation');
$env=static fn(array $c,string $slug)=>['MRASIM_STORAGE'=>$c['storage'],'MRASIM_DB_DSN'=>$c['db_dsn'],'MRASIM_DB_USER'=>$c['db_user'],
'MRASIM_DB_PASSWORD'=>$c['db_password'],'MRASIM_APP_KEY'=>$c['secret'],'MRASIM_PUBLIC_SLUG'=>$slug,'MRASIM_DEMO'=>'0'];
$out=$manifestOut;
$manifest=['center_env'=>$env($cc,'offline-lease-qa'),'branch_env'=>$env($lc,'alluluah'),'org'=>$o,'branch'=>$br,'node'=>$bn,
'owner_alias'=>'fixture-center-owner','owner_password'=>'Fixture-owner-password-!2026','customer'=>hex($customer),'customer_label'=>'Local external customer',
'supplier_user'=>hex($supplierUser),'supplier_label'=>'Local supplier user','supplier'=>hex($supplierId),'supplier_name'=>'Test supplier',
'local_staff_alias'=>'lease-local-staff','local_staff_password'=>'Local-lease-test-password-2026!'];
$f=fopen($out,'x');if(!$f)throw new RuntimeException('Private manifest write failed.');fwrite($f,packJson($manifest));fclose($f);chmod($out,0600);
echo "VISIBLE EXTERNAL ACCESS FIXTURE READY (no external account/signing performed).\n";
authClearSession();qaWaitManifest($out);

<?php
declare(strict_types=1);
ob_start(); // CLI fixture prints evidence while switching synthetic authenticated sessions.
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
require_once __DIR__.'/BranchOperationsReplica.php';
require_once __DIR__.'/BranchBatchOutbox.php';
$sourceOutbox=new BranchBatchOutbox($b,$localId->authority(),$bn,$cn,$node,1);
$supplierWire=$b->tx($org,function()use($b,$sourceOutbox,$org,$branch,$supplierId,$staff){
    $supplier=$b->insert('suppliers',['id'=>$supplierId,'org_id'=>$org,'managing_unit_id'=>$branch,'supplier_code'=>'TEST-EXTERNAL','supplier_name'=>'Test supplier','state'=>'ACTIVE','service_tags'=>['TASK']],'user:'.hex($staff));
    return $sourceOutbox->enqueue(hex(newId()),[BranchOperationsReplica::change('suppliers',null,$supplier)]);
});
$supplierReceipt=$runtime->receiver()->handle('POST','application/json','/branch-sync.php',$supplierWire,true);
ck($supplierReceipt['status']===200&&$centerDb->get('suppliers',$supplierId)!==null,'actual authorized branch-owned supplier replica arrives at center');
$sourceOutbox->acknowledge($supplierReceipt['body'],pub($center));
$centerDb->tx($org,function()use($centerDb,$org,$branch,$supplierId,$supplierUser,$supplierRole,$supplierGrant,$supplierPermission,$centerCtx){
    $centerDb->insert('roles',['id'=>$supplierRole,'org_id'=>$org,'role_code'=>'LOCAL_SUPPLIER','label'=>'Local supplier','audience'=>'SUPPLIER','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],$centerCtx->actor);
    $centerDb->insert('role_permissions',['id'=>$supplierPermission,'org_id'=>$org,'role_id'=>$supplierRole,'permission_code'=>'portal','state'=>'ENABLED'],$centerCtx->actor);
    $centerDb->insert('role_grants',['id'=>$supplierGrant,'org_id'=>$org,'unit_id'=>$branch,'user_id'=>$supplierUser,'role_id'=>$supplierRole,'audience'=>'SUPPLIER','supplier_id'=>$supplierId,'scope_mode'=>'UNIT','valid_from'=>utc(),'valid_to'=>utc(time()+1800),'state'=>'ACTIVE'],$centerCtx->actor);
});



// Fixture publishes only already verified branch runtime and initial signed
// policy. User-facing enrollment, download, redemption and sign-in happen in browser.
require_once __DIR__.'/BranchGlobalPolicy.php';
$rootDir=dirname($lc['storage']);unlink($rootDir.'/branch-seed.pending');unlink($rootDir.'/recovery.pending');
$branchDb=new Database($lc);$branchRuntime=BranchRuntimeBootstrap::open($branchDb);
ck($branchRuntime?->mode()==='BRANCH_ACTIVE','fixture verified branch runtime');
$request=BranchGlobalPolicy::request($branchRuntime->identity(),$activation->boundFence());
$policyRoute=parse_url($branchRuntime->identity()->peers()[$bn]['profile']->policyEndpoint(),PHP_URL_PATH);
$response=$runtime->receiver()->handle('POST','application/json',$policyRoute,$request,true);
ck($response['status']===200,'fixture actual center signed policy response');
BranchGlobalPolicy::apply($branchDb,$branchRuntime->identity(),$request,$response['body']);
ck(moduleFlags($branchDb->get('org_units',$org))===['customers'=>true,'suppliers'=>true],'fixture exact initial policy applied');
ck($branchDb->get('users',$customer)===null&&$branchDb->get('users',$supplierUser)===null,'fixture no external branch account or invitation');
$env=static fn(array $c,string $slug)=>['MRASIM_STORAGE'=>$c['storage'],'MRASIM_DB_DSN'=>$c['db_dsn'],'MRASIM_DB_USER'=>$c['db_user'],
'MRASIM_DB_PASSWORD'=>$c['db_password'],'MRASIM_APP_KEY'=>$c['secret'],'MRASIM_PUBLIC_SLUG'=>$slug,'MRASIM_DEMO'=>'0'];
$out=getenv('QA_EXTERNAL_UI_MANIFEST');if(!is_string($out)||!str_starts_with($out,'/')||is_file($out))throw new RuntimeException('Private fresh fixture manifest path required.');
$manifest=['center_env'=>$env($cc,'offline-lease-qa'),'branch_env'=>$env($lc,'alluluah'),'org'=>$o,'branch'=>$br,'node'=>$bn,
'owner_alias'=>'fixture-center-owner','owner_password'=>'Fixture-owner-password-!2026','customer'=>hex($customer),'customer_label'=>'Local external customer',
'supplier_user'=>hex($supplierUser),'supplier_label'=>'Local supplier user','supplier'=>hex($supplierId),'supplier_name'=>'Test supplier',
'local_staff_alias'=>'lease-local-staff','local_staff_password'=>'Local-lease-test-password-2026!'];
$priorUmask=umask(0077);try{if(file_put_contents($out,packJson($manifest),LOCK_EX)===false||!chmod($out,0600))throw new RuntimeException('Private manifest write failed.');}finally{umask($priorUmask);}
echo "VISIBLE EXTERNAL ACCESS FIXTURE READY (no external account/signing performed).\n";
ob_end_flush();

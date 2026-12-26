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
$customer=newId();$supplierUser=newId();$supplierId=newId();$supplierRole=newId();$supplierGrant=newId();$supplierPermission=newId();$otherCustomer=newId();$terminalUser=newId();$revocationUser=newId();
$a->tx(null,function()use($a,$org,$branch,$owner,$staff,$ownerRole,$staffRole,$staffGrant,$perm,$customer,$supplierUser,$supplierId,$supplierRole,$supplierGrant,$supplierPermission,$otherCustomer,$terminalUser,$revocationUser){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'LEASEQA','display_name'=>'Offline lease test','public_slug'=>'offline-lease-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30,'booking_policy'=>['modules'=>['customers'=>true,'suppliers'=>true]]],'fixture');
 $a->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Branch A','state'=>'ACTIVE'],'fixture');
 foreach([[$owner,'Owner'],[$staff,'Selected staff'],[$customer,'Local external customer'],[$otherCustomer,'Other customer'],[$terminalUser,'Never redeemed terminal customer'],[$revocationUser,'Pending revoked customer'],[$supplierUser,'Local supplier user']] as [$id,$name])$a->insert('users',['id'=>$id,'display_name'=>$name,'state'=>'ACTIVE'],'fixture');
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
$result=$issue($receiptWire,$renewalMode?12:120);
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


ck(is_file(__DIR__.'/BranchExternalAccessIssuer.php'),'central external issuer implemented');
require_once __DIR__.'/BranchExternalAccessIssuer.php';
$csrf=$_SESSION['csrf']; // authActivateSession above intentionally rotates owner CSRF
$opts=BranchSeedExport::externalAccessOptions($cc,$o,$csrf);
ck($opts['org']===$o&&count($opts['branches'])===1&&$opts['branches'][0]['node']===$bn,'owner projection only lists verified branch');
$eligible=array_column($opts['branches'][0]['eligible'],'audience','user');
ck(($eligible[hex($customer)]??null)==='CUSTOMER'&&($eligible[hex($supplierUser)]??null)==='SUPPLIER'&&!isset($eligible[hex($staff)])&&!isset($eligible[hex($owner)]),'owner projection identifies only eligible external users');
deny(fn()=>BranchSeedExport::externalAccessOptions($cc,$o,'invalid-csrf'),'options projection requires valid owner CSRF');
$input=['action'=>'ENROLL','node'=>$bn,'user'=>hex($customer),'username'=>'local-customer','audience'=>'CUSTOMER','previous_sha256'=>null];
$invoke=fn(array $candidate)=>BranchExternalAccessIssuer::issue($centerCtx,$root,$runtime,$candidate);
deny(fn()=>$invoke(array_replace($input,['user'=>hex($staff)])),'staff cannot obtain external invitation');
deny(fn()=>$invoke(array_replace($input,['node'=>$cn])),'central node not an external branch');
deny(fn()=>$invoke(array_replace($input,['username'=>'admin@invalid'])),'malformed local alias refused');
deny(fn()=>$invoke(array_replace($input,['username'=>'local..alias'])),'alias invalid under actual local PHP email normalization refused');
$centerDb->tx($org,fn()=>$centerDb->update('org_units',$centerDb->get('org_units',$org),['booking_policy'=>['modules'=>['customers'=>false,'suppliers'=>true]]],'fixture'));
deny(fn()=>$invoke($input),'disabled customer portal cannot issue invitation');
$centerDb->tx($org,fn()=>$centerDb->update('org_units',$centerDb->get('org_units',$org),['booking_policy'=>['modules'=>['customers'=>true,'suppliers'=>true]]],'fixture'));
$staffSession=$centerDb->tx($org,fn()=>authCreateSession($centerDb,$centerDb->get('users',$staff),false));authActivateSession($staffSession);
deny(fn()=>BranchSeedExport::externalAccessOptions($cc,$o,$_SESSION['csrf']),'staff cannot list owner external authorization options');
deny(fn()=>BranchSeedExport::authorizeExternalAccess($cc,$input+['org'=>$o,'confirm_external_access'=>true],$_SESSION['csrf']),'staff cannot issue signed external access');
authActivateSession($ownerSession);$csrf=$_SESSION['csrf'];
deny(fn()=>BranchSeedExport::authorizeExternalAccess($cc,$input+['org'=>$o,'confirm_external_access'=>true],'invalid-csrf'),'owner CSRF enforced before signing');
deny(fn()=>BranchSeedExport::authorizeExternalAccess($cc,$input+['org'=>$o,'confirm_external_access'=>false],$csrf),'explicit owner confirmation required');
$enroll=BranchSeedExport::authorizeExternalAccess($cc,$input+['org'=>$o,'confirm_external_access'=>true],$csrf);$body=unpackJson(base64_decode(unpackJson($enroll['wire'])['body']));
ck($body['action']==='ENROLL'&&$body['audience']==='CUSTOMER'&&$body['user']===hex($customer)&&$body['role']===null&&$body['lease_sha256']===$result['sha256']&&$body['expires_at']<=$lease['expires_at'],'exact customer identity and current branch lease bound');
ck(sodium_crypto_sign_verify_detached(base64_decode(unpackJson($enroll['wire'])['sig']),packJson($body),$rootPub),'root verifies exact invitation');
deny(fn()=>$invoke($input),'duplicate enrollment refused');
ck(method_exists(BranchSeedExport::class,'reexportExternalAccess'),'explicit owner re-export implemented');
$exportInput=['org'=>$o,'node'=>$bn,'user'=>hex($customer),'sha256'=>$enroll['sha256'],'confirm_reexport'=>true];
$again=BranchSeedExport::reexportExternalAccess($cc,$exportInput,$csrf);
ck($again===$enroll&&(int)$centerDb->one("SELECT COUNT(*) n FROM audit_events WHERE result_code='BRANCH_EXTERNAL_ACCESS_AUTHORIZED_V1'")['n']===1,'same-wire re-export has no new signature, sequence or journal');
$issuedFor=function(string $uid)use($cc,$o,&$csrf):array{
    $items=BranchSeedExport::externalAccessOptions($cc,$o,$csrf)['branches'][0]['issued'];
    foreach($items as $item)if($item['user']===$uid)return $item;
    throw new RuntimeException('Expected issued actor missing from owner projection.');
};
$capability=$issuedFor(hex($customer));
ck(($capability['can_renew']??null)===true&&$capability['can_revoke']===true&&$capability['can_reexport']===true&&$capability['can_recover']===true&&$capability['lease_sha256']===$result['sha256'],'owner projection exact available capability flags');

deny(fn()=>BranchSeedExport::reexportExternalAccess($cc,array_replace($exportInput,['sha256'=>str_repeat('b',64)]),$csrf),'wrong re-export fingerprint refused');
deny(fn()=>BranchSeedExport::reexportExternalAccess($cc,$exportInput,'invalid-csrf'),'re-export requires owner CSRF');
deny(fn()=>BranchSeedExport::reexportExternalAccess($cc,array_replace($exportInput,['confirm_reexport'=>false]),$csrf),'re-export requires explicit owner confirmation');
$centerDb->tx($org,fn()=>$centerDb->update('org_units',$centerDb->get('org_units',$org),['booking_policy'=>['modules'=>['customers'=>false,'suppliers'=>true]]],'fixture'));
deny(fn()=>BranchSeedExport::reexportExternalAccess($cc,$exportInput,$csrf),'disabled portal refuses bearer re-export');
$capability=$issuedFor(hex($customer));
ck($capability['can_renew']===false&&$capability['can_revoke']===true&&$capability['can_reexport']===false&&$capability['can_recover']===true,'disabled portal permits revoke and status proof preparation but not new authority');
$acceptedProof=['v'=>1,'purpose'=>'MRASIM_BRANCH_EXTERNAL_RECOVERY_PROOF','org'=>$o,'partition'=>$br,'node'=>$bn,'revision'=>$lease['revision'],
 'epoch'=>$lease['epoch'],'lease_sha256'=>$result['sha256'],'lease_expires_at'=>$lease['expires_at'],'user'=>hex($customer),
 'accepted_sequence'=>1,'accepted_sha256'=>$enroll['sha256'],'prior_issue_sha256'=>$enroll['sha256'],
 'issued_at'=>time(),'expires_at'=>min(time()+120,$lease['expires_at']),'challenge'=>hex(newId())];
$acceptedWire=sig($acceptedProof,$node);
$acceptedInput=['org'=>$o,'proof_wire'=>$acceptedWire,'confirm_recovery'=>true,'expected_node'=>$bn,'expected_user'=>hex($customer),'expected_prior_issue_sha256'=>$enroll['sha256']];
$issuanceBefore=(int)$centerDb->one("SELECT COUNT(*) n FROM audit_events WHERE result_code IN ('BRANCH_EXTERNAL_ACCESS_AUTHORIZED_V1','BRANCH_EXTERNAL_ACCESS_RECOVERED_V1')")['n'];
$confirmed=BranchSeedExport::recoverExternalAccess($cc,$acceptedInput,$csrf);
ck($confirmed['state']==='ALREADY_ACCEPTED'&&$confirmed['sequence']===1&&$confirmed['accepted_sha256']===$enroll['sha256']&&
   $confirmed['proof_sha256']===hash('sha256',$acceptedWire)&&!isset($confirmed['wire'],$confirmed['filename'])&&
   (int)$centerDb->one("SELECT COUNT(*) n FROM audit_events WHERE result_code IN ('BRANCH_EXTERNAL_ACCESS_AUTHORIZED_V1','BRANCH_EXTERNAL_ACCESS_RECOVERED_V1')")['n']===$issuanceBefore,
   'already accepted exact proof confirms without authority even with portal disabled');
deny(fn()=>BranchSeedExport::recoverExternalAccess($cc,$acceptedInput,$csrf),'same acceptance confirmation replay refused');
$confirmedRow=$centerDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_EXTERNAL_ACCESS_ACCEPTANCE_CONFIRMED_V1' AND entity_id=?",[bytes($customer)]);
$confirmedPrivate=unpackJson($confirmedRow['event_details']);
ck(isset($confirmedPrivate['acceptance_proof_ciphertext'])&&decryptLocal($cc,base64_decode($confirmedPrivate['acceptance_proof_ciphertext']))===$acceptedWire&&
   !isset(safeRow('audit_events',$confirmedRow)['event_details']['acceptance_proof_ciphertext']),'acceptance confirmation separate encrypted proof and safe audit');

$centerDb->tx($org,fn()=>$centerDb->update('org_units',$centerDb->get('org_units',$org),['booking_policy'=>['modules'=>['customers'=>true,'suppliers'=>true]]],'fixture'));
authActivateSession($staffSession);deny(fn()=>BranchSeedExport::reexportExternalAccess($cc,$exportInput,$_SESSION['csrf']),'staff cannot re-export bearer invitation');
authActivateSession($ownerSession);$csrf=$_SESSION['csrf'];
deny(fn()=>$invoke(array_replace($input,['user'=>hex($otherCustomer)])),'same local alias for other user refused');
deny(fn()=>$invoke(array_replace($input,['user'=>hex($supplierUser),'username'=>'local-supplier'])),'supplier grant history cannot become customer');
$si=array_replace($input,['user'=>hex($supplierUser),'username'=>'local-supplier','audience'=>'SUPPLIER']);
$shortGrant=newId();
$centerDb->tx($org,fn()=>$centerDb->insert('role_grants',['id'=>$shortGrant,'org_id'=>$org,'unit_id'=>$branch,'user_id'=>$otherCustomer,'role_id'=>$supplierRole,'audience'=>'SUPPLIER','supplier_id'=>$supplierId,'scope_mode'=>'UNIT','valid_from'=>utc(),'valid_to'=>utc(time()+4),'state'=>'ACTIVE'],$centerCtx->actor));
$short=$invoke(array_replace($si,['user'=>hex($otherCustomer),'username'=>'short-supplier']));
$shortRequest=['org'=>$o,'node'=>$bn,'user'=>hex($otherCustomer),'sha256'=>$short['sha256'],'confirm_reexport'=>true];
ck($short['redeem_by']<=time()+4&&BranchSeedExport::reexportExternalAccess($cc,$shortRequest,$csrf)===$short,'short supplier grant bounds redemption and exact re-export');
sleep(max(0,$short['redeem_by']-time()+1));
deny(fn()=>BranchSeedExport::reexportExternalAccess($cc,$shortRequest,$csrf),'expired short-grant invitation cannot re-export');

ck(method_exists(BranchSeedExport::class,'recoverExternalAccess'),'explicit signed recovery implemented');
$proof=['v'=>1,'purpose'=>'MRASIM_BRANCH_EXTERNAL_RECOVERY_PROOF','org'=>$o,'partition'=>$br,'node'=>$bn,'revision'=>$lease['revision'],
 'epoch'=>$lease['epoch'],'lease_sha256'=>$result['sha256'],'lease_expires_at'=>$lease['expires_at'],'user'=>hex($otherCustomer),
 'accepted_sequence'=>0,'accepted_sha256'=>null,'prior_issue_sha256'=>$short['sha256'],'issued_at'=>time(),'expires_at'=>min(time()+120,$lease['expires_at']),'challenge'=>hex(newId())];
$selection=['expected_node'=>$bn,'expected_user'=>hex($otherCustomer),'expected_prior_issue_sha256'=>$short['sha256']];
$recovery=fn(string $wire,array $selected=[])=>BranchSeedExport::recoverExternalAccess($cc,['org'=>$o,'proof_wire'=>$wire,'confirm_recovery'=>true]+($selected?:$selection),$csrf);
deny(fn()=>$recovery(sig($proof,$node)),'recovery cannot restore expired supplier grant');
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$shortGrant),['valid_to'=>utc(time()+1800)],$centerCtx->actor));
deny(fn()=>$recovery(sig($proof,$wrong)),'wrong branch node recovery signature refused');
deny(fn()=>$recovery(sig(array_replace($proof,['partition'=>hex(newId())]),$node)),'wrong branch partition proof refused');
deny(fn()=>$recovery(sig(array_replace($proof,['lease_sha256'=>str_repeat('a',64)]),$node)),'wrong current lease recovery proof refused');
deny(fn()=>$recovery(sig(array_replace($proof,['issued_at'=>time()-121,'expires_at'=>time()-1]),$node)),'expired node recovery proof refused');
deny(fn()=>$recovery(sig($proof,$node),array_replace($selection,['expected_user'=>hex($customer)])),'wrong selected external user recovery refused');
deny(fn()=>$recovery(sig(array_replace($proof,['issued_at'=>$short['redeem_by']-1,'expires_at'=>min($short['redeem_by']-1+120,$lease['expires_at'])]),$node)),'recovery proof issued before prior redemption deadline refused');
deny(fn()=>$recovery(sig(array_replace($proof,['prior_issue_sha256'=>str_repeat('b',64)]),$node)),'wrong selected latest issued wire recovery refused');
deny(fn()=>$recovery(sig(array_replace($proof,['prior_issue_sha256'=>str_repeat('b',64)]),$node),array_replace($selection,['expected_prior_issue_sha256'=>str_repeat('b',64)])),'wrong actual latest issued wire recovery refused');
deny(fn()=>$recovery(sig(array_replace($proof,['accepted_sequence'=>1,'accepted_sha256'=>str_repeat('c',64)]),$node)),'different claimed accepted latest digest refused');
deny(fn()=>BranchSeedExport::recoverExternalAccess($cc,['org'=>$o,'proof_wire'=>sig($proof,$node),'confirm_recovery'=>false]+$selection,$csrf),'recovery explicit owner confirmation required');
$replacement=$recovery(sig($proof,$node));$replacementBody=unpackJson(base64_decode(unpackJson($replacement['wire'])['body']));
ck($replacementBody['sequence']===1&&$replacementBody['previous_sha256']===null&&$replacementBody['action']==='ENROLL'&&$replacement['sha256']!==$short['sha256']&&$replacementBody['user']===hex($otherCustomer),'expired never-redeemed initial enrollment safely replaced at local frontier');
deny(fn()=>$recovery(sig($proof,$node)),'replayed recovery proof refused');
deny(fn()=>BranchSeedExport::reexportExternalAccess($cc,$shortRequest,$csrf),'old superseded enrollment remains unavailable');
ck(BranchSeedExport::reexportExternalAccess($cc,array_replace($shortRequest,['sha256'=>$replacement['sha256']]),$csrf)===$replacement,'recovered exact replacement re-export available');
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$shortGrant),['valid_to'=>utc(time()+4)],$centerCtx->actor));
$replacementRenewal=$invoke(array_replace($si,['user'=>hex($otherCustomer),'username'=>'short-supplier','action'=>'RENEW','previous_sha256'=>$replacement['sha256']]));
$replacementRenewalBody=unpackJson(base64_decode(unpackJson($replacementRenewal['wire'])['body']));
ck($replacementRenewalBody['sequence']===2&&$replacementRenewalBody['previous_sha256']===$replacement['sha256'],'normal successor follows recovered logical chain');
sleep(max(0,$replacementRenewal['redeem_by']-time()+1));
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$shortGrant),['valid_to'=>utc(time()+1800)],$centerCtx->actor));
$proof2=array_replace($proof,['accepted_sequence'=>1,'accepted_sha256'=>$replacement['sha256'],'prior_issue_sha256'=>$replacementRenewal['sha256'],'issued_at'=>time(),'expires_at'=>min(time()+120,$lease['expires_at']),'challenge'=>hex(newId())]);
$renewalRecovery=$recovery(sig($proof2,$node),array_replace($selection,['expected_prior_issue_sha256'=>$replacementRenewal['sha256']]));
$rrb=unpackJson(base64_decode(unpackJson($renewalRecovery['wire'])['body']));
ck($rrb['action']==='RENEW'&&$rrb['sequence']===2&&$rrb['previous_sha256']===$replacement['sha256'],'lost renewal safely replaced at accepted local sequence plus one');
$afterRecovery=$invoke(array_replace($si,['user'=>hex($otherCustomer),'username'=>'short-supplier','action'=>'RENEW','previous_sha256'=>$renewalRecovery['sha256']]));
ck($afterRecovery['sequence']===3,'fresh successor follows recovered renewal without historical dedupe collision');


$sa=$invoke($si);$sb=unpackJson(base64_decode(unpackJson($sa['wire'])['body']));
ck($sb['supplier']===hex($supplierId)&&$sb['role']===hex($supplierRole)&&$sb['grant']===hex($supplierGrant)&&$sb['permission']===hex($supplierPermission)&&$sb['role_code']==='LOCAL_SUPPLIER'&&$sb['seat_no']===null&&$sb['expires_at']<=time()+1800,'exact supplier, role, grant, portal permission and bounded grant expiry');
$centerDb->tx($org,fn()=>$centerDb->update('role_permissions',$centerDb->get('role_permissions',$supplierPermission),['state'=>'REVOKED'],'fixture'));
deny(fn()=>$invoke(array_replace($si,['action'=>'RENEW','previous_sha256'=>$sa['sha256']])),'revoked supplier portal permission cannot renew');
$capability=$issuedFor(hex($supplierUser));
ck($capability['can_renew']===false&&$capability['can_revoke']===true&&$capability['can_reexport']===false&&$capability['can_recover']===true,'supplier permission drift permits revoke and status proof preparation but not new authority');
$centerDb->tx($org,fn()=>$centerDb->update('role_grants',$centerDb->get('role_grants',$supplierGrant),['state'=>'REVOKED'],'fixture'));
$sr=$invoke(array_replace($si,['action'=>'REVOKE','previous_sha256'=>$sa['sha256']]));
ck($sr['action']==='REVOKE','revocation remains possible after current role/grant revoked');
$renew=$invoke(array_replace($input,['action'=>'RENEW','previous_sha256'=>$enroll['sha256']]));
$rb=unpackJson(base64_decode(unpackJson($renew['wire'])['body']));
ck($rb['sequence']===2&&$rb['previous_sha256']===$enroll['sha256'],'renewal binds exact predecessor');
deny(fn()=>BranchSeedExport::reexportExternalAccess($cc,$exportInput,$csrf),'superseded authorization re-export refused');
ck(BranchSeedExport::reexportExternalAccess($cc,array_replace($exportInput,['sha256'=>$renew['sha256']]),$csrf)===$renew,'latest renewal re-export exact');
deny(fn()=>$invoke(array_replace($input,['action'=>'RENEW','previous_sha256'=>$enroll['sha256']])),'stale predecessor refused');
$revoke=$invoke(array_replace($input,['action'=>'REVOKE','previous_sha256'=>$renew['sha256']]));
$rv=unpackJson(base64_decode(unpackJson($revoke['wire'])['body']));
ck($rv['sequence']===3&&$rv['action']==='REVOKE','explicit revocation monotonic');
$revokedProof=array_replace($acceptedProof,['accepted_sequence'=>3,'accepted_sha256'=>$revoke['sha256'],'prior_issue_sha256'=>$revoke['sha256'],'issued_at'=>time(),'expires_at'=>min(time()+120,$lease['expires_at']),'challenge'=>hex(newId())]);
$revokedInput=array_replace($acceptedInput,['proof_wire'=>sig($revokedProof,$node),'expected_prior_issue_sha256'=>$revoke['sha256']]);
$earlyAt=$rv['issued_at']-1;$earlyExpiry=min($earlyAt+120,$lease['expires_at']);
ck($earlyAt>=$lease['issued_at']&&$earlyExpiry>time(),'chronology fixture earlier proof is otherwise currently live');
$earlyProof=array_replace($revokedProof,['issued_at'=>$earlyAt,'expires_at'=>$earlyExpiry,'challenge'=>hex(newId())]);
deny(fn()=>BranchSeedExport::recoverExternalAccess($cc,array_replace($revokedInput,['proof_wire'=>sig($earlyProof,$node)]),$csrf),'node confirmation proof predating root-issued authorization refused');
// Synthetic historical corruption: even authentic node signature and exact
// owner-audit digest cannot make a pre-issuance proof chronologically valid.
$historicalEarly=array_replace($earlyProof,['challenge'=>hex(newId())]);$historicalWire=sig($historicalEarly,$node);$historicalAt=time();
$historicalDetails=['v'=>1,'org'=>$o,'branch'=>$br,'node'=>$bn,'user'=>hex($customer),'state'=>'ALREADY_ACCEPTED',
 'sequence'=>3,'accepted_sha256'=>$revoke['sha256'],'prior_issue_sha256'=>$revoke['sha256'],'lease_sha256'=>$result['sha256'],
 'proof_sha256'=>hash('sha256',$historicalWire),'challenge'=>$historicalEarly['challenge'],
 'acceptance_proof_ciphertext'=>base64_encode(encryptLocal($cc,$historicalWire)),'confirmed_at'=>$historicalAt];
$historicalKey=hash('sha256',packJson(['MRASIM:branch-external-acceptance-confirmed:v1',$o,$bn,$historicalEarly['challenge']]),true);
$historicalMarker=$centerDb->tx($org,fn()=>audit($centerDb,'DOMAIN_ACTION',$org,$branch,$centerCtx->actor,$historicalDetails,
 ['entity_id'=>$customer,'result_code'=>'BRANCH_EXTERNAL_ACCESS_ACCEPTANCE_CONFIRMED_V1','dedupe_key'=>$historicalKey]));
try{deny(fn()=>BranchSeedExport::recoverExternalAccess($cc,$revokedInput,$csrf),'stored correctly signed and audited earlier proof cannot establish acceptance floor');}
finally{$centerDb->pdo->prepare("DELETE FROM audit_events WHERE id=UNHEX(?)")->execute([hex($historicalMarker['id'])]);}
$revokedConfirmed=BranchSeedExport::recoverExternalAccess($cc,$revokedInput,$csrf);
ck($revokedConfirmed['state']==='ALREADY_ACCEPTED'&&$revokedConfirmed['sequence']===3&&!isset($revokedConfirmed['wire']),'already accepted revoked frontier confirms without reauthorizing');
$staleProof=array_replace($acceptedProof,['issued_at'=>time(),'expires_at'=>min(time()+120,$lease['expires_at']),'challenge'=>hex(newId())]);
deny(fn()=>BranchSeedExport::recoverExternalAccess($cc,array_replace($acceptedInput,['proof_wire'=>sig($staleProof,$node)]),$csrf),'fresh proof of stale confirmed frontier cannot replace newer revocation');

ck(BranchSeedExport::reexportExternalAccess($cc,array_replace($exportInput,['sha256'=>$revoke['sha256']]),$csrf)===$revoke,'latest revocation exact re-export');
deny(fn()=>$invoke(array_replace($input,['action'=>'RENEW','previous_sha256'=>$revoke['sha256']])),'revoked invitation cannot renew');
$done=BranchSeedExport::externalAccessOptions($cc,$o,$csrf);
$issued=array_column($done['branches'][0]['issued'],'state','user');
ck(($issued[hex($supplierUser)]??null)==='REVOKE_ISSUED'&&($issued[hex($customer)]??null)==='REVOKE_ISSUED'&&!str_contains(packJson($done),'authorization_wire')&&!str_contains(packJson($done),$enroll['wire']),'owner projection preserves actual issued revocation state without bearer wire');
$marker=$centerDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_EXTERNAL_ACCESS_AUTHORIZED_V1' AND entity_id=? AND JSON_EXTRACT(event_details,'$.sequence')=1",[bytes($customer)]);
$private=unpackJson($marker['event_details']);
ck(!isset($private['authorization_wire'])&&!isset($private['username'])&&is_string($private['authorization_ciphertext']??null)&&decryptLocal($cc,base64_decode($private['authorization_ciphertext']))===$enroll['wire'],'bearer invitation encrypted at rest, exact authorized wire recoverable only with center local key');
ck(!isset(safeRow('audit_events',$marker)['event_details']['authorization_ciphertext']),'audit projection excludes bearer ciphertext');

$ti=array_replace($input,['user'=>hex($terminalUser),'username'=>'terminal-customer']);
$te=$invoke($ti);$tr=$invoke(array_replace($ti,['action'=>'REVOKE','previous_sha256'=>$te['sha256']]));
$ri=array_replace($input,['user'=>hex($revocationUser),'username'=>'revocation-customer']);
$re=$invoke($ri);$rr=$invoke(array_replace($ri,['action'=>'RENEW','previous_sha256'=>$re['sha256']]));
$rvLost=$invoke(array_replace($ri,['action'=>'REVOKE','previous_sha256'=>$rr['sha256']]));
$successor=BranchOfflineLeaseIssuer::renew($centerCtx,$root,$runtime,$receiptWire,$result['sha256'],3600);
$successorBody=unpackJson(base64_decode(unpackJson($successor['wire'])['body']));
$localRenewDb=new Database($lc);$localRenew=new BranchLocalRuntimeActivation($localRenewDb,$localId,$seed);
$renewed=$localRenew->renew($successor['wire']);
ck($renewed['state']==='LEASE_RENEWED'&&$renewed['lease_sha256']===$successor['sha256'],'actual isolated branch accepts verified newer signed lease before obsolete-wire proof');
$rollbackProof=array_replace($revokedProof,['lease_sha256'=>$successor['sha256'],'lease_expires_at'=>$successorBody['expires_at'],
    'accepted_sequence'=>0,'accepted_sha256'=>null,'issued_at'=>time(),'expires_at'=>time()+120,'challenge'=>hex(newId())]);
deny(fn()=>BranchSeedExport::recoverExternalAccess($cc,array_replace($revokedInput,['proof_wire'=>sig($rollbackProof,$node)]),$csrf),'signed obsolete-lease zero frontier cannot regress prior confirmed acceptance');
$currentAccepted=array_replace($rollbackProof,['accepted_sequence'=>3,'accepted_sha256'=>$revoke['sha256'],'challenge'=>hex(newId())]);
$currentAcceptedInput=array_replace($revokedInput,['proof_wire'=>sig($currentAccepted,$node)]);
$statusMarkerId=hex($confirmedRow['id']);$statusAlter=$centerDb->pdo->prepare("UPDATE audit_events SET result_code=? WHERE id=UNHEX(?)");
$statusAlter->execute(['ALTERED_EXTERNAL_ACCEPTANCE',$statusMarkerId]);
try{deny(fn()=>BranchSeedExport::recoverExternalAccess($cc,$currentAcceptedInput,$csrf),'altered acceptance confirmation result cannot hide accepted floor');}
finally{$statusAlter->execute(['BRANCH_EXTERNAL_ACCESS_ACCEPTANCE_CONFIRMED_V1',$statusMarkerId]);}
$statusDetails=$centerDb->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=UNHEX(?)");
$statusWrong=$confirmedPrivate;$statusWrong['acceptance_proof_ciphertext']='AAAA';
$statusDetails->execute([packJson($statusWrong),$statusMarkerId]);
try{deny(fn()=>BranchSeedExport::recoverExternalAccess($cc,$currentAcceptedInput,$csrf),'tampered acceptance proof ciphertext refuses recovery');}
finally{$statusDetails->execute([$confirmedRow['event_details'],$statusMarkerId]);}
$currentConfirmed=BranchSeedExport::recoverExternalAccess($cc,$currentAcceptedInput,$csrf);
ck($currentConfirmed['state']==='ALREADY_ACCEPTED'&&$currentConfirmed['accepted_sha256']===$revoke['sha256']&&!isset($currentConfirmed['wire']),'fresh current-lease proof confirms previously accepted old-lease revocation without authority');


$terminalProof=array_replace($proof,['user'=>hex($terminalUser),'lease_sha256'=>$successor['sha256'],'lease_expires_at'=>$successorBody['expires_at'],
    'prior_issue_sha256'=>$tr['sha256'],'issued_at'=>time(),'expires_at'=>time()+120,'challenge'=>hex(newId())]);
$terminalResult=$recovery(sig($terminalProof,$node),['expected_node'=>$bn,'expected_user'=>hex($terminalUser),'expected_prior_issue_sha256'=>$tr['sha256']]);
ck($terminalResult['state']==='NO_LOCAL_ACCOUNT_REVOKED'&&!isset($terminalResult['wire']),'zero accepted frontier with pending revocation reconciles without new authority');
deny(fn()=>$recovery(sig($terminalProof,$node),['expected_node'=>$bn,'expected_user'=>hex($terminalUser),'expected_prior_issue_sha256'=>$tr['sha256']]),'terminal recovery cannot repeat');
deny(fn()=>$invoke($ti),'reconciled terminal revocation remains permanent');
$revokeProof=array_replace($terminalProof,['user'=>hex($revocationUser),'accepted_sequence'=>1,'accepted_sha256'=>$re['sha256'],
    'prior_issue_sha256'=>$rvLost['sha256'],'challenge'=>hex(newId())]);
$recoveredRevoke=$recovery(sig($revokeProof,$node),['expected_node'=>$bn,'expected_user'=>hex($revocationUser),'expected_prior_issue_sha256'=>$rvLost['sha256']]);
$recoveredRevokeBody=unpackJson(base64_decode(unpackJson($recoveredRevoke['wire'])['body']));
ck($recoveredRevokeBody['action']==='REVOKE'&&$recoveredRevokeBody['sequence']===2&&$recoveredRevokeBody['previous_sha256']===$re['sha256'],'lost multi-gap suffix with revocation recovers only revocation at accepted frontier');
$optRecovered=BranchSeedExport::externalAccessOptions($cc,$o,$csrf);
$stateRecovered=array_column($optRecovered['branches'][0]['issued'],'state','user');
ck(($stateRecovered[hex($terminalUser)]??null)==='REVOKE_RECONCILED_EMPTY'&&($stateRecovered[hex($revocationUser)]??null)==='REVOKE_ISSUED','safe owner projection distinguishes terminal reconciliation and issued revocation');
$terminalCaps=$issuedFor(hex($terminalUser));$revokeCaps=$issuedFor(hex($revocationUser));
ck(!$terminalCaps['can_renew']&&!$terminalCaps['can_revoke']&&!$terminalCaps['can_reexport']&&!$terminalCaps['can_recover'],'terminal external reconciliation has no available actions');
ck(!$revokeCaps['can_renew']&&!$revokeCaps['can_revoke']&&$revokeCaps['can_reexport']&&$revokeCaps['can_recover'],'pending recovered revocation permits only exact re-export or proof preparation');
$recoveryEvent=$centerDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_EXTERNAL_ACCESS_RECOVERED_V1' AND entity_id=? LIMIT 1",[bytes($otherCustomer)]);
$recoveryPrivate=unpackJson($recoveryEvent['event_details']);
ck(isset($recoveryPrivate['recovery_proof_ciphertext'],$recoveryPrivate['authorization_ciphertext'])&&!isset($recoveryPrivate['recovery_proof_wire'])&&!isset(safeRow('audit_events',$recoveryEvent)['event_details']['recovery_proof_ciphertext']),'recovery proof and replacement invitation encrypted and excluded from generic audit');
// Deliberately corrupt only disposable test-store audit evidence; restore exact
// records immediately. This is an engineering rejection, not a product flow.
$markerId=hex($recoveryEvent['id']);
$alter=$centerDb->pdo->prepare("UPDATE audit_events SET result_code=? WHERE id=UNHEX(?)");
$alter->execute(['ALTERED_EXTERNAL_RECOVERY',$markerId]);
try{deny(fn()=>BranchSeedExport::externalAccessOptions($cc,$o,$csrf),'altered recovery marker result cannot silently hide issuance history');}
finally{$alter->execute(['BRANCH_EXTERNAL_ACCESS_RECOVERED_V1',$markerId]);}
$alterDetails=$centerDb->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=UNHEX(?)");
$wrongDetails=$recoveryPrivate;$wrongDetails['recovery_proof_ciphertext']='AAAA';
$alterDetails->execute([packJson($wrongDetails),$markerId]);
try{deny(fn()=>BranchSeedExport::externalAccessOptions($cc,$o,$csrf),'tampered encrypted node proof journal refused');}
finally{$alterDetails->execute([$recoveryEvent['event_details'],$markerId]);}
ck(BranchSeedExport::externalAccessOptions($cc,$o,$csrf)['org']===$o,'intact history remains verified after synthetic tamper rollback');


echo "EXTERNAL ISSUER CONTRACT PASSED\n";
ob_end_flush();

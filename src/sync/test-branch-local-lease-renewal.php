<?php
declare(strict_types=1);
require_once __DIR__.'/BranchFreshSeed.php';
require_once __DIR__.'/BranchLocalCredential.php';
require_once __DIR__.'/BranchActivationGrant.php';
require_once __DIR__.'/BranchCentralFence.php';
require_once __DIR__.'/BranchLocalActivationProof.php';
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchBatchNetwork.php';
require_once __DIR__.'/BranchAttachmentDelivery.php';
if(!is_file(__DIR__.'/BranchLocalRuntimeActivation.php'))throw new RuntimeException('RED: local runtime activation and lease missing');
require_once __DIR__.'/BranchLocalRuntimeActivation.php';
if(!method_exists(BranchLocalRuntimeActivation::class,'renew'))throw new RuntimeException('RED: immutable local offline lease renewal not implemented');
require_once __DIR__.'/BranchRuntimeBootstrap.php';
function ck(bool $ok,string $name):void{if(!$ok)throw new RuntimeException($name);echo "PASS $name\n";}
function deny(callable $f,string $name):void{try{$f();}catch(Fault|InvalidArgumentException $e){echo "PASS $name\n";return;}throw new RuntimeException("Expected refusal: $name");}
function db(string $p):Database{
 if(!ctype_digit($p))throw new RuntimeException('Missing QA port');
 static $paths=[];if(!isset($paths[$p])){$d=sys_get_temp_dir().'/mrasim-runtime-qa-'.bin2hex(random_bytes(10));mkdir($d,0700);mkdir($d.'/storage',0700);$paths[$p]=$d.'/storage';}
 return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$p;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>str_repeat('x',64),'storage'=>$paths[$p]]);
}
function kp():array{$k=sodium_crypto_sign_keypair();return [sodium_crypto_sign_publickey($k),sodium_crypto_sign_secretkey($k)];}
function sig(array $body,string $root,?string $node=null):string{$raw=packJson($body);$f=['body'=>base64_encode($raw)];if($node===null)$f['sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));else{$f['issuer_sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));$f['node_sig']=base64_encode(sodium_crypto_sign_detached($raw,$node));}return packJson($f);}
function bindBody(array $spec,string $m,string $node,string $p,int $epoch,string $pub,Database $db):array{
 return ['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$spec['org'],'revision'=>$spec['revision'],'node'=>$node,'partition'=>$p,'epoch'=>$epoch,'node_public_key'=>base64_encode($pub)]
 +$db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name')
 +['manifest_sha256'=>hash('sha256',$m),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
}
$centerDb=db((string)getenv('SYNC_QA_PORT_A'));$local=db((string)getenv('SYNC_QA_PORT_B'));
$centerDb->install();$local->install();$org=newId();$branch=newId();$user=newId();$role=newId();$grantId=newId();
$o=hex($org);$br=hex($branch);$cn=hex(newId());$bn=hex(newId());$owner=newId();$ownerRole=newId();$otherUser=newId();$otherRole=newId();$otherGrant=newId();
[$rootPub,$root]=kp();[$centerPub,$center]=kp();[$nodePub,$node]=kp();[$wrongPub,$wrong]=kp();
$centerDb->tx(null,function()use($centerDb,$org,$branch,$user,$role,$grantId){
 $centerDb->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ROOT','display_name'=>'Root QA','public_slug'=>'root-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 $centerDb->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'BR','display_name'=>'Branch QA','state'=>'ACTIVE'],'fixture');
 $centerDb->insert('users',['id'=>$user,'display_name'=>'Branch staff','email_normalized'=>'original@example.invalid','state'=>'ACTIVE'],'fixture');
 $centerDb->insert('roles',['id'=>$role,'org_id'=>$org,'role_code'=>'BRANCH_STAFF','label'=>'Staff','audience'=>'STAFF','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],'fixture');
 $centerDb->insert('role_permissions',['org_id'=>$org,'role_id'=>$role,'permission_code'=>'bookings','state'=>'ENABLED'],'fixture');
 $centerDb->insert('role_grants',['id'=>$grantId,'org_id'=>$org,'unit_id'=>$branch,'user_id'=>$user,'role_id'=>$role,'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
});
$centerDb->tx($org,function()use($centerDb,$org,$owner,$ownerRole){
 $centerDb->insert('users',['id'=>$owner,'display_name'=>'Owner','state'=>'ACTIVE'],'fixture');
 $centerDb->insert('roles',['id'=>$ownerRole,'org_id'=>$org,'role_code'=>'OWNER','label'=>'Owner','audience'=>'STAFF','scope_allowed'=>'WITH_SUBTREE','unit_kind_allowed'=>'ORG','state'=>'ACTIVE'],'fixture');
 $centerDb->insert('role_permissions',['org_id'=>$org,'role_id'=>$ownerRole,'permission_code'=>'*','state'=>'ENABLED'],'fixture');
 $centerDb->insert('role_grants',['org_id'=>$org,'unit_id'=>$org,'user_id'=>$owner,'role_id'=>$ownerRole,'audience'=>'STAFF','scope_mode'=>'SUBTREE','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
});
$centerDb->tx($org,function()use($centerDb,$org,$branch,$otherUser,$otherRole,$otherGrant){
 $centerDb->insert('users',['id'=>$otherUser,'display_name'=>'Unselected staff','state'=>'ACTIVE'],'fixture');
 $centerDb->insert('roles',['id'=>$otherRole,'org_id'=>$org,'role_code'=>'OTHER_STAFF','label'=>'Unselected','audience'=>'STAFF','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],'fixture');
 $centerDb->insert('role_permissions',['org_id'=>$org,'role_id'=>$otherRole,'permission_code'=>'reports','state'=>'ENABLED'],'fixture');
 $centerDb->insert('role_grants',['id'=>$otherGrant,'org_id'=>$org,'unit_id'=>$branch,'user_id'=>$otherUser,'role_id'=>$otherRole,'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
});
$seedWire=BranchFreshSeed::export($centerDb,$o,$br,$bn,$nodePub,$root,time()+300);$seed=hash('sha256',$seedWire);
BranchFreshSeed::import($local,$seedWire,$seed,$o,$br,$bn,$node,$rootPub);
$spec=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$o,'revision'=>1,'central_node'=>$cn,'branches'=>[['branch'=>$br,'node'=>$bn,'epoch'=>1]]];
$m=sig($spec,$root);$cb=bindBody($spec,$m,$cn,$o,1,$centerPub,$centerDb);$cw=sig($cb,$root,$center);
$lb=bindBody($spec,$m,$bn,$br,1,$nodePub,$local);$lw=sig($lb,$root,$node);
ck($cb['server_uuid']!==$lb['server_uuid'],'independent physical MySQL stores');
$centralState=new BranchAuthorityState($centerDb,$o,$rootPub,$cn,$centerPub);$centralState->stage($m,$cw);
$f=['v'=>1,'purpose'=>'MRASIM_CENTER_FENCE_DECLARATION','org'=>$o,'revision'=>1,'manifest_sha256'=>hash('sha256',$m),'central_node'=>$cn,
 'server_uuid'=>$cb['server_uuid'],'database_name'=>$cb['database_name'],'center_binding_sha256'=>hash('sha256',$cw),'fence_id'=>hex(newId()),'declaration'=>'CENTRAL_PARTITION_ONLY'];
$centerGate=new BranchCentralFence($centerDb,$o,$rootPub,$cn,$centerPub,$center);
deny(fn()=>$centerGate->boundManifest(),'no bound manifest before fence commit');
deny(fn()=>$centerGate->boundFence(),'no bound write guard before fence commit');
$pin=['org'=>$o,'root_public_key'=>base64_encode($rootPub),'root_key_sha256'=>hash('sha256',$rootPub)];
audit($centerDb,'DOMAIN_ACTION',$org,$org,'user:'.hex($owner),$pin,['result_code'=>'BRANCH_SEED_SIGNER_PINNED','entity_id'=>$org,'dedupe_key'=>hash('sha256','MRASIM:seed-root-signer:v1:'.$o,true)]);
$export=['purpose'=>'MRASIM_BRANCH_FRESH_SEED','branch'=>$br,'recipient_node'=>$bn,'sha256'=>$seed,'root_key_sha256'=>hash('sha256',$rootPub),'expires_at'=>time()+300,'write_authority'=>false,'replication_enabled'=>false];
$bad=audit($centerDb,'EXPORT',$org,$branch,'user:'.hex($owner),array_replace($export,['root_key_sha256'=>str_repeat('a',64)]),['result_code'=>'BRANCH_FRESH_SEED_EXPORTED','entity_id'=>requireId($bn)]);
deny(fn()=>$centerGate->stageAndBind($m,$cw,sig($f,$root,$center)),'wrong seed export root fingerprint rejected');
$centerDb->pdo->prepare("DELETE FROM audit_events WHERE id=UNHEX(?)")->execute([hex($bad['id'])]);
audit($centerDb,'EXPORT',$org,$branch,'user:'.hex($owner),$export,['result_code'=>'BRANCH_FRESH_SEED_EXPORTED','entity_id'=>requireId($bn)]);
$selection=['v'=>1,'purpose'=>'MRASIM_BRANCH_FRESH_SEED_SELECTION','org'=>$o,'branch'=>$br,'recipient_node'=>$bn,'seed_sha256'=>$seed,
 'root_key_sha256'=>hash('sha256',$rootPub),'grant_bindings'=>[hash('sha256','synthetic selected grant')],'role_bindings'=>[hash('sha256','synthetic selected role')]];
$auth=['v'=>1,'org'=>$o,'branch'=>$br,'node'=>$bn,'seed_sha256'=>$seed,'user'=>hex($user),'role_ids'=>[hex($role)],'grant_ids'=>[hex($grantId)],
 'challenge_sha256'=>hash('sha256','synthetic challenge'),'request_sha256'=>hash('sha256','synthetic request'),'authorization_sha256'=>hash('sha256','synthetic authorization'),'expires_at'=>time()+300,'login_enabled'=>false];
audit($centerDb,'DOMAIN_ACTION',$org,$branch,'user:'.hex($owner),$auth,['result_code'=>'BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1','entity_id'=>$user,
 'dedupe_key'=>hash('sha256',packJson(['MRASIM:branch-local-credential-authorized:v1',$o,$bn,'synthetic challenge']),true)]);
deny(fn()=>$centerGate->stageAndBind($m,$cw,sig($f,$root,$center)),'credential authorization without matching export selection rejected');
audit($centerDb,'EXPORT',$org,$branch,'user:'.hex($owner),$selection,['result_code'=>'BRANCH_FRESH_SEED_SELECTION_V1','entity_id'=>requireId($bn),
 'dedupe_key'=>hash('sha256',packJson(['MRASIM:branch-fresh-seed-selection:v1',$o,$br,$bn,$seed]),true)]);
$command=audit($centerDb,'COMMAND_RESULT',$org,$branch,'user:'.hex($owner),['action'=>'booking.save'],['result_code'=>'SUCCESS']);
deny(fn()=>$centerGate->stageAndBind($m,$cw,sig($f,$root,$center)),'successful business command history rejected');
$centerDb->pdo->prepare("DELETE FROM audit_events WHERE id=UNHEX(?)")->execute([hex($command['id'])]);
audit($centerDb,'COMMAND_RESULT',$org,$branch,'user:'.hex($owner),['action'=>'settings.branchNode'],['result_code'=>'SUCCESS']);
$fw=$centerGate->stageAndBind($m,$cw,sig($f,$root,$center));
ck($centerGate->boundManifest()===$centerGate->boundManifest()&&$centerGate->boundFence()===$centerGate->boundFence(),'center exposes exact bound objects after verified pin/export audit and fence');
deny(fn()=>(new BranchAuthorityState($local,$o,$rootPub,$bn,$nodePub))->stage($m,$lw),'restricted topology denied without independently pinned seed evidence');
deny(fn()=>(new BranchAuthorityState($local,$o,$rootPub,$bn,$nodePub,str_repeat('0',64)))->stage($m,$lw),'restricted staging rejects wrong seed digest');
$state=new BranchAuthorityState($local,$o,$rootPub,$bn,$nodePub,$seed);$s=$state->stage($m,$lw);
ck($s['state']==='STAGED'&&!$s['write_authority']&&$local->get('org_units',$org)['state']==='RESTRICTED'&&$local->get('org_units',$branch)['state']==='RESTRICTED','restricted topology safely staged without enabling units');
$g=['v'=>1,'purpose'=>'MRASIM_BRANCH_ACTIVATION_GRANT','org'=>$o,'revision'=>1,'node'=>$bn,'partition'=>$br,'epoch'=>1,'server_uuid'=>$lb['server_uuid'],'database_name'=>$lb['database_name'],
 'staged_summary_sha256'=>hash('sha256',packJson($s)),'seed_sha256'=>$seed,'center_fence_sha256'=>hash('sha256',$fw),'expires_at'=>time()+12,
 'grant_id'=>hex(newId()),'state'=>'GRANT_STAGED','write_authority'=>false,'replication_enabled'=>false];
$grant=new BranchActivationGrant($local,$o,$rootPub,$bn,$nodePub,$centerPub,$seed);
$wrongSeed=str_repeat('f',64);
deny(fn()=>$grant->stage($m,$cw,$fw,sig(array_replace($g,['seed_sha256'=>$wrongSeed]),$root),$wrongSeed),'signed grant cannot override configured imported seed digest');
$gw=sig($g,$root);$grant->stage($m,$cw,$fw,$gw,$seed);
$proof=new BranchLocalActivationProof($local,$o,$rootPub,$bn,$nodePub,$node,$centerPub,$seed);
ck($proof->current()===null,'no accepted receipt before acceptance');
deny(fn()=>$proof->accept(''), 'grant alone cannot replace root-authorized credential');
$helper=new BranchLocalCredential($local,$o,$br,$bn,$seed,$rootPub,$nodePub);
$request=$helper->prepare(hex($user),[hex($role)],[hex($grantId)],'qa-local-staff');
$credWire=sig($request,$root);$marker=$helper->stage($credWire,'Local-only-QA-password-2026!');
deny(fn()=>new BranchLocalActivationProof($local,$o,$rootPub,$bn,$nodePub,$wrong,$centerPub,$seed),'wrong local private possession rejected');
deny(fn()=>(new BranchLocalActivationProof($local,$o,$rootPub,$bn,$nodePub,$node,$wrongPub,$seed))->accept($credWire),'wrong pinned center signer rejected');
deny(fn()=>$proof->accept(sig(array_replace($request,['user'=>hex(newId())]),$root)),'wrong signed credential user rejected');
deny(fn()=>$proof->accept(sig(array_replace($request,['grant_ids'=>[hex(newId())]]),$root)),'wrong signed credential grant IDs rejected');
deny(fn()=>$proof->accept(sig($request,$wrong)),'wrong credential root signature rejected');
deny(fn()=>$local->tx($org,fn()=>$proof->accept($credWire)),'receipt cannot be returned from nested transaction');
$local->pdo->exec('CREATE TABLE qa_unexpected (id INT PRIMARY KEY) ENGINE=InnoDB');
deny(fn()=>$proof->accept($credWire),'wrong schema rejected');$local->pdo->exec('DROP TABLE qa_unexpected');
ck(!$local->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_ACCEPTED_V1'"),'rejected acceptance leaves receipt absent');
$receipt=$proof->accept($credWire);
ck($receipt['state']==='ACTIVATION_RECORDED'&&!$receipt['write_authority']&&!$receipt['replication_enabled']&&!$receipt['login_enabled'],'accepted proof does not activate anything');
ck($receipt['seed_sha256']===$seed&&$receipt['grant_sha256']===hash('sha256',$gw)&&$receipt['center_fence_sha256']===hash('sha256',$fw)&&$receipt['credential_id']===$marker['credential_id'],'exact grant, central fence, credential and seed bound');
ck($local->get('org_units',$org)['state']==='RESTRICTED'&&$local->get('users',$user)['state']==='SUSPENDED'&&$local->get('roles',$role)['state']==='DISABLED'&&$local->get('role_grants',$grantId)['state']==='PENDING','all login and authority states still quarantined');
ck($proof->accept($credWire)===$receipt,'exact replay of accepted receipt idempotent without replacement');

$receiptWire=$proof->receiptWire();ck(is_string($receiptWire)&&hash_equals(hash('sha256',$receiptWire),hash('sha256',$proof->receiptWire())),'exact node-signed public receipt exported after verified proof');
$receiptFrame=json_decode($receiptWire,true,16,JSON_THROW_ON_ERROR);
ck(sodium_crypto_sign_verify_detached(base64_decode($receiptFrame['sig'],true),base64_decode($receiptFrame['body'],true),$nodePub),'exported receipt verifies with local public key alone');
$receiptBody=json_decode(base64_decode($receiptFrame['body'],true),true,16,JSON_THROW_ON_ERROR);
ck(!str_contains(packJson($receiptBody),'qa-local-staff')&&!str_contains($receiptWire,base64_encode($node)),'public receipt exposes no alias or private key');
$tlsKey=openssl_pkey_new(['private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA]);
$csr=openssl_csr_new(['commonName'=>'center.example.invalid'],$tlsKey);$cert=openssl_csr_sign($csr,null,$tlsKey,1);$pem='';openssl_x509_export($cert,$pem);
$profileBody=['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$o,'manifest_sha256'=>hash('sha256',$m),'revision'=>1,'sender'=>$bn,'recipient'=>$cn,
 'partition'=>$br,'epoch'=>1,'sender_public_key'=>base64_encode($nodePub),'recipient_public_key'=>base64_encode($centerPub),
 'endpoint'=>'https://center.example.invalid:43790/branch-sync.php','certificate_sha256'=>openssl_x509_fingerprint($cert,'sha256'),'ca_sha256'=>hash('sha256',$pem)];
$profileWire=sig($profileBody,$root);
$input=['v'=>1,'org'=>$o,'node'=>$bn,'root_public'=>base64_encode($rootPub),'node_secret'=>base64_encode($node),'manifest'=>$m,
 'peers'=>[['wire'=>$profileWire,'ca'=>base64_encode($pem),'leaf'=>base64_encode($pem)]]];
$identity=BranchRuntimeIdentity::validate($input);
$lease=['v'=>1,'purpose'=>'MRASIM_BRANCH_OFFLINE_LEASE','org'=>$o,'partition'=>$br,'node'=>$bn,'revision'=>1,'epoch'=>1,'manifest_sha256'=>hash('sha256',$m),
 'receipt_sha256'=>hash('sha256',$receiptWire),'seed_sha256'=>$seed,'grant_sha256'=>$receipt['grant_sha256'],'center_fence_sha256'=>$receipt['center_fence_sha256'],
 'profile_sha256'=>hash('sha256',$profileWire),'server_uuid'=>$lb['server_uuid'],'database_name'=>$lb['database_name'],'user'=>hex($user),'role_ids'=>[hex($role)],
 'grant_ids'=>[hex($grantId)],'issued_at'=>time(),'expires_at'=>time()+60,'lease_id'=>hex(newId())];
$leaseWire=sig($lease,$root);
$runtime=new BranchLocalRuntimeActivation($local,$identity,$seed);
deny(fn()=>$runtime->activate($leaseWire),'in-memory identity without durable runtime file denied');
$preRoot=dirname($local->config['storage']);file_put_contents($preRoot.'/branch-seed.pending','STAGED');file_put_contents($preRoot.'/recovery.pending','BRANCH_SEED_STAGED');
$inspected=$runtime->inspectLease($leaseWire);
ck($inspected['state']==='LEASE_VERIFIED'&&!$inspected['write_authority']&&!$inspected['login_enabled']&&!$inspected['replication_enabled']&&
   !BranchRuntimeIdentity::exists($local->config)&&!BranchLocalRuntimeActivation::markerPresent($local),'pure preflight verifies signatures and quarantine without runtime file or activation');
deny(fn()=>$runtime->inspectLease(sig(array_replace($lease,['profile_sha256'=>str_repeat('0',64)]),$root)),'pure preflight rejects signed mismatched profile');
unlink($preRoot.'/branch-seed.pending');unlink($preRoot.'/recovery.pending');
$identity=BranchRuntimeIdentity::stage($local->config,$input);
$runtime=new BranchLocalRuntimeActivation($local,$identity,$seed);
ck($identity->peers()[$bn]['wire_sha256']===hash('sha256',$profileWire),'exact authenticated profile wire hash retained');
$dataRoot=dirname($local->config['storage']);$pending=$dataRoot.'/branch-seed.pending';$recovery=$dataRoot.'/recovery.pending';
deny(fn()=>$runtime->activate($leaseWire),'missing native quarantine files denied');
file_put_contents($pending,'STAGED');file_put_contents($recovery,'WRONG');
deny(fn()=>$runtime->activate($leaseWire),'mismatched native quarantine marker denied');
file_put_contents($recovery,'BRANCH_SEED_STAGED');
deny(fn()=>$runtime->activate(sig($lease,$wrong)),'foreign root lease signature denied');
foreach([
 'wrong local physical UUID'=>['server_uuid'=>$cb['server_uuid']],'wrong schema name'=>['database_name'=>'other'],
 'wrong node'=>['node'=>$cn],'wrong partition'=>['partition'=>$o],'wrong epoch'=>['epoch'=>2],'wrong revision'=>['revision'=>2],
 'wrong receipt digest'=>['receipt_sha256'=>str_repeat('0',64)],'wrong grant digest'=>['grant_sha256'=>str_repeat('0',64)],
 'wrong source fence digest'=>['center_fence_sha256'=>str_repeat('0',64)],'wrong peer profile'=>['profile_sha256'=>str_repeat('0',64)],
 'wrong seed digest'=>['seed_sha256'=>str_repeat('0',64)],'wrong user'=>['user'=>hex($otherUser)],
 'wrong selected role'=>['role_ids'=>[hex($otherRole)]],'wrong selected grant'=>['grant_ids'=>[hex($otherGrant)]],
 'expired lease'=>['expires_at'=>time()-1],'future issue'=>['issued_at'=>time()+120,'expires_at'=>time()+180],
 'overlong offline lease'=>['expires_at'=>time()+86401],'issued before acceptance'=>['issued_at'=>$receipt['accepted_at']-1]
 ] as $name=>$change)deny(fn()=>$runtime->activate(sig(array_replace($lease,$change),$root)),$name);
deny(fn()=>$local->tx($org,fn()=>$runtime->activate($leaseWire)),'no activation result returned from caller transaction');
$business=$local->tx($org,fn()=>$local->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'PREACT','name'=>'preexisting','state'=>'ACTIVE'],'qa'));
deny(fn()=>$runtime->activate($leaseWire),'business row before activation denied');
$local->pdo->prepare("DELETE FROM catalog_items WHERE id=UNHEX(?)")->execute([hex($business['id'])]);
deny(fn()=>$runtime->activate($leaseWire),'historical business audit before activation denied');
$local->pdo->prepare("DELETE FROM audit_events WHERE entity_code='T08' AND entity_id=UNHEX(?)")->execute([hex($business['id'])]);
ck(!$local->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1'")&&$local->get('org_units',$org)['state']==='RESTRICTED'&&$local->get('users',$user)['state']==='SUSPENDED','rejected attempts leave local authority and users restricted');
// Fixture fault injection: one real unique key collision forces rollback
// after selected states have been updated but before marker commit.
$collision=audit($local,'ACCESS_DENIED',$org,$branch,'qa',['test'=>'activation marker collision'],[
 'dedupe_key'=>hash('sha256',packJson(['MRASIM:branch-local-runtime-active:v1',$o]),true)]);
try{$runtime->activate($leaseWire);throw new RuntimeException('Expected duplicate key failure');}
catch(PDOException $e){ck((int)($e->errorInfo[1]??0)===1062,'activation marker persistence failure rolls back');}
$local->pdo->prepare("DELETE FROM audit_events WHERE id=UNHEX(?)")->execute([hex($collision['id'])]);
ck($local->get('org_units',$org)['state']==='RESTRICTED'&&$local->get('users',$user)['state']==='SUSPENDED'&&
   $local->get('roles',$role)['state']==='DISABLED'&&$local->get('role_grants',$grantId)['state']==='PENDING'&&
   !$local->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1'"),'failed runtime transition rolled back every selected state');
$local->pdo->prepare("UPDATE users SET state='ACTIVE' WHERE id=UNHEX(?)")->execute([hex($otherUser)]);
deny(fn()=>$runtime->activate($leaseWire),'pre-existing unauthorized active user rejected');
$local->pdo->prepare("UPDATE users SET state='SUSPENDED' WHERE id=UNHEX(?)")->execute([hex($otherUser)]);
$lease['issued_at']=time();$lease['expires_at']=$lease['issued_at']+20;$leaseWire=sig($lease,$root);
$out=$runtime->activate($leaseWire);
ck($out['state']==='LOCAL_ACTIVE'&&$out['write_authority']===true&&$out['replication_enabled']===false&&!$out['session_created'],'only local writer activated; sync worker and session remain separate');
ck($local->get('org_units',$org)['state']==='ACTIVE'&&$local->get('org_units',$branch)['state']==='ACTIVE'&&$local->get('users',$user)['state']==='ACTIVE'&&$local->get('roles',$role)['state']==='ACTIVE'&&$local->get('role_grants',$grantId)['state']==='ACTIVE','exact selected unit and identity states activated');
ck($local->get('users',$otherUser)['state']==='SUSPENDED'&&$local->get('roles',$otherRole)['state']==='DISABLED'&&$local->get('role_grants',$otherGrant)['state']==='PENDING','unselected staff remain restricted');
ck(!$local->one("SELECT id FROM auth_records WHERE credential_kind='SESSION'"),'activation creates no session');
ck(file_get_contents($pending)==='STAGED'&&file_get_contents($recovery)==='BRANCH_SEED_STAGED','native quarantine markers retained');
$exactFence=$runtime->boundFence();
ck($local->hasBoundBranchFence($exactFence)&&$exactFence->isBranchSender($identity->authority(),$bn,$br,1),'same verified branch write fence actually bound and source identity current');
ck($runtime->activate($leaseWire)===$out,'exact active marker replay idempotent');
deny(fn()=>$runtime->activate(sig(array_replace($lease,['lease_id'=>hex(newId())]),$root)),'different lease cannot replace immutable activation marker');
$local->tx($org,fn()=>$local->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'OWN','name'=>'local branch','state'=>'ACTIVE'],'staff'));
$owned=$local->one("SELECT * FROM catalog_items WHERE item_code='OWN'");
ck($owned!==null,'actual branch-owned writes permitted under guard');
// Synthetic queue fixture under actual bound writer; no external request
// is made because each transport enforces remaining lease before sending.
$outbox=new BranchBatchOutbox($local,$identity->authority(),$bn,$cn,$node,1);
$wire=$outbox->enqueue(hex(newId()),[['table'=>'catalog_items','id'=>hex($owned['id']),'op'=>'INSERT','before_version'=>0,'after_version'=>1,
 'row'=>['id'=>hex($owned['id']),'org_id'=>$o,'unit_id'=>$br,'row_version'=>1,'name'=>$owned['name'],'item_code'=>$owned['item_code'],'item_kind'=>'HALL','state'=>'ACTIVE']]]);
$attempts=0;
$network=new BranchBatchNetwork($outbox,'https://127.0.0.1:1/branch-sync.php',str_repeat('a',64),null,$centerPub,null,
 function()use($exactFence,&$attempts){$attempts++;$exactFence->assertRequestWindow(30);});
ck($network->flush(1)===['delivered'=>0,'retry'=>1,'pending'=>1]&&$attempts===1&&$outbox->pending()===[$wire],'per-batch outbound deadline stops network and preserves exact pending queue');
ck($network->flush(1)===['delivered'=>0,'retry'=>1,'pending'=>1]&&$attempts===2&&$outbox->pending()===[$wire],'each retry rechecks outbound deadline without deleting packet');
$caPath=$local->config['storage'].'/synthetic-public-ca.pem';file_put_contents($caPath,$pem);
$attachmentAttempts=0;
$attachmentTransport=new BranchAttachmentHttps('https://127.0.0.1:1/branch-attachment',$caPath,$identity->peers()[$bn]['spki'],
 function()use($exactFence,&$attachmentAttempts){$attachmentAttempts++;$exactFence->assertRequestWindow(31);});
foreach(['begin','chunk','publish'] as $action)deny(fn()=>$attachmentTransport->post($action,'synthetic-packet'),'per-attachment '.$action.' guarded before network');
ck($attachmentAttempts===3,'attachment guard evaluated separately for every operation');
deny(fn()=>$local->tx($org,fn()=>$local->update('org_units',$local->get('org_units',$org),['display_name'=>'Wrong global update'],'staff')),'global configuration writes denied by local writer fence');
deny(fn()=>$local->tx($org,fn()=>$local->insert('catalog_items',['org_id'=>$org,'unit_id'=>$org,'item_kind'=>'HALL','item_code'=>'GLOBAL','name'=>'forbidden','state'=>'ACTIVE'],'staff')),'central partition business mutation denied');
$re=db((string)getenv('SYNC_QA_PORT_B'));$restored=BranchRuntimeIdentity::load($re->config);$new=new BranchLocalRuntimeActivation($re,$restored,$seed);
ck($new->loadAndBind()===$out&&$re->hasBoundBranchFence($new->boundFence()),'fresh reopened connection revalidates durable lease and actual fence');
deny(fn()=>BranchRuntimeBootstrap::open(db((string)getenv('SYNC_QA_PORT_B'))),'ordinary runtime cannot bypass two quarantine files');
$verification=BranchRuntimeBootstrap::preflightBranch(db((string)getenv('SYNC_QA_PORT_B')));
ck($verification->mode()==='BRANCH_ACTIVE'&&$verification->sender() instanceof BranchRuntimeSender,'private setup preflight binds verified local source while quarantine remains');
unlink($pending);unlink($recovery); // disposable QA release simulation, not product activation path
$released=BranchRuntimeBootstrap::open(db((string)getenv('SYNC_QA_PORT_B')));
ck($released?->mode()==='BRANCH_ACTIVE'&&$released->sender() instanceof BranchRuntimeSender,'ordinary fresh branch bootstrap binds local source after both markers absent');
file_put_contents($pending,'STAGED');file_put_contents($recovery,'BRANCH_SEED_STAGED');

unlink($recovery);
deny(fn()=>(new BranchLocalRuntimeActivation(db((string)getenv('SYNC_QA_PORT_B')),$restored,$seed))->loadAndBind(),'partial quarantine release denied');
file_put_contents($recovery,'BRANCH_SEED_STAGED');
$ev=$local->one("SELECT * FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1'");
ck(!str_contains($ev['event_details'],base64_encode($node))&&!str_contains($ev['event_details'],base64_encode($root)),'activation marker contains no private signing material');
$old=$ev['event_details'];$local->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=UNHEX(?)")->execute([packJson(['tampered'=>true]),hex($ev['id'])]);
deny(fn()=>(new BranchLocalRuntimeActivation(db((string)getenv('SYNC_QA_PORT_B')),$restored,$seed))->loadAndBind(),'tampered runtime activation marker rejected');
$local->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=UNHEX(?)")->execute([$old,hex($ev['id'])]);
deny(fn()=>$local->tx($org,function()use($local,$org,$branch,$lease){
 $local->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'CROSS_LEASE','name'=>'should roll back','state'=>'ACTIVE'],'staff');
 $wait=$lease['expires_at']-time()+1;if($wait>0)sleep($wait);
}),'operation crossing lease expiry rolls back at transaction commit');
ck($local->one("SELECT id FROM catalog_items WHERE item_code='CROSS_LEASE'")===null,'no post-expiry business row committed');
deny(fn()=>$local->tx($org,fn()=>$local->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'EXPIRED','name'=>'denied','state'=>'ACTIVE'],'staff')),'already-bound connection rejects new mutation after expiry');
ck(!$exactFence->isBranchSender($identity->authority(),$bn,$br,1)&&!$local->hasBoundBranchFence($exactFence),'expired fence cannot authorize sender or runtime binding');
deny(fn()=>(new BranchLocalRuntimeActivation(db((string)getenv('SYNC_QA_PORT_B')),$restored,$seed))->loadAndBind(),'expired offline lease denies runtime reopen');
ck($local->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1'")!==null,'expired marker retained for safe audit; no clock-only renewal');
ck($outbox->pending()===[$wire],'expired lease leaves exact previously committed pending packet durable');

$renewDb=db((string)getenv('SYNC_QA_PORT_B'));$renewIdentity=BranchRuntimeIdentity::load($renewDb->config);
$renew=new BranchLocalRuntimeActivation($renewDb,$renewIdentity,$seed);
$successor=array_replace($lease,['purpose'=>'MRASIM_BRANCH_OFFLINE_LEASE_RENEWAL','issued_at'=>time(),'expires_at'=>time()+12,'lease_id'=>hex(newId())]);
$successor['previous_lease_sha256']=hash('sha256',$leaseWire);$successor['sequence']=2;
$renewWire=sig($successor,$root);
deny(fn()=>$runtime->renew($renewWire),'expired already-bound runtime cannot perform renewal');
deny(fn()=>$renew->renew(sig($successor,$wrong)),'renewal must be signed by pinned root');
foreach([
 'wrong predecessor'=>['previous_lease_sha256'=>str_repeat('0',64)],'skipped sequence'=>['sequence'=>3],
 'replay sequence one'=>['sequence'=>1],'wrong org'=>['org'=>hex(newId())],'wrong branch'=>['partition'=>$o],'wrong node'=>['node'=>$cn],
 'changed epoch'=>['epoch'=>2],'changed revision'=>['revision'=>2],'changed manifest'=>['manifest_sha256'=>str_repeat('0',64)],
 'changed profile'=>['profile_sha256'=>str_repeat('0',64)],'changed receipt'=>['receipt_sha256'=>str_repeat('0',64)],
 'changed seed'=>['seed_sha256'=>str_repeat('0',64)],'changed grant'=>['grant_sha256'=>str_repeat('0',64)],
 'changed fence'=>['center_fence_sha256'=>str_repeat('0',64)],'changed physical server'=>['server_uuid'=>$cb['server_uuid']],
 'changed physical schema'=>['database_name'=>'other'],'changed user'=>['user'=>hex($otherUser)],
 'changed role scope'=>['role_ids'=>[hex($otherRole)]],'changed grant scope'=>['grant_ids'=>[hex($otherGrant)]],
 'expired renewed lease'=>['expires_at'=>time()-1],'future renewal issue'=>['issued_at'=>time()+60,'expires_at'=>time()+90],
 'overlong renewal'=>['expires_at'=>time()+86401],'backdated issue'=>['issued_at'=>$lease['issued_at']],
 'reuse predecessor lease ID'=>['lease_id'=>$lease['lease_id']]
 ] as $name=>$changes)deny(fn()=>$renew->renew(sig(array_replace($successor,$changes),$root)),$name);
$renewDb->pdo->prepare("UPDATE role_grants SET state='REVOKED' WHERE id=UNHEX(?)")->execute([hex($grantId)]);
deny(fn()=>$renew->renew($renewWire),'revoked selected grant cannot renew');$renewDb->pdo->prepare("UPDATE role_grants SET state='ACTIVE' WHERE id=UNHEX(?)")->execute([hex($grantId)]);
$renewDb->pdo->prepare("UPDATE role_permissions SET state='REVOKED' WHERE role_id=UNHEX(?)")->execute([hex($role)]);
deny(fn()=>$renew->renew($renewWire),'changed permission policy cannot renew');$renewDb->pdo->prepare("UPDATE role_permissions SET state='ENABLED' WHERE role_id=UNHEX(?)")->execute([hex($role)]);
ck(!$renewDb->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_LEASE_RENEWED_V1'"),'invalid successors append no event');
$inspect=$renew->inspectRenewal($renewWire);
ck($inspect['state']==='RENEWAL_VERIFIED'&&!$inspect['write_authority']&&$inspect['lease_sequence']===2,'read-only successor verification before acceptance');
$collision=audit($renewDb,'ACCESS_DENIED',$org,$branch,'qa',['test'=>'renewal collision'],['dedupe_key'=>hash('sha256',packJson(['MRASIM:branch-local-runtime-renewal:v1',$o,2]),true)]);
try{$renew->renew($renewWire);throw new RuntimeException('Expected duplicate key failure');}catch(PDOException $e){ck((int)($e->errorInfo[1]??0)===1062,'successor journal failure rolls back');}
$renewDb->pdo->prepare("DELETE FROM audit_events WHERE id=UNHEX(?)")->execute([hex($collision['id'])]);
ck(!$renewDb->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_LEASE_RENEWED_V1'"),'failed renewal leaves no partial journal');
$r2=$renew->renew($renewWire);
ck($r2['state']==='LEASE_RENEWED'&&!$r2['write_authority']&&!$r2['replication_enabled']&&!$r2['session_created']&&$r2['lease_sequence']===2,'root successor accepted after previous expiry; fresh guard still required');
deny(fn()=>$renew->boundFence(),'renewal maintenance itself does not bind runtime fence');
deny(fn()=>$renew->renew($renewWire),'exact successor replay refused');
deny(fn()=>$renew->activate($leaseWire),'original activation replay cannot roll back latest lease');
ck(!$exactFence->isBranchSender($identity->authority(),$bn,$br,1),'old bound connection remains expired after successor');
$freshDb=db((string)getenv('SYNC_QA_PORT_B'));$freshRuntime=new BranchLocalRuntimeActivation($freshDb,BranchRuntimeIdentity::load($freshDb->config),$seed);
$latest=$freshRuntime->loadAndBind();
ck($latest['state']==='LOCAL_ACTIVE'&&$latest['lease_sequence']===2&&$latest['expires_at']===$successor['expires_at']&&$freshDb->hasBoundBranchFence($freshRuntime->boundFence()),'new verified connection binds latest successor expiry');
$freshDb->tx($org,fn()=>$freshDb->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'RENEWED','name'=>'after root renewal','state'=>'ACTIVE'],'staff'));
ck($freshDb->one("SELECT id FROM catalog_items WHERE item_code='RENEWED'")!==null,'actual local branch write resumes after root-signed renewal');
$pendingAfter=new BranchBatchOutbox($freshDb,$identity->authority(),$bn,$cn,$node,1);
ck($pendingAfter->pending()===[$wire]&&!$freshDb->one("SELECT id FROM auth_records WHERE credential_kind='SESSION'"),'renewal preserves exact pending queue and creates no session');
$third=array_replace($successor,['previous_lease_sha256'=>hash('sha256',$renewWire),'sequence'=>3,'lease_id'=>hex(newId())]);
while(time()<=$successor['issued_at'])usleep(100000);
$third['issued_at']=time();$third['expires_at']=max($successor['expires_at']+2,time()+8);$thirdWire=sig($third,$root);
$maintenanceDb=db((string)getenv('SYNC_QA_PORT_B'));$maint=new BranchLocalRuntimeActivation($maintenanceDb,BranchRuntimeIdentity::load($maintenanceDb->config),$seed);
$r3=$maint->renew($thirdWire);ck($r3['lease_sequence']===3,'strict contiguous third lease accepted');
deny(fn()=>$maint->renew(sig(array_replace($third,['lease_id'=>hex(newId())]),$root)),'forked sequence and predecessor refused');
deny(fn()=>$maint->renew($renewWire),'older signed successor cannot roll back latest chain');
$renewEvent=$maintenanceDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_LEASE_RENEWED_V1' ORDER BY reason_code DESC LIMIT 1");
$update=$maintenanceDb->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=UNHEX(?)");
$update->execute([packJson(['tampered'=>true]),hex($renewEvent['id'])]);
deny(fn()=>(new BranchLocalRuntimeActivation(db((string)getenv('SYNC_QA_PORT_B')),BranchRuntimeIdentity::load($maintenanceDb->config),$seed))->loadAndBind(),'tampered successor journal rejected');
$update->execute([$renewEvent['event_details'],hex($renewEvent['id'])]);
// Privileged isolated fixture deletion proves DB-only suffix rollback is
// detected even while predecessor is still live by append-only private anchor.
$anchor=$maintenanceDb->config['storage'].'/branch-lease-renewals-v1/0000000003.receipt';
$anchorBytes=file_get_contents($anchor);$anchorSha=hash('sha256',$anchorBytes);
ck(is_string($anchorBytes)&&$anchorBytes===unpackJson($renewEvent['event_details'])['renewal_wire'],'fsynced private anchor stores exact committed node-signed successor receipt');
$maintenanceDb->pdo->prepare("DELETE FROM audit_events WHERE id=UNHEX(?)")->execute([hex($renewEvent['id'])]);
deny(fn()=>(new BranchLocalRuntimeActivation(db((string)getenv('SYNC_QA_PORT_B')),BranchRuntimeIdentity::load($maintenanceDb->config),$seed))->loadAndBind(),'DB-only suffix deletion with orphan private anchor rejected before predecessor expiry');
$maintenanceDb->insert('audit_events',$renewEvent,$renewEvent['created_actor']);
unlink($anchor);
deny(fn()=>(new BranchLocalRuntimeActivation(db((string)getenv('SYNC_QA_PORT_B')),BranchRuntimeIdentity::load($maintenanceDb->config),$seed))->loadAndBind(),'missing post-commit private anchor fails closed');
$repair=$maint->inspectAnchorRepair(3);
ck($repair['state']==='LEASE_ANCHOR_REPAIR_VERIFIED'&&$repair['renewal_receipt_sha256']===$anchorSha&&!$repair['write_authority'],'explicit repair inspection returns exact signed DB receipt fingerprint only');
deny(fn()=>$maint->repairLatestAnchor(3,str_repeat('0',64)),'wrong approved repair fingerprint denied');
ck($maint->repairLatestAnchor(3,$anchorSha)['state']==='LEASE_ANCHOR_REPAIRED'&&file_get_contents($anchor)===$anchorBytes,'explicit verified repair exclusively recreates missing anchor');
file_put_contents($anchor,substr($anchorBytes,0,30));
deny(fn()=>(new BranchLocalRuntimeActivation(db((string)getenv('SYNC_QA_PORT_B')),BranchRuntimeIdentity::load($maintenanceDb->config),$seed))->loadAndBind(),'partial anchor fails closed');
ck($maint->repairLatestAnchor(3,$anchorSha)['state']==='LEASE_ANCHOR_REPAIRED'&&file_get_contents($anchor)===$anchorBytes,'explicit repair appends exact missing suffix without overwrite');
$bad=$anchorBytes;$bad[0]=$bad[0]==='A'?'B':'A';file_put_contents($anchor,$bad);
deny(fn()=>$maint->inspectAnchorRepair(3),'changed anchor bytes cannot be repaired as partial prefix');
file_put_contents($anchor,$anchorBytes);
$thirdDb=db((string)getenv('SYNC_QA_PORT_B'));$thirdRuntime=new BranchLocalRuntimeActivation($thirdDb,BranchRuntimeIdentity::load($thirdDb->config),$seed);
ck($thirdRuntime->loadAndBind()['lease_sequence']===3,'reopened runtime verifies full successor chain');
$wait=$third['expires_at']-time()+1;if($wait>0)sleep($wait);
deny(fn()=>(new BranchLocalRuntimeActivation(db((string)getenv('SYNC_QA_PORT_B')),BranchRuntimeIdentity::load($maintenanceDb->config),$seed))->loadAndBind(),'expired latest lease fails closed; no older fallback');
ck($pendingAfter->pending()===[$wire],'expired successor preserves previously committed pending packet');
echo "Offline lease renewal engineering contract passed; no local auto-renewal, scope change, session or installer.\n";

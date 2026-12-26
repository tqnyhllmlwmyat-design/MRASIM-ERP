<?php
declare(strict_types=1);
ob_start();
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
require_once __DIR__.'/BranchRuntimeBootstrap.php';
if(!is_file(__DIR__.'/../app/BranchSyncManual.php'))throw new RuntimeException('RED: actual manual branch sync action missing');
require_once __DIR__.'/../app/BranchSyncManual.php';
require_once __DIR__.'/../app/BranchSyncStatus.php';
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
$lease['issued_at']=time();$lease['expires_at']=$lease['issued_at']+120;$leaseWire=sig($lease,$root);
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
deny(fn()=>$local->tx($org,fn()=>$local->update('org_units',$local->get('org_units',$org),['display_name'=>'Wrong global update'],'staff')),'global configuration writes denied by local writer fence');
deny(fn()=>$local->tx($org,fn()=>$local->insert('catalog_items',['org_id'=>$org,'unit_id'=>$org,'item_kind'=>'HALL','item_code'=>'GLOBAL','name'=>'forbidden','state'=>'ACTIVE'],'staff')),'central partition business mutation denied');
$re=db((string)getenv('SYNC_QA_PORT_B'));$restored=BranchRuntimeIdentity::load($re->config);$new=new BranchLocalRuntimeActivation($re,$restored,$seed);
ck($new->loadAndBind()===$out&&$re->hasBoundBranchFence($new->boundFence()),'fresh reopened connection revalidates durable lease and actual fence');
deny(fn()=>BranchRuntimeBootstrap::open(db((string)getenv('SYNC_QA_PORT_B'))),'ordinary runtime cannot bypass two quarantine files');
$verification=BranchRuntimeBootstrap::preflightBranch(db((string)getenv('SYNC_QA_PORT_B')));
ck($verification->mode()==='BRANCH_ACTIVE'&&$verification->sender() instanceof BranchRuntimeSender,'private setup preflight binds verified local source while quarantine remains');
unlink($pending);unlink($recovery); // disposable QA release simulation, not product activation path
$releasedDb=db((string)getenv('SYNC_QA_PORT_B'));$released=BranchRuntimeBootstrap::open($releasedDb);
ck($released?->mode()==='BRANCH_ACTIVE'&&$released->sender() instanceof BranchRuntimeSender,'ordinary fresh branch bootstrap binds local source after both markers absent');
startAppSession($releasedDb->config);
if(!is_file(__DIR__.'/BranchExternalAccess.php'))throw new RuntimeException('RED: signed local external access not implemented');
require_once __DIR__.'/BranchExternalAccess.php';
// Test only: signed global policy fixture enables the local account portal as in product pull.
$releasedDb->pdo->prepare("UPDATE org_units SET booking_policy=? WHERE id=?")->execute([packJson(['modules'=>['customers'=>true,'suppliers'=>true]]),$org]);
$external=hex(newId());$now=time();
$body=['v'=>1,'purpose'=>'MRASIM_BRANCH_EXTERNAL_ACCESS','action'=>'ENROLL','org'=>$o,'partition'=>$br,'node'=>$bn,'revision'=>$lease['revision'],'epoch'=>$lease['epoch'],
'lease_sha256'=>hash('sha256',$leaseWire),'lease_expires_at'=>$lease['expires_at'],'user'=>$external,'username'=>'qa-external-customer','audience'=>'CUSTOMER','supplier'=>null,'role'=>null,'grant'=>null,'permission'=>null,'role_code'=>null,'seat_no'=>null,'sequence'=>1,'previous_sha256'=>null,'issued_at'=>$now,'redeem_by'=>$now+60,'expires_at'=>$lease['expires_at'],'invitation'=>hex(newId())];
$externalWire=sig($body,$root);
deny(fn()=>authLogin(new Context($releasedDb),['email'=>'qa-external-customer','password'=>'Local-customer-QA-password!']),'no unsigned local account');
deny(fn()=>authSignup(new Context($releasedDb),['email'=>'qa-external-customer','password'=>'Local-customer-QA-password!']),'paired branch direct signup denied');
$bad=$body;$bad['partition']=hex(newId());
deny(fn()=>BranchExternalAccess::redeem(new Context($releasedDb),['wire'=>sig($bad,$root),'password'=>'Local-customer-QA-password!']),'wrong partition denied');
$bad=$body;$bad['lease_sha256']=str_repeat('f',64);
deny(fn()=>BranchExternalAccess::redeem(new Context($releasedDb),['wire'=>sig($bad,$root),'password'=>'Local-customer-QA-password!']),'wrong current lease denied');
$answer=BranchExternalAccess::redeem(new Context($releasedDb),['wire'=>$externalWire,'password'=>'Local-customer-QA-password!']);
ck($answer['state']==='ENROLLED'&&$answer['audience']==='CUSTOMER','signed exact branch customer enrolled without session');
ck((new Context($releasedDb))->user===null,'redemption does not create session');
deny(fn()=>BranchExternalAccess::redeem(new Context($releasedDb),['wire'=>$externalWire,'password'=>'Different-password-123!']),'one-use invitation replay denied');
$reopen=db((string)getenv('SYNC_QA_PORT_B'));ck(BranchRuntimeBootstrap::open($reopen)?->mode()==='BRANCH_ACTIVE','verified runtime reopens after signed external enrollment');
authLogin(new Context($reopen),['email'=>'qa-external-customer','password'=>'Local-customer-QA-password!']);
$c=new Context($reopen);ck(hex($c->user['id'])===$external&&!$c->can('bookings',$branch),'actual customer session no staff permission');
$body['action']='REVOKE';$body['sequence']=2;$body['previous_sha256']=hash('sha256',$externalWire);$body['invitation']=hex(newId());
$revoked=BranchExternalAccess::redeem(new Context($reopen),['wire'=>sig($body,$root)]);
ck($revoked['state']==='REVOKED'&&(new Context($reopen))->user===null,'signed revoke invalidates existing session');
deny(fn()=>authLogin(new Context($reopen),['email'=>'qa-external-customer','password'=>'Local-customer-QA-password!']),'revoked signed account unavailable');
$sup=newId();$supUser=hex(newId());$supRole=hex(newId());$supGrant=hex(newId());$supPerm=hex(newId());
$reopen->tx($org,fn()=>$reopen->insert('suppliers',['id'=>$sup,'org_id'=>$org,'managing_unit_id'=>$branch,'supplier_code'=>'SUP-EXT','supplier_name'=>'Synthetic Supplier','service_tags'=>['FOOD'],'state'=>'ACTIVE'],'fixture'));
$body['action']='ENROLL';$body['sequence']=1;$body['previous_sha256']=null;$body['invitation']=hex(newId());
$body['user']=$supUser;$body['username']='qa-local-supplier';$body['audience']='SUPPLIER';$body['supplier']=hex($sup);$body['role']=$supRole;$body['grant']=$supGrant;$body['permission']=$supPerm;$body['role_code']='BRANCH_SUPPLIER';$body['issued_at']=time();
$bad=$body;$bad['supplier']=hex(newId());deny(fn()=>BranchExternalAccess::redeem(new Context($reopen),['wire'=>sig($bad,$root),'password'=>'Supplier-local-password!']),'wrong local supplier denied');
$bad=$body;$bad['seat_no']=1;deny(fn()=>BranchExternalAccess::redeem(new Context($reopen),['wire'=>sig($bad,$root),'password'=>'Supplier-local-password!']),'unrepresentable seat refused');
$bad=$body;$bad['role_code']='OWNER';deny(fn()=>BranchExternalAccess::redeem(new Context($reopen),['wire'=>sig($bad,$root),'password'=>'Supplier-local-password!']),'owner role forbidden');
$wireSupplier=sig($body,$root);deny(fn()=>BranchExternalAccess::redeem(new Context($reopen),['wire'=>sig($body,$wrong),'password'=>'Supplier-local-password!']),'wrong root signer denied');
// Fixture-only policy flip (product uses root-signed global policy import).
$reopen->pdo->prepare("UPDATE org_units SET booking_policy=? WHERE id=?")->execute([packJson(['modules'=>['customers'=>true,'suppliers'=>false]]),$org]);
deny(fn()=>BranchExternalAccess::redeem(new Context($reopen),['wire'=>$wireSupplier,'password'=>'Supplier-local-password!']),'disabled supplier module denies enrollment');
$reopen->pdo->prepare("UPDATE org_units SET booking_policy=? WHERE id=?")->execute([packJson(['modules'=>['customers'=>true,'suppliers'=>true]]),$org]);
ck(BranchExternalAccess::redeem(new Context($reopen),['wire'=>$wireSupplier,'password'=>'Supplier-local-password!'])['state']==='ENROLLED','signed branch supplier enrolled');
$reopen=db((string)getenv('SYNC_QA_PORT_B'));ck(BranchRuntimeBootstrap::open($reopen)?->mode()==='BRANCH_ACTIVE','supplier extra identity verified on fresh runtime');
authLogin(new Context($reopen),['email'=>'qa-local-supplier','password'=>'Supplier-local-password!']);
$c=new Context($reopen);ck(hex($c->user['id'])===$supUser&&$c->can('portal',$branch,$sup)&&!$c->can('bookings',$branch)&&!$c->can('portal',$branch,newId()),'supplier actual session restricted to exact branch/supplier portal');
$body['action']='RENEW';$body['sequence']=2;$body['previous_sha256']=hash('sha256',$wireSupplier);$body['invitation']=hex(newId());$body['issued_at']=time();
$renewWire=sig($body,$root);
deny(fn()=>BranchExternalAccess::redeem(new Context($reopen),['wire'=>$renewWire,'password'=>'Replacement-password!']),'renew cannot overwrite local password');
ck(BranchExternalAccess::redeem(new Context($reopen),['wire'=>$renewWire])['state']==='RENEWED','signed successor preserves credential and scope');
$body['action']='REVOKE';$body['sequence']=3;$body['previous_sha256']=hash('sha256',$renewWire);$body['invitation']=hex(newId());$body['issued_at']=time();
$revokeWire=sig($body,$root);
$reopen->pdo->prepare("UPDATE org_units SET booking_policy=? WHERE id=?")->execute([packJson(['modules'=>['customers'=>true,'suppliers'=>false]]),$org]);
ck(BranchExternalAccess::redeem(new Context($reopen),['wire'=>$revokeWire])['state']==='REVOKED'&&(new Context($reopen))->user===null,'revocation accepted even module disabled; active session denied');
$reopen=db((string)getenv('SYNC_QA_PORT_B'));ck(BranchRuntimeBootstrap::open($reopen)?->mode()==='BRANCH_ACTIVE','revoked history verified on reopen');
ck($reopen->get('role_grants',requireId($supGrant))['state']==='REVOKED','exact supplier grant revoked');
foreach($reopen->all("SELECT * FROM audit_events WHERE result_code='BRANCH_EXTERNAL_ACCESS_ACCEPTED_V1'") as $event){
    ck(!str_contains($event['event_details'],'Supplier-local-password!')&&!str_contains(packJson(safeRow('audit_events',$event)),'wire'),'audit has no password or public wire');
}
$now=time();$short=['v'=>1,'purpose'=>'MRASIM_BRANCH_EXTERNAL_ACCESS','action'=>'ENROLL','org'=>$o,'partition'=>$br,'node'=>$bn,'revision'=>$lease['revision'],'epoch'=>$lease['epoch'],
'lease_sha256'=>hash('sha256',$leaseWire),'lease_expires_at'=>$lease['expires_at'],'user'=>hex(newId()),'username'=>'qa-expiring-customer','audience'=>'CUSTOMER',
'supplier'=>null,'role'=>null,'grant'=>null,'permission'=>null,'role_code'=>null,'seat_no'=>null,'sequence'=>1,'previous_sha256'=>null,'issued_at'=>$now,'redeem_by'=>$now+3,'expires_at'=>$now+5,'invitation'=>hex(newId())];
$bad=$short;$bad['redeem_by']=$now-1;deny(fn()=>BranchExternalAccess::redeem(new Context($reopen),['wire'=>sig($bad,$root),'password'=>'Short-lease-password!']),'invalid expired redemption rejected');
$shortWire=sig($short,$root);
ck(BranchExternalAccess::redeem(new Context($reopen),['wire'=>$shortWire,'password'=>'Short-lease-password!'])['state']==='ENROLLED','short access lease accepted under longer node lease');
authLogin(new Context($reopen),['email'=>'qa-expiring-customer','password'=>'Short-lease-password!']);
ck((new Context($reopen))->user!==null,'short live external account signed in');
$oldSessionId=$_SESSION['mrasim_session_id'];$oldSessionToken=$_SESSION['mrasim_session_token'];
ck(strtotime($reopen->get('auth_records',requireId($oldSessionId))['expires_at'].' UTC')===$short['expires_at'],'external session expires no later than signed actor access');
sleep(max(1,$short['expires_at']-time()+1));
ck((new Context($reopen))->user===null,'external-specific expiry ends session without center connection');
deny(fn()=>authLogin(new Context($reopen),['email'=>'qa-expiring-customer','password'=>'Short-lease-password!']),'expired external account cannot login under still-live branch lease');
$shortRenew=$short;$shortRenew['action']='RENEW';$shortRenew['sequence']=2;$shortRenew['previous_sha256']=hash('sha256',$shortWire);$shortRenew['invitation']=hex(newId());$shortRenew['issued_at']=time();$shortRenew['redeem_by']=time()+20;$shortRenew['expires_at']=time()+30;
$shortRenewWire=sig($shortRenew,$root);ck(BranchExternalAccess::redeem(new Context($reopen),['wire'=>$shortRenewWire])['state']==='RENEWED','expired actor receives exact successor without password overwrite');
$_SESSION['mrasim_session_id']=$oldSessionId;$_SESSION['mrasim_session_token']=$oldSessionToken;
ck((new Context($reopen))->user===null,'expired saved session never revives after newer signed access');
authLogin(new Context($reopen),['email'=>'qa-expiring-customer','password'=>'Short-lease-password!']);ck((new Context($reopen))->user!==null,'fresh session works after valid successor');authLogout(new Context($reopen));
$reopen=db((string)getenv('SYNC_QA_PORT_B'));ck(BranchRuntimeBootstrap::open($reopen)?->mode()==='BRANCH_ACTIVE','expired external history does not disable valid branch staff runtime');
$ev=$reopen->one("SELECT * FROM audit_events WHERE result_code='BRANCH_EXTERNAL_ACCESS_ACCEPTED_V1' AND entity_id=?",[bytes(requireId($short['user']))]);
$details=unpackJson($ev['event_details']);ck(isset($details['ciphertext'],$details['sha256'])&&!str_contains($ev['event_details'],$shortWire),'accepted root bearer and local receipt encrypted at rest');
$old=$ev['event_details'];$details['ciphertext'][25]=$details['ciphertext'][25]==='A'?'B':'A';
$reopen->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=?")->execute([packJson($details),$ev['id']]);
deny(fn()=>BranchRuntimeBootstrap::open(db((string)getenv('SYNC_QA_PORT_B'))),'tampered encrypted extra identity history fails runtime bootstrap');
$reopen->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=?")->execute([$old,$ev['id']]);
$reopen=db((string)getenv('SYNC_QA_PORT_B'));ck(BranchRuntimeBootstrap::open($reopen)?->mode()==='BRANCH_ACTIVE','exact preserved marker and same key reopens existing store');
authLogin(new Context($reopen),['email'=>'qa-local-staff','password'=>'Local-only-QA-password-2026!']);
ck((new Context($reopen))->can('bookings',$branch),'original staff identity unaffected after expiry/revoke/tamper repair fixture');

// Node proof only from actual current verified direct STAFF branch operator.
$recoveryCtx=new Context($reopen);$priorIssue=hash('sha256',$externalWire);
$proof=BranchExternalAccess::recoveryProof($recoveryCtx,['user'=>$external,'prior_issue_sha256'=>$priorIssue]);
$frame=unpackJson($proof['wire']);$raw=base64_decode($frame['body']);$pb=unpackJson($raw);
ck($proof['state']==='EXTERNAL_RECOVERY_PROOF'&&$pb['accepted_sequence']===2&&$pb['accepted_sha256']!==null&&$pb['prior_issue_sha256']===$priorIssue&&sodium_crypto_sign_verify_detached(base64_decode($frame['sig']),$raw,$nodePub),'actual node recovery proof confirms accepted revoked frontier');
$absent=hex(newId());$p2=BranchExternalAccess::recoveryProof($recoveryCtx,['user'=>$absent,'prior_issue_sha256'=>str_repeat('a',64)]);
$pb2=unpackJson(base64_decode(unpackJson($p2['wire'])['body']));
ck($pb2['accepted_sequence']===0&&$pb2['accepted_sha256']===null,'actual current branch signs exact absent external frontier');
authLogout(new Context($reopen));
deny(fn()=>BranchExternalAccess::recoveryProof(new Context($reopen),['user'=>$external,'prior_issue_sha256'=>$priorIssue]),'guest cannot sign branch recovery proof');
// QA-only simulate committed DB-only rollback to pre-revoke user+audit state.
$marker=$reopen->one("SELECT * FROM audit_events WHERE result_code='BRANCH_EXTERNAL_ACCESS_ACCEPTED_V1' AND entity_id=? ORDER BY occurred_at DESC,id DESC LIMIT 1",[bytes(requireId($external))]);
$reopen->pdo->exec("CREATE TABLE qa_external_rollback_marker LIKE audit_events");
$reopen->pdo->prepare("INSERT INTO qa_external_rollback_marker SELECT * FROM audit_events WHERE id=?")->execute([$marker['id']]);
$reopen->pdo->prepare("DELETE FROM audit_events WHERE id=?")->execute([$marker['id']]);
$reopen->pdo->prepare("UPDATE users SET state='ACTIVE',auth_epoch=1 WHERE id=?")->execute([requireId($external)]);
deny(fn()=>BranchRuntimeBootstrap::open(db((string)getenv('SYNC_QA_PORT_B'))),'DB-only rollback before revocation rejected by independent private anchor');
$reopen->pdo->exec("INSERT INTO audit_events SELECT * FROM qa_external_rollback_marker");
$reopen->pdo->exec("DROP TABLE qa_external_rollback_marker");
$reopen->pdo->prepare("UPDATE users SET state='SUSPENDED',auth_epoch=2 WHERE id=?")->execute([requireId($external)]);
$anchor=$reopen->config['storage'].'/branch-external-acceptance-v1/'.$external.'-0002.sha256';
ck(is_file($anchor),'revocation has durable private acceptance anchor independent of DB');
$oldAnchor=file_get_contents($anchor);unlink($anchor);
deny(fn()=>BranchRuntimeBootstrap::open(db((string)getenv('SYNC_QA_PORT_B'))),'missing external acceptance anchor fails closed');
$maintenanceDb=db((string)getenv('SYNC_QA_PORT_B'));$repair=new BranchLocalRuntimeActivation($maintenanceDb,BranchRuntimeIdentity::load($maintenanceDb->config),$seed);
$inspection=$repair->inspectLatestExternalAnchorRepair();
ck($inspection['user']===$external&&$inspection['sequence']===2,'native exact missing anchor auto-discovered without operator UUID guessing');
ck($inspection['state']==='EXTERNAL_ANCHOR_REPAIR_VERIFIED'&&$inspection['anchor_sha256']===trim($oldAnchor),'exact latest signed marker repair only');
deny(fn()=>$repair->repairExternalAnchor($external,2,str_repeat('a',64)),'incorrect approved repair hash refused');
$repair->repairExternalAnchor($external,2,$inspection['anchor_sha256']);
ck(BranchRuntimeBootstrap::open(db((string)getenv('SYNC_QA_PORT_B')))?->mode()==='BRANCH_ACTIVE','explicit exact anchor repair restores verification without resetting authorization');
$exact=file_get_contents($anchor);file_put_contents($anchor,substr($exact,0,12));
deny(fn()=>BranchRuntimeBootstrap::open(db((string)getenv('SYNC_QA_PORT_B'))),'partial external anchor quarantines runtime');
$repairDb=db((string)getenv('SYNC_QA_PORT_B'));$repair=new BranchLocalRuntimeActivation($repairDb,BranchRuntimeIdentity::load($repairDb->config),$seed);
$inspect=$repair->inspectLatestExternalAnchorRepair();$repair->repairExternalAnchor($inspect['user'],$inspect['sequence'],$inspect['anchor_sha256']);
ck(file_get_contents($anchor)===$exact,'exact partial prefix repair appends only missing bytes');
file_put_contents($anchor,str_repeat('f',65));
$repairDb=db((string)getenv('SYNC_QA_PORT_B'));$repair=new BranchLocalRuntimeActivation($repairDb,BranchRuntimeIdentity::load($repairDb->config),$seed);
deny(fn()=>$repair->inspectLatestExternalAnchorRepair(),'changed nonprefix anchor cannot be overwritten');
file_put_contents($anchor,$exact);
echo "Branch external local access engineering passed.\n";

<?php
declare(strict_types=1);
require_once __DIR__.'/BranchFreshSeed.php';
require_once __DIR__.'/BranchLocalCredential.php';
require_once __DIR__.'/BranchActivationGrant.php';
require_once __DIR__.'/BranchCentralFence.php';
if(!is_file(__DIR__.'/BranchLocalActivationProof.php'))throw new RuntimeException('RED: durable local acceptance receipt missing');
require_once __DIR__.'/BranchLocalActivationProof.php';
function ck(bool $ok,string $name):void{if(!$ok)throw new RuntimeException($name);echo "PASS $name\n";}
function deny(callable $f,string $name):void{try{$f();}catch(Fault|InvalidArgumentException $e){echo "PASS $name\n";return;}throw new RuntimeException("Expected refusal: $name");}
function db(string $p):Database{if(!ctype_digit($p))throw new RuntimeException('Missing QA port');return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$p;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>str_repeat('x',64)]);}
function kp():array{$k=sodium_crypto_sign_keypair();return [sodium_crypto_sign_publickey($k),sodium_crypto_sign_secretkey($k)];}
function sig(array $body,string $root,?string $node=null):string{$raw=packJson($body);$f=['body'=>base64_encode($raw)];if($node===null)$f['sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));else{$f['issuer_sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));$f['node_sig']=base64_encode(sodium_crypto_sign_detached($raw,$node));}return packJson($f);}
function bindBody(array $spec,string $m,string $node,string $p,int $epoch,string $pub,Database $db):array{
 return ['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$spec['org'],'revision'=>$spec['revision'],'node'=>$node,'partition'=>$p,'epoch'=>$epoch,'node_public_key'=>base64_encode($pub)]
 +$db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name')
 +['manifest_sha256'=>hash('sha256',$m),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
}
$centerDb=db((string)getenv('SYNC_QA_PORT_A'));$local=db((string)getenv('SYNC_QA_PORT_B'));
$centerDb->install();$local->install();$org=newId();$branch=newId();$user=newId();$role=newId();$grantId=newId();
$o=hex($org);$br=hex($branch);$cn=hex(newId());$bn=hex(newId());$owner=newId();$ownerRole=newId();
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
$wait=$g['expires_at']-time()+1;if($wait>0)sleep($wait);
deny(fn()=>$grant->current($seed),'ordinary staged grant expires; no generic expiry bypass');
$new=new BranchLocalActivationProof(db((string)getenv('SYNC_QA_PORT_B')),$o,$rootPub,$bn,$nodePub,$node,$centerPub,$seed);
ck($new->current()===$receipt,'signed durable local acceptance survives grant expiration across fresh DB connection');
ck(!$local->one("SELECT id FROM auth_records WHERE credential_kind='SESSION'"),'no session after recorded acceptance');
$ev=$local->one("SELECT * FROM audit_events WHERE result_code='BRANCH_LOCAL_ACCEPTED_V1'");
ck(!str_contains($ev['event_details'],$credWire)&&!str_contains($ev['event_details'],base64_encode($node))&&!str_contains($ev['event_details'],base64_encode($root)),'no raw credential auth wire, alias or private keys persisted');
$centerDb->insert('audit_events',$ev,$ev['created_actor']);
deny(fn()=>(new BranchLocalActivationProof($centerDb,$o,$rootPub,$bn,$nodePub,$node,$centerPub,$seed))->current(),'copied receipt on other physical DB rejected');
$change=$local->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=UNHEX(?)");
$change->execute([packJson(['tampered'=>true]),hex($ev['id'])]);
deny(fn()=>$new->current(),'tampered receipt rejected');$change->execute([$ev['event_details'],hex($ev['id'])]);
$credentialEvent=$local->one("SELECT * FROM audit_events WHERE result_code='BRANCH_LOCAL_CREDENTIAL_STAGED_V1'");
$bad=unpackJson($credentialEvent['event_details']);$bad['credential_id']=hex(newId());
$change->execute([packJson($bad),hex($credentialEvent['id'])]);deny(fn()=>$new->current(),'changed credential evidence IDs rejected');$change->execute([$credentialEvent['event_details'],hex($credentialEvent['id'])]);
$seedEvent=$local->one("SELECT * FROM audit_events WHERE result_code='BRANCH_FRESH_SEED_IMPORTED_V1'");
$bad=unpackJson($seedEvent['event_details']);$bad['store_sha256']=str_repeat('0',64);
$change->execute([packJson($bad),hex($seedEvent['id'])]);deny(fn()=>$new->current(),'changed physical seed marker rejected');$change->execute([$seedEvent['event_details'],hex($seedEvent['id'])]);
$spec['revision']=2;$m2=sig($spec,$root);$lb['revision']=2;$lb['manifest_sha256']=hash('sha256',$m2);$lb['previous_binding_sha256']=$s['binding_sha256'];
$state->stage($m2,sig($lb,$root,$node));deny(fn()=>$new->current(),'stale accepted proof rejected after topology successor');
echo "Durable local activation receipt QA passed; no actual runtime or login activation.\n";

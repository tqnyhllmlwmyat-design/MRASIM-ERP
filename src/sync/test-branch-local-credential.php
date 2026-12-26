<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Auth.php';
require_once __DIR__.'/BranchFreshSeed.php';
if(!is_file(__DIR__.'/BranchLocalCredential.php'))throw new RuntimeException('RED: staged branch credential preparation not implemented');
require_once __DIR__.'/BranchLocalCredential.php';
function verify(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function reject(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function openDb(string $port):Database{
 if(!ctype_digit($port))throw new RuntimeException('MySQL endpoint missing');
 return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]);
}
function countTable(Database $db,string $table):int{return (int)$db->one("SELECT COUNT(*) n FROM `$table`")['n'];}
function signed(array $body,string $secret):string{$data=packJson($body);return packJson(['body'=>base64_encode($data),'sig'=>base64_encode(sodium_crypto_sign_detached($data,$secret))]);}
$source=openDb((string)getenv('SYNC_QA_PORT_A'));$local=openDb((string)getenv('SYNC_QA_PORT_B'));
verify($source->one('SELECT @@server_uuid u')['u']!==$local->one('SELECT @@server_uuid u')['u'],'separate source and fresh MySQL servers');
$source->install();$local->install();
$org=newId();$branch=newId();$sibling=newId();$node=hex(newId());$alice=newId();$bob=newId();$foreign=newId();
$role=newId();$otherRole=newId();$aliceGrant=newId();$bobGrant=newId();$foreignGrant=newId();
$root=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$rootPub=sodium_crypto_sign_publickey_from_secretkey($root);
$nodeSecret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$nodePub=sodium_crypto_sign_publickey_from_secretkey($nodeSecret);
$badRoot=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
$source->tx(null,function()use($source,$org,$branch,$sibling,$alice,$bob,$foreign,$role,$otherRole,$aliceGrant,$bobGrant,$foreignGrant){
 $source->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'LOCALQA','display_name'=>'Credential QA','public_slug'=>'credential-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 foreach([[$branch,'A'],[$sibling,'B']] as [$id,$code])$source->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
 foreach([[$alice,'Alice synthetic'],[$bob,'Bob synthetic'],[$foreign,'Other branch synthetic']] as [$id,$name])$source->insert('users',['id'=>$id,'display_name'=>$name,'email_normalized'=>hex($id).'@example.invalid','state'=>'ACTIVE'],'fixture');
 foreach([[$role,'STAFF_A'],[$otherRole,'STAFF_B']] as [$id,$code]){
  $source->insert('roles',['id'=>$id,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],'fixture');
  $source->insert('role_permissions',['org_id'=>$org,'role_id'=>$id,'permission_code'=>'bookings','state'=>'ENABLED'],'fixture');
 }
 foreach([[$aliceGrant,$branch,$alice,$role],[$bobGrant,$branch,$bob,$role],[$foreignGrant,$sibling,$foreign,$otherRole]] as [$id,$unit,$user,$r])
  $source->insert('role_grants',['id'=>$id,'org_id'=>$org,'unit_id'=>$unit,'user_id'=>$user,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
});
$seed=BranchFreshSeed::export($source,hex($org),hex($branch),$node,$nodePub,$root,time()+300);$seedHash=hash('sha256',$seed);
$pre=BranchFreshSeed::preflight($seed,$seedHash,hex($org),hex($branch),$node,$nodeSecret,$rootPub);
verify($pre['counts']['users']===2,'seed selected staff only');
reject(fn()=>BranchFreshSeed::import($local,$seed,str_repeat('a',64),hex($org),hex($branch),$node,$nodeSecret,$rootPub),'wrong seed import digest rejected');
verify(countTable($local,'audit_events')===0&&countTable($local,'org_units')===0,'failed seed import has no provenance or topology');
BranchFreshSeed::import($local,$seed,$seedHash,hex($org),hex($branch),$node,$nodeSecret,$rootPub);
verify(countTable($local,'users')===2&&countTable($local,'auth_records')===0,'fresh seed has no imported credentials');
$marker=$local->one("SELECT event_details FROM audit_events WHERE result_code='BRANCH_FRESH_SEED_IMPORTED_V1'");
verify(is_array($marker)&&unpackJson($marker['event_details'])['seed_sha256']===$seedHash&&!str_contains($marker['event_details'],$seed),'successful seed import records exact digest without wire');
$helper=new BranchLocalCredential($local,hex($org),hex($branch),$node,$seedHash,$rootPub,$nodePub);
reject(fn()=>(new BranchLocalCredential($local,hex($org),hex($branch),$node,str_repeat('a',64),$rootPub,$nodePub))->prepare(hex($alice),[hex($role)],[hex($aliceGrant)],'alice-qa'),'independently mismatched seed digest rejected');
reject(fn()=>(new BranchLocalCredential($local,hex($org),hex($branch),$node,$seedHash,sodium_crypto_sign_publickey_from_secretkey($badRoot),$nodePub))->prepare(hex($alice),[hex($role)],[hex($aliceGrant)],'alice-qa'),'wrong independently pinned root rejected');
reject(fn()=>(new BranchLocalCredential($local,hex($org),hex($branch),hex(newId()),$seedHash,$rootPub,$nodePub))->prepare(hex($alice),[hex($role)],[hex($aliceGrant)],'alice-qa'),'wrong local node rejected');
reject(fn()=>$helper->prepare(hex($foreign),[hex($otherRole)],[hex($foreignGrant)],'foreign-qa'),'foreign user cannot be prepared');
reject(fn()=>$helper->prepare(hex($alice),[hex($role)],[hex($bobGrant)],'alice-qa'),'another staff grant cannot be prepared');
reject(fn()=>$helper->prepare(hex($alice),[hex($otherRole)],[hex($aliceGrant)],'alice-qa'),'unselected role cannot be prepared');
reject(fn()=>$helper->prepare(hex($alice),[hex($role)],[hex($aliceGrant)],'alice@example.invalid'),'external email rejected; local alias only');
$challenge=$helper->prepare(hex($alice),[hex($role)],[hex($aliceGrant)],'alice-qa');
$pass='Local-only-QA-password-2026!';
$wire=signed($challenge,$root);
$beforePreview=countTable($local,'audit_events');
$preview=$helper->inspectAuthorization($wire);
verify($preview['state']==='AUTHORIZATION_READY'&&$preview['login_enabled']===false&&$preview['username']==='alice-qa'&&$preview['authorization_sha256']===hash('sha256',$wire)&&!isset($preview['challenge']),'read-only preview validates public authorization including exact alias');
verify(countTable($local,'audit_events')===$beforePreview&&countTable($local,'auth_records')===0&&$local->get('users',$alice)['email_normalized']===null,'preview does not mutate or consume authorization');
reject(fn()=>$helper->inspectAuthorization(signed($challenge,$badRoot)),'preview rejects wrong root signature');
$bad=$challenge;$bad['seed_sha256']=str_repeat('a',64);reject(fn()=>$helper->stage(signed($bad,$root),$pass),'root-signed wrong seed context rejected');
$bad=$challenge;$bad['challenge']=str_repeat('b',64);reject(fn()=>$helper->stage(signed($bad,$root),$pass),'root-signed unknown challenge rejected');
$bad=$challenge;$bad['node']=hex(newId());reject(fn()=>$helper->stage(signed($bad,$root),$pass),'valid signature with wrong node rejected');
$bad=$challenge;$bad['user']=hex($bob);reject(fn()=>$helper->stage(signed($bad,$root),$pass),'valid signature with altered subject rejected');
$bad=$challenge;$bad['grant_ids']=[hex($bobGrant)];reject(fn()=>$helper->stage(signed($bad,$root),$pass),'valid signature with altered grants rejected');
$bad=$challenge;$bad['role_ids']=[hex($otherRole)];reject(fn()=>$helper->stage(signed($bad,$root),$pass),'valid signature with altered role rejected');
$bad=$challenge;$bad['username']='wrong-alias';reject(fn()=>$helper->stage(signed($bad,$root),$pass),'valid signature with altered local alias rejected');
$bad=$challenge;$bad['expires_at']=time()-1;reject(fn()=>$helper->stage(signed($bad,$root),$pass),'expired signed authorization rejected');
reject(fn()=>$helper->stage(signed($challenge,$badRoot),$pass),'wrong signing key rejected');
$tampered=$wire;$tampered[40]=$tampered[40]==='A'?'B':'A';reject(fn()=>$helper->stage($tampered,$pass),'tampered authorization rejected');
reject(fn()=>$helper->stage($wire,'short'),'invalid local password rejected');
verify(countTable($local,'auth_records')===0&&$local->get('users',$alice)['email_normalized']===null,'all rejected attempts leave users and credentials unchanged');
reject(fn()=>$local->tx($org,function()use($helper,$wire,$pass){$helper->stage($wire,$pass);throw new Fault(409,'Synthetic transaction rollback');}),'outer transaction abort rolls back successful internal stage');
verify(countTable($local,'auth_records')===0&&$local->get('users',$alice)['email_normalized']===null&&!$local->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_CREDENTIAL_STAGED_V1'"),'rollback removes prepared hash, alias and challenge consumption');
$stage=$helper->stage($wire,$pass);
verify($stage['state']==='CREDENTIAL_STAGED'&&$stage['login_enabled']===false,'credential staged without activation');
$row=$local->get('users',$alice);$record=authCredential($local,$alice,'PASSWORD');
verify($row['state']==='SUSPENDED'&&$row['email_normalized']==='alice-qa@local.mrasim.invalid'&&is_array($record)&&password_verify($pass,$record['secret_digest']),'local alias and original auth password hash staged');
verify((int)$row['auth_epoch']===1&&$local->get('roles',$role)['state']==='DISABLED'&&$local->get('role_grants',$aliceGrant)['state']==='PENDING'&&$local->get('org_units',$branch)['state']==='RESTRICTED'&&$local->get('org_units',$org)['state']==='RESTRICTED','all original authority gates remain restricted');
verify(countTable($local,'users')===2&&countTable($local,'auth_records')===1&&$local->get('users',$bob)['email_normalized']===null,'no global or other user created');
$ctx=new Context($local);
reject(fn()=>authLogin($ctx,['email'=>'alice-qa','password'=>$pass]),'actual authLogin refuses suspended user despite valid password');
verify(!$local->one("SELECT id FROM auth_records WHERE credential_kind='SESSION' LIMIT 1"),'no session minted before activation');
reject(fn()=>$helper->stage($wire,'Another-local-password-2026!'),'one-use signed challenge refuses replay');
reject(fn()=>$helper->inspectAuthorization($wire),'preview refuses consumed challenge');
reject(fn()=>$helper->prepare(hex($alice),[hex($role)],[hex($aliceGrant)],'another-alias'),'existing staged credential cannot be overwritten');
verify($record['secret_digest']===authCredential($local,$alice,'PASSWORD')['secret_digest'],'existing password hash unchanged');
$exp=$helper->prepare(hex($bob),[hex($role)],[hex($bobGrant)],'bob-expire',1);sleep(2);
reject(fn()=>$helper->stage(signed($exp,$root),'Bob-valid-password-2026!'),'actual expired local challenge rejected');
$dup=$helper->prepare(hex($bob),[hex($role)],[hex($bobGrant)],'bob-qa');
$local->tx($org,fn()=>$local->insert('auth_records',['user_id'=>$bob,'credential_kind'=>'PASSWORD','issuer_key'=>'LOCAL','secret_digest'=>'existing-hash-sentinel','state'=>'REVOKED'],'fixture'));
reject(fn()=>$helper->stage(signed($dup,$root),'Bob-valid-password-2026!'),'revoked preexisting credential also blocks staging');
verify($local->get('users',$bob)['email_normalized']===null&&countTable($local,'auth_records')===2,'no partial user mutation on existing credential conflict');
$events=$local->all("SELECT event_details,before_state,after_state,request_id FROM audit_events");
$eventsJson=packJson($events);
verify(!str_contains($eventsJson,$pass)&&!str_contains($eventsJson,$record['secret_digest'])&&!str_contains($eventsJson,'alice-qa@local.mrasim.invalid')&&!str_contains($eventsJson,$wire)&&!str_contains($eventsJson,$challenge['challenge']),'audit never includes plaintext password, hash, alias, signed wire or raw challenge');
verify($source->get('users',$alice)['email_normalized']===hex($alice).'@example.invalid'&&countTable($source,'auth_records')===0,'central source unchanged');
echo "STAGED LOCAL CREDENTIAL CONTRACT PASSED; no login, authority or activation.\n";

<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Auth.php';
require_once __DIR__.'/../app/BranchSeedExport.php';
if(!is_file(__DIR__.'/BranchCentralTopology.php')||!method_exists(BranchSeedExport::class,'prepareCentralTopology'))throw new RuntimeException('RED: central topology candidate service not implemented');
require_once __DIR__.'/BranchCentralTopology.php';
require_once __DIR__.'/BranchCentralFence.php';
require_once __DIR__.'/BranchIntentSchema.php';
function ok(bool $v,string $name):void{if(!$v)throw new RuntimeException($name);$GLOBALS['passed'][]=$name;}
function reject(callable $f,string $name):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){$GLOBALS['passed'][]=$name;return;}throw new RuntimeException('Expected rejection: '.$name);}
function configFor(string $port,array $extra):array{return ['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]+$extra;}
$dir=getenv('QA_TOPOLOGY_DIR');$config=configFor((string)getenv('SYNC_QA_PORT_A'),['storage'=>$dir.'/storage']);
$other=configFor((string)getenv('SYNC_QA_PORT_B'),['storage'=>$dir.'/storage']);
$db=new Database($config);$otherDb=new Database($other);$db->install();$otherDb->install();
$schema=getenv('QA_TOPOLOGY_SCHEMA')?:'LEGACY';if(!in_array($schema,['LEGACY','CURRENT'],true))throw new RuntimeException('Exact test schema mode required.');
if($schema==='CURRENT')BranchIntentSchema::ensure($db);
ok(BranchIntentSchema::status($db)===$schema,'exact fixture schema '.$schema);
ok($db->one('SELECT @@server_uuid AS u')['u']!==$otherDb->one('SELECT @@server_uuid AS u')['u'],'independent physical MySQL identity');
startAppSession($config);
$org=newId();$branch=newId();$second=newId();$owner=newId();$staff=newId();$ownerRole=newId();$staffRole=newId();
$db->tx(null,function()use($db,$org,$branch,$second,$owner,$staff,$ownerRole,$staffRole){
 $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'CENTRALQA','display_name'=>'Fresh topology test','public_slug'=>'fresh-topology-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>20],'fixture');
 foreach([[$branch,'A'],[$second,'B']] as [$id,$code])$db->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
 foreach([[$owner,'Central owner'],[$staff,'Branch staff']] as [$id,$name]){$db->insert('users',['id'=>$id,'display_name'=>$name,'state'=>'ACTIVE'],'fixture');authSetPassword($db,$id,'Qa-Password-2026','fixture');}
 foreach([[$ownerRole,'OWNER','ORG','WITH_SUBTREE','*',$owner,$org,'SUBTREE'],[$staffRole,'BRANCH_STAFF','BRANCH','UNIT_ONLY','bookings',$staff,$branch,'UNIT']] as [$r,$code,$kind,$scope,$permission,$usr,$unit,$mode]){
  $db->insert('roles',['id'=>$r,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>$scope,'unit_kind_allowed'=>$kind,'state'=>'ACTIVE'],'fixture');
  $db->insert('role_permissions',['org_id'=>$org,'role_id'=>$r,'permission_code'=>$permission,'state'=>'ENABLED'],'fixture');
  $db->insert('role_grants',['org_id'=>$org,'unit_id'=>$unit,'user_id'=>$usr,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>$mode,'valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
 }
});
$ownerSession=authCreateSession($db,$db->get('users',$owner),false);$staffSession=authCreateSession($db,$db->get('users',$staff),false);
authActivateSession($ownerSession);$ownerCsrf=$_SESSION['csrf'];$ctx=new Context($db);
function registerNode(Database $db,Context $ctx,string $org,string $branch):array{
 $node=hex(newId());$secret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$pub=base64_encode(sodium_crypto_sign_publickey_from_secretkey($secret));
 $challenge=BranchNodeRegistration::challenge($org,$branch,$node,$pub);$proof=base64_encode(sodium_crypto_sign_detached($challenge,$secret));
 $db->tx(hex2bin($org),function()use($db,$ctx,$org,$branch,$node,$pub,$proof){
   BranchNodeRegistration::stage($ctx,['branch'=>$branch,'node'=>$node,'public_key'=>$pub,'proof'=>$proof]);
   audit($db,'COMMAND_RESULT',hex2bin($org),hex2bin($branch),$ctx->actor,['action'=>'settings.branchNode','result'=>['state'=>'STAGED']],['result_code'=>'SUCCESS']);
 });
 return ['node'=>$node,'secret'=>$secret,'public'=>$pub];
}
$n1=registerNode($db,$ctx,hex($org),hex($branch));
$input=['org'=>hex($org),'endpoint'=>'https://center.example.test:43790/branch-sync.php','confirm_pending_only'=>true];
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'missing registered node for active branch refused');
$n2=registerNode($db,$ctx,hex($org),hex($second));
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,[...$input,'confirm_pending_only'=>false],$ownerCsrf),'explicit staged-only confirmation required');
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,[...$input,'org'=>hex(newId())],$ownerCsrf),'wrong org denied');
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,'invalid'),'wrong CSRF denied');
authActivateSession($staffSession);reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$_SESSION['csrf']),'branch staff denied');
authClearSession();$_SESSION['csrf']=bin2hex(random_bytes(32));reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$_SESSION['csrf']),'guest denied');
authActivateSession($ownerSession);$ownerCsrf=$_SESSION['csrf'];
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,[...$input,'endpoint'=>'https://other.example.test:43790/branch-sync.php'],$ownerCsrf),'wrong TLS SAN refused');
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,[...$input,'endpoint'=>'https://center.example.test:9999/branch-sync.php'],$ownerCsrf),'unconfigured TLS port refused');
$ca=file_get_contents($dir.'/server-ca.crt');file_put_contents($dir.'/server-ca.crt',file_get_contents($dir.'/wrong.crt'));
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'untrusted CA chain refused');
file_put_contents($dir.'/server-ca.crt',$ca);
$key=file_get_contents($dir.'/server.key');file_put_contents($dir.'/server.key',file_get_contents($dir.'/wrong.key'));
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'TLS private key possession mismatch refused');
file_put_contents($dir.'/server.key',$key);
$lock=fopen($config['storage'].'/.maintenance.lock','c+b');flock($lock,LOCK_SH);
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'shared runtime lock prevents candidate creation');flock($lock,LOCK_UN);fclose($lock);
ok(!file_exists($dir.'/storage/central-topology.pending.json')&&!BranchRuntimeIdentity::exists($config),'failed requests produce no candidate or final runtime');
$business=newId();
$db->execute("INSERT INTO catalog_items (id,org_id,unit_id,item_kind,item_code,name,state,created_actor,updated_actor) VALUES (?,?,?,?,?,?,?,?,?)",[bytes($business),bytes($org),bytes($branch),'HALL','NONFRESH','Existing business','ACTIVE','fixture','fixture']);
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'nonfresh source refuses topology candidate');
$db->execute('DELETE FROM catalog_items WHERE id=?',[bytes($business)]); // disposable test fixture only
if($schema==='CURRENT'){
 $db->pdo->exec('CREATE TABLE qa_unknown_topology(id INT PRIMARY KEY) ENGINE=InnoDB');
 reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'unknown physical table refused before topology');
 $db->pdo->exec('DROP TABLE qa_unknown_topology'); // disposable fixture only
 $db->pdo->exec('DROP TABLE mrasim_booking_peer_heartbeat_v1');
 ok(BranchIntentSchema::status($db)==='PARTIAL','known interrupted technical schema identified');
 reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'partial technical schema refused before topology');
 BranchIntentSchema::ensure($db);
 $db->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 MODIFY wire MEDIUMTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL');
 reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'same-type malformed technical schema refused before topology');
 $db->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 MODIFY wire MEDIUMTEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL');
 $q=hex(newId());$scope=str_repeat('a',64);$o=hex($org);$u=hex($branch);$n=$n1['node'];
 $fixtures=[
  'mrasim_booking_intents_v1'=>["INSERT INTO mrasim_booking_intents_v1(org_id,intent_id,unit_id,node_id,scope_sha256,wire_sha256,wire,mode,mode_version,state,issued_at,submit_expires_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",[$o,$q,$u,$n,$scope,$scope,'fixture','PENDING_REQUEST',1,'PENDING',1,2,1]],
  'mrasim_booking_intent_receipts_v1'=>["INSERT INTO mrasim_booking_intent_receipts_v1(org_id,intent_id,unit_id,scope_sha256,receipt_sha256,wire,state,issued_at,local_flag) VALUES(?,?,?,?,?,?,?,?,?)",[$o,$q,$u,$scope,$scope,'fixture','REJECTED',1,0]],
  'mrasim_booking_peer_heartbeat_v1'=>["INSERT INTO mrasim_booking_peer_heartbeat_v1(org_id,unit_id,node_id,scope_sha256,request_sha256,pull_wire,reply_wire,issued_at,seen_at) VALUES(?,?,?,?,?,?,?,?,?)",[$o,$u,$n,$scope,$scope,'fixture','fixture',1,1]],
 ];
 foreach($fixtures as $table=>[$sql,$params]){
  $db->pdo->prepare($sql)->execute($params);$count=(int)$db->one("SELECT COUNT(*) n FROM `$table`")['n'];
  reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'nonempty '.$table.' refused before topology');
  ok($count===1&&(int)$db->one("SELECT COUNT(*) n FROM `$table`")['n']===1,'nonempty '.$table.' preserved');
  $db->pdo->exec("DELETE FROM `$table`"); // disposable fixture only
 }
 ok(!file_exists($dir.'/storage/central-topology.pending.json')&&!BranchRuntimeIdentity::exists($config),'invalid technical schemas/history never published candidate');
}
$r=BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf);
ok($r['state']==='PREPARED_NOT_ACTIVATED'&&$r['write_authority']===false&&$r['replication_enabled']===false,'candidate on exact '.$schema.' schema does not grant authority');
ok(!BranchRuntimeIdentity::exists($config)&&!BranchCentralFence::markerPresent($db)&&!BranchRuntimeBarrier::durableMarker($db),'no final runtime, fence or activation marker');
migrationAssertActive($db);ok(true,'legacy owner preparation remains available');
$root=base64_decode($r['root_public_key']);$m=BranchAuthorityManifest::verify($r['manifest_wire'],$root,hex($org));
ok($m->writer(hex($org))===$r['central_node']&&$m->writer(hex($branch))===$n1['node']&&$m->writer(hex($second))===$n2['node'],'exact all active branches manifest');
ok(count($r['peers'])===2&&hash('sha256',base64_decode($r['central_public_key']))===$r['central_key_sha256']&&$r['central_public_key']!==$r['root_public_key'],'distinct central transport key and root signer');
foreach([[$branch,$n1],[$second,$n2]] as [$unit,$n]){
 $entry=array_values(array_filter($r['peers'],fn($p)=>$p['node']===$n['node']))[0];
 $profile=BranchPeerProfile::verify($entry['wire'],$r['manifest_wire'],$root,hex($org),$n['node'],base64_decode($n['public']));
 $profile->verifyCa(base64_decode($entry['ca']));$profile->attachmentSpkiPin(base64_decode($entry['leaf']));
 ok($profile->partition()===hex($unit)&&$profile->peerKey()===base64_decode($r['central_public_key'])&&$profile->endpoint()===$input['endpoint'],'bound per-branch actual certificate peer profile');
}
ok(!isset($r['binding_wire'])&&!isset($r['proof_wire'])&&!isset($r['node_secret'])&&!str_contains(packJson($r),base64_encode($n1['secret'])),'public result excludes private declaration, binding and secrets');
$again=BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf);
ok($again===$r,'same candidate replay stable without key rotation');
$extra=registerNode($db,$ctx,hex($org),hex($branch));
reject(fn()=>BranchCentralTopology::loadForActivation($db,hex($org),$root),'ambiguous duplicate registered node prevents candidate use');
$db->execute("DELETE FROM audit_events WHERE result_code='BRANCH_NODE_STAGED' AND entity_id=?",[bytes(hex2bin($extra['node']))]); // disposable test fixture only
if($schema==='CURRENT'){
 $p=$fixtures['mrasim_booking_peer_heartbeat_v1'];$db->pdo->prepare($p[0])->execute($p[1]);
 $candidateBytes=file_get_contents($dir.'/storage/central-topology.pending.json');
 reject(fn()=>BranchCentralTopology::loadForActivation($db,hex($org),$root),'preactivation recheck rejects newly nonempty technical journal');
 ok(file_get_contents($dir.'/storage/central-topology.pending.json')===$candidateBytes&&(int)$db->one('SELECT COUNT(*) n FROM mrasim_booking_peer_heartbeat_v1')['n']===1,'pinned candidate and new journal preserved');
 $db->pdo->exec('DELETE FROM mrasim_booking_peer_heartbeat_v1'); // disposable fixture only
}
$pending=BranchCentralTopology::loadForActivation($db,hex($org),$root);
$id=BranchRuntimeIdentity::validate($pending['runtime']);
ok($pending['candidate_sha256']===$r['candidate_sha256'],'private loader returns exact pinned candidate digest');
ok($id->node()===$r['central_node']&&$id->partition()===hex($org)&&count($id->peers())===2,'private candidate matches runtime identity contract');
ok(!str_contains(file_get_contents($dir.'/storage/central-topology.pending.json'),base64_encode($id->nodeSecret()))&&!str_contains(packJson($r),base64_encode($id->nodeSecret())),'central private node key encrypted, never public');
reject(fn()=>BranchCentralTopology::loadForActivation($otherDb,hex($org),$root),'candidate cannot bind another physical MySQL database');
$path=$dir.'/storage/central-topology.pending.json';rename($path,$path.'.saved');
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'missing pinned candidate cannot recreate central key');
ok(!file_exists($path),'missing candidate remained absent');rename($path.'.saved',$path);
$original=file_get_contents($path);file_put_contents($path,'corrupt');
reject(fn()=>BranchSeedExport::prepareCentralTopology($config,$input,$ownerCsrf),'corrupt candidate cannot overwrite');ok(file_get_contents($path)==='corrupt','corrupt candidate preserved');file_put_contents($path,$original);
$state=new BranchAuthorityState($db,hex($org),$root,$id->node(),$id->nodePublic());
ok($state->current()===null,'durable authority state not staged by preparation');
$staged=$state->stage($id->manifestWire(),$pending['binding_wire']);
ok($staged['state']==='STAGED'&&$staged['server_uuid']===$db->one('SELECT @@server_uuid AS u')['u']&&$staged['binding_sha256']===hash('sha256',$pending['binding_wire']),'candidate binding accepted only by explicit QA authority staging');
$proof=unpackJson($pending['proof_wire']);$body=base64_decode($proof['body']);$f=unpackJson($body);
ok($f['purpose']==='MRASIM_CENTER_FENCE_DECLARATION'&&$f['declaration']==='CENTRAL_PARTITION_ONLY'&&$f['center_binding_sha256']===$staged['binding_sha256']&&sodium_crypto_sign_verify_detached(base64_decode($proof['issuer_sig']),$body,$root)&&sodium_crypto_sign_verify_detached(base64_decode($proof['node_sig']),$body,$id->nodePublic()),'private candidate exact dual-signed fence declaration accepted');
ok(!BranchRuntimeIdentity::exists($config)&&!BranchCentralFence::markerPresent($db),'no fence binding or final runtime file even in QA');
foreach($GLOBALS['passed'] as $name)echo "PASS $name\n";

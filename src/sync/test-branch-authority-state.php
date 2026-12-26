<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchAuthorityManifest.php';
if(!is_file(__DIR__.'/BranchAuthorityState.php'))throw new RuntimeException('RED: durable staged authority state not implemented');
require_once __DIR__.'/BranchAuthorityState.php';

function check(bool $ok,string $name):void{if(!$ok)throw new RuntimeException($name);echo "PASS $name\n";}
function reject(callable $f,string $name):void{
 try{$f();}catch(InvalidArgumentException|Fault $e){echo "PASS $name\n";return;}
 throw new RuntimeException("Expected fail-closed: $name");
}
function openDb(string $port):Database{
 if(!ctype_digit($port))throw new RuntimeException('MySQL test endpoint missing');
 return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);
}
function signedManifest(array $body,string $issuerSecret):string{
 $raw=packJson($body);
 return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$issuerSecret))]);
}
function binding(array $body,string $issuerSecret,string $nodeSecret):string{
 $raw=packJson($body);
 return packJson(['body'=>base64_encode($raw),'issuer_sig'=>base64_encode(sodium_crypto_sign_detached($raw,$issuerSecret)),'node_sig'=>base64_encode(sodium_crypto_sign_detached($raw,$nodeSecret))]);
}
function localIdentity(Database $db):array{
 return $db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name');
}
function countEvents(Database $db):int{
 return (int)$db->one("SELECT COUNT(*) AS n FROM audit_events WHERE result_code='BRANCH_AUTHORITY_STAGED_V1'")['n'];
}
function bindBody(array $manifest,string $wire,string $node,string $partition,int $epoch,string $nodeKey,array $server,?string $previous=null):array{
 return ['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$manifest['org'],'revision'=>$manifest['revision'],
   'node'=>$node,'partition'=>$partition,'epoch'=>$epoch,'node_public_key'=>base64_encode($nodeKey),
   'server_uuid'=>$server['server_uuid'],'database_name'=>$server['database_name'],
   'manifest_sha256'=>hash('sha256',$wire),'previous_binding_sha256'=>$previous,
   'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
}
function stageState(Database $db,string $org,string $issuerKey,string $node,string $nodeKey):BranchAuthorityState{
 return new BranchAuthorityState($db,$org,$issuerKey,$node,$nodeKey);
}
$aDb=openDb((string)getenv('SYNC_QA_PORT_A'));
$bDb=openDb((string)getenv('SYNC_QA_PORT_B'));
$serverA=localIdentity($aDb);$serverB=localIdentity($bDb);
check($serverA['server_uuid']!==$serverB['server_uuid'],'actual distinct MySQL server UUIDs');
$org=newId();$a=newId();$b=newId();$otherOrg=newId();
foreach([$aDb,$bDb] as $db){
 $db->install();
 $db->tx(null,function()use($db,$org,$a,$b,$otherOrg){
   foreach([[$org,'ORG'],[$otherOrg,'OTHER']] as [$id,$code])
      $db->insert('org_units',['id'=>$id,'org_id'=>$id,'unit_kind'=>'ORG','unit_code'=>$code,'display_name'=>'Fixture '.$code,'public_slug'=>strtolower($code),'state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
   foreach([[$a,'A'],[$b,'B']] as [$id,$code])
      $db->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>'Branch '.$code,'state'=>'ACTIVE'],'fixture');
 });
}
$org=hex($org);$a=hex($a);$b=hex($b);$otherOrg=hex($otherOrg);
$central=str_repeat('c',32);$na=str_repeat('a',32);$nb=str_repeat('b',32);$alien=str_repeat('d',32);
$issuer=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
$issuerKey=sodium_crypto_sign_publickey_from_secretkey($issuer);
$nodeASecret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$nodeBSecret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
$nodeAKey=sodium_crypto_sign_publickey_from_secretkey($nodeASecret);$nodeBKey=sodium_crypto_sign_publickey_from_secretkey($nodeBSecret);
$otherIssuer=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
$spec=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$org,'revision'=>1,'central_node'=>$central,'branches'=>[
 ['branch'=>$a,'node'=>$na,'epoch'=>3],['branch'=>$b,'node'=>$nb,'epoch'=>5]]];
$wire=signedManifest($spec,$issuer);
$body=bindBody($spec,$wire,$na,$a,3,$nodeAKey,$serverA);
$signed=binding($body,$issuer,$nodeASecret);
$state=stageState($aDb,$org,$issuerKey,$na,$nodeAKey);
check($state->current()===null,'empty staged state before provisioning');
reject(fn()=>stageState(new Database(['db_dsn'=>'sqlite::memory:']),$org,$issuerKey,$na,$nodeAKey),'SQLite cannot claim physical MySQL node identity');
reject(fn()=>stageState($aDb,$org,'bad-public-key',$na,$nodeAKey),'malformed organization trust root rejected');

reject(fn()=>stageState($aDb,$otherOrg,$issuerKey,$na,$nodeAKey)->stage($wire,$signed),'wrong expected organization rejected');
reject(fn()=>stageState($aDb,$org,sodium_crypto_sign_publickey_from_secretkey($otherIssuer),$na,$nodeAKey)->stage($wire,$signed),'wrong pinned organization signer rejected');
reject(fn()=>$state->stage($wire,binding($body,$otherIssuer,$nodeASecret)),'binding issuer signature rejected independently');
reject(fn()=>$state->stage($wire,binding($body,$issuer,$nodeBSecret)),'node proof-of-possession signature rejected independently');
reject(fn()=>stageState($aDb,$org,$issuerKey,$na,$nodeBKey)->stage($wire,$signed),'wrong configured node key rejected');
reject(fn()=>stageState($aDb,$org,$issuerKey,$nb,$nodeAKey)->stage($wire,$signed),'wrong configured node identity rejected');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['node_public_key'=>base64_encode($nodeBKey)]),$issuer,$nodeBSecret)),'issuer-signed foreign node key rejected');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['partition'=>$b]),$issuer,$nodeASecret)),'foreign manifest partition rejected');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['epoch'=>4]),$issuer,$nodeASecret)),'foreign manifest epoch rejected');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['manifest_sha256'=>str_repeat('0',64)]),$issuer,$nodeASecret)),'binding to different manifest digest rejected');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['server_uuid'=>$serverB['server_uuid']]),$issuer,$nodeASecret)),'foreign MySQL UUID rejected');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['database_name'=>'different_schema']),$issuer,$nodeASecret)),'foreign MySQL database name rejected');
reject(fn()=>stageState($bDb,$org,$issuerKey,$na,$nodeAKey)->stage($wire,$signed),'actual second server cannot reuse first server staged binding');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['state'=>'ACTIVE','write_authority'=>true]),$issuer,$nodeASecret)),'signed ACTIVE and write grant rejected');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['replication_enabled'=>true]),$issuer,$nodeASecret)),'signed replication activation rejected');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['write_authority'=>'false']),$issuer,$nodeASecret)),'non-boolean flags rejected');
reject(fn()=>$state->stage($wire,binding(array_replace($body,['previous_binding_sha256'=>str_repeat('a',64)]),$issuer,$nodeASecret)),'initial predecessor must be null');
reject(fn()=>$state->stage($wire,$signed." "),'noncanonical binding rejected');
$missingFirst=$spec;$missingFirst['revision']=2;$missingWire=signedManifest($missingFirst,$issuer);
reject(fn()=>$state->stage($missingWire,binding(bindBody($missingFirst,$missingWire,$na,$a,3,$nodeAKey,$serverA),$issuer,$nodeASecret)),'unproved bootstrap revision gap rejected');
check(countEvents($aDb)===0&&countEvents($bDb)===0,'failed staging attempts leave no immutable event');

try{$aDb->tx(requireId($org),function()use($state,$wire,$signed){
 $state->stage($wire,$signed);throw new RuntimeException('expected synthetic outer transaction rollback');
});throw new RuntimeException('outer rollback did not execute');}
catch(RuntimeException $e){if($e->getMessage()!=='expected synthetic outer transaction rollback')throw $e;}
check($state->current()===null&&countEvents($aDb)===0,'staged insert participates in outer organization transaction rollback');

$r1=$state->stage($wire,$signed);
check($r1['state']==='STAGED'&&$r1['write_authority']===false&&$r1['replication_enabled']===false,'persisted state explicitly never active');
check($r1['revision']===1&&$r1['partition']===$a&&$r1['node']===$na&&$r1['epoch']===3,'verified local partition and epoch persisted');
check($r1['manifest_sha256']===hash('sha256',$wire)&&$r1['binding_sha256']===hash('sha256',$signed)&&$r1['server_uuid']===$serverA['server_uuid']&&$r1['database_name']===$serverA['database_name'],'immutable evidence binds manifest and local database identity');
check($state->stage($wire,$signed)===$r1&&countEvents($aDb)===1,'exact duplicate stable and not appended');
$reconnected=stageState(openDb((string)getenv('SYNC_QA_PORT_A')),$org,$issuerKey,$na,$nodeAKey);
check($reconnected->current()===$r1,'fresh database connection revalidates durable signed state');
check(!method_exists($state,'activate')&&!method_exists($state,'grantWriteAuthority'),'no activation API provided');
$event=$aDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_AUTHORITY_STAGED_V1'");
check(!str_contains($event['event_details'],base64_encode($issuer))&&!str_contains($event['event_details'],base64_encode($nodeASecret)),'private signing keys not persisted');
$changedSpec=$spec;$changedSpec['branches'][1]['epoch']=6;$changedWire=signedManifest($changedSpec,$issuer);
reject(fn()=>$state->stage($changedWire,binding(bindBody($changedSpec,$changedWire,$na,$a,3,$nodeAKey,$serverA),$issuer,$nodeASecret)),'changed replay at same revision rejected');

$spec2=$spec;$spec2['revision']=2;$wire2=signedManifest($spec2,$issuer);
$body2=bindBody($spec2,$wire2,$na,$a,3,$nodeAKey,$serverA,$r1['binding_sha256']);
$signed2=binding($body2,$issuer,$nodeASecret);
reject(fn()=>$state->stage($wire2,binding(array_replace($body2,['previous_binding_sha256'=>str_repeat('b',64)]),$issuer,$nodeASecret)),'wrong durable predecessor rejected');
$unsafeSpec=$spec2;$unsafeSpec['branches'][1]['node']=$alien;$unsafeWire=signedManifest($unsafeSpec,$issuer);
reject(fn()=>$state->stage($unsafeWire,binding(bindBody($unsafeSpec,$unsafeWire,$na,$a,3,$nodeAKey,$serverA,$r1['binding_sha256']),$issuer,$nodeASecret)),'topology transfer denied absent verified fencing');
$r2=$state->stage($wire2,$signed2);
check($r2['revision']===2&&$r2['previous_binding_sha256']===$r1['binding_sha256']&&countEvents($aDb)===2,'strict monotonic same-topology successor committed');
reject(fn()=>$state->stage($wire,$signed),'stale exact replay rejected after successor');
check($reconnected->current()===$r2&&$state->stage($wire2,$signed2)===$r2&&countEvents($aDb)===2,'latest exact replay stable after reconnect');

$bodyB=bindBody($spec,$wire,$nb,$b,5,$nodeBKey,$serverB);
$signedB=binding($bodyB,$issuer,$nodeBSecret);
$stateB=stageState($bDb,$org,$issuerKey,$nb,$nodeBKey);
$rB=$stateB->stage($wire,$signedB);
check($rB['node']===$nb&&$rB['partition']===$b&&$rB['server_uuid']===$serverB['server_uuid']&&countEvents($bDb)===1,'independent second node has separate staged identity');
reject(fn()=>stageState($aDb,$org,$issuerKey,$nb,$nodeBKey)->stage($wire,binding(bindBody($spec,$wire,$nb,$b,5,$nodeBKey,$serverA),$issuer,$nodeBSecret)),'one database cannot silently switch local node identity');
// Deliberate test-fixture simulation of copied SQL audit snapshot, not a product acceptance action.
$copied=$aDb->one("SELECT * FROM audit_events WHERE result_code='BRANCH_AUTHORITY_STAGED_V1' AND reason_code='0000000002'");
$bDb->insert('audit_events',$copied,$copied['created_actor']);
reject(fn()=>$stateB->current(),'copied staged event from other server/physical node rejected');
reject(fn()=>stageState($bDb,$org,$issuerKey,$na,$nodeAKey)->current(),'copied SQL state cannot serve as new physical authority');
check(countEvents($aDb)===2,'other server cannot alter original audit chain');
echo "Staged authority state engineering contract passed (two actual MySQL servers; no write authority or replication activation).\n";

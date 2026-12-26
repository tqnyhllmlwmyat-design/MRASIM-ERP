<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityState.php';
require_once __DIR__.'/BranchActivationGrant.php';
if(!is_file(__DIR__.'/BranchCentralFence.php'))throw new RuntimeException('RED: durable center-only fence activation missing');
require_once __DIR__.'/BranchCentralFence.php';
function ck(bool $ok,string $name):void{if(!$ok)throw new RuntimeException($name);echo "PASS $name\n";}
function deny(callable $fn,string $name):void{try{$fn();}catch(InvalidArgumentException|Fault $e){echo "PASS $name\n";return;}throw new RuntimeException('Expected refusal: '.$name);}
function db(string $port):Database{if(!ctype_digit($port))throw new RuntimeException('Missing QA port');return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);}
function kp():array{$k=sodium_crypto_sign_keypair();return [sodium_crypto_sign_publickey($k),sodium_crypto_sign_secretkey($k)];}
function wire(array $body,string $root,?string $node=null):string{
 $raw=packJson($body);$frame=['body'=>base64_encode($raw)];
 if($node===null)$frame['sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));
 else{$frame['issuer_sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));$frame['node_sig']=base64_encode(sodium_crypto_sign_detached($raw,$node));}
 return packJson($frame);
}
function bindBody(array $spec,string $manifest,string $node,string $partition,int $epoch,string $pub,Database $db):array{
 return ['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$spec['org'],'revision'=>$spec['revision'],'node'=>$node,'partition'=>$partition,'epoch'=>$epoch,'node_public_key'=>base64_encode($pub)]
 +$db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name')
 +['manifest_sha256'=>hash('sha256',$manifest),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
}
function item(string $org,string $unit,string $code):array{return ['org_id'=>$org,'unit_id'=>$unit,'item_kind'=>'HALL','item_code'=>$code,'name'=>$code,'state'=>'ACTIVE'];}
$a=db((string)getenv('SYNC_QA_PORT_A'));$b=db((string)getenv('SYNC_QA_PORT_B'));$org=newId();$branch=newId();$otherBranch=newId();$uid=newId();
foreach([$a,$b] as $d){$d->install();$d->tx(null,function()use($d,$org,$branch,$otherBranch,$uid){
 $d->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG','display_name'=>'Fixture','public_slug'=>'fixture','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 foreach([[$branch,'A'],[$otherBranch,'B']] as [$id,$code])$d->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>'Branch '.$code,'state'=>'ACTIVE'],'fixture');
 $d->insert('users',['id'=>$uid,'display_name'=>'Owner fixture','state'=>'ACTIVE'],'fixture');
});}
[$rootPub,$root]=kp();[$centerPub,$center]=kp();[$nodePub,$node]=kp();[$wrongPub,$wrong]=kp();
$o=hex($org);$br=hex($branch);$other=hex($otherBranch);$cn=hex(newId());$bn=hex(newId());$nb=hex(newId());
$spec=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$o,'revision'=>1,'central_node'=>$cn,'branches'=>[['branch'=>$br,'node'=>$bn,'epoch'=>1],['branch'=>$other,'node'=>$nb,'epoch'=>1]]];
$m=wire($spec,$root);$cbody=bindBody($spec,$m,$cn,$o,1,$centerPub,$a);$cb=wire($cbody,$root,$center);
$lbody=bindBody($spec,$m,$bn,$br,1,$nodePub,$b);$lb=wire($lbody,$root,$node);
ck($cbody['server_uuid']!==$lbody['server_uuid'],'two real distinct MySQL servers');
$cs=new BranchAuthorityState($a,$o,$rootPub,$cn,$centerPub);$bs=new BranchAuthorityState($b,$o,$rootPub,$bn,$nodePub);
$s=$cs->stage($m,$cb);$ls=$bs->stage($m,$lb);
$f=['v'=>1,'purpose'=>'MRASIM_CENTER_FENCE_DECLARATION','org'=>$o,'revision'=>1,'manifest_sha256'=>hash('sha256',$m),
 'central_node'=>$cn,'server_uuid'=>$cbody['server_uuid'],'database_name'=>$cbody['database_name'],'center_binding_sha256'=>hash('sha256',$cb),'fence_id'=>hex(newId()),'declaration'=>'CENTRAL_PARTITION_ONLY'];
$fw=wire($f,$root,$center);
$guard=new BranchCentralFence($a,$o,$rootPub,$cn,$centerPub,$center);
ck(!BranchCentralFence::markerPresent($a),'no center marker at staging');
$a->pdo->exec('CREATE TABLE qa_unexpected (id INT PRIMARY KEY) ENGINE=InnoDB');
deny(fn()=>$guard->stageAndBind($m,$cb,$fw),'unexpected schema rejected before persistence');
$a->pdo->exec('DROP TABLE qa_unexpected');
deny(fn()=>$guard->loadAndBind(),'missing marker denies load');
deny(fn()=>new BranchCentralFence($a,$o,$rootPub,$cn,$centerPub,''),'missing local private config rejected');
deny(fn()=>new BranchCentralFence($a,$o,$rootPub,$cn,$centerPub,$wrong),'wrong private node key rejected');
deny(fn()=>new BranchCentralFence($a,$o,$rootPub,$cn,$centerPub,substr($wrong,0,32).$centerPub),'false possession rejected');
deny(fn()=>$guard->stageAndBind($m,$cb,wire($f,$wrong,$center)),'root signature rejected');
deny(fn()=>$guard->stageAndBind($m,$cb,wire($f,$root,$wrong)),'center signature rejected');
foreach(['foreign DB'=>['server_uuid'=>$lbody['server_uuid']],'foreign node'=>['central_node'=>$bn],'foreign manifest'=>['manifest_sha256'=>str_repeat('0',64)],
 'foreign center binding'=>['center_binding_sha256'=>str_repeat('0',64)],'wrong scope'=>['declaration'=>'ALL_PARTITIONS'],'wrong revision'=>['revision'=>2],
 'malformed fence id'=>['fence_id'=>'invalid']] as $name=>$change)deny(fn()=>$guard->stageAndBind($m,$cb,wire(array_replace($f,$change),$root,$center)),$name);
deny(fn()=>$guard->stageAndBind($m,$lb,$fw),'foreign local binding rejected');
deny(fn()=>$a->tx($org,fn()=>$guard->stageAndBind($m,$cb,$fw)),'no proof inside outer transaction');
ck(!BranchCentralFence::markerPresent($a),'failed proof attempts no marker');
// Isolated QA fault injection of topology and unknown history; product never deletes audit.
$topology=$a->get('org_units',$otherBranch);
$a->pdo->prepare("UPDATE org_units SET state='RESTRICTED' WHERE id=UNHEX(?)")->execute([$other]);
deny(fn()=>$guard->stageAndBind($m,$cb,$fw),'manifest mapping to inactive branch rejected');
$a->pdo->prepare("UPDATE org_units SET state='ACTIVE' WHERE id=UNHEX(?)")->execute([$other]);
$extra=newId();$a->pdo->prepare("INSERT INTO org_units (id,org_id,parent_id,unit_kind,unit_code,display_name,state,created_actor,updated_actor) VALUES (UNHEX(?),UNHEX(?),UNHEX(?),'BRANCH','UNMAPPED','Unmapped','ACTIVE','qa','qa')")->execute([hex($extra),$o,$o]);
deny(fn()=>$guard->stageAndBind($m,$cb,$fw),'unmapped active branch rejected');
$a->pdo->prepare("DELETE FROM org_units WHERE id=UNHEX(?)")->execute([hex($extra)]);
$a->pdo->prepare("UPDATE org_units SET parent_id=UNHEX(?) WHERE id=UNHEX(?)")->execute([$br,$other]);
deny(fn()=>$guard->stageAndBind($m,$cb,$fw),'nested branch rejected');
$a->pdo->prepare("UPDATE org_units SET parent_id=UNHEX(?) WHERE id=UNHEX(?)")->execute([$o,$other]);
$bad=audit($a,'MIGRATION_EVENT',$org,$org,'qa',['test'=>true],['result_code'=>'UNREVIEWED_PRIOR_ACTIVE']);
deny(fn()=>$guard->stageAndBind($m,$cb,$fw),'unknown runtime history rejected');
$a->pdo->prepare("DELETE FROM audit_events WHERE id=UNHEX(?)")->execute([hex($bad['id'])]);
$business=$a->tx($org,fn()=>$a->insert('catalog_items',item($org,$branch,'PREEXISTING'),'qa'));
deny(fn()=>$guard->stageAndBind($m,$cb,$fw),'existing business row rejected');
$a->pdo->prepare("DELETE FROM catalog_items WHERE id=UNHEX(?)")->execute([hex($business['id'])]);
deny(fn()=>$guard->stageAndBind($m,$cb,$fw),'historical business audit rejected despite removed row');
$a->pdo->prepare("DELETE FROM audit_events WHERE entity_code='T08' AND entity_id=UNHEX(?)")->execute([hex($business['id'])]);
// An existing unique dedupe key in unrelated local security audit forces a
// real database constraint failure at journal insertion, without elevated SQL.
$collision=audit($a,'ACCESS_DENIED',$org,$org,'qa',['test'=>'collision'],['dedupe_key'=>hash('sha256',packJson(['MRASIM:center-fence:v1',$o]),true)]);
try{$guard->stageAndBind($m,$cb,$fw);throw new RuntimeException('Expected duplicate key failure');}catch(PDOException $e){ck((int)($e->errorInfo[1]??0)===1062,'database insert failure rolls back');}
$a->pdo->prepare("DELETE FROM audit_events WHERE id=UNHEX(?)")->execute([hex($collision['id'])]);
ck(!BranchCentralFence::markerPresent($a),'failed persistence cannot return proof');
// Actual owner identity/policy rows and exact pre-existing registration
// metadata are non-authorizing setup, not business activity.
$role=$a->tx($org,fn()=>$a->insert('roles',['org_id'=>$org,'role_code'=>'OWNER','label'=>'Owner','audience'=>'STAFF','scope_allowed'=>'WITH_SUBTREE','unit_kind_allowed'=>'ORG','state'=>'ACTIVE'],'fixture'));
$a->tx($org,function()use($a,$org,$uid,$role){
 $a->insert('role_permissions',['org_id'=>$org,'role_id'=>$role['id'],'permission_code'=>'*','state'=>'ENABLED'],'fixture');
 $a->insert('role_grants',['org_id'=>$org,'unit_id'=>$org,'user_id'=>$uid,'role_id'=>$role['id'],'audience'=>'STAFF','scope_mode'=>'SUBTREE','valid_from'=>'2020-01-01 00:00:00.000000','state'=>'ACTIVE'],'fixture');
 $a->insert('auth_records',['user_id'=>$uid,'credential_kind'=>'PASSWORD','issuer_key'=>'LOCAL','state'=>'ACTIVE'],'fixture');
});
$reg=['org'=>$o,'branch'=>$br,'node'=>$bn,'public_key'=>base64_encode($nodePub),'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
$meta=['dedupe_key'=>hash('sha256','MRASIM:branch-node:v1:'.$o.':'.$bn,true),'result_code'=>'BRANCH_NODE_STAGED','entity_id'=>requireId($bn)];
$badRegistration=audit($a,'MIGRATION_EVENT',$org,$branch,'qa',$reg,$meta);
deny(fn()=>$guard->stageAndBind($m,$cb,$fw),'untrusted registration actor rejected');
$a->pdo->prepare("DELETE FROM audit_events WHERE id=UNHEX(?)")->execute([hex($badRegistration['id'])]);
audit($a,'MIGRATION_EVENT',$org,$branch,'user:'.hex($uid),$reg,$meta);
ck($guard->stageAndBind($m,$cb,$fw)===$fw&&BranchCentralFence::markerPresent($a),'committed proof with owner config and non-authorizing registration');
ck($guard->stageAndBind($m,$cb,$fw)===$fw,'exact replay idempotent');
deny(fn()=>$guard->stageAndBind($m,$cb,wire(array_replace($f,['fence_id'=>hex(newId())]),$root,$center)),'conflicting new marker rejected');
ck((int)$a->one("SELECT COUNT(*) AS n FROM audit_events WHERE result_code='BRANCH_CENTER_FENCED_V1'")['n']===1,'one durable marker');
$a->tx($org,fn()=>$a->update('org_units',$a->get('org_units',$org),['display_name'=>'Central configuration'],'owner'));
$a->tx($org,fn()=>$a->update('users',$a->get('users',$uid),['display_name'=>'Edited owner'],'owner'));
ck($a->get('org_units',$org)['display_name']==='Central configuration'&&$a->get('users',$uid)['display_name']==='Edited owner','central global configuration writes permitted');
deny(fn()=>$a->tx($org,fn()=>$a->insert('catalog_items',item($org,$branch,'FORBIDDEN'),'owner')),'central cannot write independent branch A');
deny(fn()=>$a->tx($org,fn()=>$a->insert('catalog_items',item($org,$otherBranch,'FORBIDDEN2'),'owner')),'central cannot write independent branch B');
deny(fn()=>$a->execute("INSERT INTO catalog_items (item_code) VALUES ('BYPASS')"),'raw unclassified Core SQL write rejected');
ck($a->one("SELECT id FROM catalog_items LIMIT 1")===null,'no forbidden rows persisted');
$re=db((string)getenv('SYNC_QA_PORT_A'));
$new=new BranchCentralFence($re,$o,$rootPub,$cn,$centerPub,$center);ck($new->loadAndBind()===$fw,'fresh connection reloads durable marker then binds');
deny(fn()=>$re->tx($org,fn()=>$re->insert('catalog_items',item($org,$branch,'AFTER_REOPEN'),'owner')),'fresh reopened guard denies branch write');
ck($cs->current()===$s,'staged authority remains separate from central fence');
$seed=hash('sha256','synthetic reviewed seed');$g=['v'=>1,'purpose'=>'MRASIM_BRANCH_ACTIVATION_GRANT','org'=>$o,'revision'=>1,'node'=>$bn,'partition'=>$br,'epoch'=>1,
 'server_uuid'=>$lbody['server_uuid'],'database_name'=>$lbody['database_name'],'staged_summary_sha256'=>hash('sha256',packJson($ls)),
 'seed_sha256'=>$seed,'center_fence_sha256'=>hash('sha256',$fw),'expires_at'=>time()+300,'grant_id'=>hex(newId()),'state'=>'GRANT_STAGED','write_authority'=>false,'replication_enabled'=>false];
$grant=(new BranchActivationGrant($b,$o,$rootPub,$bn,$nodePub,$centerPub))->stage($m,$cb,$fw,wire($g,$root),$seed);
ck($grant['state']==='GRANT_STAGED'&&!$grant['write_authority'],'exact committed fence proof interoperates with grant verifier (no branch activation)');
$event=$a->one("SELECT * FROM audit_events WHERE result_code='BRANCH_CENTER_FENCED_V1'");
ck(!str_contains($event['event_details'],base64_encode($center))&&!str_contains($event['event_details'],base64_encode($root)),'no private key persisted');
$b->insert('audit_events',$event,$event['created_actor']);
deny(fn()=>(new BranchCentralFence($b,$o,$rootPub,$cn,$centerPub,$center))->loadAndBind(),'copied marker on second physical store rejected');
$re->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=UNHEX(?)")->execute([packJson(['tamper'=>true]),hex($event['id'])]);
deny(fn()=>(new BranchCentralFence(db((string)getenv('SYNC_QA_PORT_A')),$o,$rootPub,$cn,$centerPub,$center))->loadAndBind(),'tampered marker fails closed');
$re->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=UNHEX(?)")->execute([$event['event_details'],hex($event['id'])]);
$spec['revision']=2;$m2=wire($spec,$root);$cbody['revision']=2;$cbody['manifest_sha256']=hash('sha256',$m2);$cbody['previous_binding_sha256']=$s['binding_sha256'];
$cs->stage($m2,wire($cbody,$root,$center));
deny(fn()=>(new BranchCentralFence(db((string)getenv('SYNC_QA_PORT_A')),$o,$rootPub,$cn,$centerPub,$center))->loadAndBind(),'obsolete marker after staged successor fails closed');
echo "Central fence engineering contract passed; no branch activation or replication claimed.\n";

<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityState.php';
if(!is_file(__DIR__.'/BranchActivationGrant.php'))throw new RuntimeException('RED: immutable activation grant staging missing');
require_once __DIR__.'/BranchActivationGrant.php';
function ck(bool $ok,string $name):void{if(!$ok)throw new RuntimeException($name);echo "PASS $name\n";}
function deny(callable $fn,string $name):void{try{$fn();}catch(InvalidArgumentException|Fault $e){echo "PASS $name\n";return;}throw new RuntimeException('Expected rejection: '.$name);}
function db(string $port):Database{if(!ctype_digit($port))throw new RuntimeException('Missing QA port');return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);}
function sig(array $body,string $root,?string $node=null):string{
 $raw=packJson($body);$frame=['body'=>base64_encode($raw)];
 if($node===null)$frame['sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));
 else{$frame['issuer_sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));$frame['node_sig']=base64_encode(sodium_crypto_sign_detached($raw,$node));}
 return packJson($frame);
}
function keypair():array{$k=sodium_crypto_sign_keypair();return [sodium_crypto_sign_publickey($k),sodium_crypto_sign_secretkey($k)];}
function bindingBody(array $spec,string $wire,string $node,string $part,int $epoch,string $pub,Database $db):array{
 return ['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$spec['org'],'revision'=>$spec['revision'],'node'=>$node,'partition'=>$part,'epoch'=>$epoch,'node_public_key'=>base64_encode($pub)]
 + $db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name')
 + ['manifest_sha256'=>hash('sha256',$wire),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
}
function countGrant(Database $db):int{return (int)$db->one("SELECT COUNT(*) AS n FROM audit_events WHERE result_code='BRANCH_GRANT_STAGED_V1'")['n'];}
$local=db((string)getenv('SYNC_QA_PORT_A'));$centralDb=db((string)getenv('SYNC_QA_PORT_B'));
$org=newId();$branch=newId();$n=hex(newId());$c=hex(newId());
foreach([$local,$centralDb] as $d){$d->install();$d->tx(null,function()use($d,$org,$branch){
 $d->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG','display_name'=>'Fixture','public_slug'=>'fixture','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 $d->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Branch','state'=>'ACTIVE'],'fixture');
});}
$org=hex($org);$branch=hex($branch);
[$rootPub,$root]=keypair();[$centerPub,$center]=keypair();[$nodePub,$node]=keypair();[$wrongPub,$wrong]=keypair();
$spec=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$org,'revision'=>1,'central_node'=>$c,'branches'=>[['branch'=>$branch,'node'=>$n,'epoch'=>3]]];
$m=sig($spec,$root);
$lb=bindingBody($spec,$m,$n,$branch,3,$nodePub,$local);$lw=sig($lb,$root,$node);
$cb=bindingBody($spec,$m,$c,$org,1,$centerPub,$centralDb);$cw=sig($cb,$root,$center);
ck($lb['server_uuid']!==$cb['server_uuid'],'two real distinct MySQL servers');
$centerState=new BranchAuthorityState($centralDb,$org,$rootPub,$c,$centerPub);$centerState->stage($m,$cw);
$localState=new BranchAuthorityState($local,$org,$rootPub,$n,$nodePub);
$grant=new BranchActivationGrant($local,$org,$rootPub,$n,$nodePub,$centerPub);
$seed=hash('sha256','verified synthetic seed fixture');
$f=['v'=>1,'purpose'=>'MRASIM_CENTER_FENCE_DECLARATION','org'=>$org,'revision'=>1,'manifest_sha256'=>hash('sha256',$m),
 'central_node'=>$c,'server_uuid'=>$cb['server_uuid'],'database_name'=>$cb['database_name'],'center_binding_sha256'=>hash('sha256',$cw),
 'fence_id'=>hex(newId()),'declaration'=>'CENTRAL_PARTITION_ONLY'];
$fw=sig($f,$root,$center);$s=$localState->stage($m,$lw);
$g=['v'=>1,'purpose'=>'MRASIM_BRANCH_ACTIVATION_GRANT','org'=>$org,'revision'=>1,'node'=>$n,'partition'=>$branch,'epoch'=>3,
 'server_uuid'=>$lb['server_uuid'],'database_name'=>$lb['database_name'],'staged_summary_sha256'=>hash('sha256',packJson($s)),
 'seed_sha256'=>$seed,'center_fence_sha256'=>hash('sha256',$fw),'expires_at'=>time()+3600,'grant_id'=>hex(newId()),
 'state'=>'GRANT_STAGED','write_authority'=>false,'replication_enabled'=>false];
$gw=sig($g,$root);
ck($grant->current($seed)===null,'no grant before staging');
foreach([
 'wrong seed'=>['seed_sha256'=>str_repeat('0',64)],'wrong local node'=>['node'=>$c],'wrong partition'=>['partition'=>$org],
 'wrong epoch'=>['epoch'=>4],'stale revision'=>['revision'=>2],'wrong server UUID'=>['server_uuid'=>$cb['server_uuid']],
 'wrong schema'=>['database_name'=>'other_db'],'wrong staged hash'=>['staged_summary_sha256'=>str_repeat('0',64)],
 'wrong fence hash'=>['center_fence_sha256'=>str_repeat('0',64)],'expired grant'=>['expires_at'=>time()-1],
 'active flag'=>['write_authority'=>true],'replication flag'=>['replication_enabled'=>true],
 'malformed one use ID'=>['grant_id'=>'invalid']
 ] as $name=>$change)deny(fn()=>$grant->stage($m,$cw,$fw,sig(array_replace($g,$change),$root),$seed),$name);
deny(fn()=>$grant->stage($m,$cw,$fw,sig($g,$wrong),$seed),'foreign root signature');
deny(fn()=>$grant->stage($m,$cw,$fw,$gw,str_repeat('1',64)),'external expected seed mismatch');
deny(fn()=>$grant->stage($m,$cw,$fw,$gw." ",$seed),'noncanonical grant');
deny(fn()=>(new BranchActivationGrant($local,$org,$rootPub,$n,$nodePub,$wrongPub))->stage($m,$cw,$fw,$gw,$seed),'wrong pinned center key');
deny(fn()=>(new BranchActivationGrant($centralDb,$org,$rootPub,$n,$nodePub,$centerPub))->stage($m,$cw,$fw,$gw,$seed),'copied grant fails on second physical DB');
foreach([
 'center not exclusive'=>['declaration'=>'ALL_PARTITIONS'],
 'foreign central physical identity'=>['server_uuid'=>$lb['server_uuid']],
 'foreign center node'=>['central_node'=>$n],
 'wrong center binding digest'=>['center_binding_sha256'=>str_repeat('0',64)],
 'wrong center manifest'=>['manifest_sha256'=>str_repeat('0',64)],
 'bad fence id'=>['fence_id'=>'invalid']
 ] as $name=>$change){$bad=sig(array_replace($f,$change),$root,$center);deny(fn()=>$grant->stage($m,$cw,$bad,sig(array_replace($g,['center_fence_sha256'=>hash('sha256',$bad)]),$root),$seed),$name);}
$bad=sig($f,$root,$wrong);deny(fn()=>$grant->stage($m,$cw,$bad,sig(array_replace($g,['center_fence_sha256'=>hash('sha256',$bad)]),$root),$seed),'center fence signature independent');
$bad=sig($f,$wrong,$center);deny(fn()=>$grant->stage($m,$cw,$bad,sig(array_replace($g,['center_fence_sha256'=>hash('sha256',$bad)]),$root),$seed),'root fence signature independent');
foreach([
 'wrong central binding signature'=>sig($cb,$root,$wrong),
 'wrong central binding role'=>sig(array_replace($cb,['partition'=>$branch]),$root,$center),
 'same physical server center and branch'=>sig(array_replace($cb,['server_uuid'=>$lb['server_uuid']]),$root,$center),
 'central binding falsely active'=>sig(array_replace($cb,['state'=>'ACTIVE','write_authority'=>true]),$root,$center)
 ] as $name=>$badBinding){
 $badFence=sig(array_replace($f,['center_binding_sha256'=>hash('sha256',$badBinding)]),$root,$center);
 deny(fn()=>$grant->stage($m,$badBinding,$badFence,sig(array_replace($g,['center_fence_sha256'=>hash('sha256',$badFence)]),$root),$seed),$name);
}
ck(countGrant($local)===0&&countGrant($centralDb)===0,'rejects leave journal empty');
try{$local->tx(requireId($org),function()use($grant,$m,$cw,$fw,$gw,$seed){$grant->stage($m,$cw,$fw,$gw,$seed);throw new RuntimeException('expected rollback');});throw new RuntimeException('no rollback');}
catch(RuntimeException $e){if($e->getMessage()!=='expected rollback')throw $e;}
ck(countGrant($local)===0,'outer transaction rollback removes grant');
$out=$grant->stage($m,$cw,$fw,$gw,$seed);
ck($out['state']==='GRANT_STAGED'&&$out['write_authority']===false&&$out['replication_enabled']===false,'never enables authority or replication');
ck($out['seed_sha256']===$seed&&$out['grant_id']===$g['grant_id']&&$out['center_fence_sha256']===hash('sha256',$fw),'exact seed, grant, fence bound');
ck($grant->stage($m,$cw,$fw,$gw,$seed)===$out&&countGrant($local)===1,'exact replay idempotent');
deny(fn()=>$grant->stage($m,$cw,$fw,sig(array_replace($g,['grant_id'=>hex(newId())]),$root),$seed),'second grant cannot replace first');
ck((new BranchActivationGrant(db((string)getenv('SYNC_QA_PORT_A')),$org,$rootPub,$n,$nodePub,$centerPub))->current($seed)===$out,'fresh connection verifies persisted proof');
ck($localState->current()===$s,'separate journal leaves authority STAGED unchanged');
$ev=$local->one("SELECT * FROM audit_events WHERE result_code='BRANCH_GRANT_STAGED_V1'");
ck(!str_contains($ev['event_details'],base64_encode($root))&&!str_contains($ev['event_details'],base64_encode($center))&&!str_contains($ev['event_details'],base64_encode($node)),'private keys not persisted');
deny(fn()=>$grant->current(str_repeat('a',64)),'stored grant rejected for different independently verified seed');
 // Privileged SQL fault injection ONLY in isolated QA fixture: reconstruct signed
 // evidence after corrupting the stored unsigned summary, then restore transaction.
 try{
 $local->tx(requireId($org),function()use($local,$ev,$grant,$seed){
    $d=unpackJson($ev['event_details']);$d['summary']['write_authority']=true;
    $update=$local->pdo->prepare("UPDATE audit_events SET event_details=? WHERE id=UNHEX(?)");
    $update->execute([packJson($d),hex($ev['id'])]);
    deny(fn()=>$grant->current($seed),'tampered persisted summary rejected');
    $d=unpackJson($ev['event_details']);$d['grant_wire'].=' ';
    $update->execute([packJson($d),hex($ev['id'])]);
    deny(fn()=>$grant->current($seed),'tampered persisted signed evidence rejected');
    throw new RuntimeException('restore fixture');
 });
 }catch(RuntimeException $e){if($e->getMessage()!=='restore fixture')throw $e;}
 ck($grant->current($seed)===$out,'fault injection rollback restores exact valid evidence');
$centralDb->insert('audit_events',$ev,$ev['created_actor']);
deny(fn()=>(new BranchActivationGrant($centralDb,$org,$rootPub,$n,$nodePub,$centerPub))->current($seed),'copied stored grant cannot confer authority');
$spec['revision']=2;$m2=sig($spec,$root);$lb['revision']=2;$lb['manifest_sha256']=hash('sha256',$m2);$lb['previous_binding_sha256']=$s['binding_sha256'];
$localState->stage($m2,sig($lb,$root,$node));
deny(fn()=>$grant->current($seed),'grant fails closed after staged topology successor');
deny(fn()=>$grant->stage($m,$cw,$fw,$gw,$seed),'stale exact replay rejected');
ck(countGrant($local)===1,'immutable prior grant remains');
echo "Signed activation grant declaration staging only: two MySQL stores, no runtime activation.\n";

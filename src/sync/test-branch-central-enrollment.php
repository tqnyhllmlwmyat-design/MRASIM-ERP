<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Auth.php';
require_once __DIR__.'/../app/BranchSeedExport.php';
if(!is_file(__DIR__.'/BranchCentralEnrollment.php')||!method_exists(BranchSeedExport::class,'issueBranchBinding'))throw new RuntimeException('RED: central branch enrollment not implemented');
require_once __DIR__.'/BranchCentralEnrollment.php';
require_once __DIR__.'/BranchActivationGrant.php';
function ok(bool $b,string $s):void{if(!$b)throw new RuntimeException($s);echo "PASS $s\n";}
function deny(callable $f,string $s):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $s\n";return;}throw new RuntimeException('Expected refusal '.$s);}
function cfg(string $port,string $dir):array{return ['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'storage'=>$dir,'secret'=>bin2hex(random_bytes(32))];}
$dir=getenv('QA_TOPOLOGY_DIR');$c=cfg(getenv('SYNC_QA_PORT_A'),$dir.'/storage');mkdir($dir.'/branch',0700);$b=cfg(getenv('SYNC_QA_PORT_B'),$dir.'/branch');
$db=new Database($c);$localDb=new Database($b);$db->install();$localDb->install();startAppSession($c);
$org=newId();$branch=newId();$owner=newId();$staff=newId();$o=hex($org);$br=hex($branch);$staffRole=newId();$staffGrant=newId();
$db->tx(null,function()use($db,$org,$branch,$owner,$staff,$staffRole,$staffGrant){
 $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ENROLL','display_name'=>'Enrollment fixture','public_slug'=>'enroll-fixture','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>20],'fixture');
 $db->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Branch A','state'=>'ACTIVE'],'fixture');
 foreach([[$owner,'Central owner'],[$staff,'Branch staff']] as [$id,$name]){$db->insert('users',['id'=>$id,'display_name'=>$name,'state'=>'ACTIVE'],'fixture');authSetPassword($db,$id,'Qa-Password-2026','fixture');}
 $r=$db->insert('roles',['org_id'=>$org,'role_code'=>'OWNER','label'=>'Owner','audience'=>'STAFF','scope_allowed'=>'WITH_SUBTREE','unit_kind_allowed'=>'ORG','state'=>'ACTIVE'],'fixture');
 $db->insert('role_permissions',['org_id'=>$org,'role_id'=>$r['id'],'permission_code'=>'*','state'=>'ENABLED'],'fixture');
 $db->insert('role_grants',['org_id'=>$org,'unit_id'=>$org,'user_id'=>$owner,'role_id'=>$r['id'],'audience'=>'STAFF','scope_mode'=>'SUBTREE','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
 $db->insert('roles',['id'=>$staffRole,'org_id'=>$org,'role_code'=>'BRANCH_STAFF','label'=>'Staff','audience'=>'STAFF','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],'fixture');
 $db->insert('role_permissions',['org_id'=>$org,'role_id'=>$staffRole,'permission_code'=>'bookings','state'=>'ENABLED'],'fixture');
 $db->insert('role_grants',['id'=>$staffGrant,'org_id'=>$org,'unit_id'=>$branch,'user_id'=>$staff,'role_id'=>$staffRole,'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
});
$ownerSession=authCreateSession($db,$db->get('users',$owner),false);$staffSession=authCreateSession($db,$db->get('users',$staff),false);
authActivateSession($ownerSession);$csrf=$_SESSION['csrf'];$ctx=new Context($db);
$node=hex(newId());$nodeSecret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$nodePublic=sodium_crypto_sign_publickey_from_secretkey($nodeSecret);
$challenge=BranchNodeRegistration::challenge($o,$br,$node,base64_encode($nodePublic));
$db->tx($org,fn()=>BranchNodeRegistration::stage($ctx,['branch'=>$br,'node'=>$node,'public_key'=>base64_encode($nodePublic),'proof'=>base64_encode(sodium_crypto_sign_detached($challenge,$nodeSecret))]));
$seed=BranchSeedExport::export($c,['org'=>$o,'branch'=>$br,'node'=>$node,'confirm_fresh_only'=>true],$csrf);
$root=base64_decode($seed['root_public_key']);BranchFreshSeed::import($localDb,$seed['wire'],$seed['sha256'],$o,$br,$node,$nodeSecret,$root);
$topology=BranchSeedExport::prepareCentralTopology($c,['org'=>$o,'endpoint'=>'https://center.example.test:43790/branch-sync.php','confirm_pending_only'=>true],$csrf);
$body=['v'=>1,'purpose'=>'MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST','org'=>$o,'branch'=>$br,'node'=>$node,'node_public_key'=>base64_encode($nodePublic),'root_key_sha256'=>hash('sha256',$root),'seed_sha256'=>$seed['sha256']]
    +$localDb->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name')
    +['issued_at'=>time(),'expires_at'=>time()+600,'request_id'=>hex(newId())];
function signed(array $v,string $sk):string{$r=packJson($v);return packJson(['body'=>base64_encode($r),'sig'=>base64_encode(sodium_crypto_sign_detached($r,$sk))]);}
$in=['org'=>$o,'request_wire'=>signed($body,$nodeSecret),'confirm_binding'=>true];
deny(fn()=>BranchSeedExport::issueBranchGrant($c,['org'=>$o,'node'=>$node,'confirm_grant'=>true],$csrf),'grant denied before actual center fence');
deny(fn()=>BranchSeedExport::issueBranchBinding($c,$in,'invalid'),'binding CSRF rejected');
authActivateSession($staffSession);deny(fn()=>BranchSeedExport::issueBranchBinding($c,$in,$_SESSION['csrf']),'nonowner binding denied');authActivateSession($ownerSession);$csrf=$_SESSION['csrf'];
deny(fn()=>BranchSeedExport::issueBranchBinding($c,[...$in,'request_wire'=>signed($body,sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair()))],$csrf),'wrong branch signer denied');
deny(fn()=>BranchSeedExport::issueBranchBinding($c,[...$in,'request_wire'=>signed([...$body,'seed_sha256'=>str_repeat('a',64)],$nodeSecret)],$csrf),'unexported seed denied');
deny(fn()=>BranchSeedExport::issueBranchBinding($c,[...$in,'request_wire'=>signed([...$body,'issued_at'=>time()-1000,'expires_at'=>time()-10],$nodeSecret)],$csrf),'expired request denied');
$issued=BranchSeedExport::issueBranchBinding($c,$in,$csrf);
ok($issued['state']==='BINDING_ISSUED_NOT_ACTIVE'&&$issued['sha256']===hash('sha256',$issued['wire']),'owner issues exact binding package');
ok(BranchSeedExport::issueBranchBinding($c,$in,$csrf)===$issued,'binding retry deterministic');
$package=unpackJson($issued['wire']);$issuer=unpackJson($package['localBindingIssuerWire']);
$localWire=packJson(['body'=>$issuer['body'],'issuer_sig'=>$issuer['issuer_sig'],'node_sig'=>base64_encode(sodium_crypto_sign_detached(base64_decode($issuer['body']),$nodeSecret))]);
$state=new BranchAuthorityState($localDb,$o,$root,$node,$nodePublic,$seed['sha256']);$summary=$state->stage($package['manifestWire'],$localWire);
$proof=packJson(['bindingWire'=>$localWire,'summary'=>$summary,'summarySha256'=>hash('sha256',packJson($summary))]);
$activation=['org'=>$o,'candidate_sha256'=>$topology['candidate_sha256'],'binding_proofs'=>[$proof],'confirm_center_fence'=>true];
deny(fn()=>BranchSeedExport::activateCentralTopology($c,[...$activation,'binding_proofs'=>[]],$csrf),'missing branch proof blocks fence');
deny(fn()=>BranchSeedExport::activateCentralTopology($c,[...$activation,'binding_proofs'=>[packJson(['bindingWire'=>$localWire,'summary'=>[...$summary,'node'=>hex(newId())],'summarySha256'=>hash('sha256',packJson($summary))])]],$csrf),'tampered staged summary blocks fence');
ok(!BranchRuntimeIdentity::exists($c)&&!BranchCentralFence::markerPresent($db),'negative attempts do not publish runtime or marker');
$active=BranchSeedExport::activateCentralTopology($c,$activation,$csrf);
ok($active['state']==='CENTRAL_FENCED'&&$active['remote_branches_activated']===false&&BranchCentralFence::markerPresent($db),'actual committed center fence with all verified proofs');
$fresh=new Database($c);ok(BranchRuntimeBootstrap::open($fresh)?->mode()==='CENTRAL_FENCED','guarded center starts after committed fence');
$grant=BranchSeedExport::issueBranchGrant($c,['org'=>$o,'node'=>$node,'confirm_grant'=>true],$csrf);
ok($grant['state']==='GRANT_STAGED_NOT_ACTIVE'&&hash('sha256',$grant['wire'])===$grant['sha256'],'only durable fenced center issues grant');
ok(BranchSeedExport::issueBranchGrant($c,['org'=>$o,'node'=>$node,'confirm_grant'=>true],$csrf)===$grant,'exact grant replay, no duplicate');
$pkg=unpackJson($grant['wire']);$g=new BranchActivationGrant($localDb,$o,$root,$node,$nodePublic,base64_decode($grant['centralPublicKey']),$seed['sha256']);
$res=$g->stage($pkg['manifestWire'],$pkg['centralBindingWire'],$pkg['fenceWire'],$pkg['grantWire'],$seed['sha256']);
ok($res['state']==='GRANT_STAGED'&&!$res['write_authority']&&$localDb->get('org_units',$branch)['state']==='RESTRICTED','actual independent local store accepts exact issued grant and remains restricted');

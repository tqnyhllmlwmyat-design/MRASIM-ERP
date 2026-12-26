<?php
declare(strict_types=1);
// Synthetic disposable three-store enrollment fixture; not UI acceptance.
require_once __DIR__.'/../src/app/BranchSeedExport.php';
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/../src/sync/BranchLocalCredential.php';
require_once __DIR__.'/../src/sync/BranchLocalActivationProof.php';
require_once __DIR__.'/../src/sync/BranchActivationGrant.php';
require_once __DIR__.'/../src/sync/BranchOfflineLeaseIssuer.php';
function signNode(array $v,string $sk):string{$b=packJson($v);return packJson(['body'=>base64_encode($b),'sig'=>base64_encode(sodium_crypto_sign_detached($b,$sk))]);}
function localConfig(array $c,string $which):array{$c['db_dsn']='mysql:host=127.0.0.1;port='.getenv("QA_DISTRIBUTED_${which}_PORT").';dbname=transport;charset=utf8mb4';$c['storage']=getenv("QA_DISTRIBUTED_${which}_STORAGE");$c['secret']=getenv("QA_DISTRIBUTED_${which}_KEY");return $c;}
function assertion(bool $v,string $s):void{if(!$v)throw new RuntimeException($s);echo "PASS fixture $s\n";}
$c=require __DIR__.'/../src/app/config.php';$a=new Database($c);$a->install();startAppSession($c);
$org=newId();$owner=newId();$ownerRole=newId();$o=hex($org);
$branches=[];foreach(['A','B'] as $letter){$cfg=localConfig($c,$letter);$db=new Database($cfg);$db->install();$node=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$branches[$letter]=['config'=>$cfg,'db'=>$db,'branch'=>newId(),'staff'=>newId(),'role'=>newId(),'grant'=>newId(),'node'=>hex(newId()),'secret'=>$node,'pub'=>sodium_crypto_sign_publickey_from_secretkey($node)];}
$password=getenv('QA_DISTRIBUTED_PASSWORD');
$a->tx(null,function()use($a,$org,$owner,$ownerRole,$password,$branches){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'DISTUI','display_name'=>'مؤسسة اختبار الفروع','public_slug'=>'distributed-ui-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 $a->insert('users',['id'=>$owner,'display_name'=>'QA Owner','email_normalized'=>'distributedowner@local.mrasim.invalid','state'=>'ACTIVE'],'fixture');authSetPassword($a,$owner,$password,'fixture');
 $a->insert('roles',['id'=>$ownerRole,'org_id'=>$org,'role_code'=>'OWNER','label'=>'OWNER','audience'=>'STAFF','scope_allowed'=>'WITH_SUBTREE','unit_kind_allowed'=>'ORG','state'=>'ACTIVE'],'fixture');
 $a->insert('role_permissions',['org_id'=>$org,'role_id'=>$ownerRole,'permission_code'=>'*','state'=>'ENABLED'],'fixture');
 $a->insert('role_grants',['id'=>newId(),'org_id'=>$org,'unit_id'=>$org,'user_id'=>$owner,'role_id'=>$ownerRole,'audience'=>'STAFF','scope_mode'=>'SUBTREE','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
 foreach($branches as $letter=>$x){
  $a->insert('org_units',['id'=>$x['branch'],'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$letter,'display_name'=>"QA Branch $letter",'state'=>'ACTIVE'],'fixture');
  $a->insert('users',['id'=>$x['staff'],'display_name'=>"QA Staff $letter",'email_normalized'=>"diststaff$letter@local.mrasim.invalid",'state'=>'ACTIVE'],'fixture');authSetPassword($a,$x['staff'],$password,'fixture');
  $a->insert('roles',['id'=>$x['role'],'org_id'=>$org,'role_code'=>"BRANCH_STAFF_$letter",'label'=>"BRANCH_STAFF_$letter",'audience'=>'STAFF','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],'fixture');
  foreach(['bookings','catalog'] as $perm)$a->insert('role_permissions',['org_id'=>$org,'role_id'=>$x['role'],'permission_code'=>$perm,'state'=>'ENABLED'],'fixture');
  $a->insert('role_grants',['id'=>$x['grant'],'org_id'=>$org,'unit_id'=>$x['branch'],'user_id'=>$x['staff'],'role_id'=>$x['role'],'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'valid_to'=>utc(time()+259200),'state'=>'ACTIVE'],'fixture');
 }
});
$session=authCreateSession($a,$a->get('users',$owner),false);authActivateSession($session);$csrf=$_SESSION['csrf'];$ctx=new Context($a);
foreach($branches as $letter=>&$x){
 $br=hex($x['branch']);$bn=$x['node'];$public=base64_encode($x['pub']);$proof=base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge($o,$br,$bn,$public),$x['secret']));
 $a->tx($org,fn()=>BranchNodeRegistration::stage($ctx,['branch'=>$br,'node'=>$bn,'public_key'=>$public,'proof'=>$proof]));
 $x['seed']=BranchSeedExport::export($c,['org'=>$o,'branch'=>$br,'node'=>$bn,'confirm_fresh_only'=>true],$csrf);
 $root=base64_decode($x['seed']['root_public_key']);BranchFreshSeed::import($x['db'],$x['seed']['wire'],$x['seed']['sha256'],$o,$br,$bn,$x['secret'],$root);
 $credential=new BranchLocalCredential($x['db'],$o,$br,$bn,$x['seed']['sha256'],$root,$x['pub']);
 $challenge=$credential->prepare(hex($x['staff']),[hex($x['role'])],[hex($x['grant'])],'dist-local-'.strtolower($letter));
 $x['auth']=BranchSeedExport::authorizeCredential($c,['org'=>$o,'challenge_wire'=>signNode($challenge,$x['secret']),'confirm_local_credential'=>true],$csrf);
 $credential->stage($x['auth']['wire'],$password);
}
unset($x);
$topology=BranchSeedExport::prepareCentralTopology($c,['org'=>$o,'endpoint'=>'https://center.example.test:43790/branch-sync.php','confirm_pending_only'=>true],$csrf);
$proofs=[];foreach($branches as &$x){
 $br=hex($x['branch']);$bn=$x['node'];$root=base64_decode($x['seed']['root_public_key']);
 $request=['v'=>1,'purpose'=>'MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST','org'=>$o,'branch'=>$br,'node'=>$bn,'node_public_key'=>base64_encode($x['pub']),'root_key_sha256'=>hash('sha256',$root),'seed_sha256'=>$x['seed']['sha256']]+$x['db']->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name')+['issued_at'=>time(),'expires_at'=>time()+600,'request_id'=>hex(newId())];
 $binding=BranchSeedExport::issueBranchBinding($c,['org'=>$o,'request_wire'=>signNode($request,$x['secret']),'confirm_binding'=>true],$csrf);
 $bp=unpackJson($binding['wire']);$issuer=unpackJson($bp['localBindingIssuerWire']);$localWire=packJson(['body'=>$issuer['body'],'issuer_sig'=>$issuer['issuer_sig'],'node_sig'=>base64_encode(sodium_crypto_sign_detached(base64_decode($issuer['body']),$x['secret']))]);
 $state=new BranchAuthorityState($x['db'],$o,$root,$bn,$x['pub'],$x['seed']['sha256']);$summary=$state->stage($bp['manifestWire'],$localWire);
 $proofs[]=packJson(['bindingWire'=>$localWire,'summary'=>$summary,'summarySha256'=>hash('sha256',packJson($summary))]);
}
unset($x);
$center=BranchSeedExport::activateCentralTopology($c,['org'=>$o,'candidate_sha256'=>$topology['candidate_sha256'],'binding_proofs'=>$proofs,'confirm_center_fence'=>true],$csrf);
assertion($center['state']==='CENTRAL_FENCED'&&$center['remote_branches_activated']===false,'real root center fence and two independent proven bindings');
$public=['org'=>$o,'owner'=>'distributedowner','owner_role'=>hex($ownerRole)];
foreach($branches as $letter=>&$x){
 $br=hex($x['branch']);$bn=$x['node'];$root=base64_decode($x['seed']['root_public_key']);
 $grant=BranchSeedExport::issueBranchGrant($c,['org'=>$o,'node'=>$bn,'confirm_grant'=>true],$csrf);$pkg=unpackJson($grant['wire']);$centerPub=base64_decode($grant['centralPublicKey']);
 (new BranchActivationGrant($x['db'],$o,$root,$bn,$x['pub'],$centerPub,$x['seed']['sha256']))->stage($pkg['manifestWire'],$pkg['centralBindingWire'],$pkg['fenceWire'],$pkg['grantWire'],$x['seed']['sha256']);
 $peer=array_values(array_filter($topology['peers'],fn($p)=>$p['node']===$bn))[0];
 BranchRuntimeIdentity::stage($x['config'],['v'=>1,'org'=>$o,'node'=>$bn,'root_public'=>$x['seed']['root_public_key'],'node_secret'=>base64_encode($x['secret']),'manifest'=>$topology['manifest_wire'],'peers'=>[['wire'=>$peer['wire'],'ca'=>$peer['ca'],'leaf'=>$peer['leaf']]]]);
 $accept=new BranchLocalActivationProof($x['db'],$o,$root,$bn,$x['pub'],$x['secret'],$centerPub,$x['seed']['sha256']);$receipt=$accept->accept($x['auth']['wire']);$x['receipt']=$accept->receiptWire();
 assertion($receipt['state']==='ACTIVATION_RECORDED'&&$receipt['login_enabled']===false,"branch $letter acceptance remains staged");
 $public[$letter]=['branch'=>$br,'node'=>$bn,'staff'=>hex($x['staff']),'role'=>hex($x['role']),'grant'=>hex($x['grant']),'receipt_wire'=>$x['receipt']];
}
unset($x);
// Short lease only in disposable fixture. Call same private owner maintenance
// and same scoped root signer/issuer. No public product TTL override.
foreach(['B','A'] as $letter){
 $x=$branches[$letter];$ttl=$letter==='A'?180:86400;
 $maintenance=new ReflectionMethod(BranchSeedExport::class,'maintenance');$secretMethod=new ReflectionMethod(BranchSeedExport::class,'secret');
 $lease=$maintenance->invoke(null,$c,$o,$csrf,function(Context $ctx,string $dir)use($secretMethod,$x,$ttl){$sk=$secretMethod->invoke(null,$ctx,$dir);try{return BranchOfflineLeaseIssuer::issue($ctx,$sk,BranchRuntimeBootstrap::verifiedFor($ctx->db),$x['receipt'],$ttl);}finally{sodium_memzero($sk);}},true);
 $rt=BranchRuntimeIdentity::load($x['config']);$rootdir=dirname($x['config']['storage']);
 file_put_contents($rootdir.'/branch-seed.pending','STAGED');file_put_contents($rootdir.'/recovery.pending','BRANCH_SEED_STAGED');
 $summary=(new BranchLocalRuntimeActivation($x['db'],$rt,$x['seed']['sha256']))->activate($lease['wire']);
 unlink($rootdir.'/branch-seed.pending');unlink($rootdir.'/recovery.pending');
 $fresh=new Database($x['config']);$bound=BranchRuntimeBootstrap::open($fresh);
 assertion($bound->mode()==='BRANCH_ACTIVE'&&$bound->leaseExpiry()===$lease['expires_at'],"branch $letter actual runtime bind");
 $public[$letter]['lease_sha256']=$lease['sha256'];$public[$letter]['expires_at']=$lease['expires_at'];$public[$letter]['seed_sha256']=$x['seed']['sha256'];
}
umask(0077);file_put_contents(getenv('QA_DISTRIBUTED_FIXTURE'),packJson($public));echo "PASS three disposable independent MySQL stores prepared; no UI acceptance claimed\n";

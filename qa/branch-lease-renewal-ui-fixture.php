<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/BranchSeedExport.php';
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/../src/sync/BranchLocalCredential.php';
require_once __DIR__.'/../src/sync/BranchLocalActivationProof.php';
require_once __DIR__.'/../src/sync/BranchActivationGrant.php';
function signNode(array $v,string $sk):string{$b=packJson($v);return packJson(['body'=>base64_encode($b),'sig'=>base64_encode(sodium_crypto_sign_detached($b,$sk))]);}
$c=require __DIR__.'/../src/app/config.php';$local=$c;$local['db_dsn']='mysql:host=127.0.0.1;port='.getenv('QA_LEASE_LOCAL_PORT').';dbname=transport;charset=utf8mb4';$local['storage']=getenv('QA_LEASE_LOCAL_STORAGE');$local['secret']=getenv('QA_LEASE_LOCAL_KEY');
$a=new Database($c);$b=new Database($local);$a->install();$b->install();startAppSession($c);
$org=newId();$branch=newId();$owner=newId();$viewer=newId();$staff=newId();$ownerRole=newId();$viewerRole=newId();$staffRole=newId();$staffGrant=newId();
$o=hex($org);$br=hex($branch);$bn=hex(newId());$node=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$np=sodium_crypto_sign_publickey_from_secretkey($node);
$password=getenv('QA_SEED_PASSWORD');
$a->tx(null,function()use($a,$org,$branch,$owner,$viewer,$staff,$ownerRole,$viewerRole,$staffRole,$staffGrant,$password){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'LEASEUI','display_name'=>'مؤسسة اختبار التفويض دون اتصال','public_slug'=>'lease-ui-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 $a->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'الفرع الأول','state'=>'ACTIVE'],'fixture');
 foreach([[$owner,'Owner QA','leaseowner'],[$viewer,'Central viewer','leaseviewer'],[$staff,'Selected staff','leasestaff']] as [$id,$name,$login]){$a->insert('users',['id'=>$id,'display_name'=>$name,'email_normalized'=>$login.'@local.mrasim.invalid','state'=>'ACTIVE'],'fixture');authSetPassword($a,$id,$password,'fixture');}
 foreach([[$ownerRole,'OWNER','ORG','WITH_SUBTREE','*',$owner,$org,'SUBTREE',newId()],[$viewerRole,'SETTINGS_VIEWER','ORG','UNIT_ONLY','settings',$viewer,$org,'UNIT',newId()],[$staffRole,'BRANCH_STAFF','BRANCH','UNIT_ONLY','bookings',$staff,$branch,'UNIT',$staffGrant]] as [$r,$code,$kind,$scope,$perm,$usr,$unit,$mode,$gid]){
  $a->insert('roles',['id'=>$r,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>$scope,'unit_kind_allowed'=>$kind,'state'=>'ACTIVE'],'fixture');
  $a->insert('role_permissions',['org_id'=>$org,'role_id'=>$r,'permission_code'=>$perm,'state'=>'ENABLED'],'fixture');
  $a->insert('role_grants',['id'=>$gid,'org_id'=>$org,'unit_id'=>$unit,'user_id'=>$usr,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>$mode,'valid_from'=>utc(),'valid_to'=>$usr===$staff?utc(time()+259200):null,'state'=>'ACTIVE'],'fixture');
 }
});
$session=authCreateSession($a,$a->get('users',$owner),false);authActivateSession($session);$csrf=$_SESSION['csrf'];$ctx=new Context($a);
$public=base64_encode($np);$proof=base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge($o,$br,$bn,$public),$node));
$a->tx($org,fn()=>BranchNodeRegistration::stage($ctx,['branch'=>$br,'node'=>$bn,'public_key'=>$public,'proof'=>$proof]));
$seed=BranchSeedExport::export($c,['org'=>$o,'branch'=>$br,'node'=>$bn,'confirm_fresh_only'=>true],$csrf);
$root=base64_decode($seed['root_public_key']);BranchFreshSeed::import($b,$seed['wire'],$seed['sha256'],$o,$br,$bn,$node,$root);
$credential=new BranchLocalCredential($b,$o,$br,$bn,$seed['sha256'],$root,$np);
$challenge=$credential->prepare(hex($staff),[hex($staffRole)],[hex($staffGrant)],'lease-local-staff');
$authorized=BranchSeedExport::authorizeCredential($c,['org'=>$o,'challenge_wire'=>signNode($challenge,$node),'confirm_local_credential'=>true],$csrf);
$credential->stage($authorized['wire'],'Lease-local-qa-password-2026!');
$topology=BranchSeedExport::prepareCentralTopology($c,['org'=>$o,'endpoint'=>'https://center.example.test:43790/branch-sync.php','confirm_pending_only'=>true],$csrf);
$request=['v'=>1,'purpose'=>'MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST','org'=>$o,'branch'=>$br,'node'=>$bn,'node_public_key'=>$public,'root_key_sha256'=>hash('sha256',$root),'seed_sha256'=>$seed['sha256']]+$b->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name')+['issued_at'=>time(),'expires_at'=>time()+600,'request_id'=>hex(newId())];
$binding=BranchSeedExport::issueBranchBinding($c,['org'=>$o,'request_wire'=>signNode($request,$node),'confirm_binding'=>true],$csrf);
$bp=unpackJson($binding['wire']);$issuer=unpackJson($bp['localBindingIssuerWire']);
$localWire=packJson(['body'=>$issuer['body'],'issuer_sig'=>$issuer['issuer_sig'],'node_sig'=>base64_encode(sodium_crypto_sign_detached(base64_decode($issuer['body']),$node))]);
$state=new BranchAuthorityState($b,$o,$root,$bn,$np,$seed['sha256']);$summary=$state->stage($bp['manifestWire'],$localWire);
$bindingProof=packJson(['bindingWire'=>$localWire,'summary'=>$summary,'summarySha256'=>hash('sha256',packJson($summary))]);
$center=BranchSeedExport::activateCentralTopology($c,['org'=>$o,'candidate_sha256'=>$topology['candidate_sha256'],'binding_proofs'=>[$bindingProof],'confirm_center_fence'=>true],$csrf);
if($center['state']!=='CENTRAL_FENCED'||$center['remote_branches_activated']!==false)throw new RuntimeException('Expected fenced center.');
$grant=BranchSeedExport::issueBranchGrant($c,['org'=>$o,'node'=>$bn,'confirm_grant'=>true],$csrf);
$pkg=unpackJson($grant['wire']);$centerPub=base64_decode($grant['centralPublicKey']);
(new BranchActivationGrant($b,$o,$root,$bn,$np,$centerPub,$seed['sha256']))->stage($pkg['manifestWire'],$pkg['centralBindingWire'],$pkg['fenceWire'],$pkg['grantWire'],$seed['sha256']);
$peer=$topology['peers'][0];BranchRuntimeIdentity::stage($local,['v'=>1,'org'=>$o,'node'=>$bn,'root_public'=>$seed['root_public_key'],'node_secret'=>base64_encode($node),'manifest'=>$topology['manifest_wire'],'peers'=>[['wire'=>$peer['wire'],'ca'=>$peer['ca'],'leaf'=>$peer['leaf']]]]);
$accept=new BranchLocalActivationProof($b,$o,$root,$bn,$np,$node,$centerPub,$seed['sha256']);$receipt=$accept->accept($authorized['wire']);$wire=$accept->receiptWire();
if($receipt['state']!=='ACTIVATION_RECORDED'||$receipt['login_enabled']!==false)throw new RuntimeException('Local fixture must remain inactive.');
umask(0077);file_put_contents(getenv('QA_LEASE_RECEIPT'),$wire);file_put_contents(getenv('QA_LEASE_FIXTURE'),packJson(['org'=>$o,'branch'=>$br,'node'=>$bn,'root_public_key'=>$seed['root_public_key'],'receipt_sha256'=>hash('sha256',$wire),'staff'=>hex($staff)]));sodium_memzero($node);
echo "PASS actual center fenced and independent local acceptance receipt recorded without local activation\n";

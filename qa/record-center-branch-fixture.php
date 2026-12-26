<?php
declare(strict_types=1);
// ENGINEERING ONLY. Remote files are synthetic, physically independent MySQL
// fixtures, never Windows-native or live LAN proof. Central mutations limited
// to initial synthetic root identity; all subsequent central business and
// enrollment operations must be performed in the actual browser UI.
$source=getenv('MRASIM_SOURCE_ROOT');$files=getenv('QA_CENTER_RECORD_PRIVATE');
if(!is_string($source)||!is_dir($source)||!is_string($files)||!is_dir($files))throw new RuntimeException('Source/private fixture directories required.');
require_once $source.'/src/app/Auth.php';
require_once $source.'/src/app/BranchNodeRegistration.php';
require_once $source.'/src/sync/BranchFreshSeed.php';
require_once $source.'/src/sync/BranchLocalCredential.php';
require_once $source.'/src/sync/BranchAuthorityState.php';
require_once $source.'/src/sync/BranchActivationGrant.php';
require_once $source.'/src/sync/BranchLocalActivationProof.php';
require_once $source.'/src/sync/BranchRuntimeIdentity.php';
require_once $source.'/src/sync/BranchRuntimeBootstrap.php';
require_once $source.'/src/sync/BranchOfflineLeaseIssuer.php';
$cmd=$argv[1]??'';$i=(int)($argv[2]??0);$conf=require $source.'/src/app/config.php';umask(0077);
function writePrivate(string $f,mixed $v):void{
 $raw=is_string($v)?$v:packJson($v);if(file_put_contents($f,$raw)!==strlen($raw))throw new RuntimeException('Fixture write failed');chmod($f,0600);
}
function signNode(array $v,string $secret):string{$raw=packJson($v);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$secret))]);}
function readObj(string $path):array{$v=unpackJson(file_get_contents($path));if(!$v)throw new RuntimeException('Fixture metadata missing.');return $v;}
if($cmd==='bootstrap'){
 $db=new Database($conf);$db->install();
 if($db->one('SELECT id FROM org_units LIMIT 1'))throw new RuntimeException('Fixture refuses an existing source.');
 $org=newId();$owner=newId();$role=newId();
 $db->tx(null,function()use($db,$org,$owner,$role){
   $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'RECQA','display_name'=>'مؤسسة اختبار تسجيل الفروع','public_slug'=>'center-recording-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture:initial-owner-only');
   $db->insert('users',['id'=>$owner,'display_name'=>'مالك تجريبي','email_normalized'=>'recordowner@local.mrasim.invalid','state'=>'ACTIVE'],'fixture:initial-owner-only');
   authSetPassword($db,$owner,getenv('QA_RECORD_OWNER_PASSWORD'),'fixture:initial-owner-only');
   $db->insert('roles',['id'=>$role,'org_id'=>$org,'role_code'=>'OWNER','label'=>'مالك المنشأة','audience'=>'STAFF','scope_allowed'=>'WITH_SUBTREE','unit_kind_allowed'=>'ORG','is_protected'=>1,'state'=>'ACTIVE'],'fixture:initial-owner-only');
   $db->insert('role_permissions',['org_id'=>$org,'role_id'=>$role,'permission_code'=>'*','state'=>'ENABLED'],'fixture:initial-owner-only');
   $db->insert('role_grants',['org_id'=>$org,'unit_id'=>$org,'user_id'=>$owner,'role_id'=>$role,'audience'=>'STAFF','scope_mode'=>'SUBTREE','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture:initial-owner-only');
 });
 writePrivate($files.'/baseline.json',['org'=>hex($org),'owner'=>hex($owner),'scope'=>'SYNTHETIC_INITIAL_OWNER_ONLY']);
 echo "ENGINEERING FIXTURE: initial empty organization and owner only, no branch, staff, roles or business data\n";exit;
}
if($cmd==='verify-center'){
 $db=new Database($conf);$runtime=BranchRuntimeBootstrap::open($db);if(!$runtime||$runtime->mode()!=='CENTRAL_FENCED')throw new RuntimeException('Center guard missing.');
 if($db->one("SELECT id FROM catalog_items WHERE item_code='QA-DENIED-CENTER'"))throw new RuntimeException('Rejected UI branch-owned row unexpectedly persisted.');
 echo "ENGINEERING READ-ONLY: persisted actual center fence and no denied row\n";exit;
}
if($i<0||$i>1)throw new RuntimeException('Fixture branch index invalid.');
$d=readObj($files.'/descriptor-'.$i.'.json');$org=$d['org'];$branch=$d['branch'];$staff=$d['staff'];$roles=$d['roles'];$grants=$d['grants'];
$nodeFile=$files.'/node-'.$i.'.private.json';
if($cmd==='identity'){
 if(file_exists($nodeFile))throw new RuntimeException('Fixture node already exists.');
 $secret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$public=base64_encode(sodium_crypto_sign_publickey_from_secretkey($secret));$node=hex(newId());
 $reg=['org'=>$org,'branch'=>$branch,'node'=>$node,'public_key'=>$public,'proof'=>base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge($org,$branch,$node,$public),$secret))];
 writePrivate($nodeFile,['node'=>$node,'secret'=>base64_encode($secret),'local_app_key'=>bin2hex(random_bytes(32))]);
 writePrivate($files.'/node-'.$i.'.registration.json',$reg);sodium_memzero($secret);
 echo "ENGINEERING FIXTURE: disposable branch key, public registration file generated\n";exit;
}
$n=readObj($nodeFile);$node=$n['node'];$secret=base64_decode($n['secret']);$pub=sodium_crypto_sign_publickey_from_secretkey($secret);
$c=$conf;$c['db_dsn']='mysql:host=127.0.0.1;port='.getenv('QA_RECORD_BRANCH_PORT_'.($i+1)).';dbname=transport;charset=utf8mb4';
$c['secret']=$n['local_app_key'];$c['storage']=$files.'/branch-storage-'.$i;if(!is_dir($c['storage']))mkdir($c['storage'],0700);
$db=new Database($c);$db->install();
$meta=readObj($files.'/seed-'.$i.'.public.json');$root=base64_decode($meta['root_public_key']);$seedWire=file_get_contents($files.'/seed-'.$i.'.mrasimseed');$seed=hash('sha256',$seedWire);
if($seed!==$meta['sha256'])throw new RuntimeException('Seed download mismatch.');
try{
 if($cmd==='seed-import'){
  BranchFreshSeed::import($db,$seedWire,$seed,$org,$branch,$node,$secret,$root);
  echo "ENGINEERING FIXTURE: independently imported exact disabled seed\n";
 }elseif($cmd==='credential-request'){
  $helper=new BranchLocalCredential($db,$org,$branch,$node,$seed,$root,$pub);
  $challenge=$helper->prepare($staff,$roles,$grants,'record-local-'.($i+1));
  writePrivate($files.'/credential-'.$i.'.mrasimchallenge',signNode($challenge,$secret));
  echo "ENGINEERING FIXTURE: signed local credential request generated\n";
 }elseif($cmd==='credential-stage'){
  $helper=new BranchLocalCredential($db,$org,$branch,$node,$seed,$root,$pub);$password='Local-qa!'.bin2hex(random_bytes(16));
  try{$helper->stage(file_get_contents($files.'/credential-'.$i.'.mrasimcred'),$password);}finally{sodium_memzero($password);}
  echo "ENGINEERING FIXTURE: exact credential authorization locally staged, password never shown or transferred\n";
 }elseif($cmd==='binding-request'){
  $body=['v'=>1,'purpose'=>'MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST','org'=>$org,'branch'=>$branch,'node'=>$node,'node_public_key'=>base64_encode($pub),'root_key_sha256'=>hash('sha256',$root),'seed_sha256'=>$seed]+$db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name')+['issued_at'=>time(),'expires_at'=>time()+600,'request_id'=>hex(newId())];
  writePrivate($files.'/binding-request-'.$i.'.mrasimbindrequest',signNode($body,$secret));echo "ENGINEERING FIXTURE: signed actual physical MySQL binding request generated\n";
 }elseif($cmd==='binding-proof'){
  $package=readObj($files.'/binding-'.$i.'.mrasimbinding');$issuer=unpackJson($package['localBindingIssuerWire']);
  $localWire=packJson(['body'=>$issuer['body'],'issuer_sig'=>$issuer['issuer_sig'],'node_sig'=>base64_encode(sodium_crypto_sign_detached(base64_decode($issuer['body']),$secret))]);
  $st=new BranchAuthorityState($db,$org,$root,$node,$pub,$seed);$summary=$st->stage($package['manifestWire'],$localWire);
  writePrivate($files.'/binding-proof-'.$i.'.mrasimbindproof',['bindingWire'=>$localWire,'summary'=>$summary,'summarySha256'=>hash('sha256',packJson($summary))]);echo "ENGINEERING FIXTURE: actual local physical binding staged, no activation\n";
 }elseif($cmd==='accept'){
  $package=readObj($files.'/grant-'.$i.'.mrasimgrant');$g=readObj($files.'/grant-'.$i.'.public.json');$center=base64_decode($g['centralPublicKey']);$topo=readObj($files.'/topology-'.$i.'.mrasimtopology');
  if($g['centralFingerprint']!==hash('sha256',$center)||$topo['node']!==$node||$topo['branch']!==$branch||$topo['root_public_key']!==$meta['root_public_key']||$topo['central_public_key']!==$g['centralPublicKey'])throw new RuntimeException('Fixture topology scope mismatch.');
  (new BranchActivationGrant($db,$org,$root,$node,$pub,$center,$seed))->stage($package['manifestWire'],$package['centralBindingWire'],$package['fenceWire'],$package['grantWire'],$seed);
  BranchRuntimeIdentity::stage($c,['v'=>1,'org'=>$org,'node'=>$node,'root_public'=>$meta['root_public_key'],'node_secret'=>base64_encode($secret),'manifest'=>$topo['manifest_wire'],'peers'=>[$topo['peer']]]);
  $accept=new BranchLocalActivationProof($db,$org,$root,$node,$pub,$secret,$center,$seed);$r=$accept->accept(file_get_contents($files.'/credential-'.$i.'.mrasimcred'));
  if($r['state']!=='ACTIVATION_RECORDED'||$r['login_enabled']!==false)throw new RuntimeException('Fixture unexpectedly active.');
  writePrivate($files.'/accept-'.$i.'.mrasimaccept',$accept->receiptWire());echo "ENGINEERING FIXTURE: actual local acceptance receipt signed; local login and writes remain disabled\n";
 }elseif($cmd==='verify-lease'){
  $initial=file_get_contents($files.'/lease-'.$i.'.mrasimlease');$renew=file_get_contents($files.'/renew-'.$i.'.mrasimlease');
  foreach([$initial,$renew] as $wire){$f=unpackJson($wire);if(!sodium_crypto_sign_verify_detached(base64_decode($f['sig']),base64_decode($f['body']),$root))throw new RuntimeException('Lease signature rejected.');}
  $v=unpackJson(base64_decode(unpackJson($renew)['body']));
  if($v['previous_lease_sha256']!==hash('sha256',$initial)||$v['sequence']!==2||$v['node']!==$node||$v['partition']!==$branch||$db->get('org_units',hex2bin($branch))['state']!=='RESTRICTED'||$db->get('users',hex2bin($staff))['state']==='ACTIVE'||$db->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1'"))throw new RuntimeException('Fixture received unexpected authority.');
  echo "ENGINEERING READ-ONLY: signed initial and successor files verify, branch remains restricted, no native or remote activation\n";
 }else throw new RuntimeException('Unknown fixture action.');
}finally{sodium_memzero($secret);}

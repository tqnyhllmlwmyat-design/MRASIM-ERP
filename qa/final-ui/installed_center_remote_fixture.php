<?php
declare(strict_types=1);
// ENGINEERING EXTERNAL FIXTURES ONLY. Exact installed PHP code with two
// disposable loopback MySQL servers on distinct ports. NO center connection,
// no center bootstrap, no local authority activation and no native/LAN proof.
$source=getenv('QA_INSTALLED_ROOT');$files=getenv('QA_CENTER_RECORD_PRIVATE');
if(!is_string($source)||!is_dir($source)||!is_string($files)||!is_dir($files))throw new RuntimeException('Exact installed root and private exchange required.');
require_once $source.'/app/Auth.php';
require_once $source.'/app/BranchNodeRegistration.php';
require_once $source.'/sync/BranchFreshSeed.php';
require_once $source.'/sync/BranchIntentSchema.php';
require_once $source.'/sync/BranchLocalCredential.php';
require_once $source.'/sync/BranchAuthorityState.php';
require_once $source.'/sync/BranchActivationGrant.php';
require_once $source.'/sync/BranchLocalActivationProof.php';
require_once $source.'/sync/BranchRuntimeIdentity.php';
$cmd=$argv[1]??'';$i=(int)($argv[2]??-1);umask(0077);
if($i<0||$i>1||!in_array($cmd,['identity','seed-import','credential-request','credential-stage','binding-request','binding-proof','accept','verify-initial','verify-lease'],true))throw new RuntimeException('Unknown external fixture action.');
function writePrivate(string $f,mixed $v):void{
 $raw=is_string($v)?$v:packJson($v);$tmp=$f.'.partial';
 if(file_exists($f)||file_put_contents($tmp,$raw,LOCK_EX)!==strlen($raw)||!rename($tmp,$f))throw new RuntimeException('Atomic external fixture file publication failed.');
 chmod($f,0600);
}
function signNode(array $v,string $secret):string{$raw=packJson($v);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$secret))]);}
function readObj(string $path):array{$v=unpackJson(file_get_contents($path));if(!$v)throw new RuntimeException('Fixture metadata missing.');return $v;}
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
$port=(int)getenv('QA_RECORD_BRANCH_PORT_'.($i+1));$password=getenv('QA_REMOTE_DB_PASSWORD');
if(!in_array($port,[44306,44307],true)||$port===43306||!is_string($password)||strlen($password)<24)throw new RuntimeException('Refuse non-disposable fixture database.');
$c=['db_dsn'=>'mysql:host=127.0.0.1;port='.$port.';dbname=transport;charset=utf8mb4','db_user'=>'fixture_qa','db_password'=>$password,'timezone'=>'UTC','currency'=>'USD','demo'=>false,'public_slug'=>'fixture-remote'];
$c['secret']=$n['local_app_key'];$c['storage']=$files.'/branch-storage-'.$i;if(!is_dir($c['storage']))mkdir($c['storage'],0700);
$db=new Database($c);$db->install();
// Disposable external fixture only: exact installed additive schema, no center/business mutation.
BranchIntentSchema::ensure($db);
if(BranchIntentSchema::status($db)!=='CURRENT'||count(MRASIM_ENTITIES)!==21||count(BranchIntentStore::tableNames())!==3)throw new RuntimeException('Exact 21+3 external fixture schema required.');
$meta=readObj($files.'/seed-'.$i.'.public.json');$root=base64_decode($meta['root_public_key']);$seedWire=file_get_contents($files.'/seed-'.$i.'.mrasimseed');$seed=hash('sha256',$seedWire);
if($seed!==$meta['sha256'])throw new RuntimeException('Seed download mismatch.');
try{
 if($cmd==='seed-import'){
  BranchFreshSeed::import($db,$seedWire,$seed,$org,$branch,$node,$secret,$root);
  echo "ENGINEERING FIXTURE: independently imported exact disabled seed on exact 21+3 schema\n";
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
 }elseif($cmd==='verify-initial'){
  $wire=file_get_contents($files.'/lease-'.$i.'.mrasimlease');$f=unpackJson($wire);$body=base64_decode($f['body'],true);$lease=unpackJson($body);
  if(!sodium_crypto_sign_verify_detached(base64_decode($f['sig'],true),$body,$root)||$lease['partition']!==$branch||$lease['node']!==$node||$db->get('org_units',hex2bin($branch))['state']!=='RESTRICTED'||$db->get('users',hex2bin($staff))['state']==='ACTIVE'||$db->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1'"))throw new RuntimeException('Fixture initial lease or quarantine rejected.');
  echo "ENGINEERING FIXTURE: initial signed lease verified; local login and writes remain disabled\n";
 }elseif($cmd==='verify-lease'){
  $initial=file_get_contents($files.'/lease-'.$i.'.mrasimlease');$renew=file_get_contents($files.'/renew-'.$i.'.mrasimlease');
  foreach([$initial,$renew] as $wire){$f=unpackJson($wire);if(!sodium_crypto_sign_verify_detached(base64_decode($f['sig']),base64_decode($f['body']),$root))throw new RuntimeException('Lease signature rejected.');}
  $v=unpackJson(base64_decode(unpackJson($renew)['body']));
  if($v['previous_lease_sha256']!==hash('sha256',$initial)||$v['sequence']!==2||$v['node']!==$node||$v['partition']!==$branch||$db->get('org_units',hex2bin($branch))['state']!=='RESTRICTED'||$db->get('users',hex2bin($staff))['state']==='ACTIVE'||$db->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1'"))throw new RuntimeException('Fixture received unexpected authority.');
  echo "ENGINEERING READ-ONLY: signed initial and successor files verify, branch remains restricted, no native or remote activation\n";
 }else throw new RuntimeException('Unknown fixture action.');
}finally{sodium_memzero($secret);}


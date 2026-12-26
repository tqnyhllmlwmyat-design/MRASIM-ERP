<?php
declare(strict_types=1);
/** Private Windows CLI maintenance only. Never called by public PHP routes. */
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows')exit(2);
ini_set('display_errors','0');ini_set('log_errors','0');error_reporting(0);
require_once __DIR__.'/../sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/../sync/BranchImportedSeedEvidence.php';

function renewReject():never{throw new InvalidArgumentException('Native branch maintenance rejected.');}
function renewFields(array $v,array $expected):void{$keys=array_keys($v);sort($keys);sort($expected);if($keys!==$expected)renewReject();}
function renewDigest(mixed $v):string{if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))renewReject();return $v;}
function renewFile(string $path,int $max):string{
 if(is_link($path)||!is_file($path)||filesize($path)>$max)renewReject();
 $s=file_get_contents($path,false,null,0,$max+1);if(!is_string($s)||strlen($s)>$max)renewReject();return $s;
}
function renewAbsent(string $path):void{if(file_exists($path)||is_link($path))renewReject();}
function renewJson(string $raw,bool $canonical=false):array{
 $d=json_decode($raw,true,20,JSON_THROW_ON_ERROR);
 if(!is_array($d)||($canonical&&packJson($d)!==$raw))renewReject();return $d;
}
function renewCertWindow(BranchRuntimeIdentity $identity,int $expiry):void{
 $p=$identity->peers()[$identity->node()];$now=time();
 foreach(['ca','leaf'] as $field){
  $cert=openssl_x509_parse($p[$field]);
  if(!is_array($cert)||!is_int($cert['validFrom_time_t']??null)||!is_int($cert['validTo_time_t']??null)||
     $cert['validFrom_time_t']>$now||$cert['validTo_time_t']<=$now||$expiry>$cert['validTo_time_t'])renewReject();
 }
}
function renewPublished(string $root,string $storage,BranchRuntimeIdentity $id,array $prep):array{
 foreach(['branch-seed.pending','recovery.pending','installation.json.pending','server-cert.pending','connected-workstation.json'] as $f)renewAbsent($root.'/'.$f);
 renewAbsent($storage.'/.migration-quarantine');
 // Worker stop marker is created by actual managed lifecycle and must remain
 // until the verified post-renewal restart, not removed by PHP.
 renewFile($root.'/.branch-sync-stop',128);
 $raw=renewFile($storage.'/branch-release.json',65536);
 $done=renewFile($storage.'/branch-release-complete.json',64);
 if(!hash_equals(hash('sha256',$raw),renewDigest($done)))renewReject();
 $release=renewJson($raw);
 renewFields($release,['v','org','branch','node','seed_sha256','topology_sha256','lease_sha256','app_key_sha256','local_ip','pin','logo_sha256','profile_sha256','profile_json']);
 if($release['v']!==1)renewReject();
 foreach(['org','branch','node','seed_sha256','topology_sha256','lease_sha256','app_key_sha256'] as $key)
  if($release[$key]!==$prep[$key])renewReject();
 if(!is_string($release['profile_json'])||
    !hash_equals(hash('sha256',$release['profile_json']),renewDigest($release['profile_sha256'])))renewReject();
 $original=renewJson($release['profile_json']);
 renewFields($original,['orgId','branchId','independentBranch','name','logo','endpoint','pin','nextVersion','requestedMode','activeMode']);
 $p=renewJson(renewFile($root.'/installation.json',32768));
 renewFields($p,array_keys($original));
 if($original['nextVersion']!==1||!is_int($p['nextVersion'])||$p['nextVersion']<1)renewReject();
 // Android APK export can advance its build number, but no other released
 // profile field can change here. Original publication bytes remain anchored.
 foreach($original as $key=>$value)if($key!=='nextVersion'&&$p[$key]!==$value)renewReject();
 if(!is_string($p['name'])||$p['name']===''||!is_string($p['logo'])||!($logo=realpath($p['logo']))||!($expectedLogo=realpath($root.'/logo.png'))||
    strcasecmp($logo,$expectedLogo)!==0||is_link($p['logo'])||
    !hash_equals(hash('sha256',renewFile($logo,10485760)),renewDigest($release['logo_sha256'])))renewReject();
 if(($p['independentBranch']??null)!==true||($p['orgId']??null)!==$id->organization()||($p['branchId']??null)!==$id->partition()||
    ($p['requestedMode']??null)!=='LOCAL'||($p['activeMode']??null)!=='LOCAL'||!is_string($p['endpoint']??null)||!is_string($p['pin']??null))
   renewReject();
 $u=parse_url($p['endpoint']);$host=is_array($u)?($u['host']??''):'';
 if(!is_array($u)||($u['scheme']??null)!=='https'||($u['port']??null)!==43790||($u['path']??'/')!=='/'||
    array_intersect(['user','pass','query','fragment'],array_keys($u))||
    !is_string($host)||filter_var($host,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4)===false||
    !preg_match('/\A(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)/',$host)||$release['local_ip']!==$host||$release['pin']!==$p['pin'])
   renewReject();
 $leaf=openssl_x509_read(renewFile($root.'/server.crt',1048576));
 if(!$leaf||!hash_equals(base64_encode(openssl_x509_fingerprint($leaf,'sha256',true)),$p['pin']))renewReject();
 return $p;
}
$q=null;$config=null;$secret=null;$password=null;$lock=null;$result=null;$code=1;$phase='ENTRY';
try{
 if($argc!==2||!in_array($argv[1],['renewal-status','renewal-inspect','renewal-commit','repair-inspect','repair-commit','external-repair-inspect','external-repair-commit'],true))renewReject();
 $action=$argv[1];$q=renewJson(stream_get_contents(STDIN,65537));
 $fields=['dataRoot'];
 if(in_array($action,['renewal-inspect','renewal-commit'],true))$fields=array_merge($fields,['leasePath','leaseSha256']);
 if($action==='renewal-commit')$fields[]='confirmed';
 if($action==='repair-commit')$fields=array_merge($fields,['sequence','receiptSha256','confirmed']);
 if($action==='external-repair-commit')$fields=array_merge($fields,['user','sequence','anchorSha256','confirmed']);
 renewFields($q,$fields);
 if(in_array($action,['renewal-commit','repair-commit','external-repair-commit'],true)&&$q['confirmed']!==true)renewReject();
 if(!is_string($q['dataRoot']))renewReject();
 $root=realpath($q['dataRoot']);$default=realpath(getenv('LOCALAPPDATA').'/MRASIM');
 if(!$root||!$default||strcasecmp($root,$default)!==0||is_link($q['dataRoot']))renewReject();
 $storage=realpath($root.'/storage');
 if(!$storage||is_link($root.'/storage'))renewReject();
 $phase='LOCK';$lockPath=$storage.'/.maintenance.lock';
 if(is_link($lockPath)||(file_exists($lockPath)&&!is_file($lockPath)))renewReject();
 $lock=fopen($lockPath,'c+b');if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))renewReject();
 $phase='LOCAL_KEY';$password=getenv('MRASIM_DB_PASSWORD');
 if(!is_string($password)||!preg_match('/\A[a-f0-9]{64}\z/D',$password)||getenv('MRASIM_APP_KEY')!==false)renewReject();
 $secret=renewFile($storage.'/app.key',64);renewDigest($secret);
 $phase='PREPARATION';$prep=renewJson(renewFile($storage.'/branch-activation-preparation.json',8192),true);
 renewFields($prep,['v','org','branch','node','seed_sha256','root_key_sha256','central_key_sha256','topology_sha256','lease_sha256','app_key_sha256']);
 if($prep['v']!==1||!hash_equals(hash('sha256',$secret),renewDigest($prep['app_key_sha256'])))renewReject();
 foreach(['seed_sha256','root_key_sha256','central_key_sha256','topology_sha256','lease_sha256'] as $k)renewDigest($prep[$k]);
 $config=['db_dsn'=>'mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4','db_user'=>'mrasim_app','db_password'=>$password,'storage'=>$storage,'secret'=>$secret];
 $phase='IDENTITY';$identity=BranchRuntimeIdentity::load($config);
 if(!$identity||$identity->partition()===$identity->organization()||$identity->organization()!==$prep['org']||
    $identity->partition()!==$prep['branch']||$identity->node()!==$prep['node']||
    !hash_equals(hash('sha256',$identity->rootPublic()),$prep['root_key_sha256']))renewReject();
 $peer=$identity->peers()[$identity->node()]??null;
 if(!$peer||!hash_equals(hash('sha256',$peer['profile']->peerKey()),$prep['central_key_sha256']))renewReject();
 $phase='PUBLICATION';renewPublished($root,$storage,$identity,$prep);
 $phase='PHYSICAL_DB';$db=new Database($config);$actual=$db->one('SELECT @@datadir AS root,@@server_uuid AS server_uuid,DATABASE() AS database_name');
 if(!$actual||!($dbRoot=realpath($actual['root']))||!($expectedRoot=realpath($root.'/mysql-data'))||
    strcasecmp($dbRoot,$expectedRoot)!==0||$actual['database_name']!=='mrasim')renewReject();
 migrationAssertNotRetired($db);
 $phase='SEED';$seed=BranchImportedSeedEvidence::verify($db,$identity->organization(),$identity->node(),$identity->rootPublic(),$identity->nodePublic(),$prep['seed_sha256']);
 if($seed['branch']!==$identity->partition())renewReject();
 $phase='INITIAL_MARKER';$row=$db->one("SELECT event_details FROM audit_events WHERE org_id=? AND result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1' AND created_actor='sync-local-runtime-activation:v1'",
     [bytes(requireId($identity->organization()))]);
 $e=$row?unpackJson($row['event_details']):[];
 if(!is_string($e['lease_wire']??null)||!hash_equals(hash('sha256',$e['lease_wire']),$prep['lease_sha256']))renewReject();
 $phase='LEASE_VERIFICATION';$engine=new BranchLocalRuntimeActivation($db,$identity,$prep['seed_sha256']);
 if($action==='renewal-status')$result=$engine->renewalStatus();
 elseif($action==='repair-inspect')$result=$engine->inspectLatestAnchorRepair();
 elseif($action==='repair-commit'){
  if(!is_int($q['sequence'])||$q['sequence']<2)renewReject();
  $result=$engine->repairLatestAnchor($q['sequence'],renewDigest($q['receiptSha256']));
 }elseif($action==='external-repair-inspect'){
  $result=$engine->inspectLatestExternalAnchorRepair();
 }elseif($action==='external-repair-commit'){
  if(!is_string($q['user'])||!preg_match('/\A[a-f0-9]{32}\z/D',$q['user'])||!is_int($q['sequence'])||$q['sequence']<1||$q['sequence']>1024)renewReject();
  $result=$engine->repairExternalAnchor($q['user'],$q['sequence'],renewDigest($q['anchorSha256']));
 }else{
  $wire=renewFile($q['leasePath'],32768);
  if(!hash_equals(hash('sha256',$wire),renewDigest($q['leaseSha256'])))renewReject();
  $review=$engine->inspectRenewal($wire);renewCertWindow($identity,$review['expires_at']);
  if($action==='renewal-inspect')$result=$review;
  else{
   $phase='RENEWAL_COMMIT';$result=$engine->renew($wire);
   // Reopen on a wholly new verified physical connection; the expired
   // previous guard is never rebound. No session or web server started here.
   $phase='FRESH_BOOTSTRAP';$fresh=new Database($config);$verified=(new BranchLocalRuntimeActivation($fresh,$identity,$prep['seed_sha256']))->renewalStatus();
   if(!$verified['lease_live']||$verified['lease_sha256']!==$result['lease_sha256']||$verified['expires_at']!==$result['expires_at'])renewReject();
   $runtime=BranchRuntimeBootstrap::open($fresh);
   if(!$runtime||$runtime->mode()!=='BRANCH_ACTIVE'||$runtime->leaseExpiry()!==$result['expires_at']||
      !($runtime->sender() instanceof BranchRuntimeSender))renewReject();
   $result+=['bootstrap_verified'=>true,'sender_bound'=>true,'lease_live'=>true];
  }
 }
 if(in_array($action,['external-repair-inspect','external-repair-commit'],true)){
  $expectedState=$action==='external-repair-inspect'?'EXTERNAL_ANCHOR_REPAIR_VERIFIED':'EXTERNAL_ANCHOR_REPAIRED';
  if(($result['state']??null)!==$expectedState||($result['write_authority']??null)!==false||($result['replication_enabled']??null)!==false||($result['login_enabled']??null)!==false||
     !is_string($result['user']??null)||!preg_match('/\A[a-f0-9]{32}\z/D',$result['user'])||!is_int($result['sequence']??null)||$result['sequence']<1||$result['sequence']>1024)renewReject();
  renewDigest($result['anchor_sha256']??null);renewDigest($result['lease_sha256']??null);
  if($action==='external-repair-commit'&&($result['user']!==$q['user']||$result['sequence']!==$q['sequence']||!hash_equals($result['anchor_sha256'],$q['anchorSha256'])))renewReject();
 }
 // Recheck ordinary publication still exact; nothing clears any marker.
 renewPublished($root,$storage,$identity,$prep);
 echo packJson($result+['server_uuid'=>$actual['server_uuid'],'database_name'=>$actual['database_name'],'service_started'=>false]).PHP_EOL;
 $code=0;
}catch(Throwable $e){fwrite(STDERR,"Native branch renewal or anchor verification rejected; phase=".$phase."; data preserved.".PHP_EOL);}
finally{
 if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}
 if(is_string($secret))sodium_memzero($secret);
 unset($q,$config,$password,$identity,$db,$fresh,$engine,$runtime);
}
exit($code);

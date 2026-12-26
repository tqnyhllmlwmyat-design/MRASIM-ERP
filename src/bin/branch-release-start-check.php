<?php
declare(strict_types=1);
// Internal native explicit release startup, never an HTTP route. Rebind
// actual authenticated branch runtime after marker removal before CGI starts.
ini_set('display_errors','0');ini_set('log_errors','0');error_reporting(0);
if(PHP_OS_FAMILY!=='Windows'||PHP_SAPI!=='cli'||$argc!==1)exit(2);
$lock=null;
try{
 require_once __DIR__.'/../sync/BranchRuntimeBootstrap.php';
 $config=require __DIR__.'/../app/config.php';$storage=realpath((string)($config['storage']??''));$root=realpath(getenv('LOCALAPPDATA').'/MRASIM');
 if(!$storage||!$root||strcasecmp(dirname($storage),$root)!==0||strcasecmp(basename($storage),'storage')!==0)throw new RuntimeException();
 $read=static function(string $p,int $max=32768):string{if(!is_file($p)||is_link($p)||filesize($p)>$max)throw new RuntimeException();$s=file_get_contents($p);if(!is_string($s)||$s==='')throw new RuntimeException();return $s;};
 foreach([$root.'/branch-seed.pending',$root.'/recovery.pending',$root.'/installation.json.pending',$root.'/connected-workstation.json',$root.'/server-cert.pending',$storage.'/.migration-quarantine',$storage.'/branch-release-complete.json'] as $blocked)if(file_exists($blocked)||is_link($blocked))throw new RuntimeException();
 $journal=json_decode($read($storage.'/branch-release.json'),true,10,JSON_THROW_ON_ERROR);
 $profile=$read($root.'/installation.json');$prep=json_decode($read($storage.'/branch-activation-preparation.json',8192),true,10,JSON_THROW_ON_ERROR);
 if(!is_array($journal)||!is_array($prep)||$journal['profile_json']!==$profile||$journal['profile_sha256']!==hash('sha256',$profile))throw new RuntimeException();
 foreach(['org','branch','node','seed_sha256','topology_sha256','lease_sha256','app_key_sha256'] as $field)if(!is_string($journal[$field]??null)||($prep[$field]??null)!==$journal[$field])throw new RuntimeException();
 if(hash('sha256',$read($storage.'/app.key',64))!==$journal['app_key_sha256']||hash('sha256',$read($root.'/logo.png',1048576))!==$journal['logo_sha256'])throw new RuntimeException();
 $cert=openssl_x509_read($read($root.'/server.crt'));if(!$cert||base64_encode(openssl_x509_fingerprint($cert,'sha256',true))!==$journal['pin'])throw new RuntimeException();
 $path=$storage.'/.maintenance.lock';if(is_link($path))throw new RuntimeException();$lock=fopen($path,'c+b');if(!$lock||!flock($lock,LOCK_SH|LOCK_NB))throw new RuntimeException();
 $db=new Database($config);$physical=$db->one('SELECT @@datadir AS root,DATABASE() AS database_name');
 if(!$physical||strcasecmp((string)realpath($physical['root']),(string)realpath($root.'/mysql-data'))!==0||$physical['database_name']!=='mrasim')throw new RuntimeException();
 $runtime=BranchRuntimeBootstrap::open($db);
 if(!$runtime||$runtime->mode()!=='BRANCH_ACTIVE'||$runtime->identity()->organization()!==$journal['org']||$runtime->identity()->partition()!==$journal['branch']||$runtime->identity()->node()!==$journal['node']||!($runtime->sender() instanceof BranchRuntimeSender)||$runtime->leaseExpiry()<=time())throw new RuntimeException();
 $rows=$db->all("SELECT event_details FROM audit_events WHERE org_id=? AND result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1' AND created_actor='sync-local-runtime-activation:v1' LIMIT 2",[bytes(requireId($journal['org']))]);
 $details=count($rows)===1?unpackJson($rows[0]['event_details']):null;
 if(!is_array($details)||!is_string($details['lease_wire']??null)||hash('sha256',$details['lease_wire'])!==$journal['lease_sha256']||$db->one("SELECT id FROM auth_records WHERE credential_kind='SESSION' LIMIT 1"))throw new RuntimeException();
 echo 'BRANCH_RELEASE_START_VERIFIED'.PHP_EOL;
 exit(0);
}catch(Throwable $e){exit(1);}finally{if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}}

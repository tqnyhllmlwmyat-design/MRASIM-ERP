<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(1);
require_once __DIR__.'/../app/Seed.php';
require_once __DIR__.'/../app/MobileConnectionProfile.php';
require_once __DIR__.'/../app/MigrationControl.php';
require_once __DIR__.'/../sync/BranchIntentSchema.php';
try{
 $encoded=getenv('MRASIM_PROVISION_B64');
 if($encoded!==false){putenv('MRASIM_PROVISION_B64'); unset($_ENV['MRASIM_PROVISION_B64'],$_SERVER['MRASIM_PROVISION_B64']); $input=base64_decode($encoded,true); unset($encoded);}
 else {$input=stream_get_contents(STDIN);}
 if(!is_string($input)||strlen($input)>65536)throw new RuntimeException('Invalid provisioning envelope.');
 if(str_starts_with($input,"\xEF\xBB\xBF"))$input=substr($input,3);
 try { $in=json_decode($input,true,10,JSON_THROW_ON_ERROR); } catch(JsonException $e) { throw new RuntimeException('Invalid provisioning JSON: '. $e->getMessage(),0,$e); }
 if(!is_array($in))throw new RuntimeException('Invalid provisioning input structure.');
 unset($input);
 foreach(['name','branch','owner','username','password'] as $field){if(!isset($in[$field])||!is_string($in[$field]))throw new RuntimeException('Missing provisioning field: '.$field);}
 $mode=$in['mode']??'LOCAL';if(!in_array($mode,['LOCAL','HYBRID'],true))throw new RuntimeException('Cloud-only requires existing server enrollment.');
 $cloud='';if($mode==='HYBRID'){$cloud=MobileConnectionProfile::endpoint($in['cloud_url']??'');if(parse_url($cloud,PHP_URL_PORT)!==null&&parse_url($cloud,PHP_URL_PORT)!==443)throw new RuntimeException('Cloud HTTPS port must be 443');}
 $resume=($in['resume']??false)===true;
 $branch=label($in['branch'],180); $name=label($in['name'],180); $owner=['email'=>authNormalizedEmail($in['username']),'name'=>label($in['owner'],160),'password'=>authNewPassword($in['password'])];
 $setup=['branch'=>$branch,'branch_code'=>'MAIN','mode'=>strtolower($mode),'force_password'=>($in['force_password']??false)===true];
 $setup['city']=label($in['city']??'',250,false);
 if (array_key_exists('modules',$in)) {
  if (!is_array($in['modules'])) throw new Fault(422,'خيارات الوحدات غير صالحة.');
  $setup['modules']=moduleChoices($in['modules'],['customers'=>false,'suppliers'=>false]);
 }
 unset($in);
 $c=require __DIR__.'/../app/config.php';
 if(!str_starts_with($c['db_dsn'],'mysql:'))throw new RuntimeException('MySQL required');
 $dir=$c['storage'];if(!is_dir($dir)&&!mkdir($dir,0700,true))throw new RuntimeException('storage');
 $lock=fopen($dir.'/install.lock','c');if(!$lock||!flock($lock,LOCK_EX))throw new RuntimeException('lock');
 if($c['secret']===''){$c['secret']=bin2hex(random_bytes(32));if(file_put_contents($dir.'/app.key',$c['secret'],LOCK_EX)===false)throw new RuntimeException('key');}
 $db=new Database($c);$db->install();migrationAssertActive($db);
 BranchIntentSchema::ensure($db); // existing setup-only schema privilege, before local owner commit and revoke
 $existing=$db->one("SELECT id, display_name FROM org_units WHERE unit_kind='ORG' LIMIT 1");
 if($existing){
  if(!$resume)throw new RuntimeException('Database already initialized; use recovery rather than overwrite.');
  $u=$db->one('SELECT * FROM users WHERE email_normalized=?',[$owner['email']]);
  $first=$db->one("SELECT * FROM org_units WHERE org_id=? AND unit_kind='BRANCH' AND unit_code='MAIN'",[bytes($existing['id'])]);
  $grant=$u?$db->one("SELECT g.id FROM role_grants g JOIN roles r ON r.id=g.role_id WHERE g.org_id=? AND g.user_id=? AND g.unit_id=? AND g.state='ACTIVE' AND r.role_code='OWNER' AND r.state='ACTIVE'",[bytes($existing['id']),bytes($u['id']),bytes($existing['id'])]):null;
  $plan=migrationPlan($db,$existing['id']);
  $matchesModules=!isset($setup['modules'])||moduleFlags($db->get('org_units',$existing['id']))===$setup['modules'];
  $matchesCity=$first && (unpackJson($first['public_contact'])['address_text']??'')===$setup['city'];
  if(!$matchesModules||!$matchesCity||!$u||$u['state']!=='ACTIVE'||!$grant||!authPasswordMatches($db,$u,$owner['password'])||$existing['display_name']!==$name||!$first||$first['display_name']!==$branch||$plan['requested_mode']!==$mode||$plan['cloud_url']!==$cloud)throw new RuntimeException('Resume identity or credentials do not match; no data changed.');
  migrationAssertActive($db);
  echo packJson(['id'=>hex($existing['id']),'created'=>false,'resumed'=>true]).PHP_EOL;exit(0);
 }
 $id=$db->tx(null,function()use($db,$owner,$name,$setup,$mode,$cloud){
  $id=initializeMrasim($db,$owner,$name,false,$setup); $raw=requireId($id['id']);
  if($mode==='HYBRID'){
   $plan=['revision'=>1,'active_mode'=>'LOCAL','requested_mode'=>'HYBRID','status'=>'AWAITING_MIGRATION_VERIFICATION','cloud_url'=>$cloud,'sync_seconds'=>60];
   audit($db,'MIGRATION_EVENT',$raw,$raw,'setup:install',$plan,['result_code'=>'DEPLOYMENT_PLAN','reason_code'=>'0000000001']);
  }
  return $id;
 });
 echo packJson($id).PHP_EOL;
}catch(Throwable $e){fwrite(STDERR,$e->getMessage().PHP_EOL);exit(1);}

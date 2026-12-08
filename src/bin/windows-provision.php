<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(1);
require_once __DIR__.'/../app/Seed.php';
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
 $branch=label($in['branch'],180); $name=label($in['name'],180); $owner=['email'=>authNormalizedEmail($in['username']),'name'=>label($in['owner'],160),'password'=>authNewPassword($in['password'])]; unset($in);
 $c=require __DIR__.'/../app/config.php';
 if(!str_starts_with($c['db_dsn'],'mysql:'))throw new RuntimeException('MySQL required');
 $dir=$c['storage'];if(!is_dir($dir)&&!mkdir($dir,0700,true))throw new RuntimeException('storage');
 $lock=fopen($dir.'/install.lock','c');if(!$lock||!flock($lock,LOCK_EX))throw new RuntimeException('lock');
 if($c['secret']===''){$c['secret']=bin2hex(random_bytes(32));if(file_put_contents($dir.'/app.key',$c['secret'],LOCK_EX)===false)throw new RuntimeException('key');}
 $db=new Database($c);$db->install();
 $existing=$db->one("SELECT id, display_name FROM org_units WHERE unit_kind='ORG' LIMIT 1");
 if($existing){throw new RuntimeException('Database already initialized; use recovery rather than overwrite.');}
 $id=$db->tx(null,function()use($db,$owner,$name,$branch){
  $id=initializeMrasim($db,$owner,$name,false); $raw=requireId($id['id']);
  $db->insert('org_units',['org_id'=>$raw,'parent_id'=>$raw,'unit_kind'=>'BRANCH','unit_code'=>'MAIN','display_name'=>$branch,'state'=>'ACTIVE','public_listing'=>0],'setup:install'); return $id;
 });
 echo packJson($id).PHP_EOL;
}catch(Throwable $e){fwrite(STDERR,$e->getMessage().PHP_EOL);exit(1);}

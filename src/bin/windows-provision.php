<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(1);
require_once __DIR__.'/../app/Seed.php';
try{
 $input = stream_get_contents(STDIN);
 try { $in=json_decode($input,true,10,JSON_THROW_ON_ERROR); } catch(JsonException $e) { throw new RuntimeException('Invalid provisioning JSON ('.strlen($input).' bytes).',0,$e); }
 if(!is_array($in))throw new RuntimeException('Invalid provisioning input structure.');
 unset($input);
 $c=require __DIR__.'/../app/config.php';
 if(!str_starts_with($c['db_dsn'],'mysql:'))throw new RuntimeException('MySQL required');
 $dir=$c['storage'];if(!is_dir($dir)&&!mkdir($dir,0700,true))throw new RuntimeException('storage');
 $lock=fopen($dir.'/install.lock','c');if(!$lock||!flock($lock,LOCK_EX))throw new RuntimeException('lock');
 if($c['secret']===''){$c['secret']=bin2hex(random_bytes(32));if(file_put_contents($dir.'/app.key',$c['secret'],LOCK_EX)===false)throw new RuntimeException('key');}
 $db=new Database($c);$db->install();
 $existing=$db->one("SELECT id, display_name FROM org_units WHERE unit_kind='ORG' LIMIT 1");
 if($existing){throw new RuntimeException('Database already initialized; use recovery rather than overwrite.');}
 $id=initializeMrasim($db,['email'=>authNormalizedEmail($in['username']),'name'=>label($in['owner'],160),'password'=>authNewPassword($in['password'])],label($in['name'],180),false);
 $raw=requireId($id['id']);
 $db->tx($raw,function()use($db,$raw,$in){$db->insert('org_units',['org_id'=>$raw,'parent_id'=>$raw,'unit_kind'=>'BRANCH','unit_code'=>'MAIN','display_name'=>label($in['branch'],180),'state'=>'ACTIVE','public_listing'=>0],'setup:install');});
 echo packJson($id).PHP_EOL;
}catch(Throwable $e){fwrite(STDERR,$e->getMessage().PHP_EOL);exit(1);}

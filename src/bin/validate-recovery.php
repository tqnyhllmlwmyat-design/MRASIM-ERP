<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!in_array($argc,[2,3],true))exit(2);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/../app/MigrationControl.php';
require_once __DIR__.'/../sync/BranchIntentSchema.php';
try{
 $config=require __DIR__.'/../app/config.php';$db=new Database($config);migrationAssertActive($db);
 if(!$db->mysql||strlen($config['secret'])<32)throw new RuntimeException('Invalid database or encryption key');
 $settings=json_decode(preg_replace('/^\xEF\xBB\xBF/','',file_get_contents($argv[1])),true,20,JSON_THROW_ON_ERROR);
 $orgs=$db->all("SELECT * FROM org_units WHERE unit_kind='ORG'");
 if(count($orgs)!==1||hex($orgs[0]['id'])!==$settings['orgId'])throw new RuntimeException('Organization identity mismatch');
 $org=$orgs[0]['id'];
 $shape=BranchIntentSchema::status($db);
 if($shape==='PARTIAL')throw new RuntimeException('Incomplete restored technical journal schema.');
 $expectedJournal=null;
 if($argc===3){
  $root=dirname($config['storage']);$known=$root.'/restore-import/intent-journal.json';$actual=realpath($argv[2]);
  if(!$actual||!is_file($known)||is_link($known)||strcasecmp($actual,realpath($known)?:'')!==0||filesize($known)>4096)
   throw new RuntimeException('Invalid technical journal evidence path.');
  $expectedJournal=json_decode(file_get_contents($known),true,12,JSON_THROW_ON_ERROR);
  if(!is_array($expectedJournal))throw new RuntimeException('Invalid technical journal evidence.');
 }
 $keys=$db->all("SELECT table_name AS t,constraint_name AS c,column_name AS col,referenced_table_name AS rt,referenced_column_name AS rc FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND referenced_table_schema=DATABASE() ORDER BY table_name,constraint_name,ordinal_position");
 $groups=[];foreach($keys as $k)$groups[$k['t'].'/'.$k['c']][]=$k;
 $ident=static function(string $v):string{if(!preg_match('/\A[a-zA-Z0-9_]+\z/D',$v))throw new RuntimeException('Invalid schema identifier');return chr(96).$v.chr(96);};
 foreach($groups as $g){
  $joins=[];$nonnull=[];foreach($g as $k){$joins[]='a.'.$ident($k['col']).'=b.'.$ident($k['rc']);$nonnull[]='a.'.$ident($k['col']).' IS NOT NULL';}
  $q='SELECT 1 FROM '.$ident($g[0]['t']).' a WHERE '.implode(' AND ',$nonnull).' AND NOT EXISTS(SELECT 1 FROM '.$ident($g[0]['rt']).' b WHERE '.implode(' AND ',$joins).') LIMIT 1';
  if($db->one($q))throw new RuntimeException('Broken foreign key '.$g[0]['c']);
 }
 $root=dirname($config['storage']);$cert=openssl_x509_read(file_get_contents($root.'/server.crt'));$key=openssl_pkey_get_private(file_get_contents($root.'/server.key'));
 if(!$cert||!$key||!openssl_x509_check_private_key($cert,$key)||!hash_equals(base64_encode(openssl_x509_fingerprint($cert,'sha256',true)),$settings['pin']))throw new RuntimeException('TLS identity mismatch');
 foreach($db->all("SELECT storage_key,size_bytes,sha256_digest,state FROM attachments WHERE state IN ('PENDING_SCAN','CLEAN','ARCHIVED')") as $r){
  if(!preg_match('/\A[a-f0-9]{48}\z/D',$r['storage_key']))throw new RuntimeException('Invalid attachment key');
  $p=$config['storage'].'/files/'.$r['storage_key'];if(!is_file($p)&&$r['state']==='ARCHIVED')continue;
  if(!is_file($p)||is_link($p)||($r['size_bytes']!==null&&filesize($p)!==(int)$r['size_bytes'])||($r['sha256_digest']!==null&&!hash_equals(bin2hex($r['sha256_digest']),hash_file('sha256',$p))))throw new RuntimeException('Attachment recovery mismatch');
 }
 $owner=$db->one("SELECT u.id FROM users u JOIN role_grants g ON g.user_id=u.id JOIN roles r ON r.id=g.role_id JOIN auth_records a ON a.user_id=u.id WHERE g.org_id=? AND g.state='ACTIVE' AND r.role_code='OWNER' AND u.state='ACTIVE' AND a.credential_kind='PASSWORD' AND a.state='ACTIVE' LIMIT 1",[bytes($org)]);
 if(!$owner)throw new RuntimeException('No active owner credential');
 // Old standalone backup: add only the three empty journals under recovery setup privileges.
 // New snapshot: strict exact row/count SHA; do not create or modify a journal.
 BranchIntentSchema::recover($db,$expectedJournal);
 $db->tx($org,function()use($db,$org){
  foreach($db->all("SELECT * FROM auth_records WHERE state='ACTIVE' AND credential_kind IN ('SESSION','PASSWORD_RESET','EMAIL_VERIFY','PHONE_OTP','WEBAUTHN_CHALLENGE','OIDC_STATE')") as $r)$db->update('auth_records',$r,['state'=>'REVOKED','revoked_at'=>utc()],'setup:recovery');
  audit($db,'MIGRATION_EVENT',$org,$org,'setup:recovery',['action'=>'server.restore','table_count'=>count(MRASIM_ENTITIES)]);
 });
 echo "Restored organization, schema, foreign keys, owner, attachments and TLS identity validated.\n";
}catch(Throwable $e){fwrite(STDERR,$e->getMessage().PHP_EOL);exit(1);}

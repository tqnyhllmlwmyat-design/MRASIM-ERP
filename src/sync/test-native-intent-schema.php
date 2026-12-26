<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
if(!is_file(__DIR__.'/BranchFreshSeed.php'))throw new RuntimeException('RED: fresh-only sealed seed not implemented');
require_once __DIR__.'/BranchFreshSeed.php';
require_once __DIR__.'/../app/Modules.php';
require_once __DIR__.'/BranchIntentStore.php';

function check(bool $condition,string $name):void{if(!$condition)throw new RuntimeException($name);echo "PASS $name\n";}
function reject(callable $f,string $name):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $name\n";return;}throw new RuntimeException('Expected rejection: '.$name);}
function openDb(string $port):Database{
 if(!ctype_digit($port))throw new RuntimeException('MySQL test port missing');
 return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]);
}
function num(Database $db,string $table):int{return (int)$db->one("SELECT COUNT(*) AS n FROM `$table`")['n'];}
$a=openDb((string)getenv('SYNC_QA_PORT_A'));$b=openDb((string)getenv('SYNC_QA_PORT_B'));
check($a->one('SELECT @@server_uuid AS u')['u']!==$b->one('SELECT @@server_uuid AS u')['u'],'independent MySQL servers');
$a->install();$b->install();
$org=newId();$branch=newId();$sibling=newId();$node=hex(newId());$user=newId();$otherUser=newId();$role=newId();$otherRole=newId();$perm=newId();$grant=newId();
$root=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$rootPub=sodium_crypto_sign_publickey_from_secretkey($root);
$receiver=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$receiverPub=sodium_crypto_sign_publickey_from_secretkey($receiver);
$wrongReceiver=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
$a->tx(null,function()use($a,$org,$branch,$sibling,$user,$otherUser,$role,$otherRole,$perm,$grant){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'FRESHQA','display_name'=>'Seed organization','public_slug'=>'fresh-seed-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30,'public_contact'=>['display_phone'=>'SYNTHETIC-private-contact']], 'fixture');
 foreach([[$branch,'A'],[$sibling,'B']] as [$id,$code])$a->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
 foreach([[$user,'Approved branch employee'],[$otherUser,'Sibling employee']] as [$id,$name]){
  $a->insert('users',['id'=>$id,'display_name'=>$name,'email_normalized'=>hex($id).'@example.test','state'=>'ACTIVE','locale'=>'ar','auth_epoch'=>21],'fixture');
  $a->insert('auth_records',['user_id'=>$id,'credential_kind'=>'PASSWORD','issuer_key'=>'LOCAL','secret_digest'=>'SYNTHETIC-PASSWORD-DIGEST','state'=>'ACTIVE'],'fixture');
 }
 foreach([[$role,'BRANCH_A'],[$otherRole,'BRANCH_B']] as [$id,$code])$a->insert('roles',['id'=>$id,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],'fixture');
 $a->insert('role_permissions',['id'=>$perm,'org_id'=>$org,'role_id'=>$role,'permission_code'=>'bookings','state'=>'ENABLED'],'fixture');
 foreach([[$grant,$branch,$user,$role],[newId(),$sibling,$otherUser,$otherRole]] as [$id,$unit,$usr,$r])$a->insert('role_grants',['id'=>$id,'org_id'=>$org,'unit_id'=>$unit,'user_id'=>$usr,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
});
// A center with the exact three additive journals must not break signed branch seed export.
BranchIntentStore::ensure($a);
$expires=time()+300;
$wire=BranchFreshSeed::export($a,hex($org),hex($branch),$node,$receiverPub,$root,$expires);
check(is_string($wire),'center exact 24-table schema accepts signed metadata export');
require_once __DIR__.'/BranchIntentSchema.php';
check(BranchIntentSchema::status($b)==='LEGACY','old 21-table schema recognized');
$empty=BranchIntentSchema::snapshot($b);
check($empty['state']==='LEGACY','old backup identifies absent technical tables');
BranchIntentSchema::recover($b,null);
check(BranchIntentSchema::status($b)==='CURRENT','old backup adds exact three empty technical tables');
BranchIntentSchema::ensure($b);
check(BranchIntentSchema::status($b)==='CURRENT','idempotent provisioning no DDL replacement');
function heartbeat(Database $db):void{
 $stmt=$db->pdo->prepare('INSERT INTO mrasim_booking_peer_heartbeat_v1(org_id,unit_id,node_id,scope_sha256,request_sha256,pull_wire,reply_wire,issued_at,seen_at) VALUES(?,?,?,?,?,?,?,?,?)');
 $stmt->execute([str_repeat('1',32),str_repeat('2',32),str_repeat('3',32),str_repeat('4',64),str_repeat('5',64),'synthetic-pull','synthetic-reply',100,101]);
}
heartbeat($b);
$digest=hash('sha256',$wire);
reject(fn()=>BranchFreshSeed::import($b,$wire,$digest,hex($org),hex($branch),$node,$receiver,$rootPub),'nonempty technical target cannot be a fresh seed');
check(num($b,'org_units')===0&&num($b,'audit_events')===0,'nonempty technical target preserves all metadata');
$b->pdo->exec('DELETE FROM mrasim_booking_peer_heartbeat_v1'); // engineering fixture cleanup only
BranchFreshSeed::import($b,$wire,$digest,hex($org),hex($branch),$node,$receiver,$rootPub);
check(num($b,'org_units')===2,'fresh 24-table target import exact safe metadata');
heartbeat($a);
$meta=BranchIntentSchema::snapshot($a);
check($meta['state']==='CURRENT'&&$meta['tables']['mrasim_booking_peer_heartbeat_v1']['rows']===1,'technical snapshot includes row count and exact digest');
BranchIntentSchema::recover($a,$meta);
check(BranchIntentSchema::snapshot($a)===$meta,'current recovered journal preserves exact row hash');
$a->pdo->exec("UPDATE mrasim_booking_peer_heartbeat_v1 SET seen_at=102");
reject(fn()=>BranchIntentSchema::recover($a,$meta),'changed technical journal row hash fails closed');
$a->pdo->exec("UPDATE mrasim_booking_peer_heartbeat_v1 SET seen_at=101");
reject(fn()=>BranchIntentSchema::recover($a,null),'24-table backup without authentic journal metadata rejected');
function rootDb(string $port,string $dbname='transport'):Database{
 return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=$dbname;charset=utf8mb4",'db_user'=>'root','db_password'=>getenv('SYNC_QA_ROOT_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]);
}
$port=(string)getenv('SYNC_QA_PORT_B');$priv=rootDb($port);
$priv->pdo->exec("CREATE DATABASE intent_legacy CHARACTER SET utf8mb4");
$priv->pdo->exec("CREATE DATABASE intent_roundtrip CHARACTER SET utf8mb4");
$priv->pdo->exec("CREATE USER 'intent_restricted'@'%' IDENTIFIED BY 'qa-restricted-only'");
$priv->pdo->exec("GRANT SELECT,INSERT,UPDATE,DELETE ON intent_legacy.* TO 'intent_restricted'@'%'");
$priv->pdo->exec("GRANT ALL PRIVILEGES ON intent_roundtrip.* TO 'qa'@'%'");
$legacy=rootDb($port,'intent_legacy');$legacy->install();
$restricted=new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=intent_legacy;charset=utf8mb4",'db_user'=>'intent_restricted','db_password'=>'qa-restricted-only','secret'=>bin2hex(random_bytes(32))]);
check(BranchIntentSchema::status($restricted)==='LEGACY','restricted runtime inspects old schema without CREATE');
reject(fn()=>BranchIntentSchema::ensure($restricted),'restricted runtime cannot create technical tables');
check(BranchIntentSchema::status($legacy)==='LEGACY','failed restricted create made no change');
$grantsBefore=$priv->all("SHOW GRANTS FOR 'intent_restricted'@'%'");
BranchIntentSchema::ensure($legacy);
check(BranchIntentSchema::status($restricted)==='CURRENT','privileged fixed migration leaves app strict read access');
check($grantsBefore===$priv->all("SHOW GRANTS FOR 'intent_restricted'@'%'"),'privileged fixed migration never broadens application grants');
$legacy->pdo->exec('DROP TABLE mrasim_booking_intent_receipts_v1,mrasim_booking_peer_heartbeat_v1'); // isolated engineering fixture
check(BranchIntentSchema::status($legacy)==='PARTIAL','known interrupted additive upgrade recognized');
reject(fn()=>BranchIntentSchema::recover($legacy,null),'partial backup schema rejected, not completed by restore');
BranchIntentSchema::ensure($legacy);
check(BranchIntentSchema::status($restricted)==='CURRENT','known valid partial upgrade completed idempotently');
$legacy->pdo->exec('DROP TABLE mrasim_booking_intent_receipts_v1,mrasim_booking_peer_heartbeat_v1');$legacy->pdo->exec('ALTER TABLE mrasim_booking_intents_v1 ADD COLUMN unexpected INT');
reject(fn()=>BranchIntentSchema::ensure($legacy),'malformed prior table refuses all additive DDL');
check(!$legacy->one("SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='mrasim_booking_intent_receipts_v1'"),'malformed partial migration adds nothing');
$legacy->pdo->exec('CREATE TABLE unexpected_journal(id INT PRIMARY KEY) ENGINE=InnoDB');
reject(fn()=>BranchIntentSchema::status($legacy),'unknown physical inventory rejected');
echo "PASS all intent schema provisioning and recovery checks\n";

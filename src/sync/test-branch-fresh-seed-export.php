<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Auth.php';
require_once __DIR__.'/../app/BranchNodeRegistration.php';
if(!is_file(__DIR__.'/../app/BranchSeedExport.php'))throw new RuntimeException('RED: central owner seed export service not implemented');
require_once __DIR__.'/../app/BranchSeedExport.php';
function ok(bool $v,string $name):void{if(!$v)throw new RuntimeException($name);$GLOBALS['passed'][]=$name;}
function reject(callable $f,string $name):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){$GLOBALS['passed'][]=$name;return;}throw new RuntimeException('Expected rejection: '.$name);}
function cfg(string $port,string $storage):array{
 if(!ctype_digit($port))throw new RuntimeException('MySQL port missing');
 return ['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32)),'storage'=>$storage];
}
$before=umask(0077);$dir=sys_get_temp_dir().'/mrasim-seed-owner-'.bin2hex(random_bytes(8));mkdir($dir,0700);mkdir($dir.'/source',0700);mkdir($dir.'/target',0700);umask($before);
$sourceConfig=cfg((string)getenv('SYNC_QA_PORT_A'),$dir.'/source');$targetConfig=cfg((string)getenv('SYNC_QA_PORT_B'),$dir.'/target');
$a=new Database($sourceConfig);$b=new Database($targetConfig);
ok($a->one('SELECT @@server_uuid AS u')['u']!==$b->one('SELECT @@server_uuid AS u')['u'],'two real independent MySQL nodes');
$a->install();$b->install();startAppSession($sourceConfig);
$org=newId();$branch=newId();$sibling=newId();$owner=newId();$staff=newId();$ownerRole=newId();$staffRole=newId();
$a->tx(null,function()use($a,$org,$branch,$sibling,$owner,$staff,$ownerRole,$staffRole){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'EXPORTQA','display_name'=>'Fresh owner test','public_slug'=>'fresh-owner-export-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>20],'fixture');
 foreach([[$branch,'A'],[$sibling,'B']] as [$id,$code])$a->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
 foreach([[$owner,'Central owner'],[$staff,'Branch staff']] as [$id,$name]){
  $a->insert('users',['id'=>$id,'display_name'=>$name,'state'=>'ACTIVE'],'fixture');
  $a->insert('auth_records',['user_id'=>$id,'credential_kind'=>'PASSWORD','issuer_key'=>'LOCAL','secret_digest'=>'SYNTHETIC-PASSWORD-DIGEST','state'=>'ACTIVE'],'fixture');
 }
 foreach([[$ownerRole,'OWNER','ORG','WITH_SUBTREE','*',$owner,$org,'SUBTREE'],[$staffRole,'BRANCH_STAFF','BRANCH','UNIT_ONLY','bookings',$staff,$branch,'UNIT']] as [$r,$code,$kind,$scope,$permission,$usr,$unit,$mode]){
  $a->insert('roles',['id'=>$r,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>$scope,'unit_kind_allowed'=>$kind,'state'=>'ACTIVE'],'fixture');
  $a->insert('role_permissions',['org_id'=>$org,'role_id'=>$r,'permission_code'=>$permission,'state'=>'ENABLED'],'fixture');
  $a->insert('role_grants',['org_id'=>$org,'unit_id'=>$unit,'user_id'=>$usr,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>$mode,'valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
 }
});
$ownerSession=authCreateSession($a,$a->get('users',$owner),false);$staffSession=authCreateSession($a,$a->get('users',$staff),false);
$node=hex(newId());$ks=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$kp=sodium_crypto_sign_publickey_from_secretkey($ks);$pub=base64_encode($kp);
$challenge=BranchNodeRegistration::challenge(hex($org),hex($branch),$node,$pub);
$registration=['branch'=>hex($branch),'node'=>$node,'public_key'=>$pub,'proof'=>base64_encode(sodium_crypto_sign_detached($challenge,$ks))];
authActivateSession($ownerSession);$ctx=new Context($a);$a->tx($org,fn()=>BranchNodeRegistration::stage($ctx,$registration));
$a->tx($org,fn()=>audit($a,'COMMAND_RESULT',$org,$branch,$ctx->actor,['action'=>'settings.branchNode','result'=>['state'=>'STAGED']],['result_code'=>'SUCCESS']));
$input=['org'=>hex($org),'branch'=>hex($branch),'node'=>$node,'confirm_fresh_only'=>true];
function signedInAs(array $session):string{authActivateSession($session);return $_SESSION['csrf'];}
$ownerCsrf=signedInAs($ownerSession);
$bad=$input;$bad['branch']=hex($sibling);
reject(fn()=>BranchSeedExport::export($sourceConfig,$bad,$ownerCsrf),'wrong branch for registered node refused');
$bad=$input;$bad['node']=hex(newId());
reject(fn()=>BranchSeedExport::export($sourceConfig,$bad,$ownerCsrf),'unstaged node refused');
$bad=$input;$bad['org']=hex(newId());
reject(fn()=>BranchSeedExport::export($sourceConfig,$bad,$ownerCsrf),'wrong organization refused');
$bad=$input;$bad['confirm_fresh_only']=false;
reject(fn()=>BranchSeedExport::export($sourceConfig,$bad,$ownerCsrf),'explicit fresh-only confirmation required');
reject(fn()=>BranchSeedExport::export($sourceConfig,$input,'wrong'),'wrong CSRF refused');
$staffCsrf=signedInAs($staffSession);
reject(fn()=>BranchSeedExport::export($sourceConfig,$input,$staffCsrf),'branch staff cannot export');
reject(fn()=>BranchSeedExport::identity($sourceConfig,hex($org),$staffCsrf),'branch staff cannot generate root signing key');
authClearSession();$_SESSION['csrf']=bin2hex(random_bytes(32));
reject(fn()=>BranchSeedExport::export($sourceConfig,$input,$_SESSION['csrf']),'guest cannot export');
$ownerCsrf=signedInAs($ownerSession);
$lock=fopen($sourceConfig['storage'].'/.maintenance.lock','c+b');flock($lock,LOCK_SH);
reject(fn()=>BranchSeedExport::export($sourceConfig,$input,$ownerCsrf),'active app lock prevents maintenance export');
flock($lock,LOCK_UN);fclose($lock);
ok(!file_exists($sourceConfig['storage'].'/organization-seed-signer.json'),'rejected actions did not create root signer');
$identity=BranchSeedExport::identity($sourceConfig,hex($org),$ownerCsrf);
$again=BranchSeedExport::identity($sourceConfig,hex($org),$ownerCsrf);
ok($identity===$again,'root key generated once and stable');
ok(array_keys($identity)===['org','root_public_key','root_key_sha256'],'only public root identity returned');
$keyPath=$sourceConfig['storage'].'/organization-seed-signer.json';
ok(is_file($keyPath)&&!is_link($keyPath)&&(fileperms($keyPath)&0077)===0,'signer file has private mode');
$stored=unpackJson(file_get_contents($keyPath));$plain=decryptLocal($sourceConfig,base64_decode($stored['encrypted_secret']));$key=substr($plain,16);ok(substr($plain,0,16)===$org,'private signer envelope bound to organization');
ok(hash_equals(base64_decode($identity['root_public_key']),sodium_crypto_sign_publickey_from_secretkey($key))&&!str_contains(file_get_contents($keyPath),base64_encode($key)),'private root key encrypted and matches public fingerprint');
$r=BranchSeedExport::export($sourceConfig,$input,$ownerCsrf);
ok($r['root_public_key']===$identity['root_public_key']&&$r['root_key_sha256']===$identity['root_key_sha256']&&$r['root_key_sha256']===hash('sha256',base64_decode($r['root_public_key'])),'same pinned root fingerprint for export');
ok($r['sha256']===hash('sha256',$r['wire'])&&$r['org']===hex($org)&&$r['branch']===hex($branch)&&$r['recipient_node']===$node&&$r['write_authority']===false&&$r['replication_enabled']===false,'download wire digest and explicit no authority metadata');
ok(!str_contains(packJson($r),base64_encode($key))&&!str_contains(packJson($r),$sourceConfig['secret'])&&!str_contains(packJson($r),base64_encode($ks)),'response exposes no private root, node or app key');
BranchFreshSeed::import($b,$r['wire'],$r['sha256'],hex($org),hex($branch),$node,$ks,base64_decode($r['root_public_key']));
ok($b->get('org_units',$branch)!==null&&$b->get('users',$owner)===null&&$b->get('users',$staff)['state']==='SUSPENDED','export sealed to staged node imports only disabled branch metadata');
ok((int)$b->one('SELECT COUNT(*) AS n FROM auth_records')['n']===0,'no credentials copied');
$a->tx($org,fn()=>$a->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'BUSINESS','name'=>'Existing hall','state'=>'ACTIVE'],'fixture'));
reject(fn()=>BranchSeedExport::export($sourceConfig,$input,$ownerCsrf),'nonfresh source rejected');
$original=file_get_contents($keyPath);file_put_contents($keyPath,'invalid');
reject(fn()=>BranchSeedExport::identity($sourceConfig,hex($org),$ownerCsrf),'corrupt private signer cannot silently rotate');
ok(file_get_contents($keyPath)==='invalid','corrupt signer preserved, not overwritten');
file_put_contents($keyPath,$original);
$pin=$a->one("SELECT event_details FROM audit_events WHERE org_id=? AND result_code='BRANCH_SEED_SIGNER_PINNED'",[bytes($org)]);
ok($pin!==null&&unpackJson($pin['event_details'])==$identity,'public root fingerprint independently pinned in organization audit');
rename($keyPath,$keyPath.'.saved');
reject(fn()=>BranchSeedExport::identity($sourceConfig,hex($org),$ownerCsrf),'previously pinned but missing signer file cannot rotate');
ok(!file_exists($keyPath),'lost pinned signer was not recreated');
rename($keyPath.'.saved',$keyPath);
$replacement=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$replacementPublic=sodium_crypto_sign_publickey_from_secretkey($replacement);
file_put_contents($keyPath,packJson(['org'=>hex($org),'root_public_key'=>base64_encode($replacementPublic),'root_key_sha256'=>hash('sha256',$replacementPublic),'encrypted_secret'=>base64_encode(encryptLocal($sourceConfig,$org.$replacement))]));
reject(fn()=>BranchSeedExport::identity($sourceConfig,hex($org),$ownerCsrf),'valid encrypted replacement signer cannot override prior database pin');
file_put_contents($keyPath,$original);sodium_memzero($replacement);
ok(BranchSeedExport::identity($sourceConfig,hex($org),$ownerCsrf)===$identity,'original signer recovery preserves stable identity');
sodium_memzero($key);sodium_memzero($plain);
foreach($GLOBALS['passed'] as $name)echo "PASS $name\n";
echo "PASS owner session, CSRF, scope, staged node, maintenance lock, stable encrypted signer, public identity, sealed export, import and nonfresh refusal\n";

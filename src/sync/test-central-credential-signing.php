<?php
declare(strict_types=1);
require_once __DIR__.'/../app/BranchSeedExport.php';
require_once __DIR__.'/BranchLocalCredential.php';
if(!method_exists(BranchSeedExport::class,'authorizeCredential'))throw new RuntimeException('RED: central owner credential signing not implemented');
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function deny(callable $f,string $label):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
function cfg(string $port,string $storage):array{
 if(!ctype_digit($port))throw new RuntimeException('MySQL port missing');
 return ['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32)),'storage'=>$storage];
}
function signNode(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function sessionAs(array $s):string{authActivateSession($s);return $_SESSION['csrf'];}
$old=umask(0077);$dir=sys_get_temp_dir().'/mrasim-credential-signing-'.bin2hex(random_bytes(8));mkdir($dir,0700);mkdir($dir.'/central',0700);mkdir($dir.'/local',0700);umask($old);
$config=cfg((string)getenv('SYNC_QA_PORT_A'),$dir.'/central');$localConfig=cfg((string)getenv('SYNC_QA_PORT_B'),$dir.'/local');
$a=new Database($config);$b=new Database($localConfig);$a->install();$b->install();startAppSession($config);
check($a->one('SELECT @@server_uuid u')['u']!==$b->one('SELECT @@server_uuid u')['u'],'two real independent MySQL stores');
$org=newId();$branch=newId();$sibling=newId();$owner=newId();$staff=newId();$lateStaff=newId();$ownerRole=newId();$staffRole=newId();$staffGrant=newId();$lateGrant=newId();$perm=newId();
$a->tx(null,function()use($a,$org,$branch,$sibling,$owner,$staff,$lateStaff,$ownerRole,$staffRole,$staffGrant,$perm){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'SIGQA','display_name'=>'Central signer QA','public_slug'=>'central-credential-signing','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 foreach([[$branch,'A'],[$sibling,'B']] as [$id,$code])$a->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
 foreach([[$owner,'Owner synthetic'],[$staff,'Staff synthetic'],[$lateStaff,'Late central employee']] as [$id,$name])$a->insert('users',['id'=>$id,'display_name'=>$name,'state'=>'ACTIVE'],'fixture');
 foreach([[$ownerRole,'OWNER','ORG','WITH_SUBTREE','*',newId(),$owner,$org,'SUBTREE',newId()],[$staffRole,'BRANCH_STAFF','BRANCH','UNIT_ONLY','bookings',$perm,$staff,$branch,'UNIT',$staffGrant]] as [$r,$code,$unitKind,$scope,$p,$pid,$u,$unit,$mode,$gid]){
  $a->insert('roles',['id'=>$r,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>$scope,'unit_kind_allowed'=>$unitKind,'state'=>'ACTIVE'],'fixture');
  $a->insert('role_permissions',['id'=>$pid,'org_id'=>$org,'role_id'=>$r,'permission_code'=>$p,'state'=>'ENABLED'],'fixture');
  $a->insert('role_grants',['id'=>$gid,'org_id'=>$org,'unit_id'=>$unit,'user_id'=>$u,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>$mode,'valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
 }
});
$ownerSession=authCreateSession($a,$a->get('users',$owner),false);$staffSession=authCreateSession($a,$a->get('users',$staff),false);
$node=hex(newId());$sk=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$pk=sodium_crypto_sign_publickey_from_secretkey($sk);$nodePub=base64_encode($pk);
$proof=base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge(hex($org),hex($branch),$node,$nodePub),$sk));
$csrf=sessionAs($ownerSession);$ctx=new Context($a);$a->tx($org,fn()=>BranchNodeRegistration::stage($ctx,['branch'=>hex($branch),'node'=>$node,'public_key'=>$nodePub,'proof'=>$proof]));
$export=BranchSeedExport::export($config,['org'=>hex($org),'branch'=>hex($branch),'node'=>$node,'confirm_fresh_only'=>true],$csrf);
$rootPub=base64_decode($export['root_public_key']);
$seedProof=$a->one("SELECT event_details FROM audit_events WHERE result_code='BRANCH_FRESH_SEED_SELECTION_V1'");
$sd=unpackJson($seedProof['event_details']??null);
check($sd['seed_sha256']===$export['sha256']&&count($sd['grant_bindings'])===1&&count($sd['role_bindings'])===1&&!str_contains($seedProof['event_details'],hex($staff))&&!str_contains($seedProof['event_details'],'Staff synthetic'),'export selection commitments exact and no raw staff identity');
BranchFreshSeed::import($b,$export['wire'],$export['sha256'],hex($org),hex($branch),$node,$sk,$rootPub);
$helper=new BranchLocalCredential($b,hex($org),hex($branch),$node,$export['sha256'],$rootPub,$pk);
$body=$helper->prepare(hex($staff),[hex($staffRole)],[hex($staffGrant)],'staff-local');
$nodeWire=signNode($body,$sk);
$input=['org'=>hex($org),'challenge_wire'=>$nodeWire,'confirm_local_credential'=>true];
$sign=fn(array $payload,string $csrf)=>BranchSeedExport::authorizeCredential($config,$payload,$csrf);
deny(fn()=>$sign($input,'wrong'),'wrong CSRF refused');
$staffCsrf=sessionAs($staffSession);deny(fn()=>$sign($input,$staffCsrf),'nonowner staff refused');
authClearSession();$_SESSION['csrf']=bin2hex(random_bytes(32));deny(fn()=>$sign($input,$_SESSION['csrf']),'guest refused');
$csrf=sessionAs($ownerSession);
$bad=$input;$bad['confirm_local_credential']=false;deny(fn()=>$sign($bad,$csrf),'explicit owner credential confirmation required');
$bad=$input;$bad['password']='Never-send-this-password';deny(fn()=>$sign($bad,$csrf),'central password field refused');
$bad=$input;$bad['org']=hex(newId());deny(fn()=>$sign($bad,$csrf),'wrong organization refused');
$mutate=function(array $v,string $key)use($sign,$input,$csrf){$bad=$input;$bad['challenge_wire']=signNode($v,$key);return $sign($bad,$csrf);};
$wrong=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
deny(fn()=>$mutate($body,$wrong),'wrong node signing key refused');
$bad=$body;$bad['node']=hex(newId());deny(fn()=>$mutate($bad,$sk),'unstaged node refused');
$bad=$body;$bad['branch']=hex($sibling);deny(fn()=>$mutate($bad,$sk),'wrong branch for staged node refused');
$bad=$body;$bad['seed_sha256']=str_repeat('a',64);deny(fn()=>$mutate($bad,$sk),'unexported seed digest refused');
$legacy=str_repeat('c',64);
$a->tx($org,fn()=>audit($a,'EXPORT',$org,$branch,$ctx->actor,['purpose'=>'MRASIM_BRANCH_FRESH_SEED','branch'=>hex($branch),'recipient_node'=>$node,'sha256'=>$legacy,'root_key_sha256'=>$export['root_key_sha256'],'expires_at'=>time()+600,'write_authority'=>false,'replication_enabled'=>false],['result_code'=>'BRANCH_FRESH_SEED_EXPORTED','entity_id'=>requireId($node)]));
$bad=$body;$bad['seed_sha256']=$legacy;deny(fn()=>$mutate($bad,$sk),'legacy seed export without exact staff selection commitment refused');
$bad=$body;$bad['username']='private@example.invalid';deny(fn()=>$mutate($bad,$sk),'contact email alias refused');
$bad=$body;$bad['expires_at']=time()-1;deny(fn()=>$mutate($bad,$sk),'expired node challenge refused');
$bad=$body;$bad['role_ids']=[hex($ownerRole)];deny(fn()=>$mutate($bad,$sk),'central-only owner role refused');
$bad=$body;$bad['user']=hex($owner);deny(fn()=>$mutate($bad,$sk),'unmatched central user refused');
$a->tx($org,fn()=>$a->insert('role_grants',['id'=>$lateGrant,'org_id'=>$org,'unit_id'=>$branch,'user_id'=>$lateStaff,'role_id'=>$staffRole,'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture'));
$bad=$body;$bad['user']=hex($lateStaff);$bad['grant_ids']=[hex($lateGrant)];deny(fn()=>$mutate($bad,$sk),'new central grant absent from exact exported seed refused');
$a->tx($org,fn()=>$a->update('role_permissions',$a->get('role_permissions',$perm),['state'=>'REVOKED'],'fixture'));
deny(fn()=>$sign($input,$csrf),'changed role permission after seed refused');
$a->tx($org,fn()=>$a->update('role_permissions',$a->get('role_permissions',$perm),['state'=>'ENABLED'],'fixture'));
$a->tx($org,fn()=>$a->update('role_grants',$a->get('role_grants',$staffGrant),['state'=>'REVOKED'],'fixture'));
deny(fn()=>$sign($input,$csrf),'revoked current central grant refused');
$a->tx($org,fn()=>$a->update('role_grants',$a->get('role_grants',$staffGrant),['state'=>'ACTIVE'],'fixture'));
check((int)$a->one("SELECT COUNT(*) n FROM audit_events WHERE result_code='BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1'")['n']===0,'failed requests create no signed authorization marker');
$result=$sign($input,$csrf);
check($result['state']==='CREDENTIAL_AUTHORIZED'&&$result['login_enabled']===false&&$result['sha256']===hash('sha256',$result['wire']),'owner receives scoped signed authorization, no activation');
$frame=json_decode($result['wire'],true);$raw=base64_decode($frame['body']);
check($raw===packJson($body)&&sodium_crypto_sign_verify_detached(base64_decode($frame['sig']),$raw,$rootPub),'pinned root signs exact node request bytes');
check(!str_contains(packJson($result),base64_encode($sk))&&!str_contains(packJson($result),$config['secret'])&&!str_contains(packJson($result),file_get_contents($config['storage'].'/organization-seed-signer.json')),'response exposes no node/application key or signer storage');
check($sign($input,$csrf)===$result&&(int)$a->one("SELECT COUNT(*) n FROM audit_events WHERE result_code='BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1'")['n']===1,'same request retry deterministic, audit once');
$bad=$body;$bad['username']='alternate-alias';deny(fn()=>$mutate($bad,$sk),'same challenge with changed authorization refused');
$event=$a->one("SELECT event_details FROM audit_events WHERE result_code='BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1'");
check(!str_contains($event['event_details'],'staff-local')&&!str_contains($event['event_details'],$body['challenge'])&&!str_contains($event['event_details'],$nodeWire)&&!str_contains($event['event_details'],$result['wire']),'central audit excludes alias, raw challenge and signed wire');
$preview=$helper->inspectAuthorization($result['wire']);
check($preview['state']==='AUTHORIZATION_READY'&&$preview['username']==='staff-local','actual local branch verifies owner authorization preview');
$staged=$helper->stage($result['wire'],'Local-only-password-2026!');
check($staged['state']==='CREDENTIAL_STAGED'&&$b->get('users',$staff)['state']==='SUSPENDED'&&$b->get('role_grants',$staffGrant)['state']==='PENDING','actual branch stages credential without login/authority');
check($a->get('users',$staff)['email_normalized']===null&&$a->get('org_units',$branch)['state']==='ACTIVE'&&$a->get('role_grants',$staffGrant)['state']==='ACTIVE','central business identity and authority unchanged');
echo "CENTRAL OWNER CREDENTIAL SIGNING CONTRACT PASSED\n";

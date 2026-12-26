<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Auth.php';
require_once __DIR__.'/../src/app/BranchNodeRegistration.php';
$c=require __DIR__.'/../src/app/config.php';
$db=new Database($c);$db->install();
$org=newId();$branch=newId();$sibling=newId();$owner=newId();$staff=newId();$ownerRole=newId();$staffRole=newId();$staff2=newId();
$password=getenv('QA_SEED_PASSWORD');
$db->tx(null,function()use($db,$org,$branch,$sibling,$owner,$staff,$ownerRole,$staffRole,$staff2,$password){
 $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'SEEDUI','display_name'=>'مؤسسة اختبار تهيئة الفرع','public_slug'=>'seed-ui-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>20],'fixture');
 foreach([[$branch,'A','الفرع الأول'],[$sibling,'B','الفرع الثاني']] as [$id,$code,$label])$db->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$label,'state'=>'ACTIVE'],'fixture');
 foreach([[$owner,'Owner QA','seedowner'],[$staff,'Staff QA','seedstaff'],[$staff2,'Staff B QA','seedstaffb']] as [$id,$name,$login]){
   $db->insert('users',['id'=>$id,'display_name'=>$name,'email_normalized'=>$login.'@local.mrasim.invalid','state'=>'ACTIVE'],'fixture');
   authSetPassword($db,$id,$password,'fixture');
 }
 foreach([[$ownerRole,'OWNER','ORG','WITH_SUBTREE','*',$owner,$org,'SUBTREE'],[$staffRole,'BRANCH_STAFF','BRANCH','UNIT_ONLY','settings',$staff,$branch,'UNIT']] as [$r,$code,$kind,$scope,$permission,$usr,$unit,$mode]){
   $db->insert('roles',['id'=>$r,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>$scope,'unit_kind_allowed'=>$kind,'state'=>'ACTIVE'],'fixture');
   $db->insert('role_permissions',['org_id'=>$org,'role_id'=>$r,'permission_code'=>$permission,'state'=>'ENABLED'],'fixture');
   $db->insert('role_grants',['org_id'=>$org,'unit_id'=>$unit,'user_id'=>$usr,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>$mode,'valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
 }
 $db->insert('role_grants',['org_id'=>$org,'unit_id'=>$sibling,'user_id'=>$staff2,'role_id'=>$staffRole,'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
});
$registrations=[];
foreach([$branch,$sibling] as $unit){
 $node=hex(newId());$secret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$public=base64_encode(sodium_crypto_sign_publickey_from_secretkey($secret));
 $reg=['org'=>hex($org),'branch'=>hex($unit),'node'=>$node,'public_key'=>$public,'proof'=>base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge(hex($org),hex($unit),$node,$public),$secret))];
 $registrations[]=['registration'=>$reg,'secret'=>base64_encode($secret),'app_secret'=>bin2hex(random_bytes(32))];sodium_memzero($secret);
}
umask(0077);file_put_contents(getenv('QA_SEED_FIXTURE'),packJson(['registrations'=>$registrations,'org'=>hex($org)]));chmod(getenv('QA_SEED_FIXTURE'),0600);

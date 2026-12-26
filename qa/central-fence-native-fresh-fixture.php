<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Seed.php';
require_once __DIR__.'/../src/sync/BranchFreshSeed.php';
require_once __DIR__.'/../src/app/BranchNodeRegistration.php';
$c=require __DIR__.'/../src/app/config.php';
$db=new Database($c);$db->install();
$password=getenv('QA_SEED_PASSWORD');
// Genuine production initialization code called by windows-provision.php,
// not a hand-created organization or a synthetic schema.install marker.
$init=initializeMrasim($db,['email'=>'seedowner@local.mrasim.invalid','name'=>'Owner QA','password'=>$password],
 'مؤسسة اختبار التهيئة الأصلية',false,['branch'=>'الفرع الأول','branch_code'=>'MAIN','mode'=>'local','city'=>'تعز','force_password'=>false,'modules'=>['customers'=>false,'suppliers'=>false]]);
$org=requireId($init['id']);
$first=$db->one("SELECT id FROM org_units WHERE org_id=? AND unit_kind='BRANCH' AND unit_code='MAIN'",[bytes($org)]);
if(!$first)throw new RuntimeException('Native initialized first branch missing.');$branch=$first['id'];$sibling=newId();$staff=newId();$staffRole=newId();$staff2=newId();
$marker=$db->one("SELECT * FROM audit_events WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND created_actor='setup:install'",[bytes($org)]);
if(!$marker||unpackJson($marker['event_details'])!==['action'=>'schema.install','table_count'=>count(MRASIM_ENTITIES)]||$marker['result_code']!==null)throw new RuntimeException('Exact native install audit marker missing.');
echo "PASS genuine production initializeMrasim native setup marker on MySQL\n";
$db->tx($org,function()use($db,$org,$branch,$sibling,$staff,$staffRole,$staff2,$password){
 $db->insert('org_units',['id'=>$sibling,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'B','display_name'=>'الفرع الثاني','state'=>'ACTIVE'],'fixture');
 foreach([[$staff,'Staff QA','seedstaff'],[$staff2,'Staff B QA','seedstaffb']] as [$id,$name,$login]){
   $db->insert('users',['id'=>$id,'display_name'=>$name,'email_normalized'=>$login.'@local.mrasim.invalid','state'=>'ACTIVE'],'fixture');authSetPassword($db,$id,$password,'fixture');
 }
 $db->insert('roles',['id'=>$staffRole,'org_id'=>$org,'role_code'=>'BRANCH_STAFF','label'=>'BRANCH_STAFF','audience'=>'STAFF','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],'fixture');
 $db->insert('role_permissions',['org_id'=>$org,'role_id'=>$staffRole,'permission_code'=>'settings','state'=>'ENABLED'],'fixture');
 foreach([[$branch,$staff],[$sibling,$staff2]] as [$b,$u])$db->insert('role_grants',['org_id'=>$org,'unit_id'=>$b,'user_id'=>$u,'role_id'=>$staffRole,'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
});
// Verify the unmodified production marker through the exact fresh seed exporter.
// The old implementation is expected RED here due solely to schema.install.
$testRoot=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$testNode=sodium_crypto_sign_keypair();
try{
 $wire=BranchFreshSeed::export($db,hex($org),hex($branch),hex(newId()),sodium_crypto_sign_publickey($testNode),$testRoot,time()+300);
 if(!is_string($wire)||$wire==='')throw new RuntimeException('Native fresh seed export returned empty wire.');
 echo "PASS genuine native initialization permits fresh seed projection\n";
}finally{sodium_memzero($testRoot);sodium_memzero($testNode);}
$registrations=[];
foreach([$branch,$sibling] as $unit){
 $node=hex(newId());$secret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$public=base64_encode(sodium_crypto_sign_publickey_from_secretkey($secret));
 $reg=['org'=>hex($org),'branch'=>hex($unit),'node'=>$node,'public_key'=>$public,'proof'=>base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge(hex($org),hex($unit),$node,$public),$secret))];
 $registrations[]=['registration'=>$reg,'secret'=>base64_encode($secret),'app_secret'=>bin2hex(random_bytes(32))];sodium_memzero($secret);
}
umask(0077);file_put_contents(getenv('QA_SEED_FIXTURE'),packJson(['registrations'=>$registrations,'org'=>hex($org)]));chmod(getenv('QA_SEED_FIXTURE'),0600);

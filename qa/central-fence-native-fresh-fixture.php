<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Seed.php';
require_once __DIR__.'/../src/sync/BranchFreshSeed.php';
require_once __DIR__.'/../src/sync/BranchCentralTopology.php';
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
 // Deliberate engineering-only corruption in this disposable QA database,
 // restored after each probe; no production rows or hidden UI acceptance.
 $owner=$db->one("SELECT id FROM users WHERE email_normalized='seedowner@local.mrasim.invalid'");
 $actor='user:'.hex($owner['id']);$endpoint='https://center.example.test:43790/branch-sync.php';
 $reject=function(string $label)use($db,$org,$branch,$testRoot,$testNode,$endpoint,$actor):void{
   $blocked=false;
   try{BranchFreshSeed::export($db,hex($org),hex($branch),hex(newId()),sodium_crypto_sign_publickey($testNode),$testRoot,time()+300);}catch(Throwable $e){$blocked=str_contains($e->getMessage(),'Native initial schema install evidence')||str_contains($e->getMessage(),'Historical business or sync records');}
   if(!$blocked)throw new RuntimeException('Fresh seed did not reject '.$label);
   $blocked=false;
   try{BranchCentralTopology::prepare($db,hex($org),$testRoot,$endpoint,$actor);}catch(Throwable $e){$blocked=str_contains($e->getMessage(),'Native initial schema install evidence')||str_contains($e->getMessage(),'Business, authority or other migration history');}
   if(!$blocked)throw new RuntimeException('Topology did not reject '.$label);
   echo "PASS seed and topology reject $label\n";
 };
 $original=$marker['event_details'];$digest=$marker['event_digest'];
 $mutations=[
   'altered schema action'=>['UPDATE audit_events SET event_details=? WHERE id=?',packJson(['action'=>'demo.install','table_count'=>count(MRASIM_ENTITIES)]),'UPDATE audit_events SET event_details=? WHERE id=?',$original],
   'incorrect schema count'=>['UPDATE audit_events SET event_details=? WHERE id=?',packJson(['action'=>'schema.install','table_count'=>20]),'UPDATE audit_events SET event_details=? WHERE id=?',$original],
   'extra marker field'=>['UPDATE audit_events SET event_details=? WHERE id=?',packJson(['action'=>'schema.install','table_count'=>count(MRASIM_ENTITIES),'other'=>true]),'UPDATE audit_events SET event_details=? WHERE id=?',$original],
   'wrong marker subject'=>['UPDATE audit_events SET unit_id=? WHERE id=?',bytes($branch),'UPDATE audit_events SET unit_id=? WHERE id=?',bytes($org)],
   'changed marker actor'=>['UPDATE audit_events SET created_actor=? WHERE id=?','fixture:untrusted','UPDATE audit_events SET created_actor=? WHERE id=?','setup:install'],
   'non-null marker result'=>['UPDATE audit_events SET result_code=? WHERE id=?','SUCCESS','UPDATE audit_events SET result_code=? WHERE id=?',null],
   'changed marker event kind'=>['UPDATE audit_events SET event_kind=? WHERE id=?','DOMAIN_ACTION','UPDATE audit_events SET event_kind=? WHERE id=?','MIGRATION_EVENT'],
   'changed marker digest'=>['UPDATE audit_events SET event_digest=? WHERE id=?',bytes(random_bytes(32)),'UPDATE audit_events SET event_digest=? WHERE id=?',bytes($digest)]
 ];
 foreach($mutations as $label=>[$sql,$value,$restore,$old]){
   $db->execute($sql,[$value,bytes($marker['id'])]);try{$reject($label);}finally{$db->execute($restore,[$old,bytes($marker['id'])]);}
 }
 foreach(['setup:install'=>'duplicate genuine-digest marker','fixture:untrusted'=>'unauthorized migration'] as $otherActor=>$label){
  $extra=audit($db,'MIGRATION_EVENT',$org,$org,$otherActor,['action'=>'schema.install','table_count'=>count(MRASIM_ENTITIES)]);
  try{$reject($label);}finally{$db->execute('DELETE FROM audit_events WHERE id=?',[bytes($extra['id'])]);}
 }
 // A correctly hashed but unauthorized extra field is still never exempt.
 $extra=audit($db,'MIGRATION_EVENT',$org,$org,'setup:install',['action'=>'schema.install','table_count'=>count(MRASIM_ENTITIES),'extra'=>true]);
 try{$reject('second correctly hashed altered marker');}finally{$db->execute('DELETE FROM audit_events WHERE id=?',[bytes($extra['id'])]);}

 // A *replacement* with the correct actor, exact details and valid fresh
 // digest is not the original native marker if issued after later staff or
 // branch creation. Exercise both actual fresh gates without weakening them.
 $db->execute('DELETE FROM audit_events WHERE id=?',[bytes($marker['id'])]);
 $late=audit($db,'MIGRATION_EVENT',$org,$org,'setup:install',['action'=>'schema.install','table_count'=>count(MRASIM_ENTITIES)]);
 try{$reject('late correctly hashed replacement after non-native activity');}
 finally{$db->execute('DELETE FROM audit_events WHERE id=?',[bytes($late['id'])]);$db->insert('audit_events',$marker,'setup:install');}
 $intake=audit($db,'COMMAND_INTAKE',$org,$branch,$actor,['action'=>'catalog.save']);
 try{$reject('subsequent command intake after genuine native marker');}
 finally{$db->execute('DELETE FROM audit_events WHERE id=?',[bytes($intake['id'])]);}
 if(BranchInitialInstallMarker::verifiedId($db,$org)!==$marker['id'])throw new RuntimeException('Original native marker not restored');
 echo "PASS exact original marker restored before actual Chromium source owner enrollment\n";
}finally{sodium_memzero($testRoot);sodium_memzero($testNode);}
$registrations=[];
foreach([$branch,$sibling] as $unit){
 $node=hex(newId());$secret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$public=base64_encode(sodium_crypto_sign_publickey_from_secretkey($secret));
 $reg=['org'=>hex($org),'branch'=>hex($unit),'node'=>$node,'public_key'=>$public,'proof'=>base64_encode(sodium_crypto_sign_detached(BranchNodeRegistration::challenge(hex($org),hex($unit),$node,$public),$secret))];
 $registrations[]=['registration'=>$reg,'secret'=>base64_encode($secret),'app_secret'=>bin2hex(random_bytes(32))];sodium_memzero($secret);
}
umask(0077);file_put_contents(getenv('QA_SEED_FIXTURE'),packJson(['registrations'=>$registrations,'org'=>hex($org)]));chmod(getenv('QA_SEED_FIXTURE'),0600);

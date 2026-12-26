<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Core.php';
try{
 if(($argv[1]??'')==='make'){
  $n=json_decode(file_get_contents($argv[2]),true,512,JSON_THROW_ON_ERROR);
  $root=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$rootPub=sodium_crypto_sign_publickey_from_secretkey($root);
  $recipient=base64_decode($n['public_key'],true);$org=$n['org'];$branch=$n['branch'];$node=$n['node'];
  $user=hex(newId());$role=hex(newId());$grant=hex(newId());
  $rows=[
   'org_units'=>[
    ['id'=>$org,'org_id'=>$org,'parent_id'=>null,'unit_kind'=>'ORG','unit_code'=>'QAORG','display_name'=>'Synthetic organization','legal_name'=>null,'timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],
    ['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'QABRANCH','display_name'=>'Synthetic branch','legal_name'=>null,'timezone_name'=>null,'default_currency'=>null,'hold_minutes'=>null],
   ],
   'users'=>[['id'=>$user,'display_name'=>'Synthetic worker','locale'=>'ar']],
   'roles'=>[['id'=>$role,'org_id'=>$org,'role_code'=>'QA_BRANCH','label'=>'Synthetic branch role','audience'=>'STAFF','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','seat_limit'=>null,'is_protected'=>0]],
   'role_permissions'=>[['id'=>hex(newId()),'org_id'=>$org,'role_id'=>$role,'permission_code'=>'bookings','state'=>'ENABLED']],
   'role_grants'=>[['id'=>$grant,'org_id'=>$org,'unit_id'=>$branch,'user_id'=>$user,'role_id'=>$role,'audience'=>'STAFF','scope_mode'=>'UNIT','seat_no'=>null,'valid_from'=>utc(),'valid_to'=>null]]
  ];
  $meta=['v'=>1,'purpose'=>'MRASIM_BRANCH_FRESH_SEED','context'=>['org'=>$org,'branch'=>$branch,'recipient_node'=>$node],'recipient_key_sha256'=>hash('sha256',$recipient),'issued_at'=>time(),'expires_at'=>time()+600];
  $make=function(array $m)use($rows,$recipient,$root):string{
   $cipher=sodium_crypto_box_seal(packJson(['meta'=>$m,'rows'=>$rows]),sodium_crypto_sign_ed25519_pk_to_curve25519($recipient));
   $body=packJson(['meta'=>$m,'cipher_sha256'=>hash('sha256',$cipher),'cipher'=>base64_encode($cipher)]);
   return packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$root))]);
  };
  $wire=$make($meta);file_put_contents($argv[3],$wire);
  // Synthetic QA only, private ephemeral signer for the separate staged authorization lane.
  if(isset($argv[5]))file_put_contents($argv[5],$root,LOCK_EX);
  $meta['context']['recipient_node']=hex(newId());$wrong=$make($meta);file_put_contents($argv[4],$wrong);
  echo packJson(['rootPublicKey'=>base64_encode($rootPub),'rootFingerprint'=>hash('sha256',$rootPub),'seedSha256'=>hash('sha256',$wire),'wrongSha256'=>hash('sha256',$wrong)]).PHP_EOL;
  sodium_memzero($root);
 }elseif(($argv[1]??'')==='check'){
  $db=new Database(['db_dsn'=>'mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4','db_user'=>'mrasim_app','db_password'=>getenv('MRASIM_DB_PASSWORD')]);
  foreach(['org_units'=>['RESTRICTED',2],'users'=>['SUSPENDED',1],'roles'=>['DISABLED',1],'role_grants'=>['PENDING',1]] as $table=>[$state,$count]){
   if((int)$db->one("SELECT COUNT(*) AS n FROM `$table` WHERE state=?",[$state])['n']!==$count)throw new RuntimeException('Unexpected state');
  }
  foreach(['auth_records','bookings','financial_operations','catalog_items','attachments'] as $table)if((int)$db->one("SELECT COUNT(*) AS n FROM `$table`")['n']!==0)throw new RuntimeException('Unexpected data');
  echo "PASS persisted MySQL metadata restricted, users suspended, roles disabled, grants pending, credentials/business rows absent\n";
 }else throw new RuntimeException();
}catch(Throwable $e){fwrite(STDERR,'Synthetic seed fixture failed'.PHP_EOL);exit(1);}

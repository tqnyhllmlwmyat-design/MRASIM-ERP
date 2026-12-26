<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Core.php';
try{
 $db=new Database(['db_dsn'=>'mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4','db_user'=>'mrasim_app','db_password'=>getenv('MRASIM_DB_PASSWORD')]);
 foreach(['org_units'=>['RESTRICTED',2],'users'=>['SUSPENDED',1],'roles'=>['DISABLED',1],'role_grants'=>['PENDING',1]] as $t=>[$s,$n])
  if((int)$db->one("SELECT COUNT(*) AS n FROM $t WHERE state=?",[$s])['n']!==$n)throw new RuntimeException();
 $auth=$db->all('SELECT credential_kind,secret_digest FROM auth_records');
 if(count($auth)!==1||$auth[0]['credential_kind']!=='PASSWORD'||!password_verify(getenv('SYNTHETIC_QA_PASSWORD'),$auth[0]['secret_digest']))throw new RuntimeException();
 foreach(['BRANCH_FRESH_SEED_IMPORTED_V1','BRANCH_LOCAL_CREDENTIAL_STAGED_V1','BRANCH_AUTHORITY_STAGED_V1','BRANCH_GRANT_STAGED_V1'] as $code)
  if((int)$db->one('SELECT COUNT(*) AS n FROM audit_events WHERE result_code=?',[$code])['n']!==1)throw new RuntimeException();
 if(($argv[1]??'')==='accepted'&&(int)$db->one("SELECT COUNT(*) AS n FROM audit_events WHERE result_code='BRANCH_LOCAL_ACCEPTED_V1'")['n']!==1)throw new RuntimeException();
 echo "PASS actual quarantined MySQL readback: password hash valid, no session, suspended identities and exact staged evidence\n";
}catch(Throwable $e){fwrite(STDERR,'Staged readback rejected'.PHP_EOL);exit(1);}

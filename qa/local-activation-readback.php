<?php
declare(strict_types=1);
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
try{
 $root=$argv[1];$storage=$root.'/storage';$secret=file_get_contents($storage.'/app.key');
 $c=['db_dsn'=>'mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4','db_user'=>'mrasim_app','db_password'=>getenv('MRASIM_DB_PASSWORD'),'storage'=>$storage,'secret'=>$secret];
 $db=new Database($c);
 foreach(['org_units'=>['ACTIVE',2],'users'=>['ACTIVE',1],'roles'=>['ACTIVE',1],'role_grants'=>['ACTIVE',1]] as $t=>[$s,$n])
  if((int)$db->one("SELECT COUNT(*) AS n FROM $t WHERE state=?",[$s])['n']!==$n)throw new RuntimeException();
 if($db->one("SELECT id FROM auth_records WHERE credential_kind='SESSION'")||
    (int)$db->one("SELECT COUNT(*) AS n FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1'")['n']!==1)throw new RuntimeException();
 try{BranchRuntimeBootstrap::open($db);throw new RuntimeException('Normal startup refused expected');}catch(Fault $e){if($e->status!==503)throw $e;}
 $lock=fopen($storage.'/.maintenance.lock','c+b');if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))throw new RuntimeException();
 try{$preflight=BranchRuntimeBootstrap::preflightBranch(new Database($c));if($preflight->mode()!=='BRANCH_ACTIVE'||!$preflight->sender()||$preflight->leaseExpiry()<=time())throw new RuntimeException();}
 finally{flock($lock,LOCK_UN);fclose($lock);}
 echo "PASS actual quarantined MySQL readback: exact selected active states, one activation marker, no session, ordinary open blocked, sender preflight bound\n";
}catch(Throwable $e){fwrite(STDERR,'Local activation readback rejected'.PHP_EOL);exit(1);}

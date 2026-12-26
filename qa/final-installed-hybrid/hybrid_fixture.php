<?php
declare(strict_types=1);
require_once __DIR__.'/fixture_scope.php';
$installed=qaInstalled();$private=qaPrivate();
require_once $installed.'/app/Core.php';
require_once $installed.'/sync/BranchIntentSchema.php';
try{
 $mode=$argv[1]??'';
 if($mode==='prepare'){
  foreach(['44306'=>'local','44307'=>'cloud'] as $port=>$name){
   $d=$private.'/'.$name;$c=qaConfig((string)$port,$d);$db=new Database($c);qaSchema($db);
   foreach(array_keys(MRASIM_ENTITIES) as $table)if($db->one("SELECT 1 AS n FROM `$table` LIMIT 1"))throw new RuntimeException('Nonempty disposable fixture refused');
  }echo packJson(['ok'=>true,'business_tables'=>21,'technical_tables'=>3,'schema'=>'CURRENT']);exit;
 }
 if($mode==='cert'){
  qaCreateTls($private.'/tls-local');qaCreateTls($private.'/tls-cloud');echo packJson(['ok'=>true]);exit;
 }
 if($mode==='count'){
  $name=$argv[2]??'';if(!preg_match('/\AHybrid QA [A-Z-]{3,48}\z/D',$name))throw new RuntimeException('Synthetic name required');
  $out=[];
  foreach(['44306'=>'local','44307'=>'cloud'] as $port=>$scope){
   $c=qaConfig((string)$port,$private.'/'.$scope);$db=new Database($c);
   $out[$scope]=(int)$db->one("SELECT COUNT(*) AS n FROM org_units WHERE display_name=?",[$name])['n'];
  }echo packJson($out);exit;
 }
 throw new RuntimeException('Unknown fixture operation');
}catch(Throwable $e){fwrite(STDERR,'Hybrid fixture blocked: '.get_class($e)."\n");exit(2);}

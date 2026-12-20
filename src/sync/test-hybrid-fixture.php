<?php
declare(strict_types=1);
require_once __DIR__.'/test-ports.php';
require __DIR__.'/../app/MigrationControl.php';
$a=new Database(['db_dsn'=>'mysql:host=127.0.0.1;port='.syncQaPort(33306).';dbname=transport;charset=utf8mb4','db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);
$b=new Database(['db_dsn'=>'mysql:host=127.0.0.1;port='.syncQaPort(33307).';dbname=transport;charset=utf8mb4','db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);
if(($argv[1]??'')==='prepare'){
    // Only CI disposable MySQL services.
    $b->pdo->exec('SET FOREIGN_KEY_CHECKS=0');
    foreach(array_reverse(array_keys(MRASIM_ENTITIES)) as $t)$b->pdo->exec('DELETE FROM '.$t);
    $b->pdo->exec('SET FOREIGN_KEY_CHECKS=1');
    $org=migrationRoot($a)['id'];$plan=migrationPlan($a,$org);
    $plan['revision']++;$plan['requested_mode']='HYBRID';$plan['status']='AWAITING_MIGRATION_VERIFICATION';$plan['cloud_url']='https://cloud.example.invalid/';$plan['sync_seconds']=60;
    audit($a,'MIGRATION_EVENT',$org,$org,'qa:hybrid',$plan,['result_code'=>'DEPLOYMENT_PLAN','reason_code'=>sprintf('%010d',$plan['revision'])]);
    echo packJson(['org'=>hex($org),'revision'=>$plan['revision']]);
}elseif(($argv[1]??'')==='counts'){
    $name=$argv[2];
    echo packJson(['source'=>(int)$a->one('SELECT COUNT(*) AS n FROM org_units WHERE display_name=?',[$name])['n'],'target'=>(int)$b->one('SELECT COUNT(*) AS n FROM org_units WHERE display_name=?',[$name])['n']]);
}else exit(2);

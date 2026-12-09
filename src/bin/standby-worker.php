<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(2);
require_once __DIR__.'/../app/MigrationControl.php';
$lock=null;
try{
    if($argc!==3||!in_array($argv[1],['once','loop'],true)||!is_file($argv[2])||is_link($argv[2])||filesize($argv[2])>65536)throw new RuntimeException('Usage: standby-worker.php once|loop PRIVATE_CONFIG_JSON');
    $c=json_decode(file_get_contents($argv[2]),true,8,JSON_THROW_ON_ERROR);
    $source=migrationConfig($c['source_config']);migrationConfig($c['target_config']);
    $lock=fopen($source['storage'].'/.standby-worker.lock','c+b');
    if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))throw new RuntimeException('Standby worker already running');
    do{
        if(file_exists($source['storage'].'/.migration-quarantine')||file_exists($source['storage'].'/.standby-worker-stop'))break;
        $db=new Database($source);migrationAssertActive($db);$plan=migrationPlan($db,migrationRoot($db)['id']);
        $interval=max(15,min(300,(int)$plan['sync_seconds']));unset($db);
        if(!in_array($plan['active_mode'],['LOCAL','HYBRID'],true))break;
        $p=proc_open([PHP_BINARY,__DIR__.'/standby.php','refresh',$c['source_config'],$c['target_config']],[0=>['pipe','r'],1=>['pipe','w'],2=>['pipe','w']],$pipes);
        if(!is_resource($p))throw new RuntimeException('Cannot start standby refresh');
        fclose($pipes[0]);$out=stream_get_contents($pipes[1]);$err=stream_get_contents($pipes[2]);fclose($pipes[1]);fclose($pipes[2]);
        $rc=proc_close($p);unset($err);
        $status=['utc'=>gmdate('c'),'success'=>$rc===0,'mode'=>$plan['active_mode']];
        if($rc===0)$status['result']=json_decode($out,true,12,JSON_THROW_ON_ERROR);
        migrationAtomicFile($source['storage'].'/.standby-worker-status.json',$status);
        if($argv[1]==='once'){echo packJson($status).PHP_EOL;exit($rc===0?0:1);}
        for($i=0;$i<$interval;$i++){if(file_exists($source['storage'].'/.migration-quarantine')||file_exists($source['storage'].'/.standby-worker-stop'))break 2;sleep(1);}
    }while($argv[1]==='loop');
}catch(Throwable $e){error_log('Standby worker: '.get_class($e));exit(1);}
finally{if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}}

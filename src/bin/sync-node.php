<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(2);
require_once __DIR__.'/../sync/TransportNetwork.php';
require_once __DIR__.'/../app/MigrationControl.php';
try{
    $c=require __DIR__.'/../app/config.php';
    $lock=fopen($c['storage'].'/.maintenance.lock','c+b');
    if(!$lock||!flock($lock,LOCK_SH|LOCK_NB))throw new RuntimeException('Maintenance in progress');
    try{
        if(file_exists($c['storage'].'/.migration-quarantine'))throw new RuntimeException('Migration quarantine');
        $db=new Database($c);migrationAssertActive($db);$n=new TransportNetwork($db);
        $r=match($argv[1]??''){
            'flush'=>$n->flush(),
            'status'=>['pending'=>count($n->pending())],
            'enqueue'=>['wire'=>$n->queue($argv[2]??'',$argv[3]??'',json_decode(stream_get_contents(STDIN,32769),true,12,JSON_THROW_ON_ERROR))],
            default=>throw new RuntimeException('Use flush, status, or enqueue PEER_ID REQUEST_ID with JSON on stdin')
        };
        echo packJson($r).PHP_EOL;
    }finally{flock($lock,LOCK_UN);fclose($lock);}
}catch(Throwable $e){error_log('MRASIM sync: '.get_class($e));fwrite(STDERR,'Sync operation rejected or unavailable.'.PHP_EOL);exit(1);}

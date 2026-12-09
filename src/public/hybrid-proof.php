<?php
declare(strict_types=1);
require_once __DIR__.'/../app/HybridGateway.php';
header('Content-Type: application/json');header('Cache-Control: no-store');
try{
    if(($_SERVER['REQUEST_METHOD']??'')!=='GET')throw new Fault(405,'Method not allowed');
    $c=require __DIR__.'/../app/config.php';
    $lock=fopen($c['storage'].'/.maintenance.lock','c+b');
    if(!$lock||!flock($lock,LOCK_SH|LOCK_NB))throw new Fault(503,'Maintenance');
    try{echo packJson(HybridGateway::authenticateOrigin($c,'hybrid-proof.php',true));}
    finally{flock($lock,LOCK_UN);fclose($lock);}
}catch(Throwable $e){http_response_code($e instanceof Fault?$e->status:403);echo '{"error":"Relay proof rejected"}';}

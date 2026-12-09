<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Enrollment.php';
require_once __DIR__.'/../app/HybridGateway.php';
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
try{
    if(($_SERVER['REQUEST_METHOD']??'')!=='POST')throw new Fault(405,'Method not allowed');
    $c=require __DIR__.'/../app/config.php';
    if(!HybridGateway::tls($c))throw new Fault(403,'HTTPS required');
    HybridGateway::forwardIfConfigured($c,'enroll.php');
    if(!str_starts_with(strtolower((string)($_SERVER['CONTENT_TYPE']??'')),'application/json'))throw new Fault(415,'JSON required');
    if((int)($_SERVER['CONTENT_LENGTH']??0)>2048)throw new Fault(413,'Request too large');
    $body=file_get_contents('php://input',false,null,0,2049);
    if(!is_string($body)||strlen($body)>2048)throw new Fault(413,'Request too large');
    $v=json_decode($body,true,6,JSON_THROW_ON_ERROR);
    if(!is_array($v)||!is_string($v['key']??null)||!is_string($v['request_id']??null))throw new Fault(422,'Invalid enrollment request');
    $lock=fopen($c['storage'].'/.maintenance.lock','c+b');
    if(!$lock||!flock($lock,LOCK_SH|LOCK_NB))throw new Fault(503,'Maintenance');
    try{
        if(file_exists($c['storage'].'/.migration-quarantine'))throw new Fault(503,'Use active institution server');
        $db=new Database($c);
        if(!$db->mysql)throw new Fault(503,'MySQL required');
        echo packJson(['ok'=>true,'data'=>Enrollment::redeem($db,$v['key'],$v['request_id'])]);
    }finally{flock($lock,LOCK_UN);fclose($lock);}
}catch(Throwable $e){http_response_code($e instanceof Fault?$e->status:400);echo packJson(['ok'=>false,'error'=>$e instanceof Fault?$e->getMessage():'تعذر التحقق من الربط.']);}

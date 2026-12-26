<?php
declare(strict_types=1);
require_once __DIR__.'/../app/CloudSetup.php';
require_once __DIR__.'/../app/HybridGateway.php';
header('Content-Type: application/json; charset=UTF-8');header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
try{
    if(($_SERVER['REQUEST_METHOD']??'')!=='POST')throw new Fault(405,'Method not allowed');
    $c=require __DIR__.'/../app/config.php';
    if(!HybridGateway::tls($c))throw new Fault(403,'HTTPS required');
    if(!str_starts_with(strtolower((string)($_SERVER['CONTENT_TYPE']??'')),'application/json'))throw new Fault(415,'JSON required');
    $body=file_get_contents('php://input',false,null,0,16385);
    if(!is_string($body)||strlen($body)>16384)throw new Fault(413,'Request too large');
    $in=json_decode($body,true,8,JSON_THROW_ON_ERROR);
    if(!is_array($in))throw new Fault(422,'Invalid setup');
    echo packJson(['ok'=>true,'data'=>CloudSetup::create($c,$in)]);
}catch(Throwable $e){http_response_code($e instanceof Fault?$e->status:422);echo packJson(['ok'=>false,'error'=>$e instanceof Fault&&$e->getMessage()===InitialMigration::TECHNICAL_STATE_BLOCKED?InitialMigration::TECHNICAL_STATE_BLOCKED:'تعذر تهيئة المؤسسة السحابية. تحقق من إعدادات الخادم ومفتاح التهيئة.']);}

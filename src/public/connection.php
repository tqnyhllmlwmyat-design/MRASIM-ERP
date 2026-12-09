<?php
declare(strict_types=1);
header('Content-Type: application/json');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
try{
    if(($_SERVER['REQUEST_METHOD']??'')!=='GET'){http_response_code(405);exit;}
    $c=require __DIR__.'/../app/config.php';
    $file=$c['storage'].'/mobile-connection.json';
    // This public signed, non-secret envelope is deliberately available on
    // retired servers, allowing already-issued clients to learn the new address.
    if(!is_file($file)||is_link($file)||filesize($file)>32768){http_response_code(404);exit;}
    readfile($file);
}catch(Throwable $e){http_response_code(503);}

<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/../sync/TransportNetwork.php';
require_once __DIR__.'/../app/MigrationControl.php';
header('Content-Type: application/json');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
try{
    if(($_SERVER['REQUEST_METHOD']??'')!=='POST')throw new Fault(405,'Method not allowed');
    $config=require __DIR__.'/../app/config.php';
    $tls=(!empty($_SERVER['HTTPS'])&&strtolower((string)$_SERVER['HTTPS'])!=='off')
        ||(!empty($config['trust_proxy'])&&strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO']??''))==='https');
    if(!$tls)throw new Fault(403,'TLS required');
    if(!str_starts_with(strtolower((string)($_SERVER['CONTENT_TYPE']??'')),'application/json'))throw new Fault(415,'Content type rejected');
    if((int)($_SERVER['CONTENT_LENGTH']??0)>32768)throw new Fault(413,'Message too large');
    $lock=fopen($config['storage'].'/.maintenance.lock','c+b');
    if(!$lock||!flock($lock,LOCK_SH|LOCK_NB))throw new Fault(503,'Maintenance');
    try{
        if(file_exists($config['storage'].'/.migration-quarantine'))throw new Fault(503,'Migration quarantine');
        $wire=file_get_contents('php://input',false,null,0,32769);
        if(!is_string($wire)||strlen($wire)>32768)throw new Fault(413,'Message too large');
        $db=new Database($config);migrationAssertActive($db);$service=new TransportNetwork($db);
        echo $service->accept($wire);
    }finally{flock($lock,LOCK_UN);fclose($lock);}
}catch(Throwable $e){
    http_response_code($e instanceof Fault?$e->status:403);
    echo '{"ok":false,"error":"Transport request rejected"}';
}

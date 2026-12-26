<?php
declare(strict_types=1);
require_once __DIR__.'/../sync/BranchRuntimeBootstrap.php';
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
header('Content-Type: application/json');
$lock=null;$stream=null;
try{
    // Caddy sets these FastCGI variables in the exact TLS-only route. They
    // cannot be supplied through a client header. Never trust proxy headers.
    $tls=($_SERVER['MRASIM_BRANCH_TLS']??null)==='1'&&strtolower((string)($_SERVER['HTTPS']??''))==='on';
    if(!$tls)throw new Fault(403,'TLS required');
    $path=$_SERVER['MRASIM_BRANCH_PATH']??null;
    if(!is_string($path)||!in_array($path,['/branch-sync.php','/branch-policy.php','/branch-attachment/begin','/branch-attachment/chunk','/branch-attachment/publish'],true))
        throw new Fault(404,'Invalid receiver route');
    $config=require __DIR__.'/../app/config.php';$dir=$config['storage'];
    if(!str_starts_with($config['db_dsn'],'mysql:')||file_exists($dir.'/.migration-quarantine')||is_link($dir.'/.migration-quarantine'))
        throw new Fault(503,'Receiver unavailable');
    $lockPath=$dir.'/.maintenance.lock';
    if(is_link($lockPath)||!($lock=@fopen($lockPath,'c+b'))||!flock($lock,LOCK_SH|LOCK_NB))throw new Fault(503,'Maintenance');
    $db=new Database($config);$runtime=BranchRuntimeBootstrap::open($db);
    if(!$runtime)throw new Fault(503,'Receiver not configured');
    $stream=fopen('php://input','rb');
    $length=$_SERVER['CONTENT_LENGTH']??null;
    $result=$runtime->receiver()->handleStream((string)($_SERVER['REQUEST_METHOD']??''),(string)($_SERVER['CONTENT_TYPE']??''),$path,$stream,$tls,is_string($length)?$length:null);
    http_response_code($result['status']);header('Content-Type: '.$result['content_type']);echo $result['body'];
}catch(Throwable $e){
    http_response_code($e instanceof Fault?$e->status:503);
    echo '{"error":"receiver_unavailable"}';
}finally{if(is_resource($stream))fclose($stream);if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}}

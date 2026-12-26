<?php
declare(strict_types=1);
require_once __DIR__.'/fixture_scope.php';
$installed=qaInstalled();
require_once $installed.'/app/Core.php';
require_once $installed.'/sync/BranchRuntimeBootstrap.php';
try{
 $p=$argv[1]??'';if(!is_string($p)||!qaUnder($p,qaPrivate())||!is_file($p)||is_link($p)||basename($p)!=='fixture.json')exit(21);
 $d=unpackJson(file_get_contents($p));$c=$d['db']??null;
 if(!is_array($c)||($c['db_dsn']??'')!=='mysql:host=127.0.0.1;port=44306;dbname=transport;charset=utf8mb4'||!qaUnder((string)($c['storage']??''),qaPrivate()))exit(22);
 $db=new Database($c);$runtime=BranchRuntimeBootstrap::open($db);if(!$runtime||$runtime->mode()!=='CENTRAL_FENCED')exit(23);
 echo packJson($runtime->receiver()->handleStream('POST',$argv[2],$argv[3],STDIN,true,$argv[4]));
}catch(Throwable $e){fwrite(STDERR,json_encode(['class'=>get_class($e),'file'=>basename($e->getFile()),'line'=>$e->getLine()]));exit(24);}

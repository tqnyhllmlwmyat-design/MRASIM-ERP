<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchRuntimeBootstrap.php';
try{
 $c=unpackJson(file_get_contents($argv[1]));$db=new Database($c['db']);
 $runtime=BranchRuntimeBootstrap::open($db);
 if(!$runtime)exit(1);
 echo packJson($runtime->receiver()->handle('POST',$argv[2],$argv[3],stream_get_contents(STDIN,1048577),true));
}catch(Throwable $e){fwrite(STDERR,get_class($e).' at '.basename($e->getFile()).':'.$e->getLine()."\n");exit(1);}

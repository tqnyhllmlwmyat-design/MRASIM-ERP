<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(2);
require_once __DIR__.'/../app/CloudSetup.php';
try{
    $c=require __DIR__.'/../app/config.php';
    if($c['base_url']===''||!str_starts_with($c['base_url'],'https://'))throw new RuntimeException('Configure public HTTPS base URL before arming');
    echo packJson(CloudSetup::arm($c)).PHP_EOL;
}catch(Throwable $e){fwrite(STDERR,'Cloud setup arm rejected: '.$e->getMessage().PHP_EOL);exit(1);}

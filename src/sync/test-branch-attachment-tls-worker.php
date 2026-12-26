<?php
declare(strict_types=1);
// Synthetic test worker only. Each request launches a fresh process and reads
// only the private ephemeral fixture. Production uses enrolled peer resolver.
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchAttachmentDelivery.php';
try{
    $c=unpackJson(file_get_contents($argv[1]));
    $a=BranchAuthorityManifest::verify($c['manifest'],hex2bin($c['authority_public']),$c['org']);
    $r=new BranchAttachmentReceiver($c['storage'],$a,$c['central'],hex2bin($c['central_secret']),$c['node'],hex2bin($c['source_public']));
    $p=new BranchAttachmentDeliveryReceiver($r,$a,$c['central'],hex2bin($c['central_secret']),$c['node'],hex2bin($c['source_public']));
    echo $p->handle($argv[2],stream_get_contents(STDIN,BranchAttachmentWire::MAX_PACKET+1));
}catch(Throwable $e){exit(1);}

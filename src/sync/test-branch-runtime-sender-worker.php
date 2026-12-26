<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchReplicaDispatcher.php';
require_once __DIR__.'/BranchAttachmentDelivery.php';
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchPeerProfile.php';
require_once __DIR__.'/BranchWriteFence.php';
try{
    $c=unpackJson(file_get_contents($argv[1]));$db=new Database($c['db']);$rootPk=hex2bin($c['root_public']);$secret=hex2bin($c['central_secret']);
    $m=BranchAuthorityManifest::verify($c['manifest'],$rootPk,$c['org']);$profile=BranchPeerProfile::verify($c['profile'],$c['manifest'],$rootPk,$c['org'],$c['central'],sodium_crypto_sign_publickey_from_secretkey($secret));
    $org=requireId($c['org']);$db->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$db->get($t,$id)),$org,$c['central'],1,$m->revision()));
    $files=new BranchAttachmentReceiver($db->config['storage'],$m,$c['central'],$secret,$profile->sender(),$profile->peerKey());
    $raw=stream_get_contents(STDIN,1048577);$path=$argv[3];
    if($path==='/branch-sync.php'){
        $inbox=new BranchBatchInbox($db,$m,$c['central'],$secret);
        $d=new BranchReplicaDispatcher($db,$m,$c['central'],$secret,$db->config,$files);
        $body=$inbox->accept($raw,$profile->peerKey(),$profile->sender(),$d->apply(...));
    }elseif(in_array($path,['/branch-attachment/begin','/branch-attachment/chunk','/branch-attachment/publish'],true)){
        $d=new BranchAttachmentDeliveryReceiver($files,$m,$c['central'],$secret,$profile->sender(),$profile->peerKey());
        $body=$d->handle(basename($path),$raw);
    }else exit(1);
    echo packJson(['status'=>200,'content_type'=>'application/json','body'=>$body]);
}catch(Throwable $e){fwrite(STDERR,get_class($e).' at '.basename($e->getFile()).':'.$e->getLine()."\n");exit(1);}

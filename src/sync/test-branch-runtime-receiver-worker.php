<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchRuntimeReceiver.php';
try{
    $c=unpackJson(file_get_contents($argv[1]));
    $db=new Database($c['db']);$rootPk=hex2bin($c['root_public']);$secret=hex2bin($c['central_secret']);
    $m=BranchAuthorityManifest::verify($c['manifest'],$rootPk,$c['org']);
    $profile=BranchPeerProfile::verify($c['profile'],$c['manifest'],$rootPk,$c['org'],$c['central'],sodium_crypto_sign_publickey_from_secretkey($secret));
    $org=requireId($c['org']);$fence=new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$db->get($t,$id)),$org,$c['central'],1,$m->revision());
    $db->bindBranchWriteFence($fence);
    $runtime=new BranchRuntimeReceiver($db,$m,$c['central'],$secret,$fence,[$profile]);
    echo packJson($runtime->handle('POST',$argv[2],$argv[3],stream_get_contents(STDIN,1048577),true));
}catch(Throwable $e){exit(1);}

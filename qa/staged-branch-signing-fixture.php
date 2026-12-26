<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Core.php';
function sig(array $body,string $root,?string $node=null):string{
    $raw=packJson($body);$frame=['body'=>base64_encode($raw)];
    if($node===null)$frame['sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));
    else{$frame['issuer_sig']=base64_encode(sodium_crypto_sign_detached($raw,$root));$frame['node_sig']=base64_encode(sodium_crypto_sign_detached($raw,$node));}
    return packJson($frame);
}
try{
    $action=$argv[1];$root=file_get_contents($argv[2]);$input=json_decode(file_get_contents($argv[3]),true,12,JSON_THROW_ON_ERROR);
    if(strlen($root)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)throw new RuntimeException();
    if($action==='credential'){
        $node=json_decode(file_get_contents($argv[4]),true,12,JSON_THROW_ON_ERROR);
        $body=base64_decode($input['body'],true);$nodePublic=base64_decode($node['public_key'],true);
        if(!sodium_crypto_sign_verify_detached(base64_decode($input['sig'],true),$body,$nodePublic))throw new RuntimeException();
        $frame=packJson(['body'=>$input['body'],'sig'=>base64_encode(sodium_crypto_sign_detached($body,$root))]);
        file_put_contents($argv[5],$frame);
        echo hash('sha256',$frame).PHP_EOL;
    }elseif($action==='binding'){
        $central=hex(newId());
        $manifest=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$input['org'],'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>$input['branch'],'node'=>$input['node'],'epoch'=>1]]];
        $wire=sig($manifest,$root);
        $body=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$input['org'],'revision'=>1,'node'=>$input['node'],'partition'=>$input['branch'],'epoch'=>1,'node_public_key'=>$input['node_public_key']]
            +$input['physical']+['manifest_sha256'=>hash('sha256',$wire),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
        $raw=packJson($body);$issuer=packJson(['body'=>base64_encode($raw),'issuer_sig'=>base64_encode(sodium_crypto_sign_detached($raw,$root))]);
        $file=packJson(['manifestWire'=>$wire,'localBindingIssuerWire'=>$issuer]);
        file_put_contents($argv[4],$file);echo hash('sha256',$file).PHP_EOL;
    }elseif($action==='grant'){
        // Synthetic signed central declaration; no actual external center is contacted.
        $manifestPackage=json_decode(file_get_contents($argv[4]),true,12,JSON_THROW_ON_ERROR);
        $m=$manifestPackage['manifestWire'];
        $manifest=json_decode(base64_decode(json_decode($m,true)['body']),true);
        $center=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$centerPublic=sodium_crypto_sign_publickey_from_secretkey($center);
        $s=$input['summary'];
        $centerUuid='87654321-4321-4321-4321-abcdefabcdef';
        if($centerUuid===$s['server_uuid'])throw new RuntimeException();
        $cb=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$s['org'],'revision'=>$s['revision'],'node'=>$manifest['central_node'],'partition'=>$s['org'],'epoch'=>1,'node_public_key'=>base64_encode($centerPublic),
             'server_uuid'=>$centerUuid,'database_name'=>'central_fixture','manifest_sha256'=>hash('sha256',$m),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
        $cw=sig($cb,$root,$center);
        $fw=sig(['v'=>1,'purpose'=>'MRASIM_CENTER_FENCE_DECLARATION','org'=>$s['org'],'revision'=>$s['revision'],'manifest_sha256'=>hash('sha256',$m),
             'central_node'=>$manifest['central_node'],'server_uuid'=>$centerUuid,'database_name'=>'central_fixture','center_binding_sha256'=>hash('sha256',$cw),'fence_id'=>hex(newId()),'declaration'=>'CENTRAL_PARTITION_ONLY'],$root,$center);
        $g=['v'=>1,'purpose'=>'MRASIM_BRANCH_ACTIVATION_GRANT','org'=>$s['org'],'revision'=>$s['revision'],'node'=>$s['node'],'partition'=>$s['partition'],'epoch'=>$s['epoch'],
            'server_uuid'=>$s['server_uuid'],'database_name'=>$s['database_name'],'staged_summary_sha256'=>$input['summarySha256'],'seed_sha256'=>$argv[5],'center_fence_sha256'=>hash('sha256',$fw),'expires_at'=>time()+600,'grant_id'=>hex(newId()),'state'=>'GRANT_STAGED','write_authority'=>false,'replication_enabled'=>false];
        $wire=packJson(['manifestWire'=>$m,'centralBindingWire'=>$cw,'fenceWire'=>$fw,'grantWire'=>sig($g,$root)]);
        file_put_contents($argv[6],$wire);
        echo packJson(['sha256'=>hash('sha256',$wire),'centralPublicKey'=>base64_encode($centerPublic),'centralFingerprint'=>hash('sha256',$centerPublic)]).PHP_EOL;
        sodium_memzero($center);
    }else throw new RuntimeException();
    sodium_memzero($root);
}catch(Throwable $e){fwrite(STDERR,'Synthetic signing fixture failed'.PHP_EOL);exit(1);}

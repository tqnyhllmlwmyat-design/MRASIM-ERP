<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(2);
require_once __DIR__.'/../app/BranchNodeRegistration.php';
try{
    if($argc!==4)throw new RuntimeException('Usage: prepare-branch-node.php ORG_ID BRANCH_ID PRIVATE_DIRECTORY');
    $org=$argv[1];$branch=$argv[2];$dir=realpath($argv[3]);
    if(!$dir||!is_dir($dir)||is_link($argv[3]))throw new RuntimeException('Existing private directory required');
    $public=realpath(__DIR__.'/../public');
    if($public&&($dir===$public||str_starts_with($dir,$public.DIRECTORY_SEPARATOR)))throw new RuntimeException('Private directory must not be in public');
    $path=$dir.'/branch-node.json';
    if(file_exists($path)||is_link($path))throw new RuntimeException('Existing node identity will not be overwritten');
    $kp=sodium_crypto_sign_keypair();$publicKey=base64_encode(sodium_crypto_sign_publickey($kp));$node=bin2hex(random_bytes(16));
    $wire=BranchNodeRegistration::challenge($org,$branch,$node,$publicKey);
    $proof=base64_encode(sodium_crypto_sign_detached($wire,sodium_crypto_sign_secretkey($kp)));
    $private=['org'=>$org,'branch'=>$branch,'node'=>$node,'public_key'=>$publicKey,'secret'=>base64_encode(sodium_crypto_sign_secretkey($kp)),'state'=>'STAGED','write_authority'=>false];
    $old=umask(0077);
    try{
        $f=fopen($path,'xb');if(!$f)throw new RuntimeException('Cannot create node identity');
        try{$raw=packJson($private);if(fwrite($f,$raw)!==strlen($raw)||!fflush($f))throw new RuntimeException('Cannot persist node identity');}
        finally{fclose($f);}
        @chmod($path,0600);
    }finally{umask($old);}
    echo packJson(['branch'=>$branch,'node'=>$node,'public_key'=>$publicKey,'proof'=>$proof]).PHP_EOL;
}catch(Throwable $e){fwrite(STDERR,'Node preparation rejected. Existing files were preserved.'.PHP_EOL);exit(1);}

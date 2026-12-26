<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/BranchNodeRegistration.php';
try {
    $n=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);
    $challenge=BranchNodeRegistration::challenge($n['org'],$n['branch'],$n['node'],$n['public_key']);
    if(!sodium_crypto_sign_verify_detached(base64_decode($n['proof'],true),$challenge,base64_decode($n['public_key'],true)))throw new RuntimeException();
    echo "PASS actual public proof matches central BranchNodeRegistration challenge\n";
} catch(Throwable $e) {
    fwrite(STDERR,"Public branch proof failed verification\n");
    exit(1);
}

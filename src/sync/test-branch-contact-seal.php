<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
if(!is_file(__DIR__.'/BranchContactSeal.php'))throw new RuntimeException('RED: recipient-bound protected booking contact codec not implemented');
require_once __DIR__.'/BranchContactSeal.php';
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function reject(callable $f,string $label):void{try{$f();}catch(InvalidArgumentException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected rejection: $label");}
$key=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$pub=sodium_crypto_sign_publickey_from_secretkey($key);
$other=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
$source=['secret'=>bin2hex(random_bytes(32))];$target=['secret'=>bin2hex(random_bytes(32))];
$contact=['name'=>'Synthetic person','phone'=>'+967700000000','email'=>'example@qa.invalid'];
$cipher=encryptLocal($source,packJson($contact));
$ctx=['org'=>str_repeat('1',32),'sender'=>str_repeat('2',32),'recipient'=>str_repeat('3',32),'partition'=>str_repeat('4',32),'booking_id'=>str_repeat('5',32),'epoch'=>1,'version'=>2];
$sealed=BranchContactSeal::seal($cipher,$source,$pub,$ctx);
check(is_string($sealed)&&!str_contains($sealed,$contact['name'])&&!str_contains(base64_decode($sealed),$contact['email']),'protected payload is sealed, no clear contact in transport');
$restored=BranchContactSeal::open($sealed,$target,$key,$ctx);
check($restored!==$cipher&&unpackJson(decryptLocal($target,$restored))===$contact,'recipient reencrypts exact contact under its own node-local app key');
reject(fn()=>BranchContactSeal::open($sealed,$target,$other,$ctx),'another node cannot decrypt the sealed contact');
$t=$ctx;$t['booking_id']=str_repeat('6',32);reject(fn()=>BranchContactSeal::open($sealed,$target,$key,$t),'contact redeployment to another booking rejected');
$t=$ctx;$t['version']=3;reject(fn()=>BranchContactSeal::open($sealed,$target,$key,$t),'contact replay for another row version rejected');
$t=$ctx;$t['epoch']=2;reject(fn()=>BranchContactSeal::open($sealed,$target,$key,$t),'contact replay for another writer epoch rejected');
$raw=base64_decode($sealed,true);$raw[40]=chr(ord($raw[40])^1);reject(fn()=>BranchContactSeal::open(base64_encode($raw),$target,$key,$ctx),'modified ciphertext rejected');
reject(fn()=>BranchContactSeal::seal($cipher,$target,$pub,$ctx),'wrong source data key rejected');
check(BranchContactSeal::seal(null,$source,$pub,$ctx)===null&&BranchContactSeal::open(null,$target,$key,$ctx)===null,'explicit absence preserved');
$mal=encryptLocal($source,packJson($contact+['password'=>'never-share']));
reject(fn()=>BranchContactSeal::seal($mal,$source,$pub,$ctx),'unapproved private fields refused');
echo "Per-record sealed contact contract passed; no plaintext logging and no shared app key.\n";

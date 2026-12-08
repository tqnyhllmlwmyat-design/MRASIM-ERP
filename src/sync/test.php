<?php
declare(strict_types=1);
require __DIR__.'/BranchTransport.php';
function requireCheck(bool $v,string $name):void{if(!$v)throw new RuntimeException('FAIL '.$name);echo "PASS $name\n";}
function reject(callable $f,string $name):void{try{$f();}catch(InvalidArgumentException|RuntimeException|JsonException $e){echo "PASS $name\n";return;}throw new RuntimeException('FAIL '.$name);}
function db(int $port):PDO{return new PDO("mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'qa',getenv('SYNC_QA_PASSWORD'),[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);}
function randomId():string{return bin2hex(random_bytes(16));}
$a=db(33306);$b=db(33307);
foreach([$a,$b] as $db){foreach(explode(';',file_get_contents(__DIR__.'/schema.sql')) as $sql){if(trim($sql)!=='')$db->exec($sql);}}
$ka=sodium_crypto_sign_keypair();$kb=sodium_crypto_sign_keypair();$org=randomId();$an=randomId();$bn=randomId();$ab=randomId();$bb=randomId();
$ap=[$bn=>['branch'=>$bb,'key'=>sodium_crypto_sign_publickey($kb)]];
$bp=[$an=>['branch'=>$ab,'key'=>sodium_crypto_sign_publickey($ka)]];
$A=new BranchTransport($a,$org,$an,$ab,sodium_crypto_sign_secretkey($ka),$ap);
$B=new BranchTransport($b,$org,$bn,$bb,sodium_crypto_sign_secretkey($kb),$bp);
$id=randomId();$p=['resource_id'=>randomId(),'start_utc'=>'2030-01-01T10:00:00Z','end_utc'=>'2030-01-01T12:00:00Z','origin_booking_id'=>randomId()];
$wire=$A->enqueue($bn,$id,$p);
requireCheck(count($A->pending())===1,'durable local outbox while disconnected');
requireCheck($A->enqueue($bn,$id,$p)===$wire,'idempotent local enqueue');
$changed=$p;$changed['resource_id']=randomId();reject(fn()=>$A->enqueue($bn,$id,$changed),'reject conflicting local request');
unset($A,$a);$a=db(33306);$A=new BranchTransport($a,$org,$an,$ab,sodium_crypto_sign_secretkey($ka),$ap);
requireCheck($A->pending()===[$wire],'outbox survives connection restart');
$frame=json_decode($wire,true,12,JSON_THROW_ON_ERROR);$body=json_decode(base64_decode($frame['body']),true);$body['payload']['resource_id']=randomId();$frame['body']=base64_encode(json_encode($body));$tamper=json_encode($frame);
reject(fn()=>$B->receive($tamper),'reject tampered signed command');
reject(fn()=>$A->receive($wire),'reject wrong recipient');
$receipt=$B->receive($wire);requireCheck((int)$b->query('SELECT COUNT(*) FROM sync_inbox')->fetchColumn()===1,'receiver durable pending review');
requireCheck(count($A->pending())===1,'lost receipt does not mark delivered');
unset($B,$b);$b=db(33307);$B=new BranchTransport($b,$org,$bn,$bb,sodium_crypto_sign_secretkey($kb),$bp);
requireCheck($B->receive($wire)===$receipt,'retry after receiver restart returns identical receipt');
requireCheck((int)$b->query('SELECT COUNT(*) FROM sync_inbox')->fetchColumn()===1,'no duplicate receipt or inbox record');
$forged=json_decode($receipt,true);$rb=json_decode(base64_decode($forged['body']),true);$rb['status']='CONFIRMED';$forged['body']=base64_encode(json_encode($rb));
reject(fn()=>$A->acknowledge(json_encode($forged)),'reject forged confirmation');
$A->acknowledge($receipt);$A->acknowledge($receipt);
requireCheck($A->pending()===[],'signed durable receipt advances outbox exactly once');
requireCheck($b->query('SELECT state FROM sync_inbox')->fetchColumn()==='PENDING_REVIEW','receipt is not booking approval');
requireCheck($a->query('SELECT state FROM sync_outbox')->fetchColumn()==='DELIVERED','delivery state persisted');
echo "All transport protocol checks passed; no business records are mutated.\n";

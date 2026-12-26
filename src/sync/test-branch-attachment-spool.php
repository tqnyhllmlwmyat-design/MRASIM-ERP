<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchOwnership.php';
require_once __DIR__.'/BranchAuthorityManifest.php';
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchBatchOutbox.php';
if(!is_file(__DIR__.'/BranchAttachmentTransfer.php'))throw new RuntimeException('RED: branch attachment transfer not implemented');
require_once __DIR__.'/BranchAttachmentTransfer.php';

function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function denied(callable $f,string $label):void{try{$f();}catch(InvalidArgumentException|RuntimeException $e){echo "PASS $label\n";return;}throw new RuntimeException("Expected refusal: $label");}
function sk():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function packetBody(string $wire):array{return unpackJson(base64_decode(unpackJson($wire)['body'],true));}
function makePng():string{
    $chunk=static fn(string $kind,string $data):string=>pack('N',strlen($data)).$kind.$data.pack('N',crc32($kind.$data));
    $raw='';for($y=0;$y<400;$y++)$raw.="\0".random_bytes(1200);
    return "\x89PNG\r\n\x1a\n".$chunk('IHDR',pack('NNCCCCC',400,400,8,2,0,0,0)).$chunk('IDAT',gzcompress($raw,0)).$chunk('IEND','');
}
function cleanTree(string $p):void{
    if(is_link($p)||is_file($p)){unlink($p);return;}
    if(is_dir($p)){foreach(scandir($p)?:[] as $n)if(!in_array($n,['.','..'],true))cleanTree($p.'/'.$n);rmdir($p);}
}
$root=sys_get_temp_dir().'/mrasim-att-'.bin2hex(random_bytes(8));
mkdir($root,0700);register_shutdown_function(static function()use($root){cleanTree($root);});
$src=$root.'/src';$dst=$root.'/dst';$foreign=$root.'/foreign';foreach([$src,$dst,$foreign] as $x){mkdir($x,0700);mkdir($x.'/files',0700);}
$mysqlA=getenv('SYNC_QA_PORT_A');$mysqlB=getenv('SYNC_QA_PORT_B');
$makeDb=static fn($port,$dir)=>new Database(($port?['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]:['db_dsn'=>'sqlite::memory:'])+['secret'=>bin2hex(random_bytes(32)),'storage'=>$dir]);
$from=$makeDb($mysqlA,$src);$to=$makeDb($mysqlB,$dst);
$org=newId();$a=newId();$b=newId();$hall=newId();$otherHall=newId();$id=newId();
$rootKey=sk();$source=sk();$receiver=sk();$other=sk();$node=hex(newId());$central=hex(newId());$foreignNode=hex(newId());
$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);$receiverPk=sodium_crypto_sign_publickey_from_secretkey($receiver);$otherPk=sodium_crypto_sign_publickey_from_secretkey($other);
$m=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$node,'epoch'=>1],['branch'=>hex($b),'node'=>$foreignNode,'epoch'=>1]]],$rootKey),sodium_crypto_sign_publickey_from_secretkey($rootKey),hex($org));
foreach([$from,$to] as $db){
    $db->install();$db->tx(null,function()use($db,$org,$a,$b,$hall,$otherHall){
        $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ATT','display_name'=>'Attachment fixture','public_slug'=>'attachment-replica-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
        foreach([[$a,'ATTA',$hall],[$b,'ATTB',$otherHall]] as [$unit,$code,$resource]){
            $db->insert('org_units',['id'=>$unit,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
            $db->insert('catalog_items',['id'=>$resource,'org_id'=>$org,'unit_id'=>$unit,'item_kind'=>'HALL','item_code'=>$code,'name'=>$code,'state'=>'ACTIVE'],'fixture');
        }
    });
}
$png=makePng();$key=bin2hex(random_bytes(24));$hash=hash('sha256',$png,true);
file_put_contents($src.'/files/'.$key,$png);chmod($src.'/files/'.$key,0600);
$old=$from->tx($org,fn()=>$from->insert('attachments',['id'=>$id,'org_id'=>$org,'unit_id'=>$a,'target_item_id'=>$hall,'storage_key'=>$key,'file_purpose'=>'HALL_MEDIA','access_class'=>'PUBLIC_ASSET','original_name'=>'qa.png','verified_mime'=>'image/png','size_bytes'=>strlen($png),'sha256_digest'=>$hash,'state'=>'CLEAN','scan_at'=>utc(),'state_reason'=>'TYPE_AND_SIZE_VALIDATED'],'fixture'));
require_once __DIR__.'/BranchAttachmentReplica.php';
if(!is_file(__DIR__.'/BranchAttachmentSpool.php')||!is_file(__DIR__.'/BranchAttachmentDelivery.php'))throw new RuntimeException('RED: durable attachment spool and delivery protocol absent');
require_once __DIR__.'/BranchAttachmentSpool.php';
require_once __DIR__.'/BranchAttachmentDelivery.php';
$spool=new BranchAttachmentSpool($from,$m,$node,$central,1,$source,$receiverPk);
$scope=['org'=>hex($org),'sender'=>$node,'recipient'=>$central,'partition'=>hex($a),'epoch'=>1];
$outbox=new BranchBatchOutbox($from,$m,$node,$central,$source,1);
$tid=$from->tx($org,fn()=>$spool->prepare($old));
$tid2=$from->tx($org,fn()=>$spool->prepare($old));
check($tid===$tid2,'stable spool identity after repeat preparation');
$change=BranchAttachmentReplica::change(null,$old,$tid,$scope);
$rolled=null;try{$from->tx($org,function()use($outbox,$change,&$rolled){$rolled=$outbox->enqueue(hex(newId()),[$change]);throw new RuntimeException('rollback fixture');});}catch(RuntimeException $e){}
denied(fn()=>$spool->forPendingBatch($outbox,$rolled),'rolled back batch cannot retrieve packets');
$wire=$outbox->enqueue(hex(newId()),[$change]);
$packets=$spool->forPendingBatch($outbox,$wire);
check(count($packets)===1&&$packets[0]['transfer_id']===$tid,'committed pending batch retrieves matching sealed packets');
$again=new BranchAttachmentSpool($from,$m,$node,$central,1,$source,$receiverPk);
unlink($src.'/files/'.$key);
check($again->forPendingBatch($outbox,$wire)===$packets,'restart and missing source file still replays exact signed bytes');
$bad=$change;$bad['row']['sha256_digest']=str_repeat('0',64);$badWire=$outbox->enqueue(hex(newId()),[$bad]);
denied(fn()=>$again->forPendingBatch($outbox,$badWire),'committed signed but mismatched row hash fails closed');
$receiverStage=new BranchAttachmentReceiver($dst,$m,$central,$receiver,$node,$sourcePk);
$protocol=new BranchAttachmentDeliveryReceiver($receiverStage,$m,$central,$receiver,$node,$sourcePk);
$client=new BranchAttachmentDelivery($m,$node,$central,$source,$receiverPk);
$p=$packets[0];$publish=$client->publicationRequest($p);
denied(fn()=>$protocol->handle('publish',$publish),'publication denied before blob completion');
check($protocol->handle('begin',$p['manifest'])===$tid,'signed begin protocol accepted');
foreach($p['chunks'] as $packet)check($protocol->handle('chunk',$packet)===$tid,'signed chunk protocol accepted');
$receipt=$protocol->handle('publish',$publish);
$client->verifyReceipt($p,$receipt);
check(file_get_contents($dst.'/files/'.$key)===$png,'delivery receipt proves exact materialized file');
check($protocol->handle('publish',$publish)===$receipt,'exact publication receipt replay');
denied(fn()=>$protocol->handle('publish',signed(['v'=>1,'purpose'=>'MRASIM_ATTACHMENT_PUBLISH','transfer_id'=>$tid,'org'=>hex($org),'sender'=>$foreignNode,'recipient'=>$central,'partition'=>hex($a),'epoch'=>1],$other)),'foreign publication request rejected');
$body=packetBody($receipt);$body['transfer_id']=str_repeat('0',64);
denied(fn()=>$client->verifyReceipt($p,signed($body,$receiver)),'signed wrong receipt transfer rejected');
if(PHP_OS_FAMILY!=='Windows'&&getenv('ATTACHMENT_TLS_QA')==='1'){
    $tls=$root.'/tls';$net=$root.'/net';mkdir($tls,0700);mkdir($net,0700);mkdir($net.'/files',0700);
    $manifest=signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,
        'branches'=>[['branch'=>hex($a),'node'=>$node,'epoch'=>1],['branch'=>hex($b),'node'=>$foreignNode,'epoch'=>1]]],$rootKey);
    file_put_contents($tls.'/fixture.json',packJson(['manifest'=>$manifest,'authority_public'=>bin2hex(sodium_crypto_sign_publickey_from_secretkey($rootKey)),
        'org'=>hex($org),'storage'=>$net,'central'=>$central,'central_secret'=>bin2hex($receiver),'node'=>$node,'source_public'=>bin2hex($sourcePk)]));
    chmod($tls.'/fixture.json',0600);
    $q=escapeshellarg($tls);
    exec('openssl req -x509 -newkey rsa:2048 -nodes -keyout '.$q.'/key.pem -out '.$q.'/cert.pem -days 1 -subj /CN=localhost -addext "subjectAltName=DNS:localhost" 2>/dev/null',$unused,$status);
    check($status===0,'synthetic TLS certificate generated');
    $pin='sha256//'.trim((string)shell_exec('openssl x509 -in '.$q.'/cert.pem -pubkey -noout | openssl pkey -pubin -outform DER | openssl dgst -sha256 -binary | openssl base64 -A'));
    $proc=proc_open(['python3',__DIR__.'/test-branch-attachment-tls-peer.py',$tls,__DIR__.'/test-branch-attachment-tls-worker.php'],
        [0=>['pipe','r'],1=>['file',$tls.'/server.out','a'],2=>['file',$tls.'/server.err','a']],$pipes);
    if(!is_resource($proc))throw new RuntimeException('Test TLS peer startup failed');
    try{
        fclose($pipes[0]);for($i=0;$i<100&&!is_file($tls.'/port');$i++)usleep(50000);
        check(is_file($tls.'/port'),'real local TLS peer ready');
        $base='https://localhost:'.trim(file_get_contents($tls.'/port'));
        $https=new BranchAttachmentHttps($base.'/attachment',$tls.'/cert.pem',$pin);
        $client->deliverPending($again,$outbox,$wire,$https);
        check(file_get_contents($net.'/files/'.$key)===$png,'actual HTTPS pinned TLS begin/chunks/publish and signed receipt materialize exact bytes');
        denied(fn()=>$client->deliverPending($again,$outbox,$wire,new BranchAttachmentHttps($base.'/attachment',$tls.'/cert.pem','sha256//'.base64_encode(random_bytes(32)))),'wrong TLS SPKI pin fails closed');
        denied(fn()=>$client->deliverPending($again,$outbox,$wire,new BranchAttachmentHttps($base.'/redirect',$tls.'/cert.pem',$pin)),'HTTPS redirect is not followed');
        denied(fn()=>new BranchAttachmentHttps('http://localhost/attachment',$tls.'/cert.pem',$pin),'cleartext attachment peer rejected');
    }finally{proc_terminate($proc);proc_close($proc);}
}
$dir=$src.'/attachment-send-v1';$path=$dir.'/'.$tid.'.json';$raw=file_get_contents($path);
check(!str_contains($raw,$key)&&!str_contains($raw,base64_encode(substr($png,0,100))),'sealed spool contains no raw storage key or file content');
file_put_contents($path,substr($raw,0,-10));
denied(fn()=>$again->forPendingBatch($outbox,$wire),'tampered spool fails closed');
file_put_contents($path,$raw);
unlink($path);denied(fn()=>$again->forPendingBatch($outbox,$wire),'missing spool fails closed');
echo "Attachment spool and delivery contract verified\n";

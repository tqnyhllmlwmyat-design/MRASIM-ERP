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
$manifestWire=signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$node,'epoch'=>1],['branch'=>hex($b),'node'=>$foreignNode,'epoch'=>1]]],$rootKey);$rootPk=sodium_crypto_sign_publickey_from_secretkey($rootKey);$m=BranchAuthorityManifest::verify($manifestWire,$rootPk,hex($org));
foreach([$from,$to] as $db){
    $db->install();$db->tx(null,function()use($db,$org,$a,$b,$hall,$otherHall){
        $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ATT','display_name'=>'Attachment fixture','public_slug'=>'branch-runtime-sender-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
        foreach([[$a,'ATTA',$hall],[$b,'ATTB',$otherHall]] as [$unit,$code,$resource]){
            $db->insert('org_units',['id'=>$unit,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
            $db->insert('catalog_items',['id'=>$resource,'org_id'=>$org,'unit_id'=>$unit,'item_kind'=>'HALL','item_code'=>$code,'name'=>$code,'state'=>'ACTIVE','created_at'=>'2026-01-01 00:00:00.000000'],'fixture');
        }
    });
}
if(!is_file(__DIR__.'/BranchRuntimeSender.php'))throw new RuntimeException('RED: branch runtime sender absent');
require_once __DIR__.'/BranchRuntimeSender.php';
require_once __DIR__.'/BranchReplicaDispatcher.php';
check($from->mysql&&$to->mysql&&$from->one('SELECT @@server_uuid AS u')['u']!==$to->one('SELECT @@server_uuid AS u')['u'],'independent MySQL stores');
$tls=$root.'/tls';mkdir($tls,0700);$q=escapeshellarg($tls);
exec('openssl req -x509 -newkey rsa:2048 -nodes -keyout '.$q.'/key.pem -out '.$q.'/cert.pem -days 1 -subj /CN=localhost -addext "subjectAltName=DNS:localhost" 2>/dev/null',$unused,$status);
check($status===0,'synthetic TLS certificate generated');
$start=static function(int $port=0)use($tls){
    if(is_file($tls.'/port'))unlink($tls.'/port');
    $p=proc_open(['python3',__DIR__.'/test-branch-runtime-sender-peer.py',$tls,__DIR__.'/test-branch-runtime-sender-worker.php',(string)$port],
        [0=>['pipe','r'],1=>['file',$tls.'/server.out','a'],2=>['file',$tls.'/server.err','a']],$pipes);
    if(!is_resource($p))throw new RuntimeException('Synthetic TLS peer unavailable');fclose($pipes[0]);
    for($i=0;$i<100&&!is_file($tls.'/port');$i++)usleep(50000);
    if(!is_file($tls.'/port'))throw new RuntimeException('Synthetic TLS peer failed to start');return $p;
};
$stop=static function($p):void{if(is_resource($p)){proc_terminate($p);proc_close($p);}};
$proc=$start();$port=(int)trim(file_get_contents($tls.'/port'));$stop($proc);$proc=null;
try{
    $endpoint='https://localhost:'.$port.'/branch-sync.php';$leaf=file_get_contents($tls.'/cert.pem');$fingerprint=openssl_x509_fingerprint($leaf,'sha256');
    $profileBody=['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>hex($org),'manifest_sha256'=>hash('sha256',$manifestWire),'revision'=>1,
        'sender'=>$node,'recipient'=>$central,'partition'=>hex($a),'epoch'=>1,'sender_public_key'=>base64_encode($sourcePk),'recipient_public_key'=>base64_encode($receiverPk),
        'endpoint'=>$endpoint,'certificate_sha256'=>$fingerprint,'ca_sha256'=>hash('sha256',$leaf)];
    $profileWire=signed($profileBody,$rootKey);
    $identity=BranchRuntimeIdentity::stage($from->config,['v'=>1,'org'=>hex($org),'node'=>$node,'root_public'=>base64_encode($rootPk),
        'node_secret'=>base64_encode($source),'manifest'=>$manifestWire,'peers'=>[['wire'=>$profileWire,'ca'=>base64_encode($leaf),'leaf'=>base64_encode($leaf)]]]);
    $authority=$identity->authority();
    $fence=new BranchWriteFence($authority,new BranchOwnership($org,fn($t,$id)=>$from->get($t,$id)),$org,$node,1,1);
    denied(fn()=>BranchRuntimeSender::bind($from,$identity,$fence),'unbound source fence refused');
    $from->bindBranchWriteFence($fence);
    $different=new BranchWriteFence($authority,new BranchOwnership($org,fn($t,$id)=>$from->get($t,$id)),$org,$node,1,1);
    denied(fn()=>BranchRuntimeSender::bind($from,$identity,$different),'equivalent but unbound source fence refused');
    $sender=BranchRuntimeSender::bind($from,$identity,$fence);
    denied(fn()=>BranchRuntimeSender::bind($from,$identity,$fence),'source runtime cannot replace bound journal');
    $hallRow=$from->get('catalog_items',$hall);
    $from->tx($org,fn()=>$from->update('catalog_items',$hallRow,['name'=>'Offline catalog revision'],'fixture'));
    $png=makePng();$key=bin2hex(random_bytes(24));$hash=hash('sha256',$png,true);file_put_contents($src.'/files/'.$key,$png);chmod($src.'/files/'.$key,0600);
    $row=$from->tx($org,fn()=>$from->insert('attachments',['id'=>$id,'org_id'=>$org,'unit_id'=>$a,'target_item_id'=>$hall,'storage_key'=>$key,'file_purpose'=>'HALL_MEDIA','access_class'=>'PUBLIC_ASSET','original_name'=>'qa.png','verified_mime'=>'image/png','size_bytes'=>strlen($png),'sha256_digest'=>$hash,'state'=>'CLEAN','scan_at'=>utc(),'state_reason'=>'TYPE_AND_SIZE_VALIDATED'],'fixture'));
    $audit=$from->all("SELECT event_details FROM audit_events WHERE result_code='BRANCH_BATCH_OUT_PENDING_V1' ORDER BY reason_code");
    check(count($audit)===2&&!str_contains(packJson($audit),'Offline catalog revision')&&!str_contains(packJson($audit),$key),'actual source transactions produce encrypted pending batches through bound journal');
    $pending=$sender->flush(1);
    check($pending===['delivered'=>0,'retry'=>1,'pending'=>2],'offline failure leaves both pending with no false success');
    check($to->get('catalog_items',$hall)['name']!=='Offline catalog revision'&&$to->get('attachments',$id)===null,'offline center has no false replicated rows');
    $config=['manifest'=>$manifestWire,'profile'=>$profileWire,'root_public'=>bin2hex($rootPk),'org'=>hex($org),'central'=>$central,
        'central_secret'=>bin2hex($receiver),'db'=>$to->config];
    file_put_contents($tls.'/fixture.json',packJson($config));chmod($tls.'/fixture.json',0600);
    $proc=$start($port);
    $one=$sender->flush(1);
    if($one!==['delivered'=>1,'retry'=>0,'pending'=>1]&&is_file($tls.'/worker.err'))echo file_get_contents($tls.'/worker.err');
    check($one===['delivered'=>1,'retry'=>0,'pending'=>1]&&$to->get('catalog_items',$hall)['name']==='Offline catalog revision'&&$to->get('attachments',$id)===null,'bounded FIFO sends exactly first pending row and verifies ack');
    unlink($src.'/files/'.$key);
    $two=$sender->flush(1);
    check($two===['delivered'=>1,'retry'=>0,'pending'=>0]&&$to->get('attachments',$id)['sha256_digest']===$hash&&file_get_contents($dst.'/files/'.$key)===$png,'actual HTTPS attachment sends original sealed packets after source deletion and exact DB receipt');
    check($sender->flush(1)===['delivered'=>0,'retry'=>0,'pending'=>0],'empty queue reports no phantom delivery');
    denied(fn()=>$sender->flush(0),'invalid batch limit refused');
    $ca=$src.'/branch-transport-v1/peer-ca.pem';$original=file_get_contents($ca);file_put_contents($ca,'tampered');
    denied(fn()=>$sender->flush(1),'tampered pinned CA fails closed');
    file_put_contents($ca,$original);
}finally{$stop($proc);}
echo "Branch runtime sender contract passed\n";

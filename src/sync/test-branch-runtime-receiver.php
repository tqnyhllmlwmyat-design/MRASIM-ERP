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
        $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ATT','display_name'=>'Attachment fixture','public_slug'=>'branch-runtime-receiver-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
        foreach([[$a,'ATTA',$hall],[$b,'ATTB',$otherHall]] as [$unit,$code,$resource]){
            $db->insert('org_units',['id'=>$unit,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
            $db->insert('catalog_items',['id'=>$resource,'org_id'=>$org,'unit_id'=>$unit,'item_kind'=>'HALL','item_code'=>$code,'name'=>$code,'state'=>'ACTIVE'],'fixture');
        }
    });
}
$png=makePng();$key=bin2hex(random_bytes(24));$hash=hash('sha256',$png,true);
file_put_contents($src.'/files/'.$key,$png);chmod($src.'/files/'.$key,0600);
$old=$from->tx($org,fn()=>$from->insert('attachments',['id'=>$id,'org_id'=>$org,'unit_id'=>$a,'target_item_id'=>$hall,'storage_key'=>$key,'file_purpose'=>'HALL_MEDIA','access_class'=>'PUBLIC_ASSET','original_name'=>'qa.png','verified_mime'=>'image/png','size_bytes'=>strlen($png),'sha256_digest'=>$hash,'state'=>'CLEAN','scan_at'=>utc(),'state_reason'=>'TYPE_AND_SIZE_VALIDATED'],'fixture'));
if(!is_file(__DIR__.'/BranchRuntimeReceiver.php'))throw new RuntimeException('RED: branch runtime receive handler absent');
require_once __DIR__.'/BranchRuntimeReceiver.php';
require_once __DIR__.'/BranchBatchNetwork.php';
require_once __DIR__.'/BranchMutationJournal.php';
require_once __DIR__.'/BranchAttachmentSpool.php';
if(!$from->mysql||!$to->mysql)throw new RuntimeException('Two independent MySQL stores required');
check($from->one('SELECT @@server_uuid AS u')['u']!==$to->one('SELECT @@server_uuid AS u')['u'],'independent MySQL stores');
$tls=$root.'/tls';mkdir($tls,0700);
$q=escapeshellarg($tls);
exec('openssl req -x509 -newkey rsa:2048 -nodes -keyout '.$q.'/key.pem -out '.$q.'/cert.pem -days 1 -subj /CN=localhost -addext "subjectAltName=DNS:localhost" 2>/dev/null',$unused,$status);
check($status===0,'synthetic TLS certificate generated');
$proc=proc_open(['python3',__DIR__.'/test-branch-runtime-receiver-peer.py',$tls,__DIR__.'/test-branch-runtime-receiver-worker.php'],
    [0=>['pipe','r'],1=>['file',$tls.'/server.out','a'],2=>['file',$tls.'/server.err','a']],$pipes);
if(!is_resource($proc))throw new RuntimeException('Test TLS peer startup failed');
try{
    fclose($pipes[0]);for($i=0;$i<100&&!is_file($tls.'/port');$i++)usleep(50000);
    check(is_file($tls.'/port'),'real local TLS peer ready');
    $endpoint='https://localhost:'.trim(file_get_contents($tls.'/port')).'/branch-sync.php';
    $leaf=file_get_contents($tls.'/cert.pem');$fingerprint=openssl_x509_fingerprint($leaf,'sha256');
    $profileBody=['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>hex($org),'manifest_sha256'=>hash('sha256',$manifestWire),'revision'=>1,
        'sender'=>$node,'recipient'=>$central,'partition'=>hex($a),'epoch'=>1,'sender_public_key'=>base64_encode($sourcePk),'recipient_public_key'=>base64_encode($receiverPk),
        'endpoint'=>$endpoint,'certificate_sha256'=>$fingerprint,'ca_sha256'=>hash('sha256',$leaf)];
    $profileWire=signed($profileBody,$rootKey);
    $profile=BranchPeerProfile::verify($profileWire,$manifestWire,$rootPk,hex($org),$central,$receiverPk);
    $sourceProfile=BranchPeerProfile::verify($profileWire,$manifestWire,$rootPk,hex($org),$node,$sourcePk);
    $fence=new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$to->get($t,$id)),$org,$central,1,1);
    denied(fn()=>new BranchRuntimeReceiver($to,$m,$central,$receiver,$fence,[$profile]),'constructor rejects unbound central fence');
    $to->bindBranchWriteFence($fence);
    $different=new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$to->get($t,$id)),$org,$central,1,1);
    denied(fn()=>new BranchRuntimeReceiver($to,$m,$central,$receiver,$different,[$profile]),'constructor rejects equivalent but unbound fence');
    denied(fn()=>new BranchRuntimeReceiver($to,$m,$central,$receiver,$fence,[$sourceProfile]),'source-local peer profile cannot be receiver profile');
    denied(fn()=>new BranchRuntimeReceiver($to,$m,$central,$other,$fence,[$profile]),'wrong central signing key rejected');
    $modifiedManifest=packetBody($manifestWire);$modifiedManifest['branches']=array_reverse($modifiedManifest['branches']);
    $modifiedWire=signed($modifiedManifest,$rootKey);$otherProfileBody=$profileBody;$otherProfileBody['manifest_sha256']=hash('sha256',$modifiedWire);
    $otherProfile=BranchPeerProfile::verify(signed($otherProfileBody,$rootKey),$modifiedWire,$rootPk,hex($org),$central,$receiverPk);
    denied(fn()=>new BranchRuntimeReceiver($to,$m,$central,$receiver,$fence,[$otherProfile]),'same revision but different signed manifest profile rejected');
    $runtime=new BranchRuntimeReceiver($to,$m,$central,$receiver,$fence,[$profile]);
    $spool=new BranchAttachmentSpool($from,$m,$node,$central,1,$source,$receiverPk);
    $scope=['org'=>hex($org),'sender'=>$node,'recipient'=>$central,'partition'=>hex($a),'epoch'=>1];
    $outbox=new BranchBatchOutbox($from,$m,$node,$central,$source,1);
    $tid=$from->tx($org,fn()=>$spool->prepare($old));
    $change=BranchAttachmentReplica::change(null,$old,$tid,$scope);
    $wire=$outbox->enqueue(hex(newId()),[$change]);
    $call=static fn($method,$type,$path,$body,$tls)=>$runtime->handle($method,$type,$path,$body,$tls);
    check($call('GET','application/json','/branch-sync.php',$wire,true)['status']===405,'wrong method refused');
    check($call('POST','text/plain','/branch-sync.php',$wire,true)['status']===415,'wrong content type refused');
    check($call('POST','application/json','/branch-sync.php',$wire,false)['status']===403,'untrusted plaintext refused');
    check($call('POST','application/json','/branch-sync.php?sender='.$node,$wire,true)['status']===404,'query or nonexact path refused');
    check($call('POST','application/json','/branch-sync.php',str_repeat('A',1048577),true)['status']===413,'oversized body refused');
    check($call('POST','application/json','/branch-sync.php','{',true)['status']===400,'malformed body refused');
    $bad=packetBody($wire);$bad['sender']=$foreignNode;
    check($call('POST','application/json','/branch-sync.php',BranchChangeBatch::sign($bad,$other),true)['status']===403,'unenrolled sender refused');
    $bad=packetBody($wire);
    check($call('POST','application/json','/branch-sync.php',BranchChangeBatch::sign($bad,$other),true)['status']===403,'known sender wrong signature refused');
    $input=fopen('php://temp','w+b');fwrite($input,$wire);rewind($input);
    check($runtime->handleStream('POST','application/json','/branch-sync.php',$input,true,'1048577')['status']===413&&ftell($input)===0,'declared oversized stream rejected before reading');
    check($runtime->handleStream('POST','application/json','/branch-sync.php',$input,true,'-1')['status']===400&&ftell($input)===0,'invalid content length rejected before reading');
    check($runtime->handleStream('POST','application/json','/branch-sync.php',$input,false,(string)strlen($wire))['status']===403&&ftell($input)===0,'untrusted TLS rejected before reading stream');
    check($runtime->handleStream('POST','application/json','/branch-sync.php',$input,true,(string)(strlen($wire)+1))['status']===400,'truncated stream and content length mismatch refused');
    rewind($input);
    check($runtime->handleStream('POST','application/json','/branch-sync.php',$input,true,(string)strlen($wire))['status']===409,'valid bounded stream reaches strict replica and refuses incomplete attachment');
    fclose($input);
    $r=$call('POST','application/json','/branch-sync.php',$wire,true);
    check($r['status']===409&&$to->get('attachments',$id)===null&&$outbox->pending()===[$wire],'unmaterialized attachment row rejected before receipt');
    $fixture=['manifest'=>$manifestWire,'profile'=>$profileWire,'root_public'=>bin2hex($rootPk),'org'=>hex($org),'central'=>$central,
        'central_secret'=>bin2hex($receiver),'db'=>$to->config];
    file_put_contents($tls.'/fixture.json',packJson($fixture));chmod($tls.'/fixture.json',0600);
    $client=new BranchAttachmentDelivery($m,$node,$central,$source,$receiverPk);
    $transport=new BranchAttachmentHttps($sourceProfile->attachmentEndpoint(),$tls.'/cert.pem',$sourceProfile->attachmentSpkiPin($leaf));
    $network=new BranchBatchNetwork($outbox,$endpoint,$fingerprint,$tls.'/cert.pem',$receiverPk,
        fn($pending)=>$client->deliverPending($spool,$outbox,$pending,$transport));
    $result=$network->flush();
    check($result===['delivered'=>1,'retry'=>0,'pending'=>0],'actual HTTPS attachment and committed signed batch receipt through runtime handler');
    check($to->get('attachments',$id)['sha256_digest']===$hash&&file_get_contents($dst.'/files/'.$key)===$png,'central MySQL row exact and file exact');
    $dup=$call('POST','application/json','/branch-sync.php',$wire,true);
    check($dup['status']===200&&packetBody($dup['body'])['wire_sha256']===hash('sha256',$wire),'replay exact committed receipt from central handler');
    $fromFence=new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$from->get($t,$id)),$org,$node,1,1);
    $from->bindBranchWriteFence($fromFence);
    denied(fn()=>new BranchRuntimeReceiver($from,$m,$central,$receiver,$fromFence,[$profile]),'branch fence cannot act as central receiver');
    $to->bindBranchMutationJournal(new BranchMutationJournal($outbox,fn()=>throw new RuntimeException('unexpected journal')));
    check($call('POST','application/json','/branch-sync.php',$wire,true)['status']===503,'runtime refuses after source journal becomes bound');
}finally{proc_terminate($proc);proc_close($proc);}
echo "Branch runtime receiver contract passed\n";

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
$prepare=static fn() => BranchAttachmentTransfer::prepare($from,$m,$node,$central,1,$source,$receiverPk,hex($id));
$p=$prepare();$mid=$p['transfer_id'];check(count($p['chunks'])>1,'bounded encrypted chunks prepared from source file');
check(!str_contains($p['manifest'],$key)&&!str_contains(packJson(packetBody($p['manifest'])),$key),'raw storage key absent from signed manifest');
foreach($p['chunks'] as $chunk)check(!str_contains(packJson(packetBody($chunk)),base64_encode(substr($png,0,100))),'file bytes sealed to recipient');
$receiverFactory=static fn($dir,$secret=null,$sender=null,$pk=null)=>new BranchAttachmentReceiver($dir,$m,$central,$secret??$receiver,$sender??$node,$pk??$sourcePk);
$r=$receiverFactory($dst);
denied(fn()=>BranchAttachmentTransfer::prepare($from,$m,$foreignNode,$central,1,$other,$receiverPk,hex($id)),'foreign branch cannot prepare attachment');
denied(fn()=>$receiverFactory($foreign,$other)->begin($p['manifest']),'wrong recipient key cannot open manifest');
denied(fn()=>$receiverFactory($foreign,$receiver,$foreignNode,$otherPk)->begin($p['manifest']),'wrong expected sender rejected');
$bad=unpackJson($p['manifest']);$sig=base64_decode($bad['sig'],true);$sig[0]=chr(ord($sig[0])^1);$bad['sig']=base64_encode($sig);
denied(fn()=>$r->begin(packJson($bad)),'modified manifest signature rejected');
check($r->begin($p['manifest'])===$mid,'signed manifest durably staged');
check($r->begin($p['manifest'])===$mid,'duplicate manifest idempotent');
check($r->begin($prepare()['manifest'])===$mid,'regenerated signed manifest with same protected context idempotent');
denied(fn()=>$r->publish($mid),'incomplete transfer cannot publish');
check(!file_exists($dst.'/files/'.$key),'no partial file exposed');
if($from->mysql){
    if(!is_file(__DIR__.'/BranchAttachmentReplica.php'))throw new RuntimeException('RED: strict attachment replica not implemented');
    require_once __DIR__.'/BranchAttachmentReplica.php';
    $scope=['org'=>hex($org),'sender'=>$node,'recipient'=>$central,'partition'=>hex($a),'epoch'=>1];
    $changeRow=BranchAttachmentReplica::change(null,$old,$mid,$scope);
    check(!array_key_exists('storage_key',$changeRow['row'])&&!array_key_exists('encryption_key_ref',$changeRow['row']),'business row does not transmit private storage key or encryption ref');
    $outbox=new BranchBatchOutbox($from,$m,$node,$central,$source,1);
    $inbox=new BranchBatchInbox($to,$m,$central,$receiver);
    $app=new BranchAttachmentReplica($to,$m,$central,$r);
    $wire=$outbox->enqueue(hex(newId()),[$changeRow]);
    denied(fn()=>$inbox->accept($wire,$sourcePk,$node,$app->apply(...)),'signed attachment row is refused before exact blob publication');
    check($to->get('attachments',$id)===null&&$outbox->pending()===[$wire],'incomplete blob leaves no committed attachment row or receipt');
}

$r->receiveChunk($mid,$p['chunks'][0]);$r->receiveChunk($mid,$p['chunks'][0]);
$r=$receiverFactory($dst);
denied(fn()=>$r->publish($mid),'incomplete transfer persists across reopen');
$bad=packetBody($p['chunks'][1]);$box=base64_decode($bad['payload_box'],true);$box[0]=chr(ord($box[0])^1);$bad['payload_box']=base64_encode($box);
denied(fn()=>$r->receiveChunk($mid,signed($bad,$source)),'modified sealed chunk with valid outer signature rejected');
$bad=packetBody($p['chunks'][1]);$bad['index']=0;
denied(fn()=>$r->receiveChunk($mid,signed($bad,$source)),'chunk replay to wrong index rejected');
$bad=packetBody($p['chunks'][1]);$bad['transfer_id']=str_repeat('0',64);
denied(fn()=>$r->receiveChunk($mid,signed($bad,$source)),'chunk replay to another transfer denied');
for($i=count($p['chunks'])-1;$i>=1;$i--)$r->receiveChunk($mid,$p['chunks'][$i]);
file_put_contents($dst.'/files/'.$key,'conflicting bytes');
denied(fn()=>$r->publish($mid),'conflicting destination not overwritten');
check(file_get_contents($dst.'/files/'.$key)==='conflicting bytes','conflicting destination preserved');
unlink($dst.'/files/'.$key);
$done=$r->publish($mid);check(!isset($done['storage_key'])&&$done['sha256']===bin2hex($hash),'publication result exposes only digest metadata');
check(file_get_contents($dst.'/files/'.$key)===$png,'exact bytes atomically materialized');
check($r->publish($mid)===$done,'duplicate publication idempotent');
if($from->mysql){
    $app=new BranchAttachmentReplica($to,$m,$central,$r);
    $badBatch=BranchChangeBatch::verify($wire,$sourcePk,$m,$central,$node);
    $badChange=$changeRow;$badChange['op']='UPDATE';$badChange['before_version']=1;$badChange['after_version']=2;$badChange['row']['row_version']=2;
    $badBatch['changes'][]=$badChange;
    $badWire=BranchChangeBatch::sign($badBatch,$source);
    denied(fn()=>$inbox->accept($badWire,$sourcePk,$node,$app->apply(...)),'materialized blob cannot be reused for mismatched row version within a batch');
    check($to->get('attachments',$id)===null&&file_get_contents($dst.'/files/'.$key)===$png&&$outbox->pending()===[$wire],
        'failed multi-change batch rolls back row, retains exact private blob for safe retry');
    $foreignRow=$changeRow;$foreignRow['row']['target_item_id']=hex($otherHall);
    $foreignBatch=BranchChangeBatch::verify($wire,$sourcePk,$m,$central,$node);$foreignBatch['changes']=[$foreignRow];
    denied(fn()=>$inbox->accept(BranchChangeBatch::sign($foreignBatch,$source),$sourcePk,$node,$app->apply(...)),'signed attachment with foreign target refused');
    $receipt=$inbox->accept($wire,$sourcePk,$node,$app->apply(...));$outbox->acknowledge($receipt,$receiverPk);
    $stored=$to->get('attachments',$id);
    check($stored!==null&&BranchAttachmentReplica::publicRow($stored)===BranchAttachmentReplica::publicRow($old)&&$stored['storage_key']===$key,
        'verified attachment row and exact local blob committed before receipt');
    check($outbox->pending()===[]&&$inbox->accept($wire,$sourcePk,$node,$app->apply(...))===$receipt,'verified row receipt and replay idempotent');
    $audit=$to->one("SELECT after_state FROM audit_events WHERE org_id=? AND entity_id=? AND event_kind='INSERT'",[bytes($org),bytes($id)]);
    check($audit&&!str_contains($audit['after_state'],$key)&&!array_key_exists('storage_key',unpackJson($audit['after_state'])),'replica audit never serializes raw storage key');
}

$expected=['org'=>hex($org),'sender'=>$node,'recipient'=>$central,'partition'=>hex($a),'epoch'=>1,'attachment_id'=>hex($id),'version'=>1,'size'=>strlen($png),'sha256'=>bin2hex($hash),'mime'=>'image/png'];
check($r->verifiedKey($mid,$expected)===$key,'materialization key returned only for exact authorized attachment context');
$wrong=$expected;$wrong['version']=2;denied(fn()=>$r->verifiedKey($mid,$wrong),'materialized file cannot be bound to different row version');
$wrong=$expected;$wrong['partition']=hex($b);denied(fn()=>$r->verifiedKey($mid,$wrong),'materialized file cannot be bound to foreign partition');
file_put_contents($dst.'/files/'.$key,substr($png,0,10));
denied(fn()=>$r->verifiedKey($mid,$expected),'altered/truncated materialized file fails closed');
file_put_contents($dst.'/files/'.$key,$png);
file_put_contents($src.'/files/'.$key,substr($png,0,10));denied($prepare,'truncated source rejected');
file_put_contents($src.'/files/'.$key,$png);
$from->tx($org,fn()=>$from->update('attachments',$from->get('attachments',$id),['storage_key'=>'../escape'],'fixture'));
denied($prepare,'path traversal rejected before file access');
$from->tx($org,fn()=>$from->update('attachments',$from->get('attachments',$id),['storage_key'=>$key,'encryption_key_ref'=>'unknown-private-key'],'fixture'));
denied($prepare,'protected encryption ref requires explicit design; not copied');
$from->tx($org,fn()=>$from->update('attachments',$from->get('attachments',$id),['encryption_key_ref'=>null],'fixture'));
if(PHP_OS_FAMILY!=='Windows'){
    unlink($src.'/files/'.$key);$outside=$root.'/outside';file_put_contents($outside,$png);symlink($outside,$src.'/files/'.$key);
    denied($prepare,'source symlink rejected');
    unlink($src.'/files/'.$key);file_put_contents($src.'/files/'.$key,$png);
    unlink($dst.'/files/'.$key);symlink($outside,$dst.'/files/'.$key);
    denied(fn()=>$r->publish($mid),'destination symlink rejected');
    denied(fn()=>$r->verifiedKey($mid,$expected),'symlink materialization not trusted');
}
echo "Attachment transfer verified on ".($from->mysql?'MySQL':'SQLite')." (no real network or UI activation)\n";

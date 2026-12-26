<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchBatchOutbox.php';
require_once __DIR__.'/BranchBatchInbox.php';

$failures=0;
function check(bool $ok,string $name):void{
    global $failures;echo ($ok?'PASS ':'FAIL ').$name.PHP_EOL;if(!$ok)$failures++;
}
function denied(callable $f,string $name):void{
    try{$f();check(false,$name);}catch(Fault|InvalidArgumentException|RuntimeException $e){check(true,$name);}
}
function sk():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signed(array $body,string $secret):string{
    $raw=packJson($body);
    return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$secret))]);
}
$file=tempnam(sys_get_temp_dir(),'outbox-secure-');
if(!$file)throw new RuntimeException('Synthetic test storage unavailable');
register_shutdown_function(static function()use($file){foreach([$file,$file.'-wal',$file.'-shm'] as $p)if(is_file($p))unlink($p);});
$mysqlPort=getenv('SYNC_QA_PORT_A');
$storage=$mysqlPort?[
    'db_dsn'=>"mysql:host=127.0.0.1;port=$mysqlPort;dbname=transport;charset=utf8mb4",
    'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')
]:['db_dsn'=>'sqlite:'.$file];
$cfg=$storage+['secret'=>bin2hex(random_bytes(32))];
$from=new Database($cfg);
$to=new Database(['db_dsn'=>'sqlite::memory:','secret'=>bin2hex(random_bytes(32))]);
$org=newId();$a=newId();$node=hex(newId());$recipient=hex(newId());$root=sk();$source=sk();$receiver=sk();
$sourcePk=sodium_crypto_sign_publickey_from_secretkey($source);$receiverPk=sodium_crypto_sign_publickey_from_secretkey($receiver);
foreach([$from,$to] as $db){
    $db->install();
    $db->tx(null,function()use($db,$org,$a){
        $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'CONF','display_name'=>'Fixture','public_slug'=>'outbox-confidentiality-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
        $db->insert('org_units',['id'=>$a,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'A','state'=>'ACTIVE'],'fixture');
    });
}
$m=BranchAuthorityManifest::verify(signed(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$recipient,'branches'=>[['branch'=>hex($a),'node'=>$node,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
$out=new BranchBatchOutbox($from,$m,$node,$recipient,$source,1);
$in=new BranchBatchInbox($to,$m,$recipient,$receiver);
$id1=newId();$id2=newId();$batch1=hex(newId());$batch2=hex(newId());
$marker='SYNTHETIC_PRIVATE_BOOKING_'.$batch1;
$change=static fn(string $id,string $name):array=>['table'=>'catalog_items','id'=>hex($id),'op'=>'INSERT','before_version'=>0,'after_version'=>1,
    'row'=>['id'=>hex($id),'org_id'=>hex($org),'unit_id'=>hex($a),'row_version'=>1,'name'=>$name,'item_code'=>strtoupper(substr(hex($id),0,12)),'item_kind'=>'HALL','state'=>'ACTIVE']];
$c1=$change($id1,$marker);$c2=$change($id2,'Synthetic second payload');
$w1=$out->enqueue($batch1,[$c1]);$w2=$out->enqueue($batch2,[$c2]);
$query=static fn(string $batch):array=>$from->one("SELECT * FROM audit_events WHERE org_id=? AND result_code='BRANCH_BATCH_OUT_PENDING_V1' AND entity_id=?",[bytes($org),bytes(requireId($batch))]);
$q1=$query($batch1);$q2=$query($batch2);$d1=unpackJson($q1['event_details']);$d2=unpackJson($q2['event_details']);
$keys=array_keys($d1);sort($keys);
check($keys===['batch_id','change_sha256','sealed_wire','seq','wire_sha256'],'queued audit has only sealed wire and metadata');
check(!str_contains($q1['event_details'],$w1)&&!isset($d1['wire'])&&!str_contains($q1['event_details'],unpackJson($w1)['body']),'signed packet and reversible plaintext body not stored raw');
check(!str_contains($q1['event_details'],$cfg['secret'])&&!str_contains($q1['event_details'],$marker),'local key and business plaintext absent from serialized audit event');
$visible=safeRow('audit_events',$q1);
check(array_keys($visible['event_details'])!==[]&&!isset($visible['event_details']['wire'])&&!isset($visible['event_details']['sealed_wire']),'audit view excludes raw and sealed packets');
$reopened=new BranchBatchOutbox(new Database($cfg),$m,$node,$recipient,$source,1);
check($reopened->pending()===[$w1,$w2],'exact signed bytes restored after durable reopen');
check($reopened->enqueue($batch1,[$c1])===$w1,'duplicate enqueue reuses exact encrypted packet');
$wrong=new BranchBatchOutbox(new Database($storage+['secret'=>bin2hex(random_bytes(32))]),$m,$node,$recipient,$source,1);
denied(fn()=>$wrong->pending(),'wrong local key cannot recover pending changes');
denied(fn()=>$wrong->enqueue($batch1,[$c1]),'wrong local key cannot recover duplicate packet');
$apply=static function(array $v)use($to){foreach($v['changes'] as $c){$r=$c['row'];$to->insert('catalog_items',['id'=>requireId($r['id']),'org_id'=>requireId($r['org_id']),'unit_id'=>requireId($r['unit_id']),'name'=>$r['name'],'item_code'=>$r['item_code'],'item_kind'=>$r['item_kind'],'state'=>$r['state']],'fixture:receiver');}};
$receipt=$in->accept($w1,$sourcePk,$node,$apply);
denied(fn()=>$wrong->acknowledge($receipt,$receiverPk),'wrong local key cannot acknowledge an unverified local packet');
// Malicious storage mutations are deliberately confined to this isolated QA database.
$replace=static function(array $details)use($from,$q1):void{$from->execute('UPDATE audit_events SET event_details=? WHERE id=?',[packJson($details),bytes($q1['id'])]);};
if(is_string($d1['sealed_wire']??null)&&is_string($d2['sealed_wire']??null)){
    $cipher=base64_decode($d1['sealed_wire'],true);
    $cipher[strlen($cipher)-1]=chr(ord($cipher[strlen($cipher)-1])^1);
    try{
        $bad=$d1;$bad['sealed_wire']=base64_encode($cipher);$replace($bad);
        denied(fn()=>$out->pending(),'modified authenticated ciphertext fails closed');
        denied(fn()=>$out->enqueue($batch1,[$c1]),'tampered duplicate fails closed');
        denied(fn()=>$out->acknowledge($receipt,$receiverPk),'tampered receipt target fails closed');
        $bad=$d1;$bad['sealed_wire']=$d2['sealed_wire'];$replace($bad);
        denied(fn()=>$out->pending(),'ciphertext swapped between batches fails authenticated context');
        $replace($d2);denied(fn()=>$out->pending(),'whole encrypted record swapped to wrong database identity fails');
        $bad=$d1;$bad['wire_sha256']=str_repeat('0',64);$replace($bad);
        denied(fn()=>$out->pending(),'tampered wire digest fails closed');
        $bad=$d1;$bad['change_sha256']=str_repeat('0',64);$replace($bad);
        denied(fn()=>$out->pending(),'tampered change digest fails closed');
        $bad=$d1;unset($bad['sealed_wire']);$bad['wire']=$w1;$replace($bad);
        denied(fn()=>$out->pending(),'legacy plaintext queued rows are not returned');
        denied(fn()=>$out->enqueue($batch1,[$c1]),'legacy plaintext duplicate rejected');
        check(!isset(safeRow('audit_events',$query($batch1))['event_details']['wire']),'legacy raw wire hidden by audit serialization');
    }finally{$replace($d1);}
}
check($out->pending()===[$w1,$w2],'restored valid pending packet unchanged');
$out->acknowledge($receipt,$receiverPk);
check($out->pending()===[$w2],'authenticated receipt clears exactly one sealed packet');
$out->acknowledge($receipt,$receiverPk);
check($out->pending()===[$w2],'receipt replay idempotent after storage sealing');
if($failures)throw new RuntimeException("$failures confidential outbox checks failed");
echo 'Encrypted outbox confidentiality contract passed on '.($from->mysql?'MySQL':'SQLite').PHP_EOL;

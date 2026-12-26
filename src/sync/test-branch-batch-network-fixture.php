<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchCatalogReplica.php';
require_once __DIR__.'/BranchBatchOutbox.php';
require_once __DIR__.'/BranchBatchInbox.php';
function loadFixture(string $p):array{
 $raw=realpath($p);if(!$raw||!is_file($raw)||is_link($p))throw new RuntimeException('Synthetic fixture missing');
 return json_decode(file_get_contents($raw),true,32,JSON_THROW_ON_ERROR);
}
function saveFixture(string $path,array $c):void{
 $f=fopen($path,'xb');if(!$f)throw new RuntimeException('Fixture file failed');
 try{fwrite($f,packJson($c));}finally{fclose($f);}@chmod($path,0600);
}
function makeManifest(array $c):BranchAuthorityManifest{return BranchAuthorityManifest::verify($c['manifest'],base64_decode($c['root_public'],true),$c['org']);}
function makeDb(array $c):Database{return new Database($c['db']);}
function keypairSecret():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signedFixture(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function publisher(array $c,Database $db,BranchAuthorityManifest $m):BranchBatchOutbox{return new BranchBatchOutbox($db,$m,$c['node'],$c['peer'],base64_decode($c['node_secret'],true),1);}
function response(array $data):void{echo packJson($data);}
if(PHP_SAPI==='cli-server'){
 header('Content-Type: application/json');header('Cache-Control: no-store');
 try{
  if(($_SERVER['REQUEST_METHOD']??'')!=='POST'||parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH)!=='/branch-sync.php'||
     ($_SERVER['REMOTE_ADDR']??'')!=='127.0.0.1'||($_SERVER['HTTP_X_FORWARDED_PROTO']??'')!=='https')throw new Fault(403,'Fixture requires TLS proxy');
  $c=loadFixture((string)getenv('BRANCH_QA_RECEIVER'));
  if(is_file(dirname((string)getenv('BRANCH_QA_RECEIVER')).'/.quarantine'))throw new Fault(503,'Fixture quarantined');
  $wire=file_get_contents('php://input',false,null,0,BranchChangeBatch::MAX_WIRE+1);
  if(!is_string($wire)||strlen($wire)>BranchChangeBatch::MAX_WIRE)throw new Fault(413,'Too large');
  $m=makeManifest($c);$db=makeDb($c);
  $db->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership(requireId($c['org']),fn($t,$id)=>$db->get($t,$id)),requireId($c['org']),$c['node'],1,1));
  $applier=new BranchCatalogReplica($db,$m,$c['node']);
  $inbox=new BranchBatchInbox($db,$m,$c['node'],base64_decode($c['node_secret'],true));
  echo $inbox->accept($wire,base64_decode($c['peer_public'],true),$c['peer'],$applier->apply(...));
 }catch(Throwable $e){http_response_code($e instanceof Fault?$e->status:403);echo '{"ok":false}';}
 return;
}
$op=$argv[1]??'';
if($op==='init'){
 [$aPath,$bPath,$url,$pin,$ca]=array_slice($argv,2);
 $org=newId();$branch=newId();$rowId=newId();$na=hex(newId());$nb=hex(newId());$root=keypairSecret();$ska=keypairSecret();$skb=keypairSecret();
 $manifest=signedFixture(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$nb,'branches'=>[['branch'=>hex($branch),'node'=>$na,'epoch'=>1]]],$root);
 $configs=[];
 foreach([[0,$na,$nb,$ska,$skb,'SYNC_QA_PORT_A'],[1,$nb,$na,$skb,$ska,'SYNC_QA_PORT_B']] as [$i,$node,$peer,$sk,$psk,$port]){
  $c=['org'=>hex($org),'branch'=>hex($branch),'item'=>hex($rowId),'node'=>$node,'peer'=>$peer,'manifest'=>$manifest,
    'root_public'=>base64_encode(sodium_crypto_sign_publickey_from_secretkey($root)),'node_secret'=>base64_encode($sk),
    'peer_public'=>base64_encode(sodium_crypto_sign_publickey_from_secretkey($psk)),
    'db'=>['db_dsn'=>'mysql:host=127.0.0.1;port='.getenv($port).';dbname=transport;charset=utf8mb4','db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]];
  if($i===0)$c+=['url'=>$url,'pin'=>$pin,'ca'=>$ca];
  $db=makeDb($c);$db->install();$db->tx(null,function()use($db,$org,$branch){
    $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG5','display_name'=>'TLS fixture org','public_slug'=>'batch-tls-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
    $db->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'A','state'=>'ACTIVE'],'fixture');
  });$configs[]=$c;
 }
 [$a,$b]=$configs;$db=makeDb($a);$m=makeManifest($a);$out=publisher($a,$db,$m);
 $db->tx($org,function()use($db,$out,$org,$branch,$rowId){
  $r=$db->insert('catalog_items',['id'=>$rowId,'org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'TLS-QA','name'=>'TLS-QA','state'=>'ACTIVE'],'fixture');
  $out->enqueue(hex(newId()),[BranchCatalogReplica::change(null,$r)]);
 });
 saveFixture($aPath,$a);saveFixture($bPath,$b);response(['ok'=>true]);exit;
}
$c=loadFixture($argv[2]??'');$db=makeDb($c);$m=makeManifest($c);
if($op==='inspect'){
 $r=$db->get('catalog_items',requireId($c['item']));
 $events=$db->one("SELECT COUNT(*) AS n FROM audit_events WHERE org_id=? AND result_code='BRANCH_BATCH_APPLIED_V1'",[bytes(requireId($c['org']))]);
 response(['exists'=>$r!==null,'applied'=>(int)$events['n'],'version'=>(int)($r['row_version']??0)]);exit;
}
$out=publisher($c,$db,$m);
if($op==='pending'){response(['pending'=>count($out->pending())]);exit;}
if($op==='packet'){response(['wire'=>$out->pending()[0]??null]);exit;}
if($op==='flush'){
 if(!is_file(__DIR__.'/BranchBatchNetwork.php'))throw new RuntimeException('RED: pinned branch batch network not implemented');
 require_once __DIR__.'/BranchBatchNetwork.php';
 $net=new BranchBatchNetwork($out,$c['url'],$c['pin'],$c['ca'],base64_decode($c['peer_public'],true));
 response($net->flush());exit;
}
throw new RuntimeException('Unknown synthetic fixture action');

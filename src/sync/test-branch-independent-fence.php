<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchWriteFence.php';
function check(bool $ok,string $name):void{if(!$ok)throw new RuntimeException($name);echo "PASS $name\n";}
function rejected(callable $f,string $name):void{try{$f();}catch(Fault $e){if(!in_array($e->status,[403,409],true))throw $e;echo "PASS $name\n";return;}throw new RuntimeException("Expected refusal: $name");}
function openDb(string $port):Database{
 if(!ctype_digit($port))throw new RuntimeException('MySQL test endpoint missing');
 return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);
}
$aDb=openDb((string)getenv('SYNC_QA_PORT_A'));$bDb=openDb((string)getenv('SYNC_QA_PORT_B'));
check($aDb->one('SELECT @@server_uuid AS server_id')['server_id']!==$bDb->one('SELECT @@server_uuid AS server_id')['server_id'],'distinct physical MySQL servers');
$org=newId();$a=newId();$b=newId();$root=str_repeat('4',32);$na=str_repeat('5',32);$nb=str_repeat('6',32);
foreach([$aDb,$bDb] as $db){
 $db->install();
 $db->tx(null,function()use($db,$org,$a,$b){
    $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG','display_name'=>'Test organization','public_slug'=>'independent-fence','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
    foreach([[$a,'A'],[$b,'B']] as [$id,$code])$db->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
 });
}
$secret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
$payload=packJson(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$root,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1],['branch'=>hex($b),'node'=>$nb,'epoch'=>1]]]);
$m=BranchAuthorityManifest::verify(packJson(['body'=>base64_encode($payload),'sig'=>base64_encode(sodium_crypto_sign_detached($payload,$secret))]),sodium_crypto_sign_publickey_from_secretkey($secret),hex($org));
foreach([[$aDb,$na],[$bDb,$nb]] as [$db,$node]){
 $db->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$db->get($t,$id)),$org,$node,1,1));
}
function item(string $o,string $u,string $code):array{return ['org_id'=>$o,'unit_id'=>$u,'item_kind'=>'HALL','item_code'=>$code,'name'=>$code,'state'=>'ACTIVE'];}
$aDb->tx($org,fn()=>$aDb->insert('catalog_items',item($org,$a,'A_LOCAL'),'node-a'));
$bDb->tx($org,fn()=>$bDb->insert('catalog_items',item($org,$b,'B_LOCAL'),'node-b'));
check((bool)$aDb->one("SELECT id FROM catalog_items WHERE item_code='A_LOCAL'")&&(bool)$bDb->one("SELECT id FROM catalog_items WHERE item_code='B_LOCAL'"),'both disconnected writers independently commit their scoped rows');
check(!$aDb->one("SELECT id FROM catalog_items WHERE item_code='B_LOCAL'")&&!$bDb->one("SELECT id FROM catalog_items WHERE item_code='A_LOCAL'"),'no replication claimed: separate databases retain independent records');
rejected(fn()=>$aDb->tx($org,fn()=>$aDb->insert('catalog_items',item($org,$b,'CROSS_A'),'node-a')),'node A cannot write branch B');
rejected(fn()=>$bDb->tx($org,fn()=>$bDb->insert('catalog_items',item($org,$a,'CROSS_B'),'node-b')),'node B cannot write branch A');
check(!$aDb->one("SELECT id FROM catalog_items WHERE item_code='CROSS_A'")&&!$bDb->one("SELECT id FROM catalog_items WHERE item_code='CROSS_B'"),'no unauthorized rows persist on either server');
echo "Independent MySQL write-fence engineering fixture passed; no pairing or replication enabled.\n";

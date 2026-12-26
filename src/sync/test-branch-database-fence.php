<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchWriteFence.php';
if(!method_exists(Database::class,'bindBranchWriteFence'))throw new RuntimeException('RED: branch write fence not integrated into Database');
function check(bool $ok,string $name):void{if(!$ok)throw new RuntimeException($name);echo "PASS $name\n";}
function denied(callable $f,string $name):void{try{$f();}catch(Fault $e){if(!in_array($e->status,[403,409],true))throw $e;echo "PASS $name\n";return;}throw new RuntimeException("Expected refusal: $name");}
$db=new Database(['db_dsn'=>'sqlite::memory:']);$db->install();
$org=newId();$a=newId();$b=newId();$root=str_repeat('4',32);$na=str_repeat('5',32);$nb=str_repeat('6',32);
$db->tx(null,function()use($db,$org,$a,$b){
 $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG','display_name'=>'Test org','public_slug'=>'guard-test','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 foreach([[$a,'A'],[$b,'B']] as [$id,$code])$db->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
});
function item(string $org,string $unit,string $code):array{return ['org_id'=>$org,'unit_id'=>$unit,'item_kind'=>'HALL','item_code'=>$code,'name'=>$code,'state'=>'ACTIVE'];}
$x=$db->tx($org,fn()=>$db->insert('catalog_items',item($org,$a,'BASEA'),'fixture'));
$y=$db->tx($org,fn()=>$db->insert('catalog_items',item($org,$b,'BASEB'),'fixture'));
$db->tx($org,fn()=>$db->update('catalog_items',$y,['name'=>'Standalone B'],'fixture'));
check($db->get('catalog_items',$y['id'])['name']==='Standalone B','standalone behavior before bind');
$secret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
$payload=packJson(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$root,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>1],['branch'=>hex($b),'node'=>$nb,'epoch'=>1]]]);
$m=BranchAuthorityManifest::verify(packJson(['body'=>base64_encode($payload),'sig'=>base64_encode(sodium_crypto_sign_detached($payload,$secret))]),sodium_crypto_sign_publickey_from_secretkey($secret),hex($org));
$fence=new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$db->get($t,$id)),$org,$na,1,1);
$db->bindBranchWriteFence($fence);
$db->tx($org,fn()=>$db->insert('catalog_items',item($org,$a,'LOCAL'),'writer'));
check((bool)$db->one("SELECT id FROM catalog_items WHERE item_code='LOCAL'"),'owned domain row saved');
denied(fn()=>$db->tx($org,fn()=>$db->insert('catalog_items',item($org,$b,'FOREIGN'),'writer')),'foreign branch insert denied by actual database wrapper');
check(!$db->one("SELECT id FROM catalog_items WHERE item_code='FOREIGN'"),'foreign row not persisted');
denied(fn()=>$db->tx($org,fn()=>$db->update('catalog_items',$db->get('catalog_items',$y['id']),['name'=>'Tampered'],'writer')),'foreign update denied by actual wrapper');
check($db->get('catalog_items',$y['id'])['name']==='Standalone B','foreign update not applied');
denied(fn()=>$db->tx($org,fn()=>$db->update('catalog_items',$db->get('catalog_items',$x['id']),['unit_id'=>$b],'writer')),'ownership transfer denied');
denied(fn()=>$db->execute("UPDATE catalog_items SET name='Direct' WHERE id=?",[bytes($x['id'])]),'unclassified direct SQL mutation rejected');
denied(fn()=>$db->insert('catalog_items',item($org,$a,'NO_TX'),'writer'),'transaction required for guarded business write');
try{$db->tx($org,function()use($db,$org,$a,$b){$db->insert('catalog_items',item($org,$a,'ROLLBACK'),'writer');$db->insert('catalog_items',item($org,$b,'ROLLBACK_BAD'),'writer');});throw new RuntimeException('Expected rollback');}catch(Fault $e){}
check(!$db->one("SELECT id FROM catalog_items WHERE item_code='ROLLBACK'"),'whole transaction rolled back after rejected coupled write');
denied(fn()=>$db->bindBranchWriteFence($fence),'active fence cannot be replaced');
echo "Actual SQLite database wrapper tests passed; production MySQL topology not activated.\n";

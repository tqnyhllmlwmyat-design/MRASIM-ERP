<?php
declare(strict_types=1);
require_once __DIR__.'/../app/MigrationControl.php';
if(!is_file(__DIR__.'/BranchRuntimeBarrier.php'))throw new RuntimeException('RED: distributed runtime legacy barrier missing');
require_once __DIR__.'/BranchRuntimeBarrier.php';
function ok(bool $v,string $s):void{if(!$v)throw new RuntimeException($s);echo "PASS $s\n";}
function deny(callable $f,string $s):void{try{$f();}catch(Fault $e){if($e->status!==503)throw $e;echo "PASS $s\n";return;}throw new RuntimeException('Expected refusal: '.$s);}
$dir=sys_get_temp_dir().'/mrasim-barrier-'.bin2hex(random_bytes(6));mkdir($dir,0700);
$cfg=['db_dsn'=>'mysql:host=127.0.0.1;port='.getenv('SYNC_QA_PORT_A').';dbname=transport;charset=utf8mb4','db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'storage'=>$dir,'secret'=>bin2hex(random_bytes(32))];
$db=new Database($cfg);$db->install();$org=newId();$db->tx(null,fn()=>$db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG','display_name'=>'Barrier fixture','public_slug'=>'barrier','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture'));
$mark=function(string $code,string $actor)use($db,$org){$db->tx($org,fn()=>audit($db,'MIGRATION_EVENT',$org,$org,$actor,['test'=>true],['result_code'=>$code]));};
try{
 migrationAssertActive($db);ok(true,'standalone legacy normal path remains available');
 $mark('BRANCH_NODE_STAGED','user:'.hex(newId()));$mark('BRANCH_AUTHORITY_STAGED_V1','sync-authority-state:v1');
 migrationAssertActive($db);ok(true,'nonauthorizing staging evidence does not stop standalone planning');
 $db->tx($org,fn()=>audit($db,'DOMAIN_ACTION',$org,$org,'user:'.hex(newId()),['test'=>true],['result_code'=>'BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1']));
 migrationAssertActive($db);ok(true,'central nonauthorizing credential approval does not block further planning');
 $p=$dir.'/branch-runtime.json';file_put_contents($p,'corrupt pending');
 deny(fn()=>migrationAssertActive($db),'any pending runtime file blocks legacy entry even if corrupt');
 unlink($p);symlink($dir.'/missing',$p);
 deny(fn()=>migrationAssertActive($db),'dangling runtime symlink blocks legacy entry');
 unlink($p);migrationAssertActive($db);ok(true,'no runtime file and no durable fence remains standalone');
 $mark('BRANCH_CENTER_FENCED_V1','sync-center-fence:v1');
 deny(fn()=>migrationAssertActive(new Database($cfg)),'durable center marker blocks legacy restart even without private file');
 // Real second store tests seed quarantine independently of center marker.
 $b=$cfg;$b['db_dsn']='mysql:host=127.0.0.1;port='.getenv('SYNC_QA_PORT_B').';dbname=transport;charset=utf8mb4';$target=new Database($b);$target->install();
 $target->tx(null,fn()=>$target->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG','display_name'=>'Seed fixture','public_slug'=>'seed-barrier','state'=>'RESTRICTED','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture'));
 $target->tx($org,fn()=>audit($target,'MIGRATION_EVENT',$org,$org,'system:fresh-seed',['test'=>true],['result_code'=>'BRANCH_FRESH_SEED_IMPORTED_V1']));
 deny(fn()=>migrationAssertActive(new Database($b)),'fresh seed provenance blocks legacy target even without quarantine file');
 $sqlite=new Database(['db_dsn'=>'sqlite::memory:','storage'=>$dir]);$sqlite->install();migrationAssertActive($sqlite);ok(true,'standalone SQLite still passes');
 file_put_contents($dir.'/branch-runtime.json','partial');deny(fn()=>migrationAssertActive($sqlite),'distributed file cannot downgrade to SQLite');
}finally{foreach(glob($dir.'/*')?:[] as $f)unlink($f);rmdir($dir);}

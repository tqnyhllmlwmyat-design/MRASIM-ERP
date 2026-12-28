<?php
declare(strict_types=1);
// Run in separate PHP processes so the pinned source never loads Build 47 classes.
[$script,$source,$phase,$snapshot]=$argv;
require $source.'/src/app/bootstrap.php';
require $source.'/src/app/Seed.php';
$config=require $source.'/src/app/config.php';
if(!is_dir($config['storage']))mkdir($config['storage'],0700,true);
if($config['secret']===''){
    $config['secret']=bin2hex(random_bytes(32));
    file_put_contents($config['storage'].'/app.key',$config['secret'],LOCK_EX);
}
$db=new Database($config);
if($phase==='before'){
    $db->install();
    initializeMrasim($db,['email'=>authNormalizedEmail('migrationowner'),'name'=>'Migration QA','password'=>authNewPassword('Synthetic-migration-2026!')],'Pinned Build 46 migration',true,['branch'=>'Original branch','branch_code'=>'MAIN','modules'=>['customers'=>true,'suppliers'=>true]]);
    if(count(MRASIM_ENTITIES)!==21)throw new RuntimeException('Expected pinned 21-table schema');
    $inventory=[];
    foreach(array_keys(MRASIM_ENTITIES) as $table){
        $cols=$db->mysql?$db->all('SELECT COLUMN_NAME AS name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? ORDER BY ORDINAL_POSITION',[$table]):$db->all('PRAGMA table_xinfo(`'.$table.'`)');
        $inventory[$table]=['columns'=>array_column($cols,'name')];
    }
}else{
    $inventory=json_decode(file_get_contents($snapshot),true,512,JSON_THROW_ON_ERROR);
    if(count(MRASIM_ENTITIES)!==23)throw new RuntimeException('Expected upgraded 23-table schema');
    foreach(['complaints','sync_conflicts'] as $table)if((int)$db->one("SELECT COUNT(*) AS n FROM `$table`")['n']!==0)throw new RuntimeException('New table must be empty');
}
foreach($inventory as $table=>&$record){
    $cols=implode(',',array_map(fn($c)=>'`'.$c.'`',$record['columns']));
    $rows=$db->all("SELECT $cols FROM `$table` ORDER BY id");
    $digest=hash('sha256',serialize($rows));
    if($phase==='before'){$record['rows']=count($rows);$record['sha256']=$digest;}
    elseif($record['rows']!==count($rows)||!hash_equals($record['sha256'],$digest))throw new RuntimeException('Original row values changed: '.$table);
    echo "$phase $table ".count($rows)." $digest\n";
}
unset($record);
if($phase==='before')file_put_contents($snapshot,json_encode($inventory,JSON_PRETTY_PRINT|JSON_THROW_ON_ERROR));
if(!$db->mysql&&($db->pdo->query('PRAGMA integrity_check')->fetchColumn()!=='ok'||$db->all('PRAGMA foreign_key_check')))throw new RuntimeException('SQLite integrity failed');

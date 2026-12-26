<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows'||$argc!==3||!in_array($argv[1],['inspect','ensure'],true))exit(2);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/../app/MigrationControl.php';
require_once __DIR__.'/../sync/BranchIntentSchema.php';
$lock=null;
try{
    $mode=$argv[1];$root=realpath($argv[2]);$config=require __DIR__.'/../app/config.php';
    $storage=realpath((string)($config['storage']??''));$expected=$root?realpath($root.'/mysql-data'):false;
    $user=$mode==='inspect'?'mrasim_app':'root';
    if(!$root||!$storage||!$expected||strcasecmp(dirname($storage),$root)!==0||
       $config['db_dsn']!=='mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4'||$config['db_user']!==$user||
       !is_file($root.'/installation.json')||is_link($root.'/installation.json')||file_exists($root.'/branch-seed.pending')||file_exists($root.'/recovery.pending')||
       is_link($root.'/branch-seed.pending')||is_link($root.'/recovery.pending')||file_exists($storage.'/.migration-quarantine')||is_link($storage.'/.migration-quarantine'))
       throw new RuntimeException();
    $db=new Database($config);
    $server=$db->one('SELECT VERSION() version,@@datadir root,DATABASE() db,CURRENT_USER() account');
    $actual=realpath((string)($server['root']??''));
    if(!$db->mysql||!$actual||strcasecmp($actual,$expected)!==0||$server['db']!=='mrasim'||$server['account']!==$user.'@localhost'||
       !preg_match('/\A8\.4\./',(string)$server['version']))throw new RuntimeException();
    migrationAssertNotRetired($db);
    if($mode==='inspect'){
        echo BranchIntentSchema::status($db)==='CURRENT'?"INTENT_SCHEMA_CURRENT\n":"INTENT_SCHEMA_MIGRATION_REQUIRED\n";exit(0);
    }
    $p=$storage.'/.maintenance.lock';
    if(is_link($p)||!($lock=fopen($p,'c+b'))||!flock($lock,LOCK_EX|LOCK_NB))throw new RuntimeException();
    migrationAssertNotRetired($db);
    BranchIntentSchema::ensure($db);
    echo "INTENT_SCHEMA_CURRENT\n";
}catch(Throwable $e){fwrite(STDERR,"Intent schema maintenance rejected; no product data overwritten.\n");exit(1);}
finally{if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}}

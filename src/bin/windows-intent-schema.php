<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows'||!in_array($argc,[3,4],true)||!in_array($argv[1],['inspect','ensure'],true)||
    ($argc===4&&($argv[1]!=='inspect'||!preg_match('/\A[a-f0-9]{32}\z/D',$argv[3]))))exit(2);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/../app/MigrationControl.php';
require_once __DIR__.'/../sync/BranchIntentSchema.php';
/** Only the actual just-provisioned standalone organization may start web
 * services before the certificate-backed publication of installation.json.
 * No schema or business writes and no root credential are allowed here. */
function verifyPreparedIntentSchema(Database $db,string $root,string $org):void{
    require_once __DIR__.'/../app/Auth.php';
    require_once __DIR__.'/../app/MobileConnectionProfile.php';
    require_once __DIR__.'/../sync/BranchInitialInstallMarker.php';
    $path=$root.'/first-run.pending.json';
    if(!is_file($path)||is_link($path)||filesize($path)>8192)throw new RuntimeException();
    $pending=json_decode(file_get_contents($path),true,10,JSON_THROW_ON_ERROR);
    $fields=['kind','mode','remote','name','branch','city','owner','username','endpoint','ip','logo','customers','suppliers','phase'];
    if(!is_array($pending)||count($pending)!==count($fields)||array_diff($fields,array_keys($pending)))throw new RuntimeException();
    foreach(['kind','mode','name','branch','city','owner','username','endpoint','ip','logo','phase'] as $key)if(!is_string($pending[$key]))throw new RuntimeException();
    if($pending['kind']!=='INSTITUTION'||!in_array($pending['mode'],['LOCAL','HYBRID'],true)||$pending['remote']!==false||$pending['phase']!=='PREPARED'||
        !is_bool($pending['customers'])||!is_bool($pending['suppliers'])||filter_var($pending['ip'],FILTER_VALIDATE_IP,FILTER_FLAG_IPV4)===false||
        !is_file($root.'/logo.png')||is_link($root.'/logo.png')||strcasecmp(realpath($pending['logo'])?:'',realpath($root.'/logo.png')?:'')!==0)throw new RuntimeException();
    migrationAssertActive($db);
    if(BranchIntentSchema::status($db)!=='CURRENT'||!receiptSchemaCurrent($db))throw new RuntimeException();
    foreach(BranchIntentStore::tableNames() as $table)if($db->one("SELECT org_id FROM `$table` LIMIT 1")!==null)throw new RuntimeException();
    $id=requireId($org);$units=$db->all('SELECT * FROM org_units LIMIT 3');
    if(count($units)!==2)throw new RuntimeException();
    $o=$db->get('org_units',$id);
    $b=$db->one("SELECT * FROM org_units WHERE org_id=? AND parent_id=? AND unit_kind='BRANCH' AND unit_code='MAIN'",[bytes($id),bytes($id)]);
    if(!$o||!$b||$o['id']!==$id||$o['org_id']!==$id||$o['unit_kind']!=='ORG'||$o['parent_id']!==null||
       $o['state']!=='ACTIVE'||$b['state']!=='ACTIVE'||$o['created_actor']!=='setup:install'||$b['created_actor']!=='setup:install'||
       $o['display_name']!==label($pending['name'],180)||$b['display_name']!==label($pending['branch'],180)||
       (unpackJson($b['public_contact'])['address_text']??'')!==label($pending['city'],250,false)||
       moduleFlags($o)!==['customers'=>$pending['customers'],'suppliers'=>$pending['suppliers']])throw new RuntimeException();
    $plan=migrationPlan($db,$id);
    $cloud=$pending['mode']==='HYBRID'?MobileConnectionProfile::endpoint($pending['endpoint']):'';
    if(($plan['active_mode']??null)!=='LOCAL'||($plan['requested_mode']??null)!==$pending['mode']||($plan['cloud_url']??null)!==$cloud)throw new RuntimeException();
    if($pending['mode']==='LOCAL'&&BranchInitialInstallMarker::verifiedId($db,$id)===null)throw new RuntimeException();
    // Hybrid initial setup additionally emits its exact deployment-plan marker.
    if($pending['mode']==='HYBRID'){
        $install=$db->all("SELECT event_details FROM audit_events WHERE org_id=? AND unit_id=? AND event_kind='MIGRATION_EVENT' AND created_actor='setup:install' AND result_code IS NULL LIMIT 2",[bytes($id),bytes($id)]);
        if(count($install)!==1||unpackJson($install[0]['event_details'])!==['action'=>'schema.install','table_count'=>count(MRASIM_ENTITIES)])throw new RuntimeException();
    }
    $owners=$db->all("SELECT u.display_name,a.public_metadata FROM users u JOIN role_grants g ON g.user_id=u.id
        JOIN roles r ON r.id=g.role_id AND r.org_id=g.org_id JOIN auth_records a ON a.user_id=u.id
        WHERE u.email_normalized=? AND u.state='ACTIVE' AND u.created_actor='setup:install'
        AND g.org_id=? AND g.unit_id=? AND g.state='ACTIVE' AND g.audience='STAFF' AND g.scope_mode='SUBTREE' AND g.created_actor='setup:install'
        AND r.role_code='OWNER' AND r.is_protected=1 AND r.state='ACTIVE' AND r.created_actor='setup:install'
        AND a.credential_kind='PASSWORD' AND a.state='ACTIVE' LIMIT 2",[authNormalizedEmail($pending['username']),bytes($id),bytes($id)]);
    if(count($owners)!==1||$owners[0]['display_name']!==label($pending['owner'],160)||
       (unpackJson($owners[0]['public_metadata'])['must_change_password']??null)!==true)throw new RuntimeException();
}
$lock=null;
try{
    $mode=$argv[1];$freshOrg=$argc===4?$argv[3]:null;$root=realpath($argv[2]);$config=require __DIR__.'/../app/config.php';
    $storage=realpath((string)($config['storage']??''));$expected=$root?realpath($root.'/mysql-data'):false;
    $user=$mode==='inspect'?'mrasim_app':'root';
    if(!$root||!$storage||!$expected||strcasecmp(dirname($storage),$root)!==0||
       $config['db_dsn']!=='mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4'||$config['db_user']!==$user||
       is_link($root.'/installation.json')||($freshOrg===null?!is_file($root.'/installation.json'):file_exists($root.'/installation.json'))||
       ($freshOrg!==null&&(file_exists($root.'/connected-workstation.json')||is_link($root.'/connected-workstation.json')))||
       file_exists($root.'/branch-seed.pending')||file_exists($root.'/recovery.pending')||
       is_link($root.'/branch-seed.pending')||is_link($root.'/recovery.pending')||file_exists($storage.'/.migration-quarantine')||is_link($storage.'/.migration-quarantine'))
       throw new RuntimeException();
    $db=new Database($config);
    $server=$db->one('SELECT VERSION() version,@@datadir root,DATABASE() db,CURRENT_USER() account');
    $actual=realpath((string)($server['root']??''));
    if(!$db->mysql||!$actual||strcasecmp($actual,$expected)!==0||$server['db']!=='mrasim'||$server['account']!==$user.'@localhost'||
       !preg_match('/\A8\.4\./',(string)$server['version']))throw new RuntimeException();
    migrationAssertNotRetired($db);
    if($mode==='inspect'){
        if($freshOrg!==null){verifyPreparedIntentSchema($db,$root,$freshOrg);echo "INTENT_SCHEMA_CURRENT\n";exit(0);}
        echo BranchIntentSchema::status($db)==='CURRENT'&&receiptSchemaCurrent($db)?"INTENT_SCHEMA_CURRENT\n":"INTENT_SCHEMA_MIGRATION_REQUIRED\n";exit(0);
    }
    $p=$storage.'/.maintenance.lock';
    if(is_link($p)||!($lock=fopen($p,'c+b'))||!flock($lock,LOCK_EX|LOCK_NB))throw new RuntimeException();
    migrationAssertNotRetired($db);
    BranchIntentSchema::ensure($db);
    ensureReceiptSchema($db);
    echo "INTENT_SCHEMA_CURRENT\n";
}catch(Throwable $e){fwrite(STDERR,"Intent schema maintenance rejected; no product data overwritten.\n");exit(1);}
finally{if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}}

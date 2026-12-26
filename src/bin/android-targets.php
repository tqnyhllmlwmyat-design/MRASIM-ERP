<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(2);
ini_set('display_errors','0');ini_set('log_errors','0');
require_once __DIR__.'/../sync/BranchRuntimeBootstrap.php';

function exportTargetBlocked(string $root,string $storage):bool {
    foreach([$root.'/installation.json.pending',$root.'/branch-seed.pending',$root.'/recovery.pending',
             $root.'/server-cert.pending',$storage.'/.migration-quarantine'] as $p)
        if(file_exists($p)||is_link($p))return true;
    return false;
}
$maintenance=null;
try {
    if($argc!==2)throw new RuntimeException('Invalid target request');
    $c=require __DIR__.'/../app/config.php';
    $storage=$c['storage']??null;
    if(!is_string($storage)||!is_dir($storage)||is_link($storage)||($real=realpath($storage))===false)
        throw new RuntimeException('Storage unavailable');
    $normalize=static fn(string $p):string=>PHP_OS_FAMILY==='Windows'?
       strtolower(rtrim(str_replace('\\','/',$p),'/')):rtrim(str_replace('\\','/',$p),'/');
    if($normalize($storage)!==$normalize($real))throw new RuntimeException('Storage redirected');
    $root=dirname($real);
    $managed=PHP_OS_FAMILY==='Windows' && (strtolower(basename($real))==='storage' ||
        file_exists($root.'/installation.json') || is_link($root.'/installation.json'));
    if($managed && (!is_file($root.'/installation.json')||is_link($root.'/installation.json')||
        ($c['db_dsn']??null)!=='mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4'||
        ($c['db_user']??null)!=='mrasim_app'||!is_string($c['db_password']??null)||$c['db_password']===''))
        throw new RuntimeException('Managed database required');
    if(exportTargetBlocked($root,$real))throw new RuntimeException('Quarantined');
    $lock=$real.'/.maintenance.lock';
    if(is_link($lock)||(file_exists($lock)&&!is_file($lock)))throw new RuntimeException('Lock unavailable');
    $maintenance=@fopen($lock,'c+b');
    if(!$maintenance||is_link($lock)||!is_file($lock)||!flock($maintenance,LOCK_SH|LOCK_NB))
        throw new RuntimeException('Maintenance in progress');
    if(exportTargetBlocked($root,$real))throw new RuntimeException('Quarantined');
    if($managed||BranchRuntimeIdentity::exists($c)){
        $key=$real.'/app.key';
        if(getenv('MRASIM_APP_KEY')!==false||!is_file($key)||is_link($key)||
            !is_string($c['secret']??null)||$c['secret']===''||
            !hash_equals($c['secret'],trim((string)@file_get_contents($key))))
            throw new RuntimeException('Installed identity unavailable');
    }
    $db=new Database($c);
    $rt=BranchRuntimeBootstrap::open($db);
    $org=requireId($argv[1]);
    $targets=[];$unitFilter='';$unitParams=[$org];$hallFilter='';$hallParams=[$org];
    if($rt!==null){
        $id=$rt->identity();
        if(!hash_equals($id->organization(),hex($org)))throw new RuntimeException('Organization mismatch');
        $partition=requireId($id->partition());
        $rootUnit=$db->one("SELECT id FROM org_units WHERE org_id=? AND id=? AND unit_kind='ORG' AND state='ACTIVE'",[$org,$org]);
        if(!$rootUnit)throw new RuntimeException('Organization unavailable');
        if($rt->mode()==='BRANCH_ACTIVE'){
            if($partition===$org||$rt->leaseExpiry()===null||$rt->leaseExpiry()<=time()||
                !$db->one("SELECT id FROM org_units WHERE org_id=? AND id=? AND parent_id=? AND unit_kind='BRANCH' AND state='ACTIVE'",[$org,$partition,$org]))
                throw new RuntimeException('Branch unavailable');
            $unitFilter=" AND ((id=? AND unit_kind='ORG') OR (id=? AND parent_id=? AND unit_kind='BRANCH'))";
            $unitParams=[$org,$org,$partition,$org];$hallFilter=' AND unit_id=?';$hallParams=[$org,$partition];
        }elseif($rt->mode()==='CENTRAL_FENCED'){
            if($partition!==$org)throw new RuntimeException('Center unavailable');
            $unitFilter=" AND id=? AND unit_kind='ORG'";$unitParams=[$org,$org];
            $hallFilter=' AND unit_id=?';$hallParams=[$org,$org];
        }else throw new RuntimeException('Unknown runtime');
    }
    foreach($db->all("SELECT id,unit_kind,display_name FROM org_units WHERE org_id=? AND state='ACTIVE'".$unitFilter." ORDER BY display_name",$unitParams) as $row)
        $targets[]=['id'=>hex($row['id']),'kind'=>$row['unit_kind'],'name'=>$row['display_name']];
    foreach($db->all("SELECT id,name,unit_id FROM catalog_items WHERE org_id=? AND item_kind='HALL' AND state='ACTIVE'".$hallFilter." ORDER BY name",$hallParams) as $row)
        $targets[]=['id'=>hex($row['id']),'kind'=>'HALL','name'=>$row['name'],'unitId'=>hex($row['unit_id'])];
    if(exportTargetBlocked($root,$real)||($rt!==null&&$rt->mode()==='BRANCH_ACTIVE'&&$rt->leaseExpiry()<=time()))
        throw new RuntimeException('Authority unavailable');
    echo json_encode($targets,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
} catch(Throwable $e) {
    fwrite(STDERR,"Cannot read active Android export targets.\n");exit(1);
} finally {
    if(is_resource($maintenance)){flock($maintenance,LOCK_UN);fclose($maintenance);}
}

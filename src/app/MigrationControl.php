<?php
declare(strict_types=1);
require_once __DIR__.'/InitialMigration.php';
require_once __DIR__.'/../sync/BranchRuntimeBarrier.php';
function migrationConfig(string $file):array{
    if(!is_file($file)||is_link($file)||filesize($file)>65536)throw new RuntimeException('Private configuration required');
    $c=json_decode(file_get_contents($file),true,8,JSON_THROW_ON_ERROR);
    foreach(['db_dsn','db_user','db_password','storage'] as $k)if(!is_string($c[$k]??null))throw new RuntimeException('Incomplete configuration');
    if(!preg_match('/\Amysql:host=127\.0\.0\.1;port=[0-9]{1,5};dbname=[a-zA-Z0-9_]+;charset=utf8mb4\z/D',$c['db_dsn']))throw new RuntimeException('Use a loopback MySQL endpoint or authenticated local tunnel');
    $dir=realpath($c['storage']);if(!$dir||!is_dir($dir)||is_link($c['storage']))throw new RuntimeException('Invalid private storage directory');
    $public=realpath(__DIR__.'/../public');if($public&&($dir===$public||str_starts_with($dir,$public.DIRECTORY_SEPARATOR)))throw new RuntimeException('Storage must not be under public');
    $c['storage']=$dir;return $c;
}
function copyVerified(string $from,string $to,string $sha,int $size):void{
    if(!is_file($from)||is_link($from)||filesize($from)!==$size||!hash_equals($sha,hash_file('sha256',$from)))throw new RuntimeException('Source attachment/key mismatch');
    if(file_exists($to)||is_link($to))throw new RuntimeException('Target already contains a file');
    $i=fopen($from,'rb');$o=fopen($to,'xb');if(!$i||!$o)throw new RuntimeException('Cannot open migration file');
    try{if(stream_copy_to_stream($i,$o)!==$size||!fflush($o))throw new RuntimeException('File copy failed');}finally{fclose($i);fclose($o);}
    @chmod($to,0600);
    if(!hash_equals($sha,hash_file('sha256',$to)))throw new RuntimeException('Destination file mismatch');
}

function migrationAtomicFile(string $path,array $data):void{
    $temp=$path.'.'.bin2hex(random_bytes(12)).'.tmp';
    $f=fopen($temp,'xb');if(!$f)throw new RuntimeException('Cannot create private state file');
    try{$raw=packJson($data);if(fwrite($f,$raw)!==strlen($raw)||!fflush($f))throw new RuntimeException('Cannot write state');}
    finally{fclose($f);}
    @chmod($temp,0600);
    if(!rename($temp,$path)){@unlink($temp);throw new RuntimeException('Cannot publish state');}
}
function migrationReadManifest(string $path):array{
    if(!is_file($path)||is_link($path)||filesize($path)>131072)throw new RuntimeException('Verified standby manifest required');
    return json_decode(file_get_contents($path),true,12,JSON_THROW_ON_ERROR);
}
function migrationRoot(Database $db):array{
    $r=$db->all("SELECT * FROM org_units WHERE unit_kind='ORG'");
    if(count($r)!==1)throw new RuntimeException('Expected one organization');
    return $r[0];
}
function migrationCheckFiles(Database $db,string $storage):array{
    $key=$storage.'/app.key';if(!is_file($key)||is_link($key)||filesize($key)<32||filesize($key)>4096)throw new RuntimeException('Missing application key');
    $result=['app.key'=>['sha256'=>hash_file('sha256',$key),'size'=>filesize($key)]];
    if(is_link($storage.'/files'))throw new RuntimeException('Invalid attachment directory');
    foreach($db->all('SELECT storage_key,sha256_digest,size_bytes,state FROM attachments') as $r){
        $name=$r['storage_key'];if(!is_string($name)||!preg_match('/\A[a-f0-9]{48}\z/D',$name))throw new RuntimeException('Invalid attachment key');
        $p=$storage.'/files/'.$name;
        if(!is_file($p)&&$r['state']==='ARCHIVED')continue;
        if(!is_file($p)||is_link($p)||$r['sha256_digest']===null||$r['size_bytes']===null||filesize($p)!==(int)$r['size_bytes']||!hash_equals(hex($r['sha256_digest']),hash_file('sha256',$p)))throw new RuntimeException('Attachment integrity verification failed');
        $result['files/'.$name]=['sha256'=>hex($r['sha256_digest']),'size'=>(int)$r['size_bytes']];
    }
    ksort($result);return $result;
}
function migrationEnsureFiles(array $files,string $s,string $t):void{
    foreach($files as $name=>$meta){
        $dest=$t.'/'.$name;
        if(is_file($dest)&&!is_link($dest)){
            if(filesize($dest)!==$meta['size']||!hash_equals($meta['sha256'],hash_file('sha256',$dest)))throw new RuntimeException('Standby file differs; refusing overwrite');
            continue;
        }
        if(file_exists($dest)||is_link($dest))throw new RuntimeException('Invalid standby file');
        $tmp=$dest.'.'.bin2hex(random_bytes(12)).'.tmp';
        try{copyVerified($s.'/'.$name,$tmp,$meta['sha256'],$meta['size']);if(!rename($tmp,$dest))throw new RuntimeException('Cannot publish standby file');}
        finally{if(is_file($tmp))@unlink($tmp);}
    }
}
function migrationPlan(Database $db,string $org):array{
    $r=$db->one("SELECT event_details FROM audit_events WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND result_code='DEPLOYMENT_PLAN' ORDER BY reason_code DESC LIMIT 1",[bytes($org)]);
    return $r?unpackJson($r['event_details']):['revision'=>0,'active_mode'=>'LOCAL','requested_mode'=>'LOCAL','status'=>'LOCAL_ACTIVE','cloud_url'=>'','sync_seconds'=>60];
}
function migrationAssertNotRetired(Database $db):void{
    // Permanent DB fence complements the filesystem fence. Restoring a retired
    // source does not silently grant writing authority again.
    if($db->mysql&&$db->one("SELECT id FROM audit_events WHERE event_kind='MIGRATION_EVENT' AND result_code='AUTHORITY_RETIRED' LIMIT 1"))
        throw new Fault(503,'تم إيقاف مرجعية الكتابة على هذا الخادم.');
}

/** Traditional single-authority paths never bypass a distributed fence. */
function migrationAssertActive(Database $db):void{
    migrationAssertNotRetired($db);
    BranchRuntimeBarrier::assertStandalone($db);
}

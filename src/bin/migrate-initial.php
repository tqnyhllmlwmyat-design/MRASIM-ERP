<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(2);
require_once __DIR__.'/../app/InitialMigration.php';

// Operator-only staging. Both configurations must be private JSON files. Remote
// MySQL must be accessed via an independently authenticated encrypted tunnel to loopback.
// Source remains authoritative. Destination remains quarantined; never auto-activate.
require_once __DIR__.'/../app/MigrationControl.php';
$locks=[];$created=[];$marker=null;
try{
    if($argc!==4||$argv[1]!=='stage')throw new RuntimeException('Usage: migrate-initial.php stage SOURCE_PRIVATE_JSON TARGET_PRIVATE_JSON');
    $s=migrationConfig($argv[2]);$t=migrationConfig($argv[3]);
    if($s['storage']===$t['storage'])throw new RuntimeException('Separate storage directories required');
    if(file_exists($s['storage'].'/.migration-quarantine'))throw new RuntimeException('Source is quarantined');
    foreach([$s['storage'],$t['storage']] as $dir){
        $lock=fopen($dir.'/.maintenance.lock','c+b');
        if(!$lock||!flock($lock,LOCK_EX|LOCK_NB)){if(is_resource($lock))fclose($lock);throw new RuntimeException('Server busy; stop writers before migration');}
        $locks[]=$lock;
    }
    $marker=$t['storage'].'/.migration-quarantine';
    if(file_exists($marker)||is_link($marker))throw new RuntimeException('Target already quarantined; investigate previous migration');
    $m=fopen($marker,'xb');if(!$m)throw new RuntimeException('Cannot isolate target');
    fwrite($m,"Migration staged; do not remove until authority cutover.\n");fclose($m);
    $source=new Database($s);$target=new Database($t);migrationAssertActive($source);
    if((int)$source->pdo->query("SELECT COUNT(*) FROM org_units WHERE unit_kind='ORG'")->fetchColumn()!==1)throw new RuntimeException('Expected one institution');
    $key=$s['storage'].'/app.key';$destKey=$t['storage'].'/app.key';
    if(!is_file($key)||filesize($key)<32||filesize($key)>4096||file_exists($destKey))throw new RuntimeException('Missing source key or nonempty destination storage');
    $files=$t['storage'].'/files';
    if(!is_dir($files)&&!mkdir($files,0700))throw new RuntimeException('Cannot create destination files directory');
    if(is_link($files)||count(scandir($files))!==2)throw new RuntimeException('Destination files directory must be empty');
    $srcFiles=$s['storage'].'/files';
    if(is_link($srcFiles))throw new RuntimeException('Linked attachment directory is not allowed');
    $created[]=$destKey;copyVerified($key,$destKey,hash_file('sha256',$key),filesize($key));
    $n=0;
    foreach($source->all('SELECT storage_key,sha256_digest,size_bytes,state FROM attachments') as $r){
        $name=$r['storage_key'];if(!is_string($name)||!preg_match('/\A[a-f0-9]{48}\z/D',$name))throw new RuntimeException('Invalid attachment path');
        $from=$srcFiles.'/'.$name;$to=$files.'/'.$name;
        if(!is_file($from)&&$r['state']==='ARCHIVED')continue;
        if(!is_file($from)||$r['size_bytes']===null||$r['sha256_digest']===null)throw new RuntimeException('Attachment integrity metadata missing');
        $created[]=$to;copyVerified($from,$to,hex($r['sha256_digest']),(int)$r['size_bytes']);$n++;
    }
    $result=InitialMigration::copy($source,$target);
    $created=[]; // committed rows reference copied files; never clean those on report failure.
    $manifest=['source'=>InitialMigration::identity($source->pdo),'target'=>InitialMigration::identity($target->pdo),'org'=>hex(migrationRoot($source)['id']),'tables'=>$result['tables'],'files'=>migrationCheckFiles($source,$s['storage'])];
    migrationAtomicFile($t['storage'].'/.standby-manifest.json',$manifest);
    $result['attachments_verified']=$n;$result['source_remains_authoritative']=true;$result['target_quarantined']=true;
    echo packJson($result).PHP_EOL;
}catch(Throwable $e){
    // Never remove a pre-existing file; clean only files created by this invocation.
    foreach(array_reverse($created) as $file)if(is_file($file)&&!is_link($file))@unlink($file);
    if($e->getMessage()===InitialMigration::TECHNICAL_STATE_BLOCKED)fwrite(STDERR,InitialMigration::TECHNICAL_STATE_BLOCKED.PHP_EOL);
    fwrite(STDERR,'Migration staging failed. Target remains quarantined if marker was created. No activation performed.'.PHP_EOL);
    error_log(get_class($e).': '.$e->getMessage());
    exit(1);
}finally{foreach(array_reverse($locks) as $lock){flock($lock,LOCK_UN);fclose($lock);}}

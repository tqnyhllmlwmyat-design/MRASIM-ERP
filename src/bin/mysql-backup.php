<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli' || PHP_OS_FAMILY !== 'Windows') exit(2);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/../app/MigrationControl.php';
require_once __DIR__.'/../sync/BranchIntentSchema.php';

const BACKUP_MAGIC = "MRASIM-MYSQL-ENC-1\n";
const BACKUP_CHUNK = 1048576;
const BACKUP_LIMIT = 107374182400;

function failBackup(string $s): never { throw new RuntimeException($s); }
function writeExact($f,string $s): void {
    for($i=0,$n=strlen($s);$i<$n;){$w=fwrite($f,substr($s,$i));if(!$w)failBackup('Backup write failed');$i+=$w;}
}
function readExact($f,int $n): string {
    $s='';while(strlen($s)<$n){$b=fread($f,$n-strlen($s));if($b===false||$b==='')failBackup('Truncated backup');$s.=$b;}return $s;
}
function backupKey(string $password,string $salt): string {
    return sodium_crypto_pwhash(SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_KEYBYTES,$password,$salt,
        SODIUM_CRYPTO_PWHASH_OPSLIMIT_INTERACTIVE,SODIUM_CRYPTO_PWHASH_MEMLIMIT_INTERACTIVE,SODIUM_CRYPTO_PWHASH_ALG_ARGON2ID13);
}
function encryptArchive(string $zip,string $dest,string $password): void {
    $in=fopen($zip,'rb');if(!$in)failBackup('Cannot open archive');
    $out=@fopen($dest,'xb');if(!$out){fclose($in);failBackup('Choose a new backup filename');}
    $ok=false;$key='';
    try{
        $salt=random_bytes(SODIUM_CRYPTO_PWHASH_SALTBYTES);$key=backupKey($password,$salt);
        [$state,$header]=sodium_crypto_secretstream_xchacha20poly1305_init_push($key);
        writeExact($out,BACKUP_MAGIC.$salt.$header);
        while(!feof($in)){
            $chunk=fread($in,BACKUP_CHUNK);if($chunk===false)failBackup('Cannot read archive');
            if($chunk==='')break;
            $cipher=sodium_crypto_secretstream_xchacha20poly1305_push($state,$chunk);
            writeExact($out,pack('N',strlen($cipher)).$cipher);
        }
        $cipher=sodium_crypto_secretstream_xchacha20poly1305_push($state,'','',SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_FINAL);
        writeExact($out,pack('N',strlen($cipher)).$cipher);
        if(!fflush($out))failBackup('Backup flush failed');$ok=true;
    }finally{fclose($in);fclose($out);if($key!=='')sodium_memzero($key);if(!$ok)@unlink($dest);}
}
function decryptArchive(string $source,string $zip,string $password): void {
    $in=@fopen($source,'rb');if(!$in)failBackup('Cannot read encrypted backup');
    $out=fopen($zip,'xb');if(!$out){fclose($in);failBackup('Cannot create private staging archive');}
    $key='';$ok=false;$total=0;
    try{
        if(readExact($in,strlen(BACKUP_MAGIC))!==BACKUP_MAGIC)failBackup('Unsupported backup format');
        $salt=readExact($in,SODIUM_CRYPTO_PWHASH_SALTBYTES);$key=backupKey($password,$salt);
        $header=readExact($in,SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_HEADERBYTES);
        $state=sodium_crypto_secretstream_xchacha20poly1305_init_pull($header,$key);
        while(true){
            $n=unpack('N',readExact($in,4))[1];
            if($n<SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_ABYTES||$n>BACKUP_CHUNK+SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_ABYTES)failBackup('Invalid frame size');
            $r=sodium_crypto_secretstream_xchacha20poly1305_pull($state,readExact($in,$n));
            if($r===false)failBackup('Incorrect passphrase or damaged backup');
            [$plain,$tag]=$r;
            if($tag===SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_FINAL){
                if($plain!==''||fread($in,1)!=='')failBackup('Invalid backup ending');break;
            }
            if($tag!==SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_MESSAGE||($total+=strlen($plain))>BACKUP_LIMIT)failBackup('Invalid backup frame');
            writeExact($out,$plain);
        }
        $ok=true;
    }finally{fclose($in);fclose($out);if($key!=='')sodium_memzero($key);if(!$ok)@unlink($zip);}
}
function removeStage(string $dir): void {
    if(!is_dir($dir)||is_link($dir))return;
    foreach(new FilesystemIterator($dir) as $f){if($f->isDir()&&!$f->isLink())removeStage($f->getPathname());else @unlink($f->getPathname());}
    @rmdir($dir);
}
function safeEntry(string $name): bool {
    return in_array($name,['database.sql','intent-journal.json','storage/app.key','storage/mobile-connection.json','storage/transport-node.json','storage/hybrid-origin.json','logo.png','installation.json','server.crt','server.key','server-ca.crt','signing/release.p12','signing/identity.json','signing/logo.png'],true)
        ||preg_match('~\Asigning/targets/(?:hall|branch)-[a-f0-9]{32}/(?:release\.p12|identity\.json|logo\.png|recovery\.txt)\z~D',$name)===1
        ||preg_match('~\Astorage/files/[a-f0-9]{48}\z~D',$name)===1;
}
function newStage(string $root): string {
    $dir=$root.'/.backup-work-'.bin2hex(random_bytes(16));if(!mkdir($dir,0700))failBackup('Cannot create backup stage');return $dir;
}
function runDump(array $config,string $path): void {
    $exe=dirname(__DIR__).'/runtime/mysql/bin/mysqldump.exe';
    if(!is_file($exe))failBackup('mysqldump not installed');
    if($config['db_dsn']!=='mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4'||$config['db_user']!=='mrasim_app')failBackup('Only the managed local database is supported');
    $env=getenv();$env['MYSQL_PWD']=$config['db_password'];unset($env['MRASIM_DB_PASSWORD']);
    $err=dirname($path).'/dump-error.txt';
    $cmd=[$exe,'--protocol=TCP','--host=127.0.0.1','--port=43306','--user=mrasim_app','--default-character-set=utf8mb4','--single-transaction','--quick','--no-tablespaces','--skip-triggers','--set-gtid-purged=OFF','--hex-blob','--skip-add-drop-table','--skip-add-locks','--result-file='.$path,'mrasim'];
    $proc=proc_open($cmd,[0=>['pipe','r'],1=>['file',dirname($path).'/dump-out.txt','w'],2=>['file',$err,'w']],$pipes,null,$env,['bypass_shell'=>true]);
    unset($env);if(!is_resource($proc))failBackup('Could not start mysqldump');fclose($pipes[0]);
    if(proc_close($proc)!==0||!is_file($path)||filesize($path)<100)failBackup('MySQL dump failed; check local database permissions');
}
function createEncryptedBackup(array $config,string $root,string $stage,string $dest,string $password,?string $sign,?string $mobileEncoded=null): array {
    $lock=fopen($config['storage'].'/.maintenance.lock','c+b');
    if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))failBackup('Busy server; retry backup after active requests finish');
    try{
        $db=new Database($config);migrationAssertActive($db);
        if(!$db->mysql)failBackup('MySQL required');
        $rows=$db->all("SELECT storage_key,size_bytes,sha256_digest,state FROM attachments WHERE state IN ('PENDING_SCAN','CLEAN','ARCHIVED')");
        $journal=BranchIntentSchema::snapshot($db);
        $dump=$stage.'/database.sql';runDump($config,$dump);
        if(BranchIntentSchema::snapshot($db)!==$journal)failBackup('Technical journal changed during backup.');
        $journalFile=$stage.'/intent-journal.json';$raw=packJson($journal);
        if(strlen($raw)>4096||file_put_contents($journalFile,$raw,LOCK_EX)!==strlen($raw))failBackup('Technical journal verification metadata unavailable.');
        $files=['database.sql'=>$dump,'intent-journal.json'=>$journalFile,'storage/app.key'=>$config['storage'].'/app.key'];
        foreach(['mobile-connection.json','transport-node.json','hybrid-origin.json'] as $name){
            $p=$config['storage'].'/'.$name;if(is_file($p)&&!is_link($p))$files['storage/'.$name]=$p;
        }
        // A standby or retired node is not an active-authority recovery source.
        if(file_exists($config['storage'].'/.migration-quarantine'))failBackup('Cannot back up a quarantined authority as an active installation');
        foreach(['logo.png','installation.json','server.crt','server.key','server-ca.crt','signing/release.p12','signing/identity.json','signing/logo.png'] as $name){
            $p=$root.'/'.$name;if(is_file($p)&&!is_link($p))$files[$name]=$p;
        }
        $mobileKeys=$mobileEncoded ? json_decode(base64_decode($mobileEncoded,true),true,10,JSON_THROW_ON_ERROR) : [];
        foreach(glob($root.'/signing/targets/*/identity.json')?:[] as $identityFile){
            $id=basename(dirname($identityFile));
            if(!preg_match('/\A(?:hall|branch)-[a-f0-9]{32}\z/D',$id)||!isset($mobileKeys[$id]))failBackup('Missing mobile signing recovery');
            foreach(['identity.json','logo.png','release.p12'] as $file)$files['signing/targets/'.$id.'/'.$file]=dirname($identityFile).'/'.$file;
        }
        foreach($rows as $r){
            $k=$r['storage_key'];if(!is_string($k)||!preg_match('/\A[a-f0-9]{48}\z/D',$k))failBackup('Invalid attachment key');
            $p=$config['storage'].'/files/'.$k;
            if(!is_file($p)&&$r['state']==='ARCHIVED')continue;
            if(!is_file($p)||is_link($p)||($r['size_bytes']!==null&&filesize($p)!==(int)$r['size_bytes'])||($r['sha256_digest']!==null&&!hash_equals(bin2hex($r['sha256_digest']),hash_file('sha256',$p))))failBackup('Attachment verification failed');
            $files['storage/files/'.$k]=$p;
        }
        $zip=new ZipArchive();$zipPath=$stage.'/snapshot.zip';
        if($zip->open($zipPath,ZipArchive::CREATE|ZipArchive::EXCL)!==true)failBackup('Cannot create archive');
        $manifest=['version'=>1,'createdUtc'=>gmdate('c'),'entries'=>[]];$total=0;
        try{
            foreach($files as $name=>$p){
                if(!safeEntry($name)||!is_file($p)||is_link($p))failBackup('Missing backup file');
                $size=filesize($p);$hash=hash_file('sha256',$p);
                if($size===false||$hash===false||($total+=$size)>BACKUP_LIMIT||!$zip->addFile($p,$name))failBackup('Cannot add backup file');
                $manifest['entries'][$name]=['size'=>$size,'sha256'=>$hash];
            }
            if(isset($files['signing/release.p12'])){
                $raw=is_string($sign)?base64_decode($sign,true):false;
                if(!is_string($raw)||strlen($raw)<16||strlen($raw)>256)failBackup('Signing key recovery password required');
                $zip->addFromString('signing/recovery.txt',$raw);
                $manifest['entries']['signing/recovery.txt']=['size'=>strlen($raw),'sha256'=>hash('sha256',$raw)];sodium_memzero($raw);
            }
            foreach($mobileKeys as $id=>$raw){
                $name='signing/targets/'.$id.'/recovery.txt';
                if(!safeEntry($name)||!is_string($raw)||strlen($raw)<16||strlen($raw)>256||!isset($files['signing/targets/'.$id.'/release.p12']))failBackup('Invalid mobile signing recovery');
                $zip->addFromString($name,$raw);$manifest['entries'][$name]=['size'=>strlen($raw),'sha256'=>hash('sha256',$raw)];
            }
            unset($mobileKeys,$mobileEncoded,$raw);
            unset($sign);
            if(!$zip->addFromString('manifest.json',json_encode($manifest,JSON_THROW_ON_ERROR)))failBackup('Cannot write manifest');
        }finally{if(!$zip->close())failBackup('Archive close failed');}
        encryptArchive($zipPath,$dest,$password);
        return ['created'=>true,'entries'=>count($files),'sha256'=>hash_file('sha256',$dest),'bytes'=>filesize($dest)];
    }finally{flock($lock,LOCK_UN);fclose($lock);}
}
function extractEncryptedBackup(string $source,string $stage,string $target,string $password): array {
    if(file_exists($target)||is_link($target))failBackup('Restore destination must not exist');
    $zipPath=$stage.'/snapshot.zip';decryptArchive($source,$zipPath,$password);
    $zip=new ZipArchive();if($zip->open($zipPath,ZipArchive::RDONLY)!==true)failBackup('Invalid archive');
    $out=$stage.'/restored';mkdir($out,0700);$total=0;
    try{
        $stat=$zip->statName('manifest.json');
        if(!$stat||$stat['size']>16777216)failBackup('Invalid manifest');
        $manifest=json_decode($zip->getFromName('manifest.json'),true,20,JSON_THROW_ON_ERROR);
        $entries=$manifest['entries']??null;
        if(($manifest['version']??null)!==1||!is_array($entries)||!isset($entries['database.sql'],$entries['storage/app.key'])||$zip->numFiles!==count($entries)+1)failBackup('Invalid archive inventory');
        if(isset($entries['signing/release.p12'])!==isset($entries['signing/recovery.txt']))failBackup('Incomplete signing key recovery');
        foreach($entries as $name=>$meta){
            if(preg_match('~\Asigning/targets/((?:hall|branch)-[a-f0-9]{32})/(?:release\.p12|recovery\.txt|identity\.json)\z~D',$name,$m)){
                foreach(['release.p12','recovery.txt','identity.json','logo.png'] as $required){if(!isset($entries['signing/targets/'.$m[1].'/'.$required]))failBackup('Incomplete mobile signing identity');}
            }
            if(!safeEntry($name)&&$name!=='signing/recovery.txt')failBackup('Invalid archive entry');
            $s=$zip->statName($name);$size=$meta['size']??null;$hash=$meta['sha256']??null;
            if(!$s||!is_int($size)||$size<0||$size!==$s['size']||($total+=$size)>BACKUP_LIMIT||!is_string($hash)||!preg_match('/\A[a-f0-9]{64}\z/D',$hash))failBackup('Invalid entry metadata');
            $path=$out.'/'.$name;$dir=dirname($path);if(!is_dir($dir)&&!mkdir($dir,0700,true))failBackup('Cannot create restore path');
            $in=$zip->getStream($name);$f=fopen($path,'xb');if(!$in||!$f)failBackup('Cannot extract entry');
            try{$h=hash_init('sha256');$left=$size;while($left>0){$b=readExact($in,min(BACKUP_CHUNK,$left));writeExact($f,$b);hash_update($h,$b);$left-=strlen($b);}
            if(fread($in,1)!==''||!hash_equals($hash,hash_final($h)))failBackup('Backup entry hash mismatch');}
            finally{fclose($in);fclose($f);}
        }
    }finally{$zip->close();}
    if(file_exists($target)||!rename($out,$target))failBackup('Could not publish staged restore');
    return ['extracted'=>true,'entries'=>count($entries)];
}

$mobileEncoded=getenv('MRASIM_BACKUP_MOBILE_KEYS_B64');putenv('MRASIM_BACKUP_MOBILE_KEYS_B64');
unset($_ENV['MRASIM_BACKUP_MOBILE_KEYS_B64'],$_SERVER['MRASIM_BACKUP_MOBILE_KEYS_B64']);
$stage=null;$password='';$status=0;$sign=getenv('MRASIM_BACKUP_SIGNING_B64');putenv('MRASIM_BACKUP_SIGNING_B64');
unset($_ENV['MRASIM_BACKUP_SIGNING_B64'],$_SERVER['MRASIM_BACKUP_SIGNING_B64']);
try{
    if($argc!==4||!in_array($argv[1],['create','extract'],true))failBackup('Usage: mysql-backup.php create|extract BACKUP_FILE DATA_ROOT_OR_NEW_SUBFOLDER');
    $enc=getenv('MRASIM_BACKUP_PASSPHRASE_B64');putenv('MRASIM_BACKUP_PASSPHRASE_B64');
    unset($_ENV['MRASIM_BACKUP_PASSPHRASE_B64'],$_SERVER['MRASIM_BACKUP_PASSPHRASE_B64']);
    $password=is_string($enc)?base64_decode($enc,true):false;unset($enc);
    if(!is_string($password)||strlen($password)<16||strlen($password)>1024)failBackup('Use a recovery passphrase of at least 16 bytes');
    $config=require __DIR__.'/../app/config.php';
    $root=realpath(dirname($config['storage']));if(!$root||!is_file($root.'/database.dpapi'))failBackup('Managed local installation required');
    $stage=newStage($root);
    if($argv[1]==='create'){
        if(strcasecmp(realpath($argv[3])?:'', $root)!==0)failBackup('Invalid data root');
        $result=createEncryptedBackup($config,$root,$stage,$argv[2],$password,is_string($sign)?$sign:null,is_string($mobileEncoded)?$mobileEncoded:null);
    }else{
        $name=$argv[3];if(!preg_match('/\Arestore-[a-zA-Z0-9_-]{1,64}\z/D',$name))failBackup('Use a new restore-* subfolder inside private data root');
        $result=extractEncryptedBackup($argv[2],$stage,$root.'/'.$name,$password);
    }
    echo json_encode($result,JSON_THROW_ON_ERROR).PHP_EOL;
}catch(Throwable $e){fwrite(STDERR,$e->getMessage().PHP_EOL);$status=1;}
finally{if(is_string($mobileEncoded)&&$mobileEncoded!=='')sodium_memzero($mobileEncoded);if(is_string($password)&&$password!=='')sodium_memzero($password);if(is_string($sign)&&$sign!=='')sodium_memzero($sign);if($stage!==null)removeStage($stage);}
exit($status);

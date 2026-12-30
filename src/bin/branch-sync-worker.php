<?php
declare(strict_types=1);
/** Internal Windows worker: no HTTP surface, no request/credential arguments,
 * one bounded FIFO batch per process. Rebinds verified authority under the
 * same shared maintenance lock on every probe/delivery.
 */
ini_set('display_errors','0');ini_set('log_errors','0');error_reporting(0);
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows'||$argc!==2||!in_array($argv[1],['probe','once'],true))exit(10);
ob_start();
function syncTickPresent(string $p):bool{return file_exists($p)||is_link($p);}
function syncTickBlocked(string $root,string $storage,bool $checkStop):bool{
    if(!is_file($root.'/installation.json')||is_link($root.'/installation.json'))return true;
    foreach([$root.'/installation.json.pending',$root.'/branch-seed.pending',$root.'/recovery.pending',$root.'/server-cert.pending',$storage.'/.migration-quarantine'] as $marker)
        if(syncTickPresent($marker))return true;
    return $checkStop&&syncTickPresent($root.'/.branch-sync-stop');
}
function syncWorkerTick(string $mode):int{
    $maintenance=null;$flush=null;
    try{
        require_once __DIR__.'/../sync/BranchRuntimeBootstrap.php';
        require_once __DIR__.'/../sync/BranchSyncRunLock.php';
        $config=require __DIR__.'/../app/config.php';
        $storage=$config['storage']??null;
        if(!is_string($storage)||!is_dir($storage)||is_link($storage)||($real=realpath($storage))===false)return 10;
        $norm=static fn(string $p):string=>strtolower(rtrim(str_replace('\\','/',$p),'/'));
        if($norm($real)!==$norm($storage)||strtolower(basename($real))!=='storage')return 10;
        $root=dirname($real);$storage=$real;
        if(syncTickBlocked($root,$storage,$mode==='once'))return 10;
        if(($config['db_dsn']??null)!=='mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4'||($config['db_user']??null)!=='mrasim_app'||
            !is_string($config['db_password']??null)||$config['db_password']===''||getenv('MRASIM_APP_KEY')!==false)return 10;
        $key=$storage.'/app.key';
        if(!is_file($key)||is_link($key)||!is_string($config['secret']??null)||$config['secret']===''||!hash_equals($config['secret'],trim((string)@file_get_contents($key))))return 10;
        $path=$storage.'/.maintenance.lock';
        if(is_link($path)||(file_exists($path)&&!is_file($path)))return 10;
        $maintenance=@fopen($path,'c+b');
        if(!$maintenance||is_link($path)||!is_file($path)||!flock($maintenance,LOCK_SH|LOCK_NB))return 22;
        if(syncTickBlocked($root,$storage,$mode==='once'))return 10;
        if($mode==='once'){
            $flush=BranchSyncRunLock::acquire($storage);
            if(!$flush)return 22;
        }
        // No direct read/writes to outbox; only the production guarded runtime
        // and its sender may perform delivery/receipt processing.
        $db=new Database($config);
        $runtime=BranchRuntimeBootstrap::open($db);
        if(!$runtime||$runtime->mode()!=='BRANCH_ACTIVE')return 10;
        if($mode==='probe')return 0;
        if(syncTickBlocked($root,$storage,true))return 10;
        $r=$runtime->sender()->synchronize(1,30); // Supervisor waits at least 30 seconds after retry result.
        if(!is_array($r)||!is_array($r['policy']??null)||!in_array($r['policy']['status']??null,['APPLIED','UNCHANGED','RETRY'],true)||!is_int($r['delivered']??null)||!is_int($r['retry']??null)||!is_int($r['pending']??null)||
            $r['delivered']<0||$r['delivered']>1||$r['retry']<0||$r['retry']>1||$r['pending']<0)return 10;
        if($r['policy']['status']==='RETRY'||$r['retry']>0)return 21;
        return $r['pending']>0?20:0;
    }catch(Throwable $e){return 10;}finally{
        if(is_resource($flush))BranchSyncRunLock::release($flush);
        if(is_resource($maintenance)){flock($maintenance,LOCK_UN);fclose($maintenance);}
    }
}
$code=syncWorkerTick($argv[1]);
ob_end_clean();
exit($code);

<?php
declare(strict_types=1);

/** One shared sender flush gate for automatic and authenticated manual sync.
 * Caller already holds the application's shared maintenance lock. Never
 * unlink lock files: a second process must contend on the same file.
 */
final class BranchSyncRunLock
{
    /** @return resource|false busy */
    public static function acquire(string $storage):mixed{
        $norm=static function(string $p):string{
            $p=rtrim(str_replace('\\','/',$p),'/');return PHP_OS_FAMILY==='Windows'?strtolower($p):$p;
        };
        $real=realpath($storage);
        if(!is_dir($storage)||is_link($storage)||!is_string($real)||$norm($storage)!==$norm($real))
            throw new InvalidArgumentException('Private sync storage unavailable.');
        $path=$real.'/.branch-sync-flush.lock';
        if(is_link($path)||(file_exists($path)&&!is_file($path)))throw new InvalidArgumentException('Unsafe sync lock file.');
        $f=@fopen($path,'c+b');
        if(!$f)throw new RuntimeException('Sync lock unavailable.');
        if(is_link($path)||!is_file($path)){fclose($f);throw new RuntimeException('Unsafe sync lock path.');}
        if(PHP_OS_FAMILY!=='Windows'&&!@chmod($path,0600)){fclose($f);throw new RuntimeException('Sync lock permission failure.');}
        if(!flock($f,LOCK_EX|LOCK_NB)){fclose($f);return false;}
        return $f;
    }
    public static function release(mixed $lock):void{
        if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}
    }
}

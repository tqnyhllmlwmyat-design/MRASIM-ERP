#!/usr/bin/env php
<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
require_once dirname(__DIR__).'/app/Core.php';
$options=getopt('', ['backup:', 'sha256:', 'offline']);
$lock=null;$db=null;
try {
    // Run only with the application, background workers and remote writers stopped.
    // The operator's backup checksum confirms the rollback artifact, not its contents.
    $backup=$options['backup']??null;$expected=$options['sha256']??null;
    if(!array_key_exists('offline',$options)||!is_string($backup)||!is_file($backup)||filesize($backup)===0||
        !is_string($expected)||!preg_match('/^[a-f0-9]{64}$/Di',$expected)||!hash_equals(strtolower($expected),hash_file('sha256',$backup)))
        throw new RuntimeException('Usage: upgrade-build47.php --offline --backup=VERIFIED_BACKUP --sha256=SHA256 (all writers stopped)');
    $config=require dirname(__DIR__).'/app/config.php';
    $lock=fopen($config['storage'].'/.maintenance.lock','c+b');
    if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))throw new RuntimeException('Active requests prevent upgrade.');
    $db=new Database($config);
    $tables=fn()=>array_column($db->mysql?$db->all('SELECT TABLE_NAME AS name FROM information_schema.tables WHERE table_schema=DATABASE()'):$db->all("SELECT name FROM sqlite_master WHERE type='table'"),'name');
    $base=array_diff(array_keys(MRASIM_ENTITIES),['complaints','sync_conflicts']);
    if(array_diff($base,$tables()))throw new RuntimeException('Not a complete Build 46 business schema.');
    $columns=[
        'org_units'=>['runtime_policy'],
        'users'=>['customer_type','company_name','loyalty_tier','crm_notes'],
        'work_orders'=>['task_department','task_priority'],
        'financial_operations'=>['staff_user_id']
    ];
    $sql=file_get_contents(dirname(__DIR__).'/database/'.($db->mysql?'mysql.sql':'sqlite.sql'));
    if($sql===false)throw new RuntimeException('Schema source missing.');
    if(!$db->mysql){$db->pdo->exec("PRAGMA foreign_keys=OFF");$db->pdo->beginTransaction();}
    foreach($columns as $table=>$names){
        $present=array_column($db->mysql?$db->all('SELECT COLUMN_NAME AS name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=?',[$table]):$db->all('PRAGMA table_info(`'.$table.'`)'),'name');
        foreach($names as $name){
            if(in_array($name,$present,true))continue;
            if(!preg_match('/^\s*`'.preg_quote($name,'/').'` [^\r\n]+/m',$sql,$matches))throw new RuntimeException('Column definition missing: '.$name);
            $definition=rtrim(trim($matches[0]),',');
            $db->pdo->exec('ALTER TABLE `'.$table.'` ADD COLUMN '.$definition);
        }
    }
    $tail=strstr($sql,'-- BUILD 47 MODULAR SQL EXTENSIONS');
    if($tail===false)throw new RuntimeException('Build 47 schema extension missing.');
    $tail=preg_replace('/^--[^\n]*$/m','',$tail);
    foreach(preg_split('/;\s*(?:\r?\n|$)/',$tail) as $statement){
        $stmt=trim($statement);
        if($stmt==='')continue;
        if(preg_match('/^CREATE TABLE `(complaints|sync_conflicts)`/',$stmt,$m)){
            if(in_array($m[1],$tables(),true))continue;
        }elseif(!$db->mysql&&preg_match('/^CREATE (UNIQUE )?INDEX `([a-z0-9_]+)`/i',$stmt,$m)){
            if($db->one("SELECT name FROM sqlite_master WHERE type='index' AND name=?",[$m[2]]))continue;
        }elseif($db->mysql&&preg_match('/^ALTER TABLE `([a-z_]+)` ADD (CONSTRAINT|KEY) `([a-z0-9_]+)`/i',$stmt,$m)){
            $exists=$m[2]==='CONSTRAINT'?$db->one('SELECT CONSTRAINT_NAME FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name=? AND constraint_name=?',[$m[1],$m[3]]):$db->one('SELECT INDEX_NAME FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name=? AND index_name=?',[$m[1],$m[3]]);
            if($exists)continue;
        }else throw new RuntimeException('Unexpected schema extension statement.');
        $db->pdo->exec($stmt);
    }
    // Expand the exact CHECK constraints without discarding existing rows.
    foreach(['documents'=>['ck_t11_01','STAFF_ADVANCE_VOUCHER'],'financial_accounts'=>['ck_t16_01','OPENING_EQUITY'],'financial_operations'=>['ck_t17_01','STAFF_SETTLEMENT']] as $table=>[$constraint,$marker]){
        if(!preg_match('/^\s*CONSTRAINT `'.preg_quote($constraint,'/').'` CHECK [^\r\n]+/m',$sql,$match))throw new RuntimeException('Missing check: '.$constraint);
        $check=rtrim(trim($match[0]),',');
        if($db->mysql){
            $current=$db->one('SELECT cc.CHECK_CLAUSE AS clause_text FROM information_schema.check_constraints cc WHERE cc.constraint_schema=DATABASE() AND cc.constraint_name=?',[$constraint]);
            if(!$current)throw new RuntimeException('Missing original check: '.$constraint);
            if(!str_contains($current['clause_text'],$marker))$db->pdo->exec('ALTER TABLE `'.$table.'` DROP CHECK `'.$constraint.'`, ADD '.$check);
            continue;
        }
        $current=$db->one("SELECT sql FROM sqlite_master WHERE type='table' AND name=?",[$table])['sql']??'';
        if(str_contains($current,$marker))continue;
        if(!preg_match('/CREATE TABLE `'.preg_quote($table,'/').'` \(.*?\n\);/s',$sql,$ddl))throw new RuntimeException('Missing table definition: '.$table);
        $tmp=$table.'_b47_upgrade';
        $db->pdo->exec(str_replace('CREATE TABLE `'.$table.'`','CREATE TABLE `'.$tmp.'`',$ddl[0]));
        $oldCols=array_column(array_filter($db->all('PRAGMA table_xinfo(`'.$table.'`)'),fn($r)=>(int)$r['hidden']===0),'name');
        $newCols=array_column(array_filter($db->all('PRAGMA table_xinfo(`'.$tmp.'`)'),fn($r)=>(int)$r['hidden']===0),'name');
        if(array_diff($oldCols,$newCols))throw new RuntimeException('Cannot preserve all columns: '.$table);
        $cols=implode(',',array_map(fn($c)=>'`'.$c.'`',$oldCols));
        $objects=$db->all("SELECT sql FROM sqlite_master WHERE tbl_name=? AND type IN ('index','trigger') AND sql IS NOT NULL ORDER BY type",[$table]);
        $db->pdo->exec('INSERT INTO `'.$tmp.'` ('.$cols.') SELECT '.$cols.' FROM `'.$table.'`');
        $db->pdo->exec('DROP TABLE `'.$table.'`');
        $db->pdo->exec('ALTER TABLE `'.$tmp.'` RENAME TO `'.$table.'`');
        foreach($objects as $object)$db->pdo->exec($object['sql']);
    }
    if(array_diff(array_keys(MRASIM_ENTITIES),$tables()))throw new RuntimeException('Business schema incomplete after upgrade.');
    if(!$db->mysql){
        if($db->pdo->query('PRAGMA integrity_check')->fetchColumn()!=='ok'||$db->all('PRAGMA foreign_key_check'))throw new RuntimeException('SQLite integrity failure.');
        $db->pdo->commit();$db->pdo->exec("PRAGMA foreign_keys=ON");
    }
    fwrite(STDOUT,"Build 47 schema upgrade completed. Keep all nodes offline until compatibility is verified.\n");
}catch(Throwable $e){
    if($db&&!$db->mysql&&$db->pdo->inTransaction())$db->pdo->rollBack();
    fwrite(STDERR,$e->getMessage()."\nMySQL DDL is not transactional; keep writers stopped and resume or restore the verified backup.\n");
    exit(1);
}finally{if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}}

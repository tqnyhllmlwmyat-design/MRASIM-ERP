#!/usr/bin/env php
<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
require_once dirname(__DIR__).'/app/Core.php';
$options=getopt('', ['backup:', 'sha256:', 'offline']);
$lock=null;$db=null;
try {
    $backup=$options['backup']??null;$digest=$options['sha256']??null;
    if(!array_key_exists('offline',$options)||!is_string($backup)||!is_file($backup)||filesize($backup)===0||!is_string($digest)||
        !preg_match('/^[a-f0-9]{64}$/Di',$digest)||!hash_equals(strtolower($digest),hash_file('sha256',$backup)))
        throw new RuntimeException('Stop all writers and provide --offline --backup=FILE --sha256=DIGEST.');
    $config=require dirname(__DIR__).'/app/config.php';
    $lock=fopen($config['storage'].'/.maintenance.lock','c+b');
    if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))throw new RuntimeException('Active requests prevent schema migration.');
    $db=new Database($config);
    $map=['org_units'=>['default_currency'],'catalog_items'=>['currency_code'],'bookings'=>['deposit_currency'],
        'documents'=>['currency_code'],'approvals'=>['currency_code'],'work_orders'=>['currency_code'],
        'financial_accounts'=>['currency_code'],'financial_operations'=>['source_currency','settlement_currency'],'ledger_entries'=>['currency_code']];
    $allowed="'YER-OLD','YER-NEW','SAR','USD'";
    foreach($map as $table=>$columns)foreach($columns as $column){
        $row=$db->one("SELECT COUNT(*) AS n FROM `$table` WHERE `$column` IS NOT NULL AND `$column` NOT IN ($allowed)");
        if((int)$row['n']!==0)throw new RuntimeException("Ambiguous legacy currency: $table.$column. Explicit accounting reconciliation is required before migration.");
    }
    if(!$db->mysql)$db->pdo->beginTransaction();
    ensureReceiptSchema($db);
    foreach($map as $table=>$columns)foreach($columns as $column){
        $name='b48_'.$table.'_'.$column;
        if($db->mysql){
            $exists=$db->one("SELECT CONSTRAINT_NAME FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name=? AND constraint_name=?",[$table,$name]);
            if(!$exists)$db->pdo->exec("ALTER TABLE `$table` ADD CONSTRAINT `$name` CHECK (`$column` IN ($allowed))");
        }else{
            foreach(['INSERT','UPDATE'] as $operation){
                $trigger=$name.'_'.strtolower($operation);
                $db->pdo->exec("CREATE TRIGGER IF NOT EXISTS `$trigger` BEFORE $operation ON `$table` WHEN NEW.`$column` IS NOT NULL AND NEW.`$column` NOT IN ($allowed) BEGIN SELECT RAISE(ABORT,'Unsupported currency'); END");
            }
        }
    }
    if($db->mysql){
        // Set the contract for new data and migrate existing text columns.
        foreach(['complaints','sync_conflicts'] as $table){
            // INFORMATION_SCHEMA reports its column labels in server-defined
            // case. Use a scalar fetch, and verify the actual DDL postcondition.
            $collation=$db->execute('SELECT TABLE_COLLATION FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?',[$table])->fetchColumn();
            if($collation===false)throw new RuntimeException("Missing migration table: $table");
            $wrongColumns=fn()=>(int)$db->execute("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND CHARACTER_SET_NAME='utf8mb4' AND DATA_TYPE<>'json' AND COLLATION_NAME<>'utf8mb4_0900_ai_ci'",[$table])->fetchColumn();
            if($collation!=='utf8mb4_0900_ai_ci'||$wrongColumns()!==0)
                $db->pdo->exec("ALTER TABLE `$table` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci");
            $actual=$db->execute('SELECT TABLE_COLLATION FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?',[$table])->fetchColumn();
            if($actual!=='utf8mb4_0900_ai_ci'||$wrongColumns()!==0)throw new RuntimeException("Unable to normalize table collation: $table ($actual)");
        }
    }else{
        $bad=$db->one("SELECT COUNT(*) AS n FROM financial_operations WHERE staff_user_id IS NOT NULL AND (typeof(staff_user_id)<>'blob' OR length(staff_user_id)<>16)");
        if((int)$bad['n']!==0)throw new RuntimeException('Invalid staff user IDs; reconcile before migration.');
        foreach(['INSERT','UPDATE'] as $op){
            $trigger='b48_financial_staff_id_'.strtolower($op);
            $db->pdo->exec("CREATE TRIGGER IF NOT EXISTS `$trigger` BEFORE $op ON financial_operations WHEN NEW.staff_user_id IS NOT NULL AND (typeof(NEW.staff_user_id)<>'blob' OR length(NEW.staff_user_id)<>16) BEGIN SELECT RAISE(ABORT,'Invalid staff user ID'); END");
        }
        $db->pdo->commit();
    }
    echo "Build 48 four-currency schema guards installed; no business table created.\n";
}catch(Throwable $error){
    if($db&&!$db->mysql&&$db->pdo->inTransaction())$db->pdo->rollBack();
    fwrite(STDERR,$error->getMessage()."\nKeep writers stopped; restore the verified backup if required.\n");exit(1);
}finally{if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}}

<?php
declare(strict_types=1);
[$script,$source,$phase,$snapshot]=$argv;
require $source.'/src/app/bootstrap.php';
require_once $source.'/src/app/Seed.php';
$config=require $source.'/src/app/config.php';
if(!is_dir($config['storage']))mkdir($config['storage'],0700,true);
if($config['secret']===''){
    $config['secret']=bin2hex(random_bytes(32));
    file_put_contents($config['storage'].'/app.key',$config['secret'],LOCK_EX);
}
$db=new Database($config);
if(count(MRASIM_ENTITIES)!==23)throw new RuntimeException('Expected 23 business tables');
if($phase==='before'){
    $db->install();
    initializeMrasim($db,['email'=>authNormalizedEmail('directupgradeowner'),'name'=>'Direct Migration QA','password'=>authNewPassword('Synthetic-migration-2026!')],'Pinned Build 47 direct migration',true,['branch'=>'QA branch','branch_code'=>'MAIN','modules'=>['customers'=>true,'suppliers'=>true]]);
    $inventory=[];
    foreach(array_keys(MRASIM_ENTITIES) as $table){
        $cols=$db->mysql?$db->all('SELECT COLUMN_NAME AS name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? ORDER BY ORDINAL_POSITION',[$table]):$db->all('PRAGMA table_xinfo(`'.$table.'`)');
        $inventory[$table]=['columns'=>array_column($cols,'name')];
    }
}else{
    $inventory=json_decode(file_get_contents($snapshot),true,512,JSON_THROW_ON_ERROR);
}
foreach($inventory as $table=>&$record){
    $cols=implode(',',array_map(fn($c)=>'`'.$c.'`',$record['columns']));
    $rows=$db->all("SELECT $cols FROM `$table` ORDER BY id");
    $digest=hash('sha256',serialize($rows));
    if($phase==='before'){$record['rows']=count($rows);$record['sha256']=$digest;}
    elseif($record['rows']!==count($rows)||!hash_equals($record['sha256'],$digest))throw new RuntimeException('Original row values changed: '.$table);
    echo "$phase $table ".count($rows)." $digest\n";
}
unset($record);
if($phase==='before'){
    if($inventory['bookings']['rows']<1||$inventory['users']['rows']<1||$inventory['catalog_items']['rows']<1)throw new RuntimeException('Not a populated fixture');
    file_put_contents($snapshot,json_encode($inventory,JSON_PRETTY_PRINT|JSON_THROW_ON_ERROR));
}else{
    $owner=$db->one('SELECT * FROM users WHERE email_normalized=?',[authNormalizedEmail('directupgradeowner')]);
    if(!authPasswordMatches($db,$owner,'Synthetic-migration-2026!'))throw new RuntimeException('Existing credentials lost');
    if(!receiptSchemaCurrent($db))throw new RuntimeException('Installed receipt metadata schema missing');
    require_once $source.'/src/app/Finance.php';
    require_once $source.'/src/app/PrintData.php';
    foreach(["=1+1"," +1","\tQA","\rQA","\nQA","\x7fQA","\u{FEFF}=1"] as $cell)
        if(printCsvCell($cell)!=="'".$cell)throw new RuntimeException('CSV cell not neutralized');
    if(printCsvCell('text, Arabic')!=='text, Arabic')throw new RuntimeException('Ordinary CSV text changed');

    // T22–T24: real server decimal parser and arithmetic boundaries.
    foreach([fn()=>finQuantity('0'),fn()=>finMoney('-1'),fn()=>finMoney('100000000000'),fn()=>finProduct(finQuantity('1000'),FIN_MONEY_MAX)] as $invalid){
        try{$invalid();throw new LogicException('Invalid financial value accepted');}catch(Fault $e){if($e->status!==422)throw $e;}
    }
    if(finProduct(finQuantity('1.005'),finMoney('1000000000.0000'))!==10050000000000)
        throw new RuntimeException('Large exact product changed');
    if(finProduct(finQuantity('1.001'),finMoney('0.0500'))!==501)
        throw new RuntimeException('Half-up rounding changed');
    // T54: persisted lifetimes, using isolated migrated fixture after original row digest comparison.
    $issued=time();
    $db->pdo->beginTransaction();
    try { foreach([false,true] as $remember){
        $session=authCreateSession($db,$owner,$remember);
        $record=$db->get('auth_records',requireId($session['id']));
        $difference=strtotime($record['expires_at'].' UTC')-$issued;
        $expected=$remember?2592000:43200;
        if($difference<$expected-2||$difference>$expected+10)throw new RuntimeException('Unexpected persisted session lifetime');
    }} finally { $db->pdo->rollBack(); }

    // T59/T60: specifically verify the installed store, not just clean DDL.
    if($db->mysql){
        foreach(['complaints','sync_conflicts'] as $table){
            $actual=$db->execute('SELECT TABLE_COLLATION FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?',[$table])->fetchColumn();
            if($actual!=='utf8mb4_0900_ai_ci')throw new RuntimeException('Installed table collation not migrated: '.$table.' ('.var_export($actual,true).')');
            // Validate actual text columns as well as the table default. Do not
            // assume that changing the default converted legacy text fields.
            $bad=$db->execute("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND CHARACTER_SET_NAME='utf8mb4' AND DATA_TYPE<>'json' AND COLLATION_NAME<>'utf8mb4_0900_ai_ci'",[$table])->fetchColumn();
            if((int)$bad!==0)throw new RuntimeException('Installed text column collation not migrated: '.$table);
        }
    }else{
        foreach(['b48_financial_staff_id_insert','b48_financial_staff_id_update'] as $trigger){
            if(!$db->one("SELECT name FROM sqlite_master WHERE type='trigger' AND name=?",[$trigger]))
                throw new RuntimeException('Installed SQLite staff ID guard missing: '.$trigger);
        }
    }
}
if(!$db->mysql&&($db->pdo->query('PRAGMA integrity_check')->fetchColumn()!=='ok'||$db->all('PRAGMA foreign_key_check')))throw new RuntimeException('SQLite integrity failure');

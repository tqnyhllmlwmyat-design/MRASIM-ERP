<?php
declare(strict_types=1);
require_once __DIR__.'/BranchIntentStore.php';

/** Fixed technical schema boundary, never a general DDL or business write capability. */
final class BranchIntentSchema
{
    private const PRIMARY=[
        'mrasim_booking_intents_v1'=>['org_id','intent_id'],
        'mrasim_booking_intent_receipts_v1'=>['org_id','intent_id','receipt_sha256'],
        'mrasim_booking_peer_heartbeat_v1'=>['org_id','unit_id','node_id'],
    ];
    private static function fail(string $message):never{throw new Fault(409,$message);}
    public static function status(Database $db):string{
        if(!$db->mysql||array_keys(self::PRIMARY)!==BranchIntentStore::tableNames())self::fail('Exact MySQL intent schema required.');
        $rows=$db->all('SELECT TABLE_NAME AS n,ENGINE AS e FROM information_schema.tables WHERE table_schema=DATABASE()');
        $business=array_keys(MRASIM_ENTITIES);$technical=BranchIntentStore::tableNames();$actual=array_column($rows,'n');
        if(array_diff($business,$actual)||array_diff($actual,array_merge($business,$technical))||
            array_filter($rows,fn($r)=>$r['e']!=='InnoDB'))self::fail('Unexpected physical schema inventory.');
        if(!BranchIntentStore::existingShapeValid($db))self::fail('Malformed existing technical intent schema.');
        $n=count(array_intersect($actual,$technical));
        if($n===0)return 'LEGACY';
        if($n!==count($technical))return 'PARTIAL';
        if(!BranchIntentStore::installed($db))self::fail('Technical intent schema invalid.');
        return 'CURRENT';
    }
    public static function ensure(Database $db):void{
        if($db->inManagedTransaction()||$db->pdo->inTransaction())self::fail('Technical schema provisioning requires independent maintenance.');
        if(self::status($db)==='CURRENT')return;
        BranchIntentStore::ensure($db);
        if(self::status($db)!=='CURRENT')self::fail('Technical schema provisioning incomplete.');
    }
    /** Seed import permits no business OR technical history; never clear a prior queue. */
    public static function assertFreshEmpty(Database $db):void{
        $s=self::status($db);
        if($s==='PARTIAL')self::fail('Incomplete technical intent schema.');
        if(!$db->inManagedTransaction()||!$db->pdo->inTransaction())self::fail('Fresh intent check requires managed transaction.');
        if($s==='CURRENT')foreach(BranchIntentStore::tableNames() as $t)
            if($db->one("SELECT org_id FROM `$t` ORDER BY org_id LIMIT 1 FOR UPDATE")!==null)self::fail('Technical intent target is not empty.');
    }
    /** Exact deterministic row digest, no wire/body/credential contents exposed.
     * Caller holds exclusive backup/recovery maintenance or an isolated store. */
    public static function snapshot(Database $db):array{
        $s=self::status($db);
        if($s==='PARTIAL')self::fail('Incomplete technical journal cannot be backed up.');
        $out=['v'=>1,'state'=>$s,'tables'=>[]];if($s==='LEGACY')return $out;
        $pdo=$db->pdo;$prior=$pdo->getAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY);
        $pdo->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY,false);
        try{
            foreach(self::PRIMARY as $table=>$key){
                $order=implode(',',array_map(fn($f)=>"`$f`",$key));
                $stmt=$pdo->query("SELECT * FROM `$table` ORDER BY $order");
                $h=hash_init('sha256');$count=0;
                try{while(($row=$stmt->fetch(PDO::FETCH_ASSOC))!==false){
                    // Wire and numeric fields are stored as ASCII strings or exact integers.
                    foreach($row as &$value)if($value!==null)$value=(string)$value;unset($value);
                    $encoded=packJson($row);hash_update($h,pack('N',strlen($encoded)).$encoded);$count++;
                }}finally{$stmt->closeCursor();}
                $out['tables'][$table]=['rows'=>$count,'sha256'=>hash_final($h)];
            }
        }finally{$pdo->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY,$prior);}
        return $out;
    }
    /** Old supported backup has 21 tables; add empty journals. A current
     * backup must carry its authenticated exact snapshot. No repair/drop. */
    public static function recover(Database $db,?array $expected):void{
        $s=self::status($db);
        if($s==='PARTIAL')self::fail('Incomplete restored technical journal; preserve backup and quarantine.');
        if($s==='LEGACY'){
            if($expected!==null&&$expected!==self::snapshot($db))self::fail('Restored technical journal metadata mismatch.');
            self::ensure($db);return;
        }
        if($expected===null||$expected!==self::snapshot($db))self::fail('Restored technical journal rows or digest mismatch.');
    }
}

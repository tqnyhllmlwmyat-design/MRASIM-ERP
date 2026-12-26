<?php
declare(strict_types=1);
require_once __DIR__.'/Core.php';
require_once __DIR__.'/../sync/BranchRuntimeBarrier.php';
require_once __DIR__.'/../sync/BranchIntentSchema.php';

/** Initial snapshot copy, into a quarantined empty MySQL database. No DDL. */
final class InitialMigration {
    private static function ident(string $name):string{
        if(!preg_match('/\A[a-zA-Z0-9_]+\z/D',$name))throw new RuntimeException('Invalid schema identifier');
        return chr(96).$name.chr(96);
    }
    public const TECHNICAL_STATE_BLOCKED='لا يمكن نقل المؤسسة أو تهيئتها بهذه الطريقة لوجود سجل مزامنة فروع غير فارغ؛ لم تُحذف أي بيانات.';
    /** Standalone placement copies business records only; never omit a real journal. */
    public static function assertPlacementSchema(Database $db):void{
        BranchRuntimeBarrier::assertStandalone($db);
        $state=BranchIntentSchema::status($db);
        if($state!=='LEGACY'&&$state!=='CURRENT')throw new Fault(409,'Incomplete technical intent schema.');
        if($state==='CURRENT')foreach(BranchIntentStore::tableNames() as $name)
            if($db->pdo->query('SELECT 1 FROM '.self::ident($name).' LIMIT 1')->fetchColumn()!==false)
                throw new Fault(409,self::TECHNICAL_STATE_BLOCKED);
    }
    private static function schema(Database $db):array{
        self::assertPlacementSchema($db);$p=$db->pdo;
        $business=MRASIM_ENTITIES;
        $onlyBusiness=static fn(array $rows):array=>array_values(array_filter($rows,static fn(array $r):bool=>isset($business[$r['TABLE_NAME']])));
        $columns=$p->query("SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,GENERATION_EXPRESSION,COLLATION_NAME FROM information_schema.columns WHERE table_schema=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION")->fetchAll(PDO::FETCH_ASSOC);
        $keys=$p->query("SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,ORDINAL_POSITION,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.key_column_usage WHERE table_schema=DATABASE() ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION")->fetchAll(PDO::FETCH_ASSOC);
        $indexes=$p->query("SELECT TABLE_NAME,INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME,SUB_PART FROM information_schema.statistics WHERE table_schema=DATABASE() ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX")->fetchAll(PDO::FETCH_ASSOC);
        $checks=$p->query("SELECT t.TABLE_NAME,t.CONSTRAINT_NAME,c.CHECK_CLAUSE FROM information_schema.table_constraints t JOIN information_schema.check_constraints c ON c.CONSTRAINT_SCHEMA=t.CONSTRAINT_SCHEMA AND c.CONSTRAINT_NAME=t.CONSTRAINT_NAME WHERE t.CONSTRAINT_SCHEMA=DATABASE() AND t.CONSTRAINT_TYPE='CHECK' ORDER BY t.TABLE_NAME,t.CONSTRAINT_NAME")->fetchAll(PDO::FETCH_ASSOC);
        $rules=$p->query("SELECT TABLE_NAME,CONSTRAINT_NAME,REFERENCED_TABLE_NAME,UPDATE_RULE,DELETE_RULE FROM information_schema.referential_constraints WHERE CONSTRAINT_SCHEMA=DATABASE() ORDER BY TABLE_NAME,CONSTRAINT_NAME")->fetchAll(PDO::FETCH_ASSOC);
        return ['columns'=>$onlyBusiness($columns),'keys'=>$onlyBusiness($keys),'indexes'=>$onlyBusiness($indexes),'checks'=>$onlyBusiness($checks),'rules'=>$onlyBusiness($rules)];
    }
    public static function identity(PDO $p):string{
        return (string)$p->query("SELECT CONCAT(@@server_uuid,'/',DATABASE())")->fetchColumn();
    }
    private static function records(PDO $p,string $table):Generator{
        $q=self::ident($table);$last=null;
        while(true){
            if($last===null){$stmt=$p->query("SELECT * FROM $q ORDER BY id LIMIT 256");}
            else{$stmt=$p->prepare("SELECT * FROM $q WHERE id>? ORDER BY id LIMIT 256");$stmt->bindValue(1,$last,PDO::PARAM_LOB);$stmt->execute();}
            $n=0;while($r=$stmt->fetch(PDO::FETCH_ASSOC)){$last=$r['id'];$n++;yield $r;}
            $stmt->closeCursor();if($n<256)break;
        }
    }
    private static function hashRow($h,array $row):void{
        foreach($row as $name=>$value){
            hash_update($h,pack('N',strlen($name)).$name);
            if($value===null){hash_update($h,"\x00");continue;}
            $v=(string)$value;hash_update($h,"\x01".pack('J',strlen($v)).$v);
        }
    }
    public static function digest(PDO $p,string $table):array{
        if(!isset(MRASIM_ENTITIES[$table]))throw new RuntimeException('Unknown table');
        $h=hash_init('sha256');$n=0;
        foreach(self::records($p,$table) as $r){self::hashRow($h,$r);$n++;}
        return ['rows'=>$n,'sha256'=>hash_final($h)];
    }
    private static function validateForeignKeys(PDO $p,array $keys):void{
        $groups=[];
        foreach($keys as $k)if($k['REFERENCED_TABLE_NAME']!==null)$groups[$k['TABLE_NAME'].'|'.$k['CONSTRAINT_NAME']][]=$k;
        foreach($groups as $rows){
            $a=self::ident($rows[0]['TABLE_NAME']);$b=self::ident($rows[0]['REFERENCED_TABLE_NAME']);
            $joins=[];$notNull=[];
            foreach($rows as $r){$left='a.'.self::ident($r['COLUMN_NAME']);$right='b.'.self::ident($r['REFERENCED_COLUMN_NAME']);$joins[]="$left=$right";$notNull[]="$left IS NOT NULL";}
            $sql="SELECT 1 FROM $a a WHERE ".implode(' AND ',$notNull)." AND NOT EXISTS (SELECT 1 FROM $b b WHERE ".implode(' AND ',$joins).") LIMIT 1";
            if($p->query($sql)->fetchColumn()!==false)throw new RuntimeException('Foreign key validation failed: '.$rows[0]['CONSTRAINT_NAME']);
        }
    }
    public static function verify(Database $source,Database $target):array{
        if(!$source->mysql||!$target->mysql||self::identity($source->pdo)===self::identity($target->pdo))throw new RuntimeException('Distinct MySQL databases required');
        if(self::schema($source)!==self::schema($target))throw new RuntimeException('Schema mismatch');
        $report=[];
        foreach(array_keys(MRASIM_ENTITIES) as $table){
            $a=self::digest($source->pdo,$table);$b=self::digest($target->pdo,$table);
            if($a!==$b)throw new RuntimeException('Source changed after staging: '.$table);
            $report[$table]=$a;
        }
        self::validateForeignKeys($target->pdo,self::schema($target)['keys']);
        return $report;
    }
    public static function copy(Database $source,Database $target,?array $priorReplica=null):array{
        if(!$source->mysql||!$target->mysql)throw new RuntimeException('MySQL required');
        $s=$source->pdo;$t=$target->pdo;
        if($s->inTransaction()||$t->inTransaction()||self::identity($s)===self::identity($t))throw new RuntimeException('Distinct idle source and destination required');
        $schema=self::schema($source);if($schema!==self::schema($target))throw new RuntimeException('Destination schema mismatch');
        $columns=[];
        foreach($schema['columns'] as $col)if($col['GENERATION_EXPRESSION']==='')$columns[$col['TABLE_NAME']][]=$col['COLUMN_NAME'];
        $s->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $s->exec('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
        $disabled=false;
        try{
            $t->beginTransaction();
            self::assertPlacementSchema($source);self::assertPlacementSchema($target);
            if($priorReplica===null){
                foreach(array_keys(MRASIM_ENTITIES) as $table)
                    if($t->query('SELECT 1 FROM '.self::ident($table).' LIMIT 1')->fetchColumn()!==false)throw new RuntimeException('Destination must be empty; no existing rows will be overwritten');
            }else{
                if(array_keys($priorReplica)!==array_keys(MRASIM_ENTITIES))throw new RuntimeException('Invalid prior replica inventory');
                foreach(array_keys(MRASIM_ENTITIES) as $table)
                    if(self::digest($t,$table)!==$priorReplica[$table])throw new RuntimeException('Standby has independent changes; refusing refresh: '.$table);
            }
            $t->exec('SET SESSION FOREIGN_KEY_CHECKS=0');$disabled=true;
            // Only replace a quarantined standby matching its previously verified manifest.
            if($priorReplica!==null)foreach(array_reverse(array_keys(MRASIM_ENTITIES)) as $table)$t->exec('DELETE FROM '.self::ident($table));
            $report=[];
            foreach(array_keys(MRASIM_ENTITIES) as $table){
                $cols=$columns[$table];$fields=implode(',',array_map(self::ident(...),$cols));
                $q=$t->prepare('INSERT INTO '.self::ident($table).' ('.$fields.') VALUES ('.implode(',',array_fill(0,count($cols),'?')).')');
                $hash=hash_init('sha256');$n=0;
                foreach(self::records($s,$table) as $r){
                    foreach($cols as $i=>$col){
                        $v=$r[$col];$q->bindValue($i+1,$v,$v===null?PDO::PARAM_NULL:(is_int($v)?PDO::PARAM_INT:PDO::PARAM_STR));
                    }
                    $q->execute();self::hashRow($hash,$r);$n++;
                }
                $expected=['rows'=>$n,'sha256'=>hash_final($hash)];
                if(self::digest($t,$table)!==$expected)throw new RuntimeException('Row count or content digest mismatch: '.$table);
                $report[$table]=$expected;
            }
            self::validateForeignKeys($t,$schema['keys']);
            self::assertPlacementSchema($source);self::assertPlacementSchema($target);
            $t->exec('SET SESSION FOREIGN_KEY_CHECKS=1');$disabled=false;
            $t->commit();$s->exec('COMMIT');
            return ['table_count'=>count($report),'tables'=>$report,'data_verified'=>true,'activated'=>false];
        }catch(Throwable $e){
            if($t->inTransaction())$t->rollBack();
            $s->exec('ROLLBACK');throw $e;
        }finally{if($disabled)$t->exec('SET SESSION FOREIGN_KEY_CHECKS=1');}
    }
}

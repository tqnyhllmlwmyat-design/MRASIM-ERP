<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityManifest.php';
require_once __DIR__.'/BranchOwnership.php';

/**
 * Strict first replica codec/applier for catalog records only. It deliberately
 * refuses other tables until their complete ownership/dependency, privacy and
 * business invariants have been implemented. Internal verified inbox only.
 */
final class BranchCatalogReplica
{
    private const COLUMNS=[
        'id','org_id','unit_id','parent_id','item_kind','item_code','name','state','is_public','published_at',
        'capacity','location_label','description','service_hours','setup_minutes','cleanup_minutes','base_price',
        'currency_code','price_unit','price_rules','created_at','created_actor','updated_at','updated_actor','row_version',
    ];
    private const IDS=['id','org_id','unit_id','parent_id'];
    private const INTS=['is_public','capacity','setup_minutes','cleanup_minutes','row_version'];
    private const JSON=['service_hours','price_rules'];
    private const IMMUTABLE=['id','org_id','unit_id','created_at','created_actor'];
    private readonly BranchOwnership $ownership;
    public function __construct(private readonly Database $db,private readonly BranchAuthorityManifest $manifest,private readonly string $receiver){
        if(!$db->mysql||$manifest->partitionForNode($receiver)!==$manifest->organization())
            throw new InvalidArgumentException('Catalog replica receiver must be verified central MySQL node');
        $this->ownership=new BranchOwnership(requireId($manifest->organization()),fn($table,$id)=>$db->get($table,$id));
    }
    private static function fields(array $row):void{
        $actual=array_keys($row);sort($actual);$expected=self::COLUMNS;sort($expected);
        if($actual!==$expected)throw new InvalidArgumentException('Catalog row must match all approved columns');
    }
    public static function encode(array $raw):array{
        self::fields($raw);$wire=[];
        foreach(self::COLUMNS as $field){
            $value=$raw[$field];
            if($value===null){$wire[$field]=null;continue;}
            if(in_array($field,self::IDS,true)){
                if(!is_string($value)||strlen($value)!==16)throw new InvalidArgumentException('Invalid stored catalog identifier');
                $wire[$field]=hex($value);
            }elseif(in_array($field,self::INTS,true)){
                if(!is_int($value)&&!(is_string($value)&&ctype_digit($value)))throw new InvalidArgumentException('Invalid stored catalog integer');
                $wire[$field]=(int)$value;
            }else{
                if(!is_string($value))throw new InvalidArgumentException('Non-string stored catalog field');
                $wire[$field]=$value;
            }
        }
        return $wire;
    }
    private static function decode(array $wire):array{
        self::fields($wire);$row=[];
        foreach(self::COLUMNS as $field){
            $value=$wire[$field];
            if($value===null){$row[$field]=null;continue;}
            if(in_array($field,self::IDS,true)){
                if(!is_string($value)||!preg_match('/\A[a-f0-9]{32}\z/D',$value))throw new InvalidArgumentException('Invalid wire catalog ID');
                $row[$field]=requireId($value);
            }elseif(in_array($field,self::INTS,true)){
                if(!is_int($value)||$value<0||$value>4294967295)throw new InvalidArgumentException('Invalid wire catalog integer');
                $row[$field]=$value;
            }else{
                if(!is_string($value))throw new InvalidArgumentException('Invalid wire catalog text');
                if(in_array($field,self::JSON,true)){
                    try{json_decode($value,true,32,JSON_THROW_ON_ERROR);}catch(JsonException $e){throw new InvalidArgumentException('Malformed catalog JSON',0,$e);}
                }
                if($field==='base_price'&&!preg_match('/\A[0-9]{1,16}(?:[.][0-9]{1,4})?\z/D',$value))throw new InvalidArgumentException('Invalid catalog price decimal');
                $row[$field]=$value;
            }
        }
        if($row['id']===null||$row['org_id']===null||$row['unit_id']===null||!is_int($row['row_version'])||$row['row_version']<1)
            throw new InvalidArgumentException('Required catalog identity missing');
        return $row;
    }
    public static function change(?array $old,array $new):array{
        $row=self::encode($new);$before=$old===null?0:(int)$old['row_version'];
        if($old!==null){
            self::fields($old);
            foreach(self::IMMUTABLE as $k)if($old[$k]!==$new[$k])throw new InvalidArgumentException('Catalog immutable field changed');
        }
        if($row['row_version']!==$before+1)throw new InvalidArgumentException('Catalog row version not contiguous');
        return ['table'=>'catalog_items','id'=>$row['id'],'op'=>$old===null?'INSERT':'UPDATE','before_version'=>$before,'after_version'=>$row['row_version'],'row'=>$row];
    }
    private function write(string $sql,array $columns,array $row,array $tail=[]):int{
        // The SQL and columns come only from this fixed catalog schema, never
        // from the wire. This internal path differs from local business writes.
        $stmt=$this->db->pdo->prepare($sql);$i=0;
        foreach($columns as $c){
            $v=$row[$c];
            $type=$v===null?PDO::PARAM_NULL:(in_array($c,self::IDS,true)?PDO::PARAM_LOB:(is_int($v)?PDO::PARAM_INT:PDO::PARAM_STR));
            $stmt->bindValue(++$i,$v,$type);
        }
        foreach($tail as [$v,$type])$stmt->bindValue(++$i,$v,$type);
        $stmt->execute();return $stmt->rowCount();
    }
    public function applyRow(array $batch,array $change):void{
        if(!in_array($change,$batch['changes']??[],true))throw new Fault(403,'Replica change absent from verified batch.');
        $part=$batch;$part['changes']=[$change];$this->apply($part);
    }
    public function apply(array $batch):void{
        if(!$this->db->inManagedTransaction()||($batch['recipient']??null)!==$this->receiver||($batch['org']??null)!==$this->manifest->organization()
            ||!$this->manifest->permits($batch['sender']??'', $batch['partition']??'', $batch['epoch']??0))
            throw new Fault(403,'Replica apply requires verified inbox transaction and branch authority.');
        $actor='sync-replica:'.$batch['sender'];
        foreach($batch['changes'] as $change){
            if(($change['table']??null)!=='catalog_items'||!in_array($change['op']??null,['INSERT','UPDATE'],true)||!is_array($change['row']??null))
                throw new Fault(409,'Replica table not implemented; batch not acknowledged.');
            $row=self::decode($change['row']);$old=$this->db->get('catalog_items',$row['id']);
            if(hex($row['org_id'])!==$batch['org']||hex($row['id'])!==($change['id']??null)||$row['row_version']!==($change['after_version']??null)||
                $this->ownership->partition('catalog_items',$row)!==$batch['partition'])
                throw new Fault(403,'Catalog ownership or version mismatched.');
            if($change['op']==='INSERT'){
                if($old!==null||$change['before_version']!==0||$row['row_version']!==1)throw new Fault(409,'Replica insert conflicts with existing record.');
                $cols=self::COLUMNS;
                $sql='INSERT INTO catalog_items ('.implode(',', $cols).') VALUES ('.implode(',',array_fill(0,count($cols),'?')).')';
                $n=$this->write($sql,$cols,$row);
            }else{
                if($old===null||(int)$old['row_version']!==$change['before_version']||$row['row_version']!==$change['before_version']+1)
                    throw new Fault(409,'Replica update version conflict.');
                foreach(self::IMMUTABLE as $k)if($old[$k]!==$row[$k])throw new Fault(403,'Replica immutable field changed.');
                $this->ownership->assertSamePartition('catalog_items',$old,$row);
                $cols=array_values(array_diff(self::COLUMNS,self::IMMUTABLE));
                $sql='UPDATE catalog_items SET '.implode(',',array_map(fn($c)=>$c.'=?',$cols)).' WHERE id=? AND row_version=?';
                $n=$this->write($sql,$cols,$row,[[$row['id'],PDO::PARAM_LOB],[$change['before_version'],PDO::PARAM_INT]]);
            }
            $stored=$this->db->get('catalog_items',$row['id']);
            if($n!==1||$stored===null||self::encode($stored)!==self::encode($row))throw new Fault(409,'Replica read-back mismatch.');
            audit($this->db,$old===null?'INSERT':'UPDATE',$row['org_id'],$row['unit_id'],$actor,[
                'origin_node'=>$batch['sender'],'batch_id'=>$batch['batch_id'],'source_sequence'=>$batch['seq'],
            ],['entity_code'=>MRASIM_ENTITIES['catalog_items'],'entity_id'=>$row['id'],'record_version'=>$row['row_version'],
                'snapshot_schema_version'=>'1','before_state'=>$old===null?null:safeAuditState('catalog_items',$old),
                'after_state'=>safeAuditState('catalog_items',$stored)]);
        }
    }
}

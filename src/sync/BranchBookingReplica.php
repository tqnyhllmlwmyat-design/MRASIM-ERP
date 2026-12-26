<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityManifest.php';
require_once __DIR__.'/BranchOwnership.php';
require_once __DIR__.'/BranchContactSeal.php';

/** Booking and calendar scoped replica, after signed inbox verification.
 * Guests are sealed to the receiver and encrypted using its own local key.
 * Reservation intervals are committed with the booking, not independently. */
final class BranchBookingReplica
{
    private const SCHEMA=[
      'bookings'=>['id','org_id','unit_id','booking_ref','customer_user_id','guest_contact_encrypted','owner_user_id','source_channel','source_origin','event_type','expected_guests','event_start_at','event_end_at','display_timezone','state','note','policy_version','policy_snapshot','deposit_required','deposit_currency','submitted_at','first_reviewed_at','qualified_at','confirmed_at','started_at','closed_at','cancelled_at','outcome_code','created_at','created_actor','updated_at','updated_actor','row_version'],
      'calendar_blocks'=>['id','org_id','unit_id','resource_id','booking_id','allocation_group_id','block_kind','state','use_from','use_to','busy_from','busy_to','expires_at','capacity_used','released_at','reason_code','created_at','created_actor','updated_at','updated_actor','row_version'],
    ];
    private const INTS=['expected_guests','capacity_used','row_version'];
    private const IMMUTABLE=['id','org_id','unit_id','created_at','created_actor'];
    private readonly BranchOwnership $ownership;
    public function __construct(private readonly Database $db,private readonly BranchAuthorityManifest $manifest,
        private readonly string $receiver,private readonly string $recipientSecret,private readonly array $targetConfig){
        if(!$db->mysql||$manifest->partitionForNode($receiver)!==$manifest->organization()||strlen($recipientSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)
            throw new InvalidArgumentException('Booking replica receiver must be verified central MySQL node');
        $this->ownership=new BranchOwnership(requireId($manifest->organization()),fn($t,$id)=>$db->get($t,$id));
    }
    private static function columns(string $table,bool $wire=false):array{
        if(!isset(self::SCHEMA[$table]))throw new InvalidArgumentException('Booking replica table unavailable');
        return $wire?array_values(array_diff(self::SCHEMA[$table],['guest_contact_encrypted'])):self::SCHEMA[$table];
    }
    private static function fields(array $row,array $expected):void{
        $actual=array_keys($row);sort($actual);sort($expected);
        if($actual!==$expected)throw new InvalidArgumentException('Booking replica schema mismatch');
    }
    public static function publicRow(string $table,array $row):array{
        self::fields($row,self::columns($table));$wire=[];
        foreach(self::columns($table,true) as $k){
            $v=$row[$k];
            if($v===null){$wire[$k]=null;continue;}
            if(uuidField($k)){
                if(!is_string($v)||strlen($v)!==16)throw new InvalidArgumentException('Invalid stored booking ID');
                $wire[$k]=hex($v);
            }elseif(in_array($k,self::INTS,true)){
                if(!is_int($v)&&!(is_string($v)&&ctype_digit($v)))throw new InvalidArgumentException('Invalid stored integer');
                $wire[$k]=(int)$v;
            }else{
                if(!is_string($v))throw new InvalidArgumentException('Invalid stored booking field');
                $wire[$k]=$v;
            }
        }
        return $wire;
    }
    private static function decode(string $table,array $wire):array{
        self::fields($wire,self::columns($table,true));$row=[];
        foreach(self::columns($table,true) as $k){
            $v=$wire[$k];
            if($v===null){$row[$k]=null;continue;}
            if(uuidField($k)){
                if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))throw new InvalidArgumentException('Invalid wire booking ID');
                $row[$k]=requireId($v);
            }elseif(in_array($k,self::INTS,true)){
                if(!is_int($v)||$v<0||$v>4294967295)throw new InvalidArgumentException('Invalid wire booking integer');
                $row[$k]=$v;
            }else{
                if(!is_string($v))throw new InvalidArgumentException('Invalid wire booking text');
                if($k==='policy_snapshot'){try{json_decode($v,true,32,JSON_THROW_ON_ERROR);}catch(JsonException $e){throw new InvalidArgumentException('Invalid policy JSON',0,$e);}}
                if($k==='deposit_required'&&!preg_match('/\A[0-9]{1,16}(?:[.][0-9]{1,4})?\z/D',$v))throw new InvalidArgumentException('Invalid deposit decimal');
                $row[$k]=$v;
            }
        }
        if($row['id']===null||$row['org_id']===null||$row['unit_id']===null||!is_int($row['row_version'])||$row['row_version']<1)
            throw new InvalidArgumentException('Required booking identity incomplete');
        return $row;
    }
    private static function immutable(string $table):array{return $table==='bookings'?[...self::IMMUTABLE,'booking_ref']:self::IMMUTABLE;}
    private static function contactContext(array $scope,string $id,int $version):array{
        return ['org'=>$scope['org'],'sender'=>$scope['sender'],'recipient'=>$scope['recipient'],'partition'=>$scope['partition'],
            'booking_id'=>$id,'epoch'=>$scope['epoch'],'version'=>$version];
    }
    public static function change(string $table,?array $old,array $new,array $sourceConfig,string $recipientKey,array $scope):array{
        $wire=self::publicRow($table,$new);
        if($wire['org_id']!==($scope['org']??null)||$wire['unit_id']!==($scope['partition']??null))throw new InvalidArgumentException('Source owned partition mismatch');
        $before=$old===null?0:(int)$old['row_version'];
        if($old!==null){self::fields($old,self::columns($table));foreach(self::immutable($table) as $k)if($old[$k]!==$new[$k])throw new InvalidArgumentException('Booking immutable field changed');}
        if($wire['row_version']!==$before+1)throw new InvalidArgumentException('Booking version not contiguous');
        $result=['table'=>$table,'id'=>$wire['id'],'op'=>$old===null?'INSERT':'UPDATE','before_version'=>$before,'after_version'=>$wire['row_version'],'row'=>$wire];
        if($table==='bookings')$result['contact_box']=BranchContactSeal::seal($new['guest_contact_encrypted'],$sourceConfig,$recipientKey,self::contactContext($scope,$wire['id'],$wire['row_version']));
        return $result;
    }
    private function write(string $sql,array $columns,array $row,array $tail=[]):int{
        $stmt=$this->db->pdo->prepare($sql);$i=0;
        foreach($columns as $c){
            $v=$row[$c];
            $type=$v===null?PDO::PARAM_NULL:(binaryField($c)?PDO::PARAM_LOB:(is_int($v)?PDO::PARAM_INT:PDO::PARAM_STR));
            $stmt->bindValue(++$i,$v,$type);
        }
        foreach($tail as [$v,$type])$stmt->bindValue(++$i,$v,$type);
        $stmt->execute();return $stmt->rowCount();
    }
    private function checkAvailability(array $block):void{
        if($block['state']!=='ACTIVE'||!in_array($block['block_kind'],['CONFIRMED','BLACKOUT','HOLD'],true))return;
        if($block['block_kind']==='HOLD'&&($block['expires_at']??'')<=utc())return;
        // Match the source availability rule for parents and descendants,
        // while excluding the same authorized allocation group.
        $rows=$this->db->all('SELECT id,parent_id FROM catalog_items WHERE org_id=? AND unit_id=?',[bytes($block['org_id']),bytes($block['unit_id'])]);
        $parent=[];$children=[];
        foreach($rows as $r){$id=hex($r['id']);$p=hex($r['parent_id']);$parent[$id]=$p;if($p!==null)$children[$p][]=$id;}
        $id=hex($block['resource_id']);$related=[$id=>true];$stack=$children[$id]??[];
        while($stack){$v=array_pop($stack);if(isset($related[$v]))continue;$related[$v]=true;array_push($stack,...($children[$v]??[]));}
        for($p=$parent[$id]??null;$p!==null&&!isset($related[$p]);$p=$parent[$p]??null)$related[$p]=true;
        foreach(array_chunk(array_keys($related),250) as $chunk){
            $params=[bytes($block['org_id']),$block['busy_to'],$block['busy_from'],utc(),bytes($block['allocation_group_id'])];
            foreach($chunk as $ref)$params[]=bytes(requireId($ref));
            $marks=implode(',',array_fill(0,count($chunk),'?'));
            if($this->db->one("SELECT id FROM calendar_blocks WHERE org_id=? AND state='ACTIVE' AND busy_from<? AND busy_to>?
                AND (block_kind IN ('CONFIRMED','BLACKOUT') OR (block_kind='HOLD' AND expires_at>?)) AND allocation_group_id<>?
                AND resource_id IN ($marks) LIMIT 1",$params))
                throw new Fault(409,'Replica calendar overlap rejected.');
        }
    }
    public function applyRow(array $batch,array $change):void{
        if(!in_array($change,$batch['changes']??[],true))throw new Fault(403,'Replica change absent from verified batch.');
        $part=$batch;$part['changes']=[$change];$this->apply($part);
    }
    public function apply(array $batch):void{
        if(!$this->db->inManagedTransaction()||($batch['recipient']??null)!==$this->receiver||($batch['org']??null)!==$this->manifest->organization()||
            !$this->manifest->permits($batch['sender']??'', $batch['partition']??'', $batch['epoch']??0))
            throw new Fault(403,'Booking replica requires verified inbox transaction.');
        $actor='sync-replica:'.$batch['sender'];
        foreach($batch['changes'] as $change){
            $table=$change['table']??'';
            if(!isset(self::SCHEMA[$table])||!in_array($change['op']??null,['INSERT','UPDATE'],true)||!is_array($change['row']??null))throw new Fault(409,'Unsupported booking replica table.');
            $row=self::decode($table,$change['row']);
            if($table==='bookings'){
                if(!array_key_exists('contact_box',$change))throw new Fault(409,'Protected contact field missing.');
                $row['guest_contact_encrypted']=BranchContactSeal::open($change['contact_box'],$this->targetConfig,$this->recipientSecret,
                    self::contactContext($batch,hex($row['id']),$row['row_version']));
            }
            $old=$this->db->get($table,$row['id']);
            if(hex($row['org_id'])!==$batch['org']||hex($row['id'])!==($change['id']??null)||$row['row_version']!==($change['after_version']??null)||
                $this->ownership->partition($table,$row)!==$batch['partition'])
                throw new Fault(403,'Booking replica ownership or version mismatch.');
            if($table==='calendar_blocks')$this->checkAvailability($row);
            if($change['op']==='INSERT'){
                if($old!==null||$change['before_version']!==0||$row['row_version']!==1)throw new Fault(409,'Booking replica insert conflict.');
                $cols=self::columns($table);
                $sql='INSERT INTO '.$table.' ('.implode(',',$cols).') VALUES ('.implode(',',array_fill(0,count($cols),'?')).')';
                $n=$this->write($sql,$cols,$row);
            }else{
                if($old===null||(int)$old['row_version']!==$change['before_version']||$row['row_version']!==$change['before_version']+1)
                    throw new Fault(409,'Booking replica update version conflict.');
                foreach(self::immutable($table) as $k)if($old[$k]!==$row[$k])throw new Fault(403,'Booking replica immutable field changed.');
                $this->ownership->assertSamePartition($table,$old,$row);
                $cols=array_values(array_diff(self::columns($table),self::immutable($table)));
                $sql='UPDATE '.$table.' SET '.implode(',',array_map(fn($c)=>$c.'=?',$cols)).' WHERE id=? AND row_version=?';
                $n=$this->write($sql,$cols,$row,[[$row['id'],PDO::PARAM_LOB],[$change['before_version'],PDO::PARAM_INT]]);
            }
            $stored=$this->db->get($table,$row['id']);
            if($n!==1||$stored===null||self::publicRow($table,$stored)!==self::publicRow($table,$row)||
                ($table==='bookings'&&$stored['guest_contact_encrypted']!==$row['guest_contact_encrypted']))
                throw new Fault(409,'Booking replica read-back mismatch.');
            audit($this->db,$old===null?'INSERT':'UPDATE',$row['org_id'],$row['unit_id'],$actor,
                ['origin_node'=>$batch['sender'],'batch_id'=>$batch['batch_id'],'source_sequence'=>$batch['seq']],
                ['entity_code'=>MRASIM_ENTITIES[$table],'entity_id'=>$row['id'],'record_version'=>$row['row_version'],'snapshot_schema_version'=>'1',
                'before_state'=>$old===null?null:safeAuditState($table,$old),'after_state'=>safeAuditState($table,$stored)]);
        }
    }
}

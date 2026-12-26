<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAttachmentTransfer.php';

/** Strict attachment row codec. A verified inbox transaction may only commit
 * a CLEAN owned row when its exact blob already exists in the verified private
 * store. A receipt is emitted only by the inbox after the transaction commits. */
final class BranchAttachmentReplica
{
    private const SCHEMA=[
        'id','org_id','unit_id','target_item_id','target_booking_id','target_document_id','target_work_order_id',
        'target_work_line_id','target_approval_id','target_operation_id','supersedes_file_id','file_purpose','access_class',
        'storage_key','original_name','verified_mime','size_bytes','sha256_digest','encryption_key_ref','state',
        'scan_at','state_reason','created_at','created_actor','updated_at','updated_actor','row_version'
    ];
    private const IMMUTABLE=[
        'id','org_id','unit_id','target_item_id','target_booking_id','target_document_id','target_work_order_id',
        'target_work_line_id','target_approval_id','target_operation_id','supersedes_file_id','file_purpose','access_class',
        'storage_key','verified_mime','size_bytes','sha256_digest','encryption_key_ref','created_at','created_actor'
    ];
    private const TARGETS=[
        'target_item_id'=>['PUBLIC_ASSET',['HALL_MEDIA']],
        'target_booking_id'=>['CUSTOMER_VISIBLE',['CUSTOMER_DOCUMENT','COMPLAINT_PROOF','HANDOVER_PROOF','DAMAGE_PROOF']],
        'target_document_id'=>['CUSTOMER_VISIBLE',['SIGNED_CONTRACT','CUSTOMER_DOCUMENT']],
        'target_work_order_id'=>['SUPPLIER_VISIBLE',['DELIVERY_PROOF','HANDOVER_PROOF','DAMAGE_PROOF']],
        'target_work_line_id'=>['SUPPLIER_VISIBLE',['DELIVERY_PROOF','HANDOVER_PROOF','DAMAGE_PROOF']],
        'target_approval_id'=>['STAFF_ONLY',['SETTLEMENT_PROOF','HANDOVER_PROOF','DAMAGE_PROOF','DELIVERY_PROOF']],
        'target_operation_id'=>['CUSTOMER_VISIBLE',['PAYMENT_PROOF','SETTLEMENT_PROOF']],
    ];
    private readonly BranchOwnership $ownership;
    public function __construct(private readonly Database $db,private readonly BranchAuthorityManifest $manifest,
        private readonly string $receiver,private readonly BranchAttachmentReceiver $files){
        if(!$db->mysql||$manifest->partitionForNode($receiver)!==$manifest->organization())
            throw new InvalidArgumentException('Attachment replica requires central MySQL node');
        $this->ownership=new BranchOwnership(requireId($manifest->organization()),fn($table,$id)=>$db->get($table,$id));
    }
    private static function columns():array{return array_values(array_diff(self::SCHEMA,['storage_key','encryption_key_ref']));}
    private static function validMetadata(array $row):void{
        if($row['state']!=='CLEAN'||$row['scan_at']===null||!is_string($row['original_name'])||
            $row['original_name']===''||strpbrk($row['original_name'],"/\\\r\n\0")!==false||
            !in_array($row['verified_mime'],['application/pdf','image/jpeg','image/png','image/webp'],true))
            throw new InvalidArgumentException('Invalid replicated attachment metadata');
        try{if(label($row['original_name'],230)!==$row['original_name'])throw new InvalidArgumentException('Attachment name not canonical');}
        catch(Throwable $e){throw new InvalidArgumentException('Attachment name not canonical');}
        BranchAttachmentWire::number($row['size_bytes'],BranchAttachmentWire::MAX_FILE);
        BranchAttachmentWire::number($row['row_version']);
        $targets=array_filter(array_keys(self::TARGETS),fn($name)=>$row[$name]!==null);
        if(count($targets)!==1)throw new InvalidArgumentException('Attachment requires exactly one target');
        $target=reset($targets);[$access,$purposes]=self::TARGETS[$target];
        if($row['access_class']!==$access||!in_array($row['file_purpose'],$purposes,true)||
            ($row['file_purpose']==='HALL_MEDIA'&&!str_starts_with($row['verified_mime'],'image/')))
            throw new InvalidArgumentException('Attachment access class or purpose invalid for target');
    }
    public static function publicRow(array $row):array{
        BranchAttachmentWire::fields($row,self::SCHEMA);
        if($row['encryption_key_ref']!==null)throw new InvalidArgumentException('Protected attachment storage not supported');
        BranchAttachmentWire::id($row['storage_key'],48);$wire=[];
        foreach(self::columns() as $k){
            $v=$row[$k];
            if($v===null){$wire[$k]=null;continue;}
            if(uuidField($k)){
                if(!is_string($v)||strlen($v)!==16)throw new InvalidArgumentException('Invalid attachment identity');
                $wire[$k]=hex($v);
            }elseif($k==='sha256_digest'){
                if(!is_string($v)||strlen($v)!==32)throw new InvalidArgumentException('Invalid attachment digest');
                $wire[$k]=hex($v);
            }elseif($k==='size_bytes'||$k==='row_version'){
                $wire[$k]=BranchAttachmentWire::dbNumber($v,$k==='size_bytes'?BranchAttachmentWire::MAX_FILE:2147483647);
            }else{
                if(!is_string($v))throw new InvalidArgumentException('Invalid attachment text');
                $wire[$k]=$v;
            }
        }
        foreach(['id','org_id','unit_id','sha256_digest'] as $k)if($wire[$k]===null)throw new InvalidArgumentException('Incomplete attachment identity');
        self::validMetadata($wire);return $wire;
    }
    private static function decode(array $wire):array{
        BranchAttachmentWire::fields($wire,self::columns());self::validMetadata($wire);$row=[];
        foreach(self::columns() as $k){
            $v=$wire[$k];if($v===null){$row[$k]=null;continue;}
            if(uuidField($k))$v=requireId(BranchAttachmentWire::id($v));
            elseif($k==='sha256_digest')$v=hex2bin(BranchAttachmentWire::id($v,64));
            elseif($k==='size_bytes'||$k==='row_version')$v=BranchAttachmentWire::number($v,$k==='size_bytes'?BranchAttachmentWire::MAX_FILE:2147483647);
            elseif(!is_string($v))throw new InvalidArgumentException('Invalid attachment wire text');
            $row[$k]=$v;
        }
        foreach(['id','org_id','unit_id','sha256_digest'] as $k)if($row[$k]===null)throw new InvalidArgumentException('Incomplete attachment row identity');
        return $row;
    }
    public static function change(?array $old,array $new,string $transferId,array $scope):array{
        $wire=self::publicRow($new);BranchAttachmentWire::id($transferId,64);
        if($wire['org_id']!==($scope['org']??null)||$wire['unit_id']!==($scope['partition']??null))
            throw new InvalidArgumentException('Source attachment partition mismatch');
        $before=$old===null?0:(int)$old['row_version'];
        if($old!==null){
            self::publicRow($old);
            foreach(self::IMMUTABLE as $k)if($old[$k]!==$new[$k])throw new InvalidArgumentException('Immutable attachment content or authority changed');
        }
        if($wire['row_version']!==$before+1)throw new InvalidArgumentException('Attachment version not contiguous');
        return ['table'=>'attachments','id'=>$wire['id'],'op'=>$old===null?'INSERT':'UPDATE','before_version'=>$before,
            'after_version'=>$wire['row_version'],'row'=>$wire,'attachment_transfer_id'=>$transferId];
    }
    private function write(string $sql,array $columns,array $row,array $tail=[]):int{
        $stmt=$this->db->pdo->prepare($sql);$i=0;
        foreach($columns as $c){
            $v=$row[$c];$type=$v===null?PDO::PARAM_NULL:(binaryField($c)?PDO::PARAM_LOB:(is_int($v)?PDO::PARAM_INT:PDO::PARAM_STR));
            $stmt->bindValue(++$i,$v,$type);
        }
        foreach($tail as [$v,$type])$stmt->bindValue(++$i,$v,$type);
        $stmt->execute();return $stmt->rowCount();
    }
    public function applyRow(array $batch,array $change):void{
        if(!in_array($change,$batch['changes']??[],true))throw new Fault(403,'Attachment change absent from verified packet.');
        $part=$batch;$part['changes']=[$change];$this->apply($part);
    }
    public function apply(array $batch):void{
        if(!$this->db->inManagedTransaction()||($batch['recipient']??null)!==$this->receiver||($batch['org']??null)!==$this->manifest->organization()||
            !$this->manifest->permits($batch['sender']??'', $batch['partition']??'', $batch['epoch']??0))
            throw new Fault(403,'Attachment replica requires verified inbox transaction.');
        $actor='sync-replica:'.$batch['sender'];
        foreach($batch['changes'] as $change){
            if(($change['table']??null)!=='attachments'||!in_array($change['op']??null,['INSERT','UPDATE'],true)||!is_array($change['row']??null))
                throw new Fault(409,'Unsupported attachment replica mutation.');
            $row=self::decode($change['row']);
            if(hex($row['org_id'])!==$batch['org']||hex($row['id'])!==($change['id']??null)||$row['row_version']!==($change['after_version']??null)||
                $this->ownership->partition('attachments',$row)!==$batch['partition'])
                throw new Fault(403,'Attachment replica ownership or version mismatch.');
            if($row['supersedes_file_id']!==null){
                $superseded=$this->db->get('attachments',$row['supersedes_file_id']);
                if(!$superseded)throw new Fault(409,'Attachment superseded row missing.');
                foreach(array_keys(self::TARGETS) as $field)if($superseded[$field]!==$row[$field])throw new Fault(403,'Attachment superseded target mismatch.');
            }
            // This cannot create or acknowledge metadata for a missing,
            // truncated, changed or differently authorized private blob.
            $row['storage_key']=$this->files->verifiedKey(BranchAttachmentWire::id($change['attachment_transfer_id']??null,64),
                ['org'=>$batch['org'],'sender'=>$batch['sender'],'recipient'=>$batch['recipient'],'partition'=>$batch['partition'],
                    'epoch'=>$batch['epoch'],'attachment_id'=>hex($row['id']),'version'=>$row['row_version'],
                    'size'=>$row['size_bytes'],'sha256'=>hex($row['sha256_digest']),'mime'=>$row['verified_mime']]);
            $row['encryption_key_ref']=null;
            $old=$this->db->get('attachments',$row['id']);
            if($change['op']==='INSERT'){
                if($old!==null||$change['before_version']!==0||$row['row_version']!==1)throw new Fault(409,'Attachment replica insert conflict.');
                $cols=self::SCHEMA;
                $sql='INSERT INTO attachments ('.implode(',',$cols).') VALUES ('.implode(',',array_fill(0,count($cols),'?')).')';
                $n=$this->write($sql,$cols,$row);
            }else{
                if($old===null||(int)$old['row_version']!==$change['before_version']||$row['row_version']!==$change['before_version']+1)
                    throw new Fault(409,'Attachment replica version conflict.');
                self::publicRow($old);
                foreach(self::IMMUTABLE as $k)if($old[$k]!==$row[$k])throw new Fault(403,'Immutable attachment content or authority changed.');
                $this->ownership->assertSamePartition('attachments',$old,$row);
                $cols=array_values(array_diff(self::SCHEMA,self::IMMUTABLE));
                $sql='UPDATE attachments SET '.implode(',',array_map(fn($c)=>$c.'=?',$cols)).' WHERE id=? AND row_version=?';
                $n=$this->write($sql,$cols,$row,[[$row['id'],PDO::PARAM_LOB],[$change['before_version'],PDO::PARAM_INT]]);
            }
            $stored=$this->db->get('attachments',$row['id']);
            if($n!==1||!$stored||self::publicRow($stored)!==self::publicRow($row)||$stored['storage_key']!==$row['storage_key'])
                throw new Fault(409,'Attachment replica read-back mismatch.');
            audit($this->db,$old===null?'INSERT':'UPDATE',$row['org_id'],$row['unit_id'],$actor,
                ['origin_node'=>$batch['sender'],'batch_id'=>$batch['batch_id'],'source_sequence'=>$batch['seq']],
                ['entity_code'=>MRASIM_ENTITIES['attachments'],'entity_id'=>$row['id'],'record_version'=>$row['row_version'],'snapshot_schema_version'=>'1',
                    'before_state'=>$old===null?null:safeAuditState('attachments',$old),'after_state'=>safeAuditState('attachments',$stored)]);
        }
    }
}

<?php
declare(strict_types=1);
require_once __DIR__.'/BranchCatalogReplica.php';
require_once __DIR__.'/BranchBookingReplica.php';
require_once __DIR__.'/BranchFinanceReplica.php';
require_once __DIR__.'/BranchOperationsReplica.php';
require_once __DIR__.'/BranchAttachmentReplica.php';

/** Trusted source-side codec dispatcher bound to an authority partition.
 * Unknown or unsupported business mutations fail closed before commit. */
final class BranchReplicaSource
{
    private const OPERATIONS=['suppliers','documents','document_lines','work_orders','work_order_lines','approvals','complaints'];
    private readonly array $scope;
    private readonly ?Closure $attachmentPrepare;
    public function __construct(BranchAuthorityManifest $m,string $sender,string $recipient,int $epoch,
        private readonly array $sourceConfig,private readonly string $recipientKey,?callable $attachmentPrepare=null){
        $partition=$m->partitionForNode($sender);
        if($partition===null||$partition===$m->organization()||!$m->permits($sender,$partition,$epoch)||
            $m->partitionForNode($recipient)!==$m->organization()||strlen($recipientKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)
            throw new InvalidArgumentException('Invalid branch codec source or central peer');
        $this->attachmentPrepare=$attachmentPrepare===null?null:Closure::fromCallable($attachmentPrepare);
        $this->scope=['org'=>$m->organization(),'sender'=>$sender,'recipient'=>$recipient,'partition'=>$partition,'epoch'=>$epoch];
    }
    public function change(string $table,?array $old,?array $new):array{
        $r=$new??$old;
        if($r===null||!is_string($r['org_id']??null)||hex($r['org_id'])!==$this->scope['org'])throw new Fault(403,'Source replica organization mismatch.');
        if($table==='catalog_items'&&$new!==null)return BranchCatalogReplica::change($old,$new);
        if(in_array($table,['bookings','calendar_blocks'],true)&&$new!==null)
            return BranchBookingReplica::change($table,$old,$new,$this->sourceConfig,$this->recipientKey,$this->scope);
        if(BranchFinanceReplica::supports($table)&&$new!==null)return BranchFinanceReplica::change($table,$old,$new);
        if(in_array($table,self::OPERATIONS,true))return BranchOperationsReplica::change($table,$old,$new);
        if($table==='attachments'&&$new!==null&&$this->attachmentPrepare!==null){
            $transferId=($this->attachmentPrepare)($new,$this->scope);
            if(!is_string($transferId))throw new Fault(409,'ملف المرفق غير جاهز للمزامنة.');
            return BranchAttachmentReplica::change($old,$new,$transferId,$this->scope);
        }
        throw new Fault(409,'لا تتوفر مزامنة موثقة لهذا النوع من المعاملات بعد.');
    }
}

/** Unified central receiver. Only a verified BranchBatchInbox callback calls
 * this dispatcher; preserve exact row order and defer cross-row checks until
 * the outer batch is complete. */
final class BranchReplicaDispatcher
{
    private const OPERATIONS=['suppliers','documents','document_lines','work_orders','work_order_lines','approvals','complaints'];
    private readonly BranchCatalogReplica $catalog;
    private readonly BranchBookingReplica $booking;
    private readonly BranchFinanceReplica $finance;
    private readonly BranchOperationsReplica $operations;
    private readonly ?BranchAttachmentReplica $attachments;
    public function __construct(private readonly Database $db,private readonly BranchAuthorityManifest $m,
        private readonly string $recipient,string $recipientSecret,array $targetConfig,?BranchAttachmentReceiver $files=null){
        $this->catalog=new BranchCatalogReplica($db,$m,$recipient);
        $this->booking=new BranchBookingReplica($db,$m,$recipient,$recipientSecret,$targetConfig);
        $this->finance=new BranchFinanceReplica($db,$m,$recipient);
        $this->operations=new BranchOperationsReplica($db,$m,$recipient);
        $this->attachments=$files===null?null:new BranchAttachmentReplica($db,$m,$recipient,$files);
    }
    public function apply(array $batch):void{
        if(!$this->db->inManagedTransaction()||($batch['recipient']??null)!==$this->recipient||($batch['org']??null)!==$this->m->organization()||
            !$this->m->permits($batch['sender']??'',$batch['partition']??'',$batch['epoch']??0))
            throw new Fault(403,'Replica dispatcher requires verified inbox transaction.');
        foreach($batch['changes'] as $change){
            $table=$change['table']??'';
            if($table==='catalog_items')$this->catalog->applyRow($batch,$change);
            elseif(in_array($table,['bookings','calendar_blocks'],true))$this->booking->applyRow($batch,$change);
            elseif(BranchFinanceReplica::supports($table))$this->finance->applyRow($batch,$change);
            elseif(in_array($table,self::OPERATIONS,true))$this->operations->applyRow($batch,$change);
            elseif($table==='attachments'&&$this->attachments!==null)$this->attachments->applyRow($batch,$change);
            else throw new Fault(409,'Replica codec not available for this table; batch not acknowledged.');
        }
        $this->finance->finishBatch($batch);
    }
}

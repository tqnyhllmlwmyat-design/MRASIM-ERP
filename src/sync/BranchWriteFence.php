<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityManifest.php';
require_once __DIR__.'/BranchOwnership.php';

/**
 * Additional authorization fence. It cannot grant business permissions; the
 * existing actor/RBAC checks remain mandatory. Construction requires verified
 * topology and the separately persisted revision/epoch of this local node.
 * No independent mode is enabled until persistence and bootstrap integration.
 */
final class BranchWriteFence
{
    private readonly string $partition;
    public function __construct(
        private readonly BranchAuthorityManifest $manifest,
        private readonly BranchOwnership $ownership,
        private readonly string $org,
        private readonly string $node,
        private readonly int $epoch,
        int $persistedRevision,
        private readonly ?int $notAfter=null
    ){
        if(strlen($org)!==16||$ownership->organization()!==$org||$manifest->organization()!==hex($org))
            throw new Fault(403,'هوية المنشأة غير متطابقة.');
        $partition=$manifest->partitionForNode($node);
        if($manifest->revision()!==$persistedRevision||$partition===null||!$manifest->permits($node,$partition,$epoch))
            throw new Fault(409,'مرجعية كتابة غير صالحة أو منتهية.');
        $this->partition=$partition;
        if($notAfter!==null&&$partition===$manifest->organization())
            throw new Fault(409,'An offline branch lease cannot authorize central authority.');
        $this->assertLeaseCurrent();
    }
    /** Read-only proof that this fence was issued for the exact central authority. */
    public function isCentralReceiver(BranchAuthorityManifest $manifest,string $node):bool{
        return $this->manifest===$manifest&&$this->node===$node&&$this->partition===$manifest->organization()&&
            $manifest->permits($node,$this->partition,$this->epoch);
    }
    /** Same signed authority, local non-central writer and exact epoch. */
    public function isBranchSender(BranchAuthorityManifest $manifest,string $node,string $partition,int $epoch):bool{
        return $this->leaseIsCurrent()&&hash_equals($this->manifest->wireSha256(),$manifest->wireSha256())&&$this->node===$node&&
            $this->partition===$partition&&$partition!==$manifest->organization()&&$this->epoch===$epoch&&
            $manifest->permits($node,$partition,$epoch);
    }
    /** Wall-clock lease guard for local branch runtime only. Administrative
     * rollback of system time or full-disk cloning is outside this boundary. */
    public function leaseIsCurrent():bool{return $this->notAfter===null||time()<$this->notAfter;}
    /** Bounded branch review deadline, null only for central authority. */
    public function leaseEndsAt():?int{return $this->notAfter;}
    public function assertLeaseCurrent():void{
        if(!$this->leaseIsCurrent())throw new Fault(409,'انتهت صلاحية التفويض المؤقت للفرع.');
    }
    /** Do not initiate a new outbound request near lease expiry. A request
     * already in flight cannot be recalled; durable unacked queue stays intact. */
    public function assertRequestWindow(int $timeoutSeconds):void{
        if($timeoutSeconds<1||$timeoutSeconds>120)throw new InvalidArgumentException('Invalid bounded outbound request timeout.');
        $this->assertLeaseCurrent();
        if($this->notAfter!==null&&$this->notAfter-time()<=$timeoutSeconds)
            throw new Fault(409,'Remaining branch lease too short for a new outbound request.');
    }
    private function check(string $owner):void{
        $this->assertLeaseCurrent();
        // Local session and audit rows stay node-local, never replicated.
        if($owner==='LOCAL')return;
        $partition=$owner==='CENTRAL'?hex($this->org):$owner;
        if($partition!==$this->partition||!$this->manifest->permits($this->node,$partition,$this->epoch))
            throw new Fault(403,'يتطلب تعديل هذا السجل مرجعية كتابة أخرى.');
    }
    private function validated(callable $resolve):void{
        try{$owner=$resolve();}catch(InvalidArgumentException $e){
            throw new Fault(403,'تعذر التحقق من نطاق ملكية السجل.');
        }
        $this->check($owner);
    }
    /** Read-only authoritative-availability decision. Reuses the same signed
     * ownership and current lease fence without granting any write permission. */
    public function locallyAuthoritativeCatalog(array $row):bool{
        try{
            $this->check($this->ownership->partition('catalog_items',$row));
            return true;
        }catch(Fault|InvalidArgumentException){
            return false;
        }
    }
    public function assertInsert(string $table,array $row):void{
        $this->validated(fn()=>$this->ownership->partition($table,$row));
    }
    public function assertUpdate(string $table,array $old,array $new):void{
        $this->validated(fn()=>$this->ownership->assertSamePartition($table,$old,$new));
    }
    public function assertDelete(string $table,array $row):void{
        if(!in_array($table,['document_lines','work_order_lines'],true))
            throw new Fault(409,'الحذف المباشر غير مسموح في الوضع الموزع.');
        $this->validated(fn()=>$this->ownership->partition($table,$row));
    }
}

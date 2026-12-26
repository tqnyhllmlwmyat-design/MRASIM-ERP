<?php
declare(strict_types=1);
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchMutationJournal.php';
require_once __DIR__.'/BranchReplicaDispatcher.php';
require_once __DIR__.'/BranchAttachmentDelivery.php';
require_once __DIR__.'/BranchBatchNetwork.php';

/** Exact activated branch runtime. Bootstrap must first bind its verified
 * local write fence. This class owns the matching source journal/outbox and
 * never accepts request-provided URLs, keys, credentials or callbacks. */
final class BranchRuntimeSender
{
    private readonly BranchMutationJournal $journal;
    private readonly BranchBatchOutbox $outbox;
    private readonly BranchAttachmentSpool $spool;
    private readonly BranchAttachmentDelivery $attachments;
    private readonly BranchPeerProfile $profile;
    private readonly string $caDir;
    private readonly string $caPath;
    private readonly string $ca;
    private readonly string $leaf;
    private readonly string $pin;
    private function __construct(private readonly Database $db,private readonly BranchRuntimeIdentity $identity,
        private readonly BranchWriteFence $fence){
        $m=$identity->authority();$node=$identity->node();$partition=$identity->partition();$peers=$identity->peers();
        $peer=$peers[$node]??null;
        if(!$db->hasBoundBranchSource($fence,null)||$partition===$identity->organization()||count($peers)!==1||
            !is_array($peer)||!($peer['profile']??null) instanceof BranchPeerProfile)
            throw new InvalidArgumentException('Branch source runtime not bound');
        $p=$peer['profile'];
        if(!$fence->isBranchSender($m,$node,$partition,$p->epoch())||$p->sender()!==$node||$p->partition()!==$partition||
            $m->partitionForNode($p->recipient())!==$identity->organization())
            throw new InvalidArgumentException('Branch runtime fence mismatch');
        // Require the actual durable local identity and trust profile, not
        // merely a newly validated in-memory profile chosen by a caller.
        $durable=BranchRuntimeIdentity::load($db->config);
        if(!$durable||$durable->node()!==$node||$durable->organization()!==$identity->organization()||
            !hash_equals($durable->nodeSecret(),$identity->nodeSecret())||!hash_equals($durable->rootPublic(),$identity->rootPublic())||
            !hash_equals($durable->manifestWire(),$identity->manifestWire()))
            throw new InvalidArgumentException('Durable branch identity mismatch');
        $dp=$durable->peers()[$node]??null;
        if(!$dp||$dp['profile']->endpoint()!==$p->endpoint()||$dp['profile']->certificatePin()!==$p->certificatePin()||
            !hash_equals($dp['profile']->peerKey(),$p->peerKey())||$dp['profile']->recipient()!==$p->recipient()||
            !hash_equals($dp['ca'],$peer['ca'])||!hash_equals($dp['leaf'],$peer['leaf']))
            throw new InvalidArgumentException('Durable branch peer mismatch');
        $this->profile=$p;$this->ca=$peer['ca'];$this->leaf=$peer['leaf'];$p->verifyCa($this->ca);
        $this->pin=$p->attachmentSpkiPin($this->leaf);
        $this->caDir=BranchAttachmentFiles::subdir($db->config['storage'],'branch-transport-v1',true);
        $this->caPath=$this->caDir.'/peer-ca.pem';
        BranchAttachmentFiles::put($this->caDir,'peer-ca.pem',$this->ca);
        $this->verifiedCa();
        $this->outbox=new BranchBatchOutbox($db,$m,$node,$p->recipient(),$identity->nodeSecret(),$p->epoch());
        $this->spool=new BranchAttachmentSpool($db,$m,$node,$p->recipient(),$p->epoch(),$identity->nodeSecret(),$p->peerKey());
        $this->attachments=new BranchAttachmentDelivery($m,$node,$p->recipient(),$identity->nodeSecret(),$p->peerKey());
        $source=new BranchReplicaSource($m,$node,$p->recipient(),$p->epoch(),$db->config,$p->peerKey(),
            fn(array $row,array $scope)=>$this->spool->prepare($row));
        $this->journal=new BranchMutationJournal($this->outbox,$source->change(...));
        // Last step only: any invalid identity, peer or storage leaves journal
        // unbound; normal distributed app bootstrap must fail closed.
        $db->bindBranchMutationJournal($this->journal);
    }
    public static function bind(Database $db,BranchRuntimeIdentity $identity,BranchWriteFence $fence):self{return new self($db,$identity,$fence);}
    private function verifiedCa():string{
        $actual=BranchAttachmentFiles::read($this->caDir,'peer-ca.pem',1048576);
        // Linux owner-only mode; Windows private directory ACL is inherited
        // from the trusted installer; canonical path checks reject redirection.
        if(PHP_OS_FAMILY!=='Windows'){
            foreach([$this->caDir,$this->caPath] as $path){
                if((fileperms($path)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($path)!==posix_geteuid()))
                    throw new InvalidArgumentException('Unsafe transport trust file permissions');
            }
        }
        $this->profile->verifyCa($actual);
        if(!hash_equals($this->ca,$actual)||!hash_equals($this->pin,$this->profile->attachmentSpkiPin($this->leaf)))
            throw new InvalidArgumentException('Pinned branch transport identity mismatch');
        return $this->caPath;
    }
    /** Bounded FIFO; network failure or missing receipt leaves exact pending
     * wire in durable outbox. Returns counts only, no keys or raw packets. */
    public function flush(int $limit=100):array{
        if($limit<1||$limit>100||!$this->db->hasBoundBranchSource($this->fence,$this->journal)||
            !$this->fence->isBranchSender($this->identity->authority(),$this->identity->node(),$this->identity->partition(),$this->profile->epoch()))
            throw new InvalidArgumentException('Branch source runtime unavailable');
        $ca=$this->verifiedCa();
        $transport=new BranchAttachmentHttps($this->profile->attachmentEndpoint(),$ca,$this->pin,fn()=>$this->fence->assertRequestWindow(31));
        $network=new BranchBatchNetwork($this->outbox,$this->profile->endpoint(),$this->profile->certificatePin(),$ca,$this->profile->peerKey(),
            function(string $wire)use($transport):void{
                $this->fence->assertLeaseCurrent();
                $this->attachments->deliverPending($this->spool,$this->outbox,$wire,$transport);
            },fn()=>$this->fence->assertRequestWindow(9));
        return $network->flush($limit);
    }
}

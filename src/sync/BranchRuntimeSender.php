<?php
declare(strict_types=1);
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchMutationJournal.php';
require_once __DIR__.'/BranchReplicaDispatcher.php';
require_once __DIR__.'/BranchAttachmentDelivery.php';
require_once __DIR__.'/BranchBatchNetwork.php';
require_once __DIR__.'/BranchGlobalPolicy.php';
require_once __DIR__.'/BranchIntentExchange.php';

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
        // Additive technical journal only. Failure disables the new intent feature;
        // it does not weaken or prevent ordinary signed business replication.
        try{BranchIntentStore::ensure($db);}catch(Throwable){}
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
    /** Authenticated policy pull before business delivery. Fixed sibling of
     * the root-signed peer endpoint, same CA and leaf pin, no redirection. */
    public function pullGlobalPolicy():array{
        if(!$this->db->hasBoundBranchSource($this->fence,$this->journal)||
            !$this->fence->isBranchSender($this->identity->authority(),$this->identity->node(),$this->identity->partition(),$this->profile->epoch()))
            throw new InvalidArgumentException('Branch policy runtime unavailable.');
        $ca=$this->verifiedCa();$this->fence->assertRequestWindow(9);
        $request=BranchGlobalPolicy::request($this->identity,$this->fence,2);
        $ssl=['verify_peer'=>true,'verify_peer_name'=>true,'allow_self_signed'=>false,'peer_fingerprint'=>['sha256'=>$this->profile->certificatePin()],'cafile'=>$ca];
        $ctx=stream_context_create(['ssl'=>$ssl,'http'=>['method'=>'POST',
            'header'=>"Content-Type: application/json\r\nAccept: application/json\r\nConnection: close\r\n",'content'=>$request,
            'timeout'=>8,'ignore_errors'=>true,'follow_location'=>0,'max_redirects'=>0]]);
        $f=@fopen($this->profile->policyEndpoint(),'rb',false,$ctx);
        if(!$f)throw new RuntimeException('Verified central policy endpoint unavailable.');
        try{$meta=stream_get_meta_data($f);$body=stream_get_contents($f,BranchGlobalPolicy::MAX_WIRE+1);}finally{fclose($f);}
        $status=$meta['wrapper_data'][0]??'';
        if(!is_string($status)||!preg_match('~^HTTP/\d(?:\.\d)? 200(?: |$)~',$status)||!is_string($body)||$body===''||strlen($body)>BranchGlobalPolicy::MAX_WIRE)
            throw new RuntimeException('Verified central policy response unavailable.');
        $this->fence->assertLeaseCurrent();
        return BranchGlobalPolicy::apply($this->db,$this->identity,$request,$body)+['verified_at'=>utc()];
    }
    /** Typed extension of the already authorized fixed TLS policy endpoint. */
    public function exchangeBookingIntents():array{
        $ca=$this->verifiedCa();$this->fence->assertRequestWindow(9);
        $request=BranchIntentExchange::request($this->db,$this->identity,$this->fence,$this->journal);
        $ssl=['verify_peer'=>true,'verify_peer_name'=>true,'allow_self_signed'=>false,'peer_fingerprint'=>['sha256'=>$this->profile->certificatePin()],'cafile'=>$ca];
        $ctx=stream_context_create(['ssl'=>$ssl,'http'=>['method'=>'POST','header'=>"Content-Type: application/json\r\nAccept: application/json\r\nConnection: close\r\n",'content'=>$request,
            'timeout'=>8,'ignore_errors'=>true,'follow_location'=>0,'max_redirects'=>0]]);
        $f=@fopen($this->profile->policyEndpoint(),'rb',false,$ctx);
        if(!$f)throw new RuntimeException('Verified intent endpoint unavailable.');
        try{$meta=stream_get_meta_data($f);$body=stream_get_contents($f,BranchIntentCodec::MAX_REPLY+1);}finally{fclose($f);}
        $status=$meta['wrapper_data'][0]??'';
        if(!is_string($status)||!preg_match('~^HTTP/\d(?:\.\d)? 200(?: |$)~',$status)||!is_string($body)||$body===''||strlen($body)>BranchIntentCodec::MAX_REPLY)
            throw new RuntimeException('Verified intent exchange unavailable.');
        $this->fence->assertLeaseCurrent();
        return BranchIntentExchange::applyReply($this->db,$this->identity,$this->fence,$this->journal,$request,$body);
    }
    /** Safe durable applied policy metadata only; not a live connection claim. */
    public function policyStatus():array{
        if(!$this->db->hasBoundBranchSource($this->fence,$this->journal)||
            !$this->fence->isBranchSender($this->identity->authority(),$this->identity->node(),$this->identity->partition(),$this->profile->epoch()))
            return ['status'=>'UNVERIFIED','root_version'=>null,'branch_version'=>null,'applied_at'=>null];
        return BranchGlobalPolicySnapshot::status($this->db,$this->identity);
    }
    /** Worker/manual combined contract. Existing flush API stays unchanged.
     * A rejected/unreachable policy endpoint never claims config current and
     * does not attempt business delivery; committed pending queue remains.
     */
    private function recordRuntimeAttempt(string $phase,string $outcome,?int $retryDelay=null):bool{
        try{
            $org=requireId($this->identity->organization());
            return $this->db->tx($org,function()use($org,$phase,$outcome,$retryDelay){
                audit($this->db,'DOMAIN_ACTION',$org,requireId($this->identity->partition()),'sync-runtime:'.$this->identity->node(),
                    ['phase'=>$phase,'outcome'=>$outcome,'recipient_node'=>$this->profile->recipient(),'next_attempt_at'=>$outcome==='RETRY'&&$retryDelay!==null?utc(time()+max(0,$retryDelay)):null],
                    ['result_code'=>'BRANCH_SYNC_RUNTIME_'.$outcome]);
                return true;
            });
        }catch(Throwable){return false;}
    }
    public function synchronize(int $limit=100,?int $retryDelay=null):array{
        if($limit<1||$limit>100)throw new InvalidArgumentException('Invalid branch delivery batch limit.');
        $logged=$this->recordRuntimeAttempt('POLICY','STARTED');
        try{$policy=$this->pullGlobalPolicy();$logged=$this->recordRuntimeAttempt('POLICY','SUCCESS')&&$logged;}
        catch(Throwable){$logged=$this->recordRuntimeAttempt('POLICY','RETRY',$retryDelay)&&$logged;return ['policy'=>['status'=>'RETRY','root_version'=>null,'branch_version'=>null,'verified_at'=>null],
            'delivered'=>0,'retry'=>1,'pending'=>$this->outbox->pendingCount(),'attempt_journal_available'=>$logged];}
        try{$delivery=$this->flush($limit,$retryDelay);}
        catch(Throwable){$logged=$this->recordRuntimeAttempt('DELIVERY','RETRY',$retryDelay)&&$logged;$delivery=['delivered'=>0,'retry'=>1,'pending'=>$this->outbox->pendingCount()];}
        try{$intent=$this->exchangeBookingIntents();$logged=$this->recordRuntimeAttempt('INTENT','SUCCESS')&&$logged;}
        catch(Throwable){$logged=$this->recordRuntimeAttempt('INTENT','RETRY',null)&&$logged;$intent=['status'=>'RETRY','received'=>0];}
        return ['policy'=>$policy,'intent'=>$intent,'attempt_journal_available'=>$logged&&($delivery['attempt_journal_available']??false)]+$delivery;
    }
    /** Bounded FIFO; network failure or missing receipt leaves exact pending
     * wire in durable outbox. Returns counts only, no keys or raw packets. */
    public function flush(int $limit=100,?int $retryDelay=null):array{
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
        return $network->flush($limit,$retryDelay);
    }
}

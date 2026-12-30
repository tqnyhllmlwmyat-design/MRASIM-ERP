<?php
declare(strict_types=1);
require_once __DIR__.'/BranchBatchOutbox.php';

/**
 * Delivery over a fixed configured HTTPS peer with CA, hostname and SHA-256
 * certificate verification. Signed applied receipts are validated by outbox.
 * This service is internal; public endpoint and active topology bootstrap
 * must separately authenticate both node keys and persist the authority state.
 */
final class BranchBatchNetwork
{
    private readonly ?Closure $beforeDelivery;
    private readonly ?Closure $beforeRequest;
    public function __construct(private readonly BranchBatchOutbox $outbox,private readonly string $url,
        private readonly string $pin,private readonly ?string $caFile,private readonly string $recipientKey,?callable $beforeDelivery=null,?callable $beforeRequest=null){
        $this->beforeDelivery=$beforeDelivery===null?null:Closure::fromCallable($beforeDelivery);
        $this->beforeRequest=$beforeRequest===null?null:Closure::fromCallable($beforeRequest);
        $p=parse_url($url);
        if(!$p||($p['scheme']??null)!=='https'||!is_string($p['host']??null)||$p['host']===''||
           isset($p['user'])||isset($p['pass'])||isset($p['fragment'])||isset($p['query'])||
           !str_ends_with($p['path']??'','/branch-sync.php')||preg_match('/[\x00-\x20\\\\%]/',$url)||
           str_contains($p['path']??'','..')||strlen($url)>1024)
            throw new InvalidArgumentException('Branch replication requires a fixed HTTPS peer endpoint');
        if(!preg_match('/\A[a-f0-9]{64}\z/D',$pin)||strlen($recipientKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)
            throw new InvalidArgumentException('Branch peer fingerprint or signing key invalid');
        if($caFile!==null&&(!is_file($caFile)||is_link($caFile)||!is_readable($caFile)||filesize($caFile)>1048576))
            throw new InvalidArgumentException('Invalid configured peer CA');
    }
    private function deliver(string $wire):string{
        $ssl=['verify_peer'=>true,'verify_peer_name'=>true,'allow_self_signed'=>false,'peer_fingerprint'=>['sha256'=>$this->pin]];
        if($this->caFile!==null)$ssl['cafile']=$this->caFile;
        $ctx=stream_context_create(['ssl'=>$ssl,'http'=>[
            'method'=>'POST','header'=>"Content-Type: application/json\r\nAccept: application/json\r\nConnection: close\r\n",
            'content'=>$wire,'timeout'=>8,'ignore_errors'=>true,'follow_location'=>0,'max_redirects'=>0,
        ]]);
        if($this->beforeRequest!==null)($this->beforeRequest)();
        $f=@fopen($this->url,'rb',false,$ctx);
        if(!$f)throw new RuntimeException('Trusted branch peer unavailable');
        try{$meta=stream_get_meta_data($f);$body=stream_get_contents($f,32769);}finally{fclose($f);}
        $status=$meta['wrapper_data'][0]??'';
        if(!is_string($status)||!preg_match('~^HTTP/\d(?:\.\d)? 200(?: |$)~',$status)||!is_string($body)||strlen($body)>32768||$body==='')
            throw new RuntimeException('Verified branch peer receipt unavailable');
        return $body;
    }
    public function flush(int $limit=100,?int $retryDelay=null):array{
        if($limit<1||$limit>100)throw new InvalidArgumentException('Invalid branch delivery batch limit');
        $sent=0;$retry=0;$journalAvailable=true;
        for($i=0;$i<$limit;$i++){
            $front=$this->outbox->pending(1);if(!$front)break;$wire=$front[0];
            $phase='ATTACHMENTS';
            $journalAvailable=$this->outbox->recordDeliveryAttempt($wire,$phase,'STARTED')&&$journalAvailable;
            try{
                // The outbox has already reverified the exact encrypted
                // stored packet and signer. Parse only to detect attachment
                // references; never bypass receiver signature validation.
                $envelope=json_decode($wire,true,12,JSON_THROW_ON_ERROR);
                $body=json_decode(base64_decode($envelope['body'],true),true,32,JSON_THROW_ON_ERROR);
                $hasAttachments=(bool)array_filter($body['changes'],fn($c)=>($c['table']??null)==='attachments');
                if($hasAttachments&&$this->beforeDelivery===null)throw new RuntimeException('Attachment delivery not configured');
                if($this->beforeDelivery!==null)($this->beforeDelivery)($wire);
                $phase='DELIVERY';$receipt=$this->deliver($wire);
                $phase='ACKNOWLEDGEMENT';$this->outbox->acknowledge($receipt,$this->recipientKey);$sent++;
                $journalAvailable=$this->outbox->recordDeliveryAttempt($wire,$phase,'ACKNOWLEDGED')&&$journalAvailable;
            }
            catch(Throwable $e){$journalAvailable=$this->outbox->recordDeliveryAttempt($wire,$phase,'RETRY',$retryDelay)&&$journalAvailable;$retry++;break;} // preserve sequence and retry later
        }
        return ['delivered'=>$sent,'retry'=>$retry,'pending'=>$this->outbox->pendingCount(),'attempt_journal_available'=>$journalAvailable];
    }
}

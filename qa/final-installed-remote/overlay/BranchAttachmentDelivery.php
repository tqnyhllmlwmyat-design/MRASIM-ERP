<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAttachmentSpool.php';

/** Server-side protocol adapter; instantiate with the exact enrolled peer only.
 * Its return value is a transport receipt, not a DB replica acknowledgement. */
final class BranchAttachmentDeliveryReceiver
{
    public function __construct(private readonly BranchAttachmentReceiver $files,private readonly BranchAuthorityManifest $authority,
        private readonly string $recipient,private readonly string $secret,private readonly string $sender,private readonly string $senderKey){}
    public function handle(string $action,string $wire):string{
        if($action==='begin')return $this->files->begin($wire);
        $v=BranchAttachmentWire::verify($wire,$this->senderKey);
        $id=BranchAttachmentWire::id($v['transfer_id']??null,64);
        if($action==='chunk'){$this->files->receiveChunk($id,$wire);return $id;}
        if($action!=='publish')throw new InvalidArgumentException('Unknown attachment delivery action');
        BranchAttachmentWire::fields($v,['v','purpose','transfer_id','org','sender','recipient','partition','epoch']);
        if($v['v']!==1||$v['purpose']!=='MRASIM_ATTACHMENT_PUBLISH'||$v['org']!==$this->authority->organization()||
            $v['sender']!==$this->sender||$v['recipient']!==$this->recipient||!is_int($v['epoch'])||
            $this->authority->partitionForNode($this->recipient)!==$v['org']||
            !$this->authority->permits($this->sender,$v['partition'],$v['epoch']))
            throw new InvalidArgumentException('Unauthorized attachment publication');
        $result=$this->files->publish($id);
        // Re-check that the persisted manifest binds to this signed request.
        $this->files->verifiedKey($id,['org'=>$v['org'],'sender'=>$v['sender'],'recipient'=>$v['recipient'],
            'partition'=>$v['partition'],'epoch'=>$v['epoch'],'attachment_id'=>$result['attachment_id'],
            'version'=>$result['version'],'size'=>$result['size'],'sha256'=>$result['sha256'],'mime'=>$result['mime']]);
        return BranchAttachmentWire::sign(['v'=>1,'purpose'=>'MRASIM_ATTACHMENT_PUBLISHED','org'=>$v['org'],
            'sender'=>$this->recipient,'recipient'=>$this->sender,'partition'=>$v['partition'],'epoch'=>$v['epoch']]+$result,$this->secret);
    }
}

/** Client protocol. Only delivery of a committed exact pending batch is
 * exposed as the network-facing operation. */
final class BranchAttachmentDelivery
{
    public function __construct(private readonly BranchAuthorityManifest $authority,private readonly string $sender,
        private readonly string $recipient,private readonly string $secret,private readonly string $recipientKey){}
    private function metadata(array $p):array{
        $v=BranchAttachmentWire::verify($p['manifest'],sodium_crypto_sign_publickey_from_secretkey($this->secret));
        $m=BranchAttachmentWire::meta($v['metadata'],$this->authority,$this->sender,$this->recipient);
        if($v['purpose']!=='MRASIM_ATTACHMENT_MANIFEST'||$v['transfer_id']!==$p['transfer_id']||
            hash('sha256',packJson($m))!==$p['transfer_id'])throw new InvalidArgumentException('Attachment delivery manifest mismatch');
        return $m;
    }
    public function publicationRequest(array $p):string{
        $m=$this->metadata($p);
        return BranchAttachmentWire::sign(['v'=>1,'purpose'=>'MRASIM_ATTACHMENT_PUBLISH','transfer_id'=>$p['transfer_id'],
            'org'=>$m['org'],'sender'=>$m['sender'],'recipient'=>$m['recipient'],'partition'=>$m['partition'],'epoch'=>$m['epoch']],$this->secret);
    }
    public function verifyReceipt(array $p,string $wire):void{
        $m=$this->metadata($p);
        $r=BranchAttachmentWire::verify($wire,$this->recipientKey);
        $expected=['v'=>1,'purpose'=>'MRASIM_ATTACHMENT_PUBLISHED','org'=>$m['org'],'sender'=>$m['recipient'],
            'recipient'=>$m['sender'],'partition'=>$m['partition'],'epoch'=>$m['epoch'],'transfer_id'=>$p['transfer_id'],
            'attachment_id'=>$m['attachment_id'],'version'=>$m['version'],'size'=>$m['size'],'sha256'=>$m['sha256'],'mime'=>$m['mime']];
        if($r!==$expected)throw new InvalidArgumentException('Attachment publication receipt mismatch');
    }
    public function deliverPending(BranchAttachmentSpool $spool,BranchBatchOutbox $outbox,string $wire,BranchAttachmentHttps $transport):void{
        foreach($spool->forPendingBatch($outbox,$wire) as $p){
            if($transport->post('begin',$p['manifest'])!==$p['transfer_id'])throw new RuntimeException('Attachment begin rejected');
            foreach($p['chunks'] as $chunk)if($transport->post('chunk',$chunk)!==$p['transfer_id'])
                throw new RuntimeException('Attachment chunk rejected');
            $this->verifyReceipt($p,$transport->post('publish',$this->publicationRequest($p)));
        }
    }
}

/** Trusted enrollment must supply exact HTTPS endpoint prefix, CA and SPKI
 * pin. No redirects, proxy, caller-provided routes or TLS bypass. */
final class BranchAttachmentHttps
{
    private readonly ?Closure $beforeRequest;
    private readonly string $ca;
    public function __construct(private readonly string $base,string $ca,private readonly string $pin,?callable $beforeRequest=null){
        $this->beforeRequest=$beforeRequest===null?null:Closure::fromCallable($beforeRequest);
        $v=parse_url($base);
        if(!is_array($v)||($v['scheme']??null)!=='https'||!isset($v['host'],$v['path'])||isset($v['user'],$v['pass'])||
            array_intersect(['user','pass','query','fragment'],array_keys($v))||!preg_match('~\A/[A-Za-z0-9/_-]*[A-Za-z0-9_-]\z~D',$v['path'])||
            !preg_match('~\Asha256//[A-Za-z0-9+/]{43}=\z~D',$pin))
            throw new InvalidArgumentException('Invalid enrolled attachment HTTPS peer');
        // PHP on Windows returns native separators from realpath(), but the
        // verified sender uses a canonical directory plus '/peer-ca.pem'.
        // Accept only the same resolved absolute file, never a dot/redirected
        // alias. Reuse the private storage reader's regular, single-link,
        // stable inode/size checks and retain the actual canonical path.
        $real=realpath($ca);
        $normalize=static fn(string $p):string=>PHP_OS_FAMILY==='Windows'?strtolower(str_replace('\\','/',$p)):$p;
        if($real===false||$normalize($real)!==$normalize($ca)||!is_file($ca)||is_link($ca))
            throw new InvalidArgumentException('Invalid enrolled attachment HTTPS peer CA');
        BranchAttachmentFiles::read(dirname($real),basename($real),1048576);
        $this->ca=$real;
    }
    public function post(string $action,string $wire):string{
        if(!in_array($action,['begin','chunk','publish'],true)||strlen($wire)>BranchAttachmentWire::MAX_PACKET||!function_exists('curl_init'))
            throw new InvalidArgumentException('Invalid attachment HTTPS request');
        if($this->beforeRequest!==null)($this->beforeRequest)();
        $h=curl_init($this->base.'/'.$action);if($h===false)throw new RuntimeException('Attachment HTTPS unavailable');
        $body='';
        try{
            if(!curl_setopt_array($h,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$wire,CURLOPT_HTTPHEADER=>['Content-Type: application/json'],
                CURLOPT_FOLLOWLOCATION=>false,CURLOPT_MAXREDIRS=>0,CURLOPT_PROXY=>'',CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,
                CURLOPT_CONNECTTIMEOUT=>10,CURLOPT_TIMEOUT=>30,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,
                CURLOPT_CAINFO=>$this->ca,CURLOPT_PINNEDPUBLICKEY=>$this->pin,CURLOPT_WRITEFUNCTION=>static function($h,string $chunk)use(&$body):int{
                    if(strlen($body)+strlen($chunk)>BranchAttachmentWire::MAX_PACKET)return 0;$body.=$chunk;return strlen($chunk);
                }]))throw new RuntimeException('Attachment TLS configuration unavailable');
            if(curl_exec($h)!==true||(int)curl_getinfo($h,CURLINFO_RESPONSE_CODE)!==200||$body==='')
                throw new RuntimeException('Attachment HTTPS delivery failed');
            return $body;
        }finally{curl_close($h);}
    }
}

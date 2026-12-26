<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAttachmentReplica.php';
require_once __DIR__.'/BranchBatchOutbox.php';

/** Private immutable sender-side packet spool. Files may survive a database
 * rollback, but only a verified committed pending outbox packet permits
 * retrieval. Never reconstruct packets from a later attachment revision. */
final class BranchAttachmentSpool
{
    private const MAX_BUNDLE=36000000;
    private readonly string $stage;
    private readonly string $partition;
    private readonly string $senderKey;
    public function __construct(private readonly Database $db,private readonly BranchAuthorityManifest $authority,
        private readonly string $sender,private readonly string $recipient,private readonly int $epoch,
        private readonly string $secret,private readonly string $recipientKey){
        $p=$authority->partitionForNode($sender);
        if($p===null||$p===$authority->organization()||!$authority->permits($sender,$p,$epoch)||
            $authority->partitionForNode($recipient)!==$authority->organization()||
            strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||strlen($recipientKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)
            throw new InvalidArgumentException('Attachment spool authority unavailable');
        $this->partition=$p;$this->senderKey=sodium_crypto_sign_publickey_from_secretkey($secret);
        $this->stage=BranchAttachmentFiles::subdir($db->config['storage'],'attachment-send-v1',true);
    }
    private function name(string $id):string{return BranchAttachmentWire::id($id,64).'.json';}
    private function mac(string $id,string $payload):string{
        $key=localKey($this->db->config,'attachment-send-spool:v1');
        try{return hash_hmac('sha256',packJson([$this->authority->organization(),$this->sender,$this->recipient,$this->partition,$this->epoch,$id,bin2hex($this->recipientKey),hash('sha256',$payload)]),$key);}
        finally{sodium_memzero($key);}
    }
    private function rowContext(array $row):array{
        return ['attachment_id'=>$row['id'],'version'=>$row['row_version'],'size'=>$row['size_bytes'],'sha256'=>$row['sha256_digest'],'mime'=>$row['verified_mime']];
    }
    private function validate(array $p,string $id,array $expected):void{
        BranchAttachmentWire::fields($p,['transfer_id','manifest','chunks']);
        if($p['transfer_id']!==$id||!is_string($p['manifest'])||!is_array($p['chunks'])||!array_is_list($p['chunks']))
            throw new InvalidArgumentException('Invalid stored attachment packets');
        $v=BranchAttachmentWire::verify($p['manifest'],$this->senderKey);
        BranchAttachmentWire::fields($v,['v','purpose','transfer_id','metadata','key_box']);
        if($v['v']!==1||$v['purpose']!=='MRASIM_ATTACHMENT_MANIFEST'||$v['transfer_id']!==$id||!is_array($v['metadata']))
            throw new InvalidArgumentException('Invalid stored attachment manifest');
        $m=BranchAttachmentWire::meta($v['metadata'],$this->authority,$this->sender,$this->recipient);
        if(hash('sha256',packJson($m))!==$id||$m['partition']!==$this->partition||$m['epoch']!==$this->epoch||
            count($m['chunk_hashes'])!==count($p['chunks']))throw new InvalidArgumentException('Stored attachment manifest scope mismatch');
        BranchAttachmentWire::base64($v['key_box'],BranchAttachmentWire::MAX_PACKET);
        foreach($expected as $k=>$value)if(($m[$k]??null)!==$value)throw new InvalidArgumentException('Stored attachment row mismatch');
        foreach($p['chunks'] as $i=>$wire){
            if(!is_string($wire))throw new InvalidArgumentException('Invalid stored attachment chunk');
            $c=BranchAttachmentWire::verify($wire,$this->senderKey);
            BranchAttachmentWire::fields($c,['v','purpose','transfer_id','sender','recipient','index','payload_box']);
            if($c['v']!==1||$c['purpose']!=='MRASIM_ATTACHMENT_CHUNK'||$c['transfer_id']!==$id||$c['sender']!==$this->sender||
                $c['recipient']!==$this->recipient||$c['index']!==$i)throw new InvalidArgumentException('Stored attachment chunk scope mismatch');
            BranchAttachmentWire::base64($c['payload_box'],BranchAttachmentWire::MAX_PACKET);
        }
    }
    private function load(string $id,array $expect):array{
        $raw=BranchAttachmentFiles::read($this->stage,$this->name($id),self::MAX_BUNDLE);
        $stored=unpackJson($raw);BranchAttachmentWire::fields($stored,['bundle','mac']);
        if(packJson($stored)!==$raw||!is_array($stored['bundle'])||!is_string($stored['mac'])||
            !hash_equals($this->mac($id,packJson($stored['bundle'])),$stored['mac']))
            throw new InvalidArgumentException('Attachment spool authentication failed');
        $this->validate($stored['bundle'],$id,$expect);return $stored['bundle'];
    }
    /** Journal calls this while the exact version is current inside its
     * business transaction. Returns only the immutable transfer identifier. */
    public function prepare(array $row):string{
        if(!$this->db->inManagedTransaction()||$this->db->get('attachments',$row['id']??'')!==$row)
            throw new InvalidArgumentException('Attachment spool requires exact transactional row');
        $public=BranchAttachmentReplica::publicRow($row);
        if($public['org_id']!==$this->authority->organization()||$public['unit_id']!==$this->partition)
            throw new InvalidArgumentException('Foreign attachment spool row');
        $p=BranchAttachmentTransfer::prepare($this->db,$this->authority,$this->sender,$this->recipient,
            $this->epoch,$this->secret,$this->recipientKey,$public['id']);
        $id=$p['transfer_id'];$expected=$this->rowContext($public)+['storage_key_sha256'=>hash('sha256',$row['storage_key'])];
        $this->validate($p,$id,$expected);
        $payload=packJson($p);$raw=packJson(['bundle'=>$p,'mac'=>$this->mac($id,$payload)]);
        if(strlen($raw)>self::MAX_BUNDLE)throw new InvalidArgumentException('Attachment spool size exceeded');
        BranchAttachmentFiles::put($this->stage,$this->name($id),$raw);
        $this->load($id,$expected); // existing exact packets win, never overwrite
        return $id;
    }
    /** Private transfer worker only, after commit: no generic transfer-id
     * lookup and no ability to transmit orphan bundles after rollback. */
    public function forPendingBatch(BranchBatchOutbox $outbox,string $wire):array{
        if($this->db->inManagedTransaction()||!$outbox->matchesStore($this->db)||!$outbox->isPendingWire($wire))
            throw new InvalidArgumentException('Attachment delivery requires committed pending batch');
        $batch=BranchChangeBatch::verify($wire,$this->senderKey,$this->authority,$this->recipient,$this->sender);
        if($batch['partition']!==$this->partition||$batch['epoch']!==$this->epoch)
            throw new InvalidArgumentException('Attachment delivery batch scope mismatch');
        $result=[];
        foreach($batch['changes'] as $c)if($c['table']==='attachments'){
            if(!is_array($c['row']??null)||$c['row']['id']!==$c['id']||$c['row']['row_version']!==$c['after_version']||
                $c['row']['org_id']!==$batch['org']||$c['row']['unit_id']!==$batch['partition'])
                throw new InvalidArgumentException('Attachment delivery row scope mismatch');
            $id=BranchAttachmentWire::id($c['attachment_transfer_id']??null,64);
            $result[]=$this->load($id,$this->rowContext($c['row']));
        }
        return $result;
    }
}

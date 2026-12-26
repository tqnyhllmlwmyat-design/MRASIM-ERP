<?php
declare(strict_types=1);
require_once __DIR__.'/BranchChangeBatch.php';

/**
 * Atomic receiver journal for a previously authenticated and topology-bound
 * packet. The supplied apply callback must be a trusted internal replica
 * applier (not user controlled) using this same Database transaction.
 * This is not yet exposed by the product network endpoint.
 */
final class BranchBatchInbox
{
    private readonly string $org;
    private readonly string $actor;
    private const RESULT='BRANCH_BATCH_APPLIED_V1';
    public function __construct(
        private readonly Database $db,
        private readonly BranchAuthorityManifest $authority,
        private readonly string $receiver,
        private readonly string $receiverSecret
    ){
        if($authority->partitionForNode($receiver)===null||strlen($receiverSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)
            throw new InvalidArgumentException('Unregistered receipt signer');
        $this->org=requireId($authority->organization());
        $this->actor='sync-inbox:'.$receiver;
    }
    private function key(array $v,int $seq):string{
        return hash('sha256',packJson(['MRASIM:branch:inbox:v1',$v['org'],$v['sender'],$this->receiver,$v['partition'],$v['epoch'],$seq]),true);
    }
    /** Verify the exact stored applied receipt whenever used for replay or
     * predecessor, and for bounded center runtime history checks. */
    public static function verifyStoredReceiptRow(array $row,BranchAuthorityManifest $authority,string $receiver,string $receiverPublic):array{
        $d=unpackJson($row['event_details']);$keys=array_keys($d);sort($keys);
        $expected=['sender','recipient','partition','epoch','seq','batch_id','wire_sha256','receipt'];sort($expected);
        if($keys!==$expected||!is_string($d['sender'])||!preg_match('/\A[a-f0-9]{32}\z/D',$d['sender'])||
            !is_string($d['partition'])||!preg_match('/\A[a-f0-9]{32}\z/D',$d['partition'])||
            $d['partition']===$authority->organization()||$d['recipient']!==$receiver||
            $authority->partitionForNode($receiver)!==$authority->organization()||!is_int($d['epoch'])||
            !$authority->permits($d['sender'],$d['partition'],$d['epoch'])||!is_int($d['seq'])||$d['seq']<1||$d['seq']>2147483647||
            !is_string($d['batch_id'])||!preg_match('/\A[a-f0-9]{32}\z/D',$d['batch_id'])||
            !is_string($d['wire_sha256'])||!preg_match('/\A[a-f0-9]{64}\z/D',$d['wire_sha256'])||
            !is_string($d['receipt'])||strlen($d['receipt'])>32768||strlen($receiverPublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)
            throw new Fault(409,'Inbox receipt state is not valid.');
        $dedupe=hash('sha256',packJson(['MRASIM:branch:inbox:v1',$authority->organization(),$d['sender'],$receiver,$d['partition'],$d['epoch'],$d['seq']]),true);
        if($row['org_id']!==requireId($authority->organization())||$row['unit_id']!==requireId($d['partition'])||
            $row['entity_id']!==requireId($d['batch_id'])||$row['created_actor']!=='sync-inbox:'.$receiver||
            $row['event_kind']!=='MIGRATION_EVENT'||$row['result_code']!==self::RESULT||$row['dedupe_key']!==$dedupe||$row['reason_code']!==null)
            throw new Fault(409,'Inbox receipt marker mismatch.');
        $f=json_decode($d['receipt'],true,16,JSON_THROW_ON_ERROR);$k=is_array($f)?array_keys($f):[];sort($k);
        if($k!==['body','sig']||packJson($f)!==$d['receipt']||!is_string($f['body'])||!is_string($f['sig']))
            throw new Fault(409,'Inbox receipt encoding rejected.');
        $body=base64_decode($f['body'],true);$sig=base64_decode($f['sig'],true);
        if(!is_string($body)||!is_string($sig)||base64_encode($body)!==$f['body']||base64_encode($sig)!==$f['sig']||
            strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$receiverPublic))
            throw new Fault(409,'Inbox receipt signature rejected.');
        $want=['v'=>1,'purpose'=>'MRASIM_BRANCH_CHANGE_RECEIPT','org'=>$authority->organization(),'sender'=>$receiver,
            'recipient'=>$d['sender'],'partition'=>$d['partition'],'epoch'=>$d['epoch'],'seq'=>$d['seq'],'batch_id'=>$d['batch_id'],
            'wire_sha256'=>$d['wire_sha256'],'status'=>'APPLIED'];
        if(packJson($want)!==$body)throw new Fault(409,'Inbox receipt signed scope mismatch.');
        $details=['sender'=>$d['sender'],'recipient'=>$receiver,'partition'=>$d['partition'],'epoch'=>$d['epoch'],'seq'=>$d['seq'],
            'batch_id'=>$d['batch_id'],'wire_sha256'=>$d['wire_sha256'],'receipt'=>$d['receipt']];
        $digest=['id'=>$row['id'],'org_id'=>$row['org_id'],'unit_id'=>$row['unit_id'],'event_kind'=>'MIGRATION_EVENT','event_details'=>$details,
            'trace_id'=>$row['trace_id'],'occurred_at'=>$row['occurred_at'],'result_code'=>self::RESULT,'entity_id'=>$row['entity_id'],'dedupe_key'=>$dedupe];
        foreach($digest as $key=>$value)if(is_string($value)&&binaryField($key))$digest[$key]=hex($value);ksort($digest);
        if(!is_string($row['event_digest'])||!hash_equals($row['event_digest'],hash('sha256',packJson([$row['created_actor'],$digest]),true)))
            throw new Fault(409,'Inbox receipt audit digest rejected.');
        return $details;
    }
    private function event(array $v,int $seq):?array{
        $row=$this->db->one("SELECT * FROM audit_events WHERE dedupe_key=?",[bytes($this->key($v,$seq))]);
        if($row===null)return null;
        $d=self::verifyStoredReceiptRow($row,$this->authority,$this->receiver,sodium_crypto_sign_publickey_from_secretkey($this->receiverSecret));
        if($d['sender']!==$v['sender']||$d['partition']!==$v['partition']||$d['epoch']!==$v['epoch']||$d['seq']!==$seq)
            throw new Fault(409,'Inbox receipt sequence mismatch.');
        return $d;
    }
    private function signReceipt(array $v,string $hash):string{
        $body=packJson([
            'v'=>1,'purpose'=>'MRASIM_BRANCH_CHANGE_RECEIPT','org'=>$v['org'],'sender'=>$this->receiver,
            'recipient'=>$v['sender'],'partition'=>$v['partition'],'epoch'=>$v['epoch'],'seq'=>$v['seq'],
            'batch_id'=>$v['batch_id'],'wire_sha256'=>$hash,'status'=>'APPLIED',
        ]);
        return packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$this->receiverSecret))]);
    }
    public function accept(string $wire,string $pinnedSenderKey,string $expectedSender,callable $apply):string{
        return $this->acceptInternal($wire,$pinnedSenderKey,$expectedSender,$apply,null,null);
    }
    /** Product receiver must use this path; low-level accept is engineering-only. */
    public function acceptAuthorized(string $wire,string $pinnedSenderKey,string $expectedSender,callable $apply,BranchCenterLeaseGate $gate,BranchPeerProfile $profile):string{
        if(!$gate->matches($this->db,$this->authority,$this->receiver)||$expectedSender!==$profile->sender()||!hash_equals($pinnedSenderKey,$profile->peerKey()))
            throw new Fault(403,'Branch lease runtime mismatch.');
        return $this->acceptInternal($wire,$pinnedSenderKey,$expectedSender,$apply,$gate,$profile);
    }
    private function acceptInternal(string $wire,string $pinnedSenderKey,string $expectedSender,callable $apply,?BranchCenterLeaseGate $gate,?BranchPeerProfile $profile):string{
        $v=BranchChangeBatch::verify($wire,$pinnedSenderKey,$this->authority,$this->receiver,$expectedSender);
        $hash=hash('sha256',$wire);
        return $this->db->tx($this->org,function()use($v,$hash,$apply,$gate,$profile){
            $gate?->assertPeer($profile,true);
            $old=$this->event($v,$v['seq']);
            if($old!==null){
                if($old['batch_id']!==$v['batch_id']||!hash_equals($old['wire_sha256'],$hash))
                    throw new Fault(409,'Conflicting branch change replay.');
                $gate?->assertPeer($profile,true);
                return $old['receipt'];
            }
            if($v['seq']>1){
                $previous=$this->event($v,$v['seq']-1);
                if($previous===null||!hash_equals($previous['wire_sha256'],$v['previous_sha256']))
                    throw new Fault(409,'Missing or mismatched predecessor; retry in order.');
            }
            $batch=requireId($v['batch_id']);
            if($this->db->one("SELECT id FROM audit_events WHERE org_id=? AND created_actor=? AND result_code=? AND entity_id=?",
                [bytes($this->org),$this->actor,self::RESULT,bytes($batch)]))
                throw new Fault(409,'Branch batch identifier already used.');
            // No acknowledgement is persisted or exposed when this callback
            // fails: the enclosing Database transaction rolls back every row.
            $apply($v);
            $receipt=$this->signReceipt($v,$hash);
            audit($this->db,'MIGRATION_EVENT',$this->org,requireId($v['partition']),$this->actor,[
                'sender'=>$v['sender'],'recipient'=>$this->receiver,'partition'=>$v['partition'],'epoch'=>$v['epoch'],
                'seq'=>$v['seq'],'batch_id'=>$v['batch_id'],'wire_sha256'=>$hash,'receipt'=>$receipt,
            ],['entity_id'=>$batch,'result_code'=>self::RESULT,'dedupe_key'=>$this->key($v,$v['seq'])]);
            $gate?->assertPeer($profile,true);
            return $receipt;
        });
    }
}

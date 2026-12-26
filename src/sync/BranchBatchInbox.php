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
    private function event(array $v,int $seq):?array{
        $row=$this->db->one(
            "SELECT event_details FROM audit_events WHERE org_id=? AND created_actor=? AND event_kind='MIGRATION_EVENT' AND result_code=? AND dedupe_key=?",
            [bytes($this->org),$this->actor,self::RESULT,bytes($this->key($v,$seq))]
        );
        if($row===null)return null;
        $value=unpackJson($row['event_details']);
        if(!isset($value['wire_sha256'],$value['receipt'],$value['batch_id'])||!is_string($value['wire_sha256'])||!is_string($value['receipt']))
            throw new Fault(409,'Inbox receipt state is not valid.');
        return $value;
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
        $v=BranchChangeBatch::verify($wire,$pinnedSenderKey,$this->authority,$this->receiver,$expectedSender);
        $hash=hash('sha256',$wire);
        return $this->db->tx($this->org,function()use($v,$hash,$apply){
            $old=$this->event($v,$v['seq']);
            if($old!==null){
                if($old['batch_id']!==$v['batch_id']||!hash_equals($old['wire_sha256'],$hash))
                    throw new Fault(409,'Conflicting branch change replay.');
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
            return $receipt;
        });
    }
}

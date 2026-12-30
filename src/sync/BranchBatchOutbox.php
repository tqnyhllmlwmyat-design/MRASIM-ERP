<?php
declare(strict_types=1);
require_once __DIR__.'/BranchChangeBatch.php';

/** Transactional outgoing queue and authenticated acknowledgement. Internal
 * use only, later bound to transactional business journal and trusted peers.
 * A transport receipt is not produced until the receiver commits its batch. */
final class BranchBatchOutbox
{
    private const QUEUED='BRANCH_BATCH_OUT_PENDING_V1';
    private const ACKED='BRANCH_BATCH_OUT_DELIVERED_V1';
    private readonly string $org;
    private readonly string $partition;
    private readonly string $actor;
    private readonly string $prefix;
    public function __construct(
        private readonly Database $db,private readonly BranchAuthorityManifest $authority,
        private readonly string $node,private readonly string $recipient,private readonly string $secret,
        private readonly int $epoch
    ){
        $p=$authority->partitionForNode($node);
        if($p===null||$p===$authority->organization()||!$authority->permits($node,$p,$epoch)||
           $recipient===$node||$authority->partitionForNode($recipient)===null||strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)
            throw new InvalidArgumentException('Unregistered branch transport identity');
        $this->org=requireId($authority->organization());$this->partition=$p;
        $this->actor='sync-outbox:'.$node.':'.$recipient;
        $this->prefix=sprintf('%010d:',$epoch);
        // A branch without its own application key must never write a raw packet.
        $key=localKey($this->db->config,'branch-outbox-wire:v1');sodium_memzero($key);
    }
    private function key(string $kind,string $id):string{
        return hash('sha256',packJson(['MRASIM:branch:outbox:v1',$this->authority->organization(),$this->node,$this->recipient,$this->partition,$this->epoch,$kind,$id]),true);
    }
    /** Bind storage encryption to the exact node/peer, sequence and batch metadata. */
    private function storageContext(array $d):string{
        return packJson(['MRASIM_BRANCH_OUTBOX_WIRE_V1',$this->authority->organization(),
            $this->node,$this->recipient,$this->partition,$this->epoch,$d['seq'],$d['batch_id'],
            $d['wire_sha256'],$d['change_sha256']]);
    }
    private function sealWire(string $wire,array $d):string{
        $key=localKey($this->db->config,'branch-outbox-wire:v1');
        try{
            $nonce=random_bytes(SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES);
            $cipher=sodium_crypto_aead_xchacha20poly1305_ietf_encrypt($wire,$this->storageContext($d),$nonce,$key);
            return base64_encode($nonce.$cipher);
        }finally{sodium_memzero($key);}
    }
    /** Recover and verify the exact previously signed packet. The database row
     * identity is checked as well as the encrypted payload, so wholesale row
     * substitutions cannot turn one queue entry into a duplicate of another. */
    private function openQueued(array $row,?string $expectedBatch=null):array{
        $key=null;
        try{
            $d=unpackJson($row['event_details']);
            self::fields($d,['seq','batch_id','wire_sha256','change_sha256','sealed_wire']);
            if(!is_int($d['seq'])||$d['seq']<1||$d['seq']>2147483647||
                !is_string($d['batch_id'])||!preg_match('/\A[a-f0-9]{32}\z/D',$d['batch_id'])||
                ($expectedBatch!==null&&$d['batch_id']!==$expectedBatch)||
                !is_string($d['wire_sha256'])||!preg_match('/\A[a-f0-9]{64}\z/D',$d['wire_sha256'])||
                !is_string($d['change_sha256'])||!preg_match('/\A[a-f0-9]{64}\z/D',$d['change_sha256'])||
                ($row['entity_id']??null)!==requireId($d['batch_id'])||
                ($row['reason_code']??null)!==$this->prefix.sprintf('%010d',$d['seq'])||
                !is_string($row['dedupe_key']??null)||!hash_equals($this->key('queue',$d['batch_id']),$row['dedupe_key']))
                throw new InvalidArgumentException('Invalid queue metadata');
            $encoded=$d['sealed_wire'];
            $nonceSize=SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES;
            $overhead=$nonceSize+SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_ABYTES;
            if(!is_string($encoded)||strlen($encoded)>4*(int)ceil((BranchChangeBatch::MAX_WIRE+$overhead)/3))
                throw new InvalidArgumentException('Invalid sealed queue size');
            $raw=self::base64($encoded);
            if(strlen($raw)<=$overhead||strlen($raw)>BranchChangeBatch::MAX_WIRE+$overhead)
                throw new InvalidArgumentException('Invalid sealed queue encoding');
            $key=localKey($this->db->config,'branch-outbox-wire:v1');
            $wire=sodium_crypto_aead_xchacha20poly1305_ietf_decrypt(substr($raw,$nonceSize),
                $this->storageContext($d),substr($raw,0,$nonceSize),$key);
            if(!is_string($wire)||!hash_equals($d['wire_sha256'],hash('sha256',$wire)))
                throw new InvalidArgumentException('Queue authentication rejected');
            $v=BranchChangeBatch::verify($wire,sodium_crypto_sign_publickey_from_secretkey($this->secret),
                $this->authority,$this->recipient,$this->node);
            if($v['partition']!==$this->partition||$v['epoch']!==$this->epoch||$v['seq']!==$d['seq']||
                $v['batch_id']!==$d['batch_id']||!hash_equals($d['change_sha256'],hash('sha256',packJson($v['changes']))))
                throw new InvalidArgumentException('Queued packet context mismatch');
            unset($d['sealed_wire']);
            return $d+['wire'=>$wire]; // transient internal value, never persisted
        }catch(Throwable $e){
            // No private packet, ciphertext or key is included in failure messages.
            throw new Fault(409,'Queued change could not be authenticated.');
        }finally{if(is_string($key))sodium_memzero($key);}
    }
    private function prior(string $result,string $kind,string $id):?array{
        $r=$this->db->one("SELECT entity_id,reason_code,dedupe_key,event_details FROM audit_events WHERE org_id=? AND created_actor=? AND event_kind='MIGRATION_EVENT' AND result_code=? AND dedupe_key=?",
            [bytes($this->org),$this->actor,$result,bytes($this->key($kind,$id))]);
        return $r?($result===self::QUEUED?$this->openQueued($r,$id):unpackJson($r['event_details'])):null;
    }
    private function record(string $result,string $kind,string $id,int $seq,array $details):void{
        audit($this->db,'MIGRATION_EVENT',$this->org,requireId($this->partition),$this->actor,$details,[
            'entity_id'=>requireId($id),'result_code'=>$result,'reason_code'=>$this->prefix.sprintf('%010d',$seq),
            'dedupe_key'=>$this->key($kind,$id),
        ]);
    }
    public function enqueue(string $batchId,array $changes):string{
        if(!preg_match('/\A[a-f0-9]{32}\z/D',$batchId))throw new InvalidArgumentException('Invalid batch identity');
        $digest=hash('sha256',packJson($changes));
        return $this->db->tx($this->org,function()use($batchId,$changes,$digest){
            $old=$this->prior(self::QUEUED,'queue',$batchId);
            if($old!==null){
                if(($old['change_sha256']??null)!==$digest||!is_string($old['wire']??null))throw new Fault(409,'Conflicting outbox batch identity.');
                return $old['wire'];
            }
            $last=$this->db->one("SELECT entity_id,reason_code,dedupe_key,event_details FROM audit_events WHERE org_id=? AND created_actor=? AND result_code=? AND reason_code LIKE ? ORDER BY reason_code DESC LIMIT 1",
                [bytes($this->org),$this->actor,self::QUEUED,$this->prefix.'%']);
            $prior=$last?$this->openQueued($last):null;
            if($prior!==null&&(!is_int($prior['seq']??null)||$prior['seq']<1||!is_string($prior['wire_sha256']??null)))
                throw new Fault(409,'Invalid previous outbox state.');
            $seq=$prior===null?1:$prior['seq']+1;
            $data=['v'=>1,'purpose'=>'MRASIM_BRANCH_CHANGE_BATCH','org'=>$this->authority->organization(),'sender'=>$this->node,
                'recipient'=>$this->recipient,'partition'=>$this->partition,'epoch'=>$this->epoch,'seq'=>$seq,'batch_id'=>$batchId,
                'previous_sha256'=>$prior['wire_sha256']??null,'changes'=>$changes];
            $wire=BranchChangeBatch::sign($data,$this->secret);
            $details=['seq'=>$seq,'batch_id'=>$batchId,'wire_sha256'=>hash('sha256',$wire),'change_sha256'=>$digest];
            $details['sealed_wire']=$this->sealWire($wire,$details);
            $this->record(self::QUEUED,'queue',$batchId,$seq,$details);
            return $wire;
        });
    }
    public function pending(int $limit=100):array{
        if($limit<1||$limit>1000)throw new InvalidArgumentException('Invalid pending page size');
        $rows=$this->db->all("SELECT q.entity_id,q.reason_code,q.dedupe_key,q.event_details FROM audit_events q WHERE q.org_id=? AND q.created_actor=? AND q.result_code=? AND q.reason_code LIKE ?
            AND NOT EXISTS(SELECT 1 FROM audit_events d WHERE d.org_id=q.org_id AND d.created_actor=q.created_actor AND d.entity_id=q.entity_id AND d.reason_code=q.reason_code AND d.result_code=?)
            ORDER BY q.reason_code ASC LIMIT ".$limit,
            [bytes($this->org),$this->actor,self::QUEUED,$this->prefix.'%',self::ACKED]);
        return array_map(fn($row)=>$this->openQueued($row)['wire'],$rows);
    }
    /** Scoped count is metadata only: every transmitted wire is still
     * decrypted and signature-verified individually before delivery. */
    public function pendingCount():int{
        $r=$this->db->one("SELECT COUNT(*) AS n FROM audit_events q WHERE q.org_id=? AND q.created_actor=? AND q.result_code=? AND q.reason_code LIKE ?
            AND NOT EXISTS(SELECT 1 FROM audit_events d WHERE d.org_id=q.org_id AND d.created_actor=q.created_actor AND d.entity_id=q.entity_id AND d.reason_code=q.reason_code AND d.result_code=?)",
            [bytes($this->org),$this->actor,self::QUEUED,$this->prefix.'%',self::ACKED]);
        return (int)$r['n'];
    }
    /** Journal only fixed operational metadata, never packet, proof, endpoint or exception text. */
    public function recordDeliveryAttempt(string $wire,string $phase,string $outcome,?int $retryDelay=null): bool {
        try{
            if(!in_array($phase,['ATTACHMENTS','DELIVERY','ACKNOWLEDGEMENT'],true)||!in_array($outcome,['STARTED','RETRY','ACKNOWLEDGED'],true))return false;
            $v=BranchChangeBatch::verify($wire,sodium_crypto_sign_publickey_from_secretkey($this->secret),$this->authority,$this->recipient,$this->node);
            if($v['partition']!==$this->partition||$v['epoch']!==$this->epoch)return false;
            return $this->db->tx($this->org,function()use($v,$phase,$outcome,$retryDelay){
                $id=requireId($v['batch_id']);$seq=$this->prefix.sprintf('%010d',$v['seq']);
                $count=$this->db->one("SELECT COUNT(*) AS n FROM audit_events WHERE org_id=? AND created_actor=? AND entity_id=? AND reason_code=? AND result_code='BRANCH_SYNC_ATTEMPT_STARTED'",
                    [bytes($this->org),$this->actor,bytes($id),$seq]);
                $attempt=(int)($count['n']??0)+($outcome==='STARTED'?1:0);
                audit($this->db,'DOMAIN_ACTION',$this->org,requireId($this->partition),$this->actor,
                    ['batch_id'=>$v['batch_id'],'source_node'=>$this->node,'recipient_node'=>$this->recipient,
                    'attempt'=>$attempt,'phase'=>$phase,'outcome'=>$outcome,'next_attempt_at'=>$outcome==='RETRY'&&$retryDelay!==null?utc(time()+max(0,$retryDelay)):null],
                    ['entity_id'=>$id,'reason_code'=>$seq,'result_code'=>'BRANCH_SYNC_ATTEMPT_'.$outcome]);
                return true;
            });
        }catch(Throwable){return false;}
    }
    public function matchesStore(Database $db):bool{return $this->db===$db;}
    /** Verify an exact committed pending packet without materializing the queue. */
    public function isPendingWire(string $wire):bool{
        if($this->db->inManagedTransaction()||$this->db->pdo->inTransaction())return false;
        $v=BranchChangeBatch::verify($wire,sodium_crypto_sign_publickey_from_secretkey($this->secret),$this->authority,$this->recipient,$this->node);
        if($v['partition']!==$this->partition||$v['epoch']!==$this->epoch)return false;
        $row=$this->db->one("SELECT q.entity_id,q.reason_code,q.dedupe_key,q.event_details FROM audit_events q WHERE q.org_id=? AND q.created_actor=? AND q.result_code=? AND q.reason_code=? AND q.dedupe_key=?
            AND NOT EXISTS(SELECT 1 FROM audit_events d WHERE d.org_id=q.org_id AND d.created_actor=q.created_actor AND d.entity_id=q.entity_id AND d.reason_code=q.reason_code AND d.result_code=?)",
            [bytes($this->org),$this->actor,self::QUEUED,$this->prefix.sprintf('%010d',$v['seq']),bytes($this->key('queue',$v['batch_id'])),self::ACKED]);
        if(!$row)return false;
        return hash_equals($this->openQueued($row,$v['batch_id'])['wire'],$wire);
    }
    private static function decode(string $s):array{
        try{$v=json_decode($s,true,12,JSON_THROW_ON_ERROR);}
        catch(JsonException $e){throw new InvalidArgumentException('Bad receipt encoding',0,$e);}
        if(!is_array($v)||packJson($v)!==$s)throw new InvalidArgumentException('Bad receipt structure');
        return $v;
    }
    private static function fields(array $v,array $names):void{$k=array_keys($v);sort($k);sort($names);if($k!==$names)throw new InvalidArgumentException('Unexpected receipt fields');}
    private static function base64(mixed $s):string{
        if(!is_string($s)||($v=base64_decode($s,true))===false||base64_encode($v)!==$s)throw new InvalidArgumentException('Bad receipt encoding');
        return $v;
    }
    public function acknowledge(string $wire,string $pinnedRecipient):void{
        if(strlen($wire)>32768||strlen($pinnedRecipient)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)throw new InvalidArgumentException('Bad receipt or key');
        $f=self::decode($wire);self::fields($f,['body','sig']);
        $body=self::base64($f['body']);$sig=self::base64($f['sig']);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$pinnedRecipient))throw new InvalidArgumentException('Receipt signature rejected');
        $r=self::decode($body);self::fields($r,['v','purpose','org','sender','recipient','partition','epoch','seq','batch_id','wire_sha256','status']);
        if($r['v']!==1||$r['purpose']!=='MRASIM_BRANCH_CHANGE_RECEIPT'||$r['org']!==$this->authority->organization()||
           $r['sender']!==$this->recipient||$r['recipient']!==$this->node||$r['partition']!==$this->partition||$r['epoch']!==$this->epoch||
           !is_int($r['seq'])||$r['seq']<1||$r['seq']>2147483647||$r['status']!=='APPLIED'||
           !is_string($r['batch_id'])||!preg_match('/\A[a-f0-9]{32}\z/D',$r['batch_id'])||
           !is_string($r['wire_sha256'])||!preg_match('/\A[a-f0-9]{64}\z/D',$r['wire_sha256']))
            throw new InvalidArgumentException('Wrong receipt authority or format');
        $this->db->tx($this->org,function()use($r,$wire){
            $queued=$this->prior(self::QUEUED,'queue',$r['batch_id']);
            if($queued===null||($queued['seq']??null)!==$r['seq']||($queued['wire_sha256']??null)!==$r['wire_sha256'])
                throw new Fault(409,'Receipt does not bind to queued batch.');
            $old=$this->prior(self::ACKED,'ack',$r['batch_id']);
            if($old!==null){if(($old['receipt']??null)!==$wire)throw new Fault(409,'Conflicting receipt replay.');return;}
            $this->record(self::ACKED,'ack',$r['batch_id'],$r['seq'],['seq'=>$r['seq'],'wire_sha256'=>$r['wire_sha256'],'receipt'=>$wire]);
        });
    }
}

<?php
declare(strict_types=1);
/**
 * Durable branch request transport, intentionally not a booking execution engine.
 * Each node has a separate MySQL store and signing identity, with explicitly
 * provisioned peers. A receipt proves persistence, never approval or payment.
 */
final class BranchTransport
{
    private const MAX_WIRE=32768;
    public function __construct(private PDO $db,private string $org,private string $node,
        private string $branch,private string $secret,private array $peers)
    {
        foreach([$org,$node,$branch] as $id) self::id($id);
        if(strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)throw new InvalidArgumentException('Invalid signing key');
        foreach($peers as $id=>$p){
            self::id($id);self::id($p['branch']??'');
            if($id===$node||$p['branch']===$branch||strlen($p['key']??'')!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)throw new InvalidArgumentException('Invalid peer');
        }
        $db->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
        $db->setAttribute(PDO::ATTR_EMULATE_PREPARES,false);
        if($db->getAttribute(PDO::ATTR_DRIVER_NAME)!=='mysql')throw new InvalidArgumentException('MySQL transport store required');
    }
    private static function id(mixed $id):string{
        if(!is_string($id)||!preg_match('/\A[a-f0-9]{32}\z/D',$id))throw new InvalidArgumentException('Invalid identifier');return $id;
    }
    private static function json(array $a):string{return json_encode($a,JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);}
    private static function fields(array $a,array $names):void{
        $k=array_keys($a);sort($k);sort($names);if($k!==$names)throw new InvalidArgumentException('Unexpected fields');
    }
    private static function datetime(mixed $v):string{
        if(!is_string($v))throw new InvalidArgumentException('Invalid timestamp');
        $d=DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z',$v,new DateTimeZone('UTC'));
        if(!$d||$d->format('Y-m-d\TH:i:s\Z')!==$v)throw new InvalidArgumentException('Invalid timestamp');
        return $v;
    }
    private function peer(string $id):array{return $this->peers[self::id($id)]??throw new InvalidArgumentException('Untrusted peer');}
    private static function request(array $p):array{
        self::fields($p,['resource_id','start_utc','end_utc','origin_booking_id']);
        $start=self::datetime($p['start_utc']);$end=self::datetime($p['end_utc']);
        if($start>=$end)throw new InvalidArgumentException('Invalid interval');
        return ['resource_id'=>self::id($p['resource_id']),'start_utc'=>$start,'end_utc'=>$end,'origin_booking_id'=>self::id($p['origin_booking_id'])];
    }
    private function signed(array $payload):string{
        $body=self::json($payload);
        return self::json(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$this->secret))]);
    }
    private function verified(string $wire,string $kind):array{
        if(strlen($wire)>self::MAX_WIRE)throw new InvalidArgumentException('Oversize message');
        $frame=json_decode($wire,true,12,JSON_THROW_ON_ERROR);if(!is_array($frame))throw new InvalidArgumentException('Invalid envelope');
        self::fields($frame,['body','sig']);
        if(!is_string($frame['body'])||!is_string($frame['sig']))throw new InvalidArgumentException('Invalid envelope types');
        $body=base64_decode($frame['body'],true);$sig=base64_decode($frame['sig'],true);
        if($body===false||$sig===false||strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||base64_encode($body)!==$frame['body']||base64_encode($sig)!==$frame['sig'])throw new InvalidArgumentException('Invalid envelope encoding');
        $a=json_decode($body,true,12,JSON_THROW_ON_ERROR);
        if(!is_array($a))throw new InvalidArgumentException('Invalid body');
        $peer=$this->peer(self::id($a['sender']??null));
        if(!sodium_crypto_sign_verify_detached($sig,$body,$peer['key']))throw new InvalidArgumentException('Invalid signature');
        if(($a['v']??null)!==1||($a['kind']??null)!==$kind||($a['org']??null)!==$this->org||($a['recipient']??null)!==$this->node||($a['source_branch']??null)!==$peer['branch']||($a['target_branch']??null)!==$this->branch)throw new InvalidArgumentException('Wrong organization, node or branch');
        self::id($a['message_id']??null);self::id($a['request_id']??null);
        return $a;
    }
    private function execute(string $q,array $p=[]):PDOStatement{$s=$this->db->prepare($q);$s->execute($p);return $s;}
    private function tx(callable $f):mixed{
        $this->db->beginTransaction();
        try{$r=$f();$this->db->commit();return $r;}catch(Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
    public function enqueue(string $peerId,string $requestId,array $payload):string{
        $peer=$this->peer($peerId);self::id($requestId);$payload=self::request($payload);
        $hash=hash('sha256',self::json($payload),true);
        return $this->tx(function()use($peerId,$requestId,$payload,$peer,$hash){
            $id=bin2hex(random_bytes(16));
            $wire=$this->signed(['v'=>1,'kind'=>'BOOKING_REQUEST','org'=>$this->org,'sender'=>$this->node,'recipient'=>$peerId,
                'source_branch'=>$this->branch,'target_branch'=>$peer['branch'],'message_id'=>$id,'request_id'=>$requestId,
                'created_utc'=>gmdate('Y-m-d\TH:i:s\Z'),'payload'=>$payload]);
            $this->execute('INSERT INTO sync_outbox(message_id,peer_id,request_id,command_hash,wire,wire_hash) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE message_id=message_id',[$id,$peerId,$requestId,$hash,$wire,hash('sha256',$wire,true)]);
            $r=$this->execute('SELECT * FROM sync_outbox WHERE peer_id=? AND request_id=? FOR UPDATE',[$peerId,$requestId])->fetch(PDO::FETCH_ASSOC);
            if(!$r||!hash_equals($r['command_hash'],$hash))throw new RuntimeException('Request id reused with different payload');
            return $r['wire'];
        });
    }
    public function pending(int $limit=100):array{
        if($limit<1||$limit>1000)throw new InvalidArgumentException('Invalid page size');
        return $this->execute("SELECT wire FROM sync_outbox WHERE state='PENDING' ORDER BY created_at,message_id LIMIT ".$limit)->fetchAll(PDO::FETCH_COLUMN);
    }
    public function receive(string $wire):string{
        $a=$this->verified($wire,'BOOKING_REQUEST');
        self::fields($a,['v','kind','org','sender','recipient','source_branch','target_branch','message_id','request_id','created_utc','payload']);
        self::datetime($a['created_utc']);self::request($a['payload']);
        $digest=hash('sha256',$wire,true);
        return $this->tx(function()use($wire,$a,$digest){
            $receipt=$this->signed(['v'=>1,'kind'=>'RECEIPT','org'=>$this->org,'sender'=>$this->node,'recipient'=>$a['sender'],
                'source_branch'=>$this->branch,'target_branch'=>$a['source_branch'],'message_id'=>$a['message_id'],'request_id'=>$a['request_id'],
                'wire_sha256'=>bin2hex($digest),'status'=>'PERSISTED_PENDING_REVIEW']);
            $this->execute('INSERT INTO sync_inbox(message_id,sender_id,request_id,wire_hash,wire,receipt) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE message_id=message_id',
                [$a['message_id'],$a['sender'],$a['request_id'],$digest,$wire,$receipt]);
            $r=$this->execute('SELECT * FROM sync_inbox WHERE message_id=? FOR UPDATE',[$a['message_id']])->fetch(PDO::FETCH_ASSOC);
            if(!$r||$r['sender_id']!==$a['sender']||$r['request_id']!==$a['request_id']||!hash_equals($r['wire_hash'],$digest))throw new RuntimeException('Conflicting message replay');
            return $r['receipt'];
        });
    }
    public function acknowledge(string $wire):void{
        $a=$this->verified($wire,'RECEIPT');
        self::fields($a,['v','kind','org','sender','recipient','source_branch','target_branch','message_id','request_id','wire_sha256','status']);
        if($a['status']!=='PERSISTED_PENDING_REVIEW'||!is_string($a['wire_sha256'])||!preg_match('/\A[a-f0-9]{64}\z/D',$a['wire_sha256']))throw new InvalidArgumentException('Invalid receipt');
        $this->tx(function()use($a,$wire){
            $r=$this->execute('SELECT * FROM sync_outbox WHERE message_id=? FOR UPDATE',[$a['message_id']])->fetch(PDO::FETCH_ASSOC);
            if(!$r||$r['peer_id']!==$a['sender']||$r['request_id']!==$a['request_id']||!hash_equals(bin2hex($r['wire_hash']),$a['wire_sha256']))throw new RuntimeException('Receipt does not bind to pending message');
            if($r['state']==='DELIVERED'){if(!hash_equals($r['receipt'],$wire))throw new RuntimeException('Receipt mismatch');return;}
            $this->execute("UPDATE sync_outbox SET state='DELIVERED',receipt=?,delivered_at=UTC_TIMESTAMP(6) WHERE message_id=?",[$wire,$a['message_id']]);
        });
    }
}

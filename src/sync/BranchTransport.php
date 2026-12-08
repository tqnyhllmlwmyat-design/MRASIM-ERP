<?php
declare(strict_types=1);
/**
 * Durable branch request transport, intentionally not a booking execution engine.
 * Each node has a separate MySQL store and signing identity, with explicitly
 * provisioned peers. A receipt proves persistence, never approval or payment.
 */
require_once __DIR__.'/../app/Core.php';

final class BranchTransport
{
    private const MAX_WIRE=32768;
    public function __construct(private Database $db,private string $org,private string $node,
        private string $branch,private string $secret,private array $peers)
    {
        foreach([$org,$node,$branch] as $id) self::id($id);
        if(strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)throw new InvalidArgumentException('Invalid signing key');
        foreach($peers as $id=>$p){
            self::id($id);self::id($p['branch']??'');
            if($id===$node||$p['branch']===$branch||strlen($p['key']??'')!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)throw new InvalidArgumentException('Invalid peer');
        }
        $db->pdo->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
        $db->pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES,false);
        if($db->pdo->getAttribute(PDO::ATTR_DRIVER_NAME)!=='mysql')throw new InvalidArgumentException('MySQL transport store required');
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

    private function tx(callable $f):mixed{
        return $this->db->tx(hex2bin($this->org),function()use($f){
            $org=$this->db->get('org_units',hex2bin($this->org));
            $branch=$this->db->get('org_units',hex2bin($this->branch));
            if(!$org||$org['unit_kind']!=='ORG'||!$branch||$branch['unit_kind']!=='BRANCH'||hex($branch['org_id'])!==$this->org||$branch['state']!=='ACTIVE')throw new RuntimeException('Unrecognized local branch');
            return $f();
        });
    }
    private function actor():string{return 'sync:'.$this->node;}
    private function key(string $kind,string ...$parts):string{
        return hash('sha256',implode('|',['MRASIM:transport:v2',$this->org,$this->node,$kind,...$parts]),true);
    }
    private function event(string $kind,string $key):?array{
        $r=$this->db->one("SELECT event_details FROM audit_events WHERE org_id=? AND created_actor=? AND event_kind=? AND dedupe_key=?",
            [bytes(hex2bin($this->org)),$this->actor(),$kind,bytes($key)]);
        return $r?unpackJson($r['event_details']):null;
    }
    private function record(string $kind,string $key,string $messageId,string $code,array $details):void{
        audit($this->db,$kind,hex2bin($this->org),hex2bin($this->branch),$this->actor(),$details,
            ['entity_id'=>hex2bin($messageId),'dedupe_key'=>$key,'result_code'=>$code]);
    }
    public function enqueue(string $peerId,string $requestId,array $payload):string{
        $peer=$this->peer($peerId);self::id($requestId);$payload=self::request($payload);
        $hash=hash('sha256',self::json($payload));
        return $this->tx(function()use($peerId,$requestId,$payload,$peer,$hash){
            $key=$this->key('out',$peerId,$requestId);
            $old=$this->event('COMMAND_INTAKE',$key);
            if($old){if(!hash_equals($old['command_hash'],$hash))throw new RuntimeException('Request id reused with different payload');return $old['wire'];}
            $id=bin2hex(random_bytes(16));
            $wire=$this->signed(['v'=>1,'kind'=>'BOOKING_REQUEST','org'=>$this->org,'sender'=>$this->node,'recipient'=>$peerId,
                'source_branch'=>$this->branch,'target_branch'=>$peer['branch'],'message_id'=>$id,'request_id'=>$requestId,
                'created_utc'=>gmdate('Y-m-d\TH:i:s\Z'),'payload'=>$payload]);
            $this->record('COMMAND_INTAKE',$key,$id,'SYNC_OUT_PENDING',['peer'=>$peerId,'request_id'=>$requestId,
                'message_id'=>$id,'command_hash'=>$hash,'wire_hash'=>hash('sha256',$wire),'wire'=>$wire]);
            return $wire;
        });
    }
    public function pending(int $limit=100):array{
        if($limit<1||$limit>1000)throw new InvalidArgumentException('Invalid page size');
        $rows=$this->db->all("SELECT p.event_details FROM audit_events p WHERE p.org_id=? AND p.created_actor=? AND p.event_kind='COMMAND_INTAKE' AND p.result_code='SYNC_OUT_PENDING'
            AND NOT EXISTS(SELECT 1 FROM audit_events a WHERE a.org_id=p.org_id AND a.created_actor=p.created_actor AND a.entity_id=p.entity_id AND a.event_kind='COMMAND_RESULT' AND a.result_code='SYNC_OUT_DELIVERED')
            ORDER BY p.created_at,p.id LIMIT ".$limit,[bytes(hex2bin($this->org)),$this->actor()]);
        return array_map(fn($r)=>unpackJson($r['event_details'])['wire'],$rows);
    }
    public function receive(string $wire):string{
        $a=$this->verified($wire,'BOOKING_REQUEST');
        self::fields($a,['v','kind','org','sender','recipient','source_branch','target_branch','message_id','request_id','created_utc','payload']);
        self::datetime($a['created_utc']);self::request($a['payload']);
        $digest=hash('sha256',$wire);
        return $this->tx(function()use($wire,$a,$digest){
            $key=$this->key('in',$a['sender'],$a['request_id']);
            $old=$this->event('COMMAND_INTAKE',$key);
            if($old){if($old['message_id']!==$a['message_id']||!hash_equals($old['wire_hash'],$digest))throw new RuntimeException('Conflicting message replay');return $old['receipt'];}
            $collision=$this->db->one("SELECT id FROM audit_events WHERE org_id=? AND created_actor=? AND entity_id=? AND result_code='SYNC_IN_PENDING_REVIEW'",
                [bytes(hex2bin($this->org)),$this->actor(),bytes(hex2bin($a['message_id']))]);
            if($collision)throw new RuntimeException('Message id already used');
            $receipt=$this->signed(['v'=>1,'kind'=>'RECEIPT','org'=>$this->org,'sender'=>$this->node,'recipient'=>$a['sender'],
                'source_branch'=>$this->branch,'target_branch'=>$a['source_branch'],'message_id'=>$a['message_id'],'request_id'=>$a['request_id'],
                'wire_sha256'=>$digest,'status'=>'PERSISTED_PENDING_REVIEW']);
            $this->record('COMMAND_INTAKE',$key,$a['message_id'],'SYNC_IN_PENDING_REVIEW',
                ['sender'=>$a['sender'],'request_id'=>$a['request_id'],'message_id'=>$a['message_id'],'wire_hash'=>$digest,'wire'=>$wire,'receipt'=>$receipt]);
            return $receipt;
        });
    }
    public function acknowledge(string $wire):void{
        $a=$this->verified($wire,'RECEIPT');
        self::fields($a,['v','kind','org','sender','recipient','source_branch','target_branch','message_id','request_id','wire_sha256','status']);
        if($a['status']!=='PERSISTED_PENDING_REVIEW'||!is_string($a['wire_sha256'])||!preg_match('/\A[a-f0-9]{64}\z/D',$a['wire_sha256']))throw new InvalidArgumentException('Invalid receipt');
        $this->tx(function()use($a,$wire){
            $out=$this->event('COMMAND_INTAKE',$this->key('out',$a['sender'],$a['request_id']));
            if(!$out||$out['message_id']!==$a['message_id']||$out['peer']!==$a['sender']||!hash_equals($out['wire_hash'],$a['wire_sha256']))throw new RuntimeException('Receipt does not bind to pending message');
            $key=$this->key('ack',$a['message_id']);
            $old=$this->event('COMMAND_RESULT',$key);
            if($old){if(!hash_equals($old['receipt'],$wire))throw new RuntimeException('Receipt mismatch');return;}
            $this->record('COMMAND_RESULT',$key,$a['message_id'],'SYNC_OUT_DELIVERED',['receipt'=>$wire,'wire_sha256'=>$a['wire_sha256']]);
        });
    }
}

<?php
declare(strict_types=1);
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/BranchPeerProfile.php';
require_once __DIR__.'/BranchBatchInbox.php';
require_once __DIR__.'/BranchReplicaDispatcher.php';
require_once __DIR__.'/BranchAttachmentDelivery.php';
require_once __DIR__.'/BranchCenterLeaseGate.php';
require_once __DIR__.'/BranchGlobalPolicy.php';
require_once __DIR__.'/BranchIntentExchange.php';

/** Private runtime HTTP adapter. Only the trusted local bootstrap can inject
 * the already-bound central fence and root-verified local receiver profiles.
 * Neither request data nor caller-supplied headers can activate replication.
 * TLS is a trusted server-transport fact, not X-Forwarded-Proto from clients. */
final class BranchRuntimeReceiver
{
    private readonly BranchBatchInbox $inbox;
    private array $peers=[];
    private array $routes=[];
    public function __construct(private readonly Database $db,private readonly BranchAuthorityManifest $authority,
        private readonly string $center,private readonly string $secret,private readonly BranchWriteFence $boundFence,array $verifiedProfiles,private readonly BranchCenterLeaseGate $leaseGate,private readonly ?BranchRuntimeIdentity $policyIdentity=null){
        if(!$this->active()||!$leaseGate->matches($db,$authority,$center)||strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||
            count($verifiedProfiles)<1||count($verifiedProfiles)>128)
            throw new InvalidArgumentException('Central receiver runtime not bound');
        $pub=sodium_crypto_sign_publickey_from_secretkey($secret);
        if($policyIdentity!==null&&($policyIdentity->partition()!==$policyIdentity->organization()||$policyIdentity->node()!==$center||
            !hash_equals($policyIdentity->nodePublic(),$pub)||!hash_equals(hash('sha256',$policyIdentity->manifestWire()),$authority->wireSha256())||
            count($policyIdentity->peers())!==count($verifiedProfiles)))throw new InvalidArgumentException('Center policy runtime identity mismatch.');
        foreach($verifiedProfiles as $p){
            if(!$p instanceof BranchPeerProfile||!$p->isReceiverFor($authority,$center,$pub)||isset($this->peers[$p->sender()]))
                throw new InvalidArgumentException('Receiver peer profile not verified for bound authority');
            if($policyIdentity!==null&&($policyIdentity->peers()[$p->sender()]['profile']??null)!==$p)
                throw new InvalidArgumentException('Policy peer must be actual verified center profile.');
            $this->peers[$p->sender()]=$p;
            foreach($this->paths($p) as $path=>$action){
                if(isset($this->routes[$path])&&$this->routes[$path]!==$action)
                    throw new InvalidArgumentException('Conflicting peer route');
                $this->routes[$path]=$action;
            }
        }
        $this->inbox=new BranchBatchInbox($db,$authority,$center,$secret);
        if($policyIdentity!==null)try{BranchIntentStore::ensure($db);}catch(Throwable){}
    }
    private function active():bool{
        return $this->db->hasBoundBranchFence($this->boundFence)&&$this->boundFence->isCentralReceiver($this->authority,$this->center);
    }
    private function paths(BranchPeerProfile $p):array{
        $batch=parse_url($p->endpoint(),PHP_URL_PATH);$attachment=parse_url($p->attachmentEndpoint(),PHP_URL_PATH);
        if(!is_string($batch)||!is_string($attachment)||$batch===''||$attachment==='')
            throw new InvalidArgumentException('Invalid trusted peer route');
        $routes=[$batch=>'batch',$attachment.'/begin'=>'begin',$attachment.'/chunk'=>'chunk',$attachment.'/publish'=>'publish'];
        if($this->policyIdentity!==null){$policy=parse_url($p->policyEndpoint(),PHP_URL_PATH);if(!is_string($policy)||$policy==='')throw new InvalidArgumentException('Invalid policy route.');$routes[$policy]='policy';}
        return $routes;
    }
    private static function reply(int $status,string $body,string $type='application/json'):array{
        return ['status'=>$status,'content_type'=>$type,'body'=>$body];
    }
    private static function fail(int $status):array{
        // Deliberately no exception contents, raw body, keys, database path or
        // replication metadata in errors. Server adapter adds Cache-Control:no-store.
        return self::reply($status,packJson(['error'=>match($status){
            400=>'invalid_request',403=>'not_authorized',404=>'not_found',405=>'method_not_allowed',
            409=>'not_applied',413=>'body_too_large',415=>'unsupported_media_type',default=>'receiver_unavailable'
        }]));
    }
    private function requestGate(string $method,string $type,string $path,bool $trustedTls):?array{
        if(!$this->active())return self::fail(503);
        if(!isset($this->routes[$path]))return self::fail(404);
        if(!$trustedTls)return self::fail(403);
        if($method!=='POST')return self::fail(405);
        if(strtolower(trim($type))!=='application/json')return self::fail(415);
        return null;
    }
    /** Use when consuming php://input from an actual trusted web-server
     * request. Content-Length is optional and checked against bounded input.
     * No decoding or network side effects occur before the gate. */
    public function handleStream(string $method,string $type,string $path,mixed $stream,bool $trustedTls,?string $length=null):array{
        if(($e=$this->requestGate($method,$type,$path,$trustedTls))!==null)return $e;
        if(!is_resource($stream))return self::fail(400);
        if($length!==null&&(!preg_match('/\A[0-9]{1,10}\z/D',$length)))return self::fail(400);
        $max=$this->routes[$path]==='policy'?BranchGlobalPolicy::MAX_WIRE:BranchChangeBatch::MAX_WIRE;
        if($length!==null&&(int)$length>$max)return self::fail(413);
        $wire=stream_get_contents($stream,$max+1);
        if(!is_string($wire)||($length!==null&&strlen($wire)!==(int)$length))return self::fail(400);
        return $this->handle($method,$type,$path,$wire,$trustedTls);
    }
    /** Bounded raw wire from trusted server adapter. Never accept sender key,
     * database config, authority revision, arbitrary path or callback from body. */
    public function handle(string $method,string $type,string $path,string $wire,bool $trustedTls):array{
        if(($e=$this->requestGate($method,$type,$path,$trustedTls))!==null)return $e;
        $action=$this->routes[$path];$max=match($action){'policy'=>BranchGlobalPolicy::MAX_WIRE,'batch'=>BranchChangeBatch::MAX_WIRE,default=>BranchAttachmentWire::MAX_PACKET};
        if(strlen($wire)>$max)return self::fail(413);
        if($action==='policy'){
            try{
                if($this->policyIdentity===null)return self::fail(503);
                if(BranchIntentCodec::hint($wire)!==null)
                    return self::reply(200,BranchIntentExchange::respond($this->db,$this->policyIdentity,$this->authority,$this->boundFence,$this->leaseGate,$wire));
                return self::reply(200,BranchGlobalPolicy::respond($this->db,$this->policyIdentity,$this->authority,$this->boundFence,$this->leaseGate,$wire));
            }catch(Throwable){return self::fail(403);}
        }
        try{
            // Decode untrusted hint solely to select an already verified peer.
            $frame=json_decode($wire,true,32,JSON_THROW_ON_ERROR);
            if(!is_array($frame)||!is_string($frame['body']??null)||packJson($frame)!==$wire)return self::fail(400);
            $raw=base64_decode($frame['body'],true);
            if(!is_string($raw)||base64_encode($raw)!==$frame['body'])return self::fail(400);
            $v=json_decode($raw,true,32,JSON_THROW_ON_ERROR);
            if(!is_array($v)||packJson($v)!==$raw)return self::fail(400);
            $sender=$action==='begin'?($v['metadata']['sender']??null):($v['sender']??null);
            if(!is_string($sender)||!preg_match('/\A[a-f0-9]{32}\z/D',$sender))return self::fail(400);
        }catch(Throwable $e){return self::fail(400);}
        $p=$this->peers[$sender]??null;
        if(!$p||($this->paths($p)[$path]??null)!==$action)return self::fail(403);
        try{
            // Authenticate exact signature before constructing file receiver or
            // opening a transaction; subsequent validators repeat it.
            $v=BranchAttachmentWire::verify($wire,$p->peerKey());
            $scope=$action==='begin'?($v['metadata']??[]):$v;
            if(($scope['sender']??null)!==$p->sender()||($scope['recipient']??null)!==$p->recipient())
                return self::fail(403);
            if($action!=='chunk'&&(($scope['org']??null)!==$this->authority->organization()||
                ($scope['partition']??null)!==$p->partition()||($scope['epoch']??null)!==$p->epoch()))
                return self::fail(403);
        }catch(Throwable $e){return self::fail(403);}
        try{$this->leaseGate->assertPeer($p);}catch(Throwable $e){return self::fail(403);}
        try{
            $files=new BranchAttachmentReceiver($this->db->config['storage'],$this->authority,$this->center,$this->secret,$sender,$p->peerKey());
            if($action==='batch'){
                $dispatcher=new BranchReplicaDispatcher($this->db,$this->authority,$this->center,$this->secret,$this->db->config,$files);
                $receipt=$this->inbox->acceptAuthorized($wire,$p->peerKey(),$sender,$dispatcher->apply(...),$this->leaseGate,$p);
                // The inbox has committed and generated an authentic receipt. A
                // previous rejection of this exact packet is now truly resolved.
                try {
                    $digest=hash('sha256',$wire);
                    $id=substr(hash('sha256','build47:rejected-batch:'.$digest,true),0,16);
                    $this->db->tx(requireId($this->authority->organization()),function()use($id,$p){
                        $this->leaseGate->assertPeer($p,true);
                        $row=$this->db->get('sync_conflicts',$id);
                        if($row&&in_array($row['state'],['OPEN','DISMISSED'],true))
                            $this->db->update('sync_conflicts',$row,['state'=>'RESOLVED_REMOTE',
                                'resolution_strategy'=>'SIGNED_RECEIPT','resolution_note'=>'Exact signed packet accepted by authoritative inbox.',
                                'resolved_at'=>utc(),'resolved_by_user_id'=>null],'sync-conflict:'.$p->sender());
                    });
                }catch(Throwable $ignored){/* The committed authentic receipt remains authoritative. */}
                return self::reply(200,$receipt);
            }
            $delivery=new BranchAttachmentDeliveryReceiver($files,$this->authority,$this->center,$this->secret,$sender,$p->peerKey());
            $receipt=$this->db->tx(requireId($this->authority->organization()),function()use($p,$delivery,$action,$wire){
                $this->leaseGate->assertPeer($p,true);
                $result=$delivery->handle($action,$wire);
                // Files are private until a later accepted DB row. If expiry
                // occurs in flight, retain private retry stage but no receipt.
                $this->leaseGate->assertPeer($p,true);return $result;
            });
            return self::reply(200,$receipt,$action==='publish'?'application/json':'text/plain');
        }catch(Throwable $e){
            // Keep a deduplicated diagnostic only for a fully verified, authorized batch
            // rejected by business/replica integrity checks. Never store unsigned or raw data.
            if($action==='batch'&&$e instanceof Fault&&$e->status===409&&$e->getMessage()!=='Missing or mismatched predecessor; retry in order.'){
                try{
                    $verified=BranchChangeBatch::verify($wire,$p->peerKey(),$this->authority,$this->center,$sender);
                    $this->leaseGate->assertPeer($p);
                    $org=requireId($verified['org']);$unit=requireId($verified['partition']);$batch=requireId($verified['batch_id']);
                    $digest=hash('sha256',$wire);
                    $conflictId=substr(hash('sha256','build47:rejected-batch:'.$digest,true),0,16);
                    $this->db->tx($org,function()use($org,$unit,$batch,$verified,$digest,$conflictId,$p){
                        $this->leaseGate->assertPeer($p,true);
                        $existing=$this->db->get('sync_conflicts',$conflictId);
                        $changes=array_map(static fn($c)=>['table'=>$c['table'],'id'=>$c['id'],'op'=>$c['op'],
                            'before_version'=>$c['before_version'],'after_version'=>$c['after_version']],array_slice($verified['changes'],0,50));
                        $remote=['sha256'=>$digest,'seq'=>$verified['seq'],'change_count'=>count($verified['changes']),'changes'=>$changes];
                        if($existing){
                            if(in_array($existing['state'],['RESOLVED_REMOTE','RESOLVED_LOCAL','MERGED'],true))return;
                            $prior=unpackJson($existing['local_payload']);
                            $this->db->update('sync_conflicts',$existing,['state'=>'OPEN','resolution_strategy'=>null,
                                'resolution_note'=>null,'resolved_at'=>null,'resolved_by_user_id'=>null,
                                'local_payload'=>['status'=>'REJECTED','attempts'=>min(1000000,1+(int)($prior['attempts']??1)),'last_attempt_at'=>utc()],
                                'remote_payload'=>$remote],'sync-conflict:'.$p->sender());
                            return;
                        }
                        $this->db->insert('sync_conflicts',[
                            'id'=>$conflictId,'org_id'=>$org,'unit_id'=>$unit,'entity_code'=>'BRANCH_BATCH','entity_id'=>$batch,
                            'conflict_kind'=>'SIGNED_BATCH_REJECTED','local_version'=>0,'remote_version'=>$verified['seq'],
                            'local_payload'=>['status'=>'REJECTED','attempts'=>1,'last_attempt_at'=>utc()],
                            'remote_payload'=>$remote,
                            'state'=>'OPEN'
                        ],'sync-conflict:'.$p->sender());
                    });
                }catch(Throwable $ignored){/* Never acknowledge a rejected batch even if recording fails. */}
            }
            return self::fail($e instanceof Fault&&$e->status===403?403:409);
        }
    }
}

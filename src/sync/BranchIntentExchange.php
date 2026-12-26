<?php
declare(strict_types=1);
require_once __DIR__.'/BranchIntentStore.php';
require_once __DIR__.'/BranchGlobalPolicy.php';
require_once __DIR__.'/../app/Auth.php';
require_once __DIR__.'/../app/Booking.php';
require_once __DIR__.'/../app/Finance.php';

/** Branch-initiated signed intent and heartbeat exchange on the existing pinned
 * private policy endpoint. A live heartbeat cannot grant booking availability. */
final class BranchIntentExchange
{
    public static function modeInfo(Database $db,array $scope):array{
        $scope=BranchIntentCodec::scope($scope);[$root,$branch]=BranchGlobalPolicy::rows($db,$scope['org'],$scope['partition']);
        $p=unpackJson($branch['booking_policy']??null);
        $mode=$p['remote_booking_mode']??BranchIntentCodec::MODE_STOP;
        try{$mode=BranchIntentCodec::mode($mode);}catch(InvalidArgumentException){$mode=BranchIntentCodec::MODE_STOP;}
        return ['mode'=>$mode,'version'=>(int)$branch['row_version'],'enabled'=>moduleFlags($root)['customers']&&
            (int)$root['public_listing']===1&&(int)$branch['public_listing']===1];
    }
    private static function keys(BranchRuntimeIdentity $identity,array $s):array{
        $s=BranchIntentCodec::scope($s);
        $actual=BranchIntentCodec::runtimeScope($identity,$s['node']);if($actual!==$s)throw new Fault(403,'Intent runtime scope mismatch.');
        $peer=$identity->peers()[$s['node']]['profile'];
        return $identity->node()===$s['node']?[$identity->nodePublic(),$peer->peerKey()]:[$peer->peerKey(),$identity->nodePublic()];
    }
    public static function heartbeat(Database $db,BranchRuntimeIdentity $identity,array $s):array{
        try{
            $store=new BranchIntentStore($db);$record=$store->heartbeat($s);
            if($record===null)return ['freshness'=>'UNVERIFIED','last_sync_at'=>null,'mode'=>null,'version'=>null];
            [$branchPub,$centerPub]=self::keys($identity,$s);
            $hint=BranchIntentCodec::hint($record['pull_wire']);
            if(!$hint||!is_int($hint['issued_at']??null))throw new InvalidArgumentException('Heartbeat hint missing.');
            $pull=BranchIntentCodec::pull($record['pull_wire'],$s,$branchPub,$hint['issued_at']);
            $reply=BranchIntentCodec::reply($record['reply_wire'],$s,$centerPub,$pull['nonce'],hash('sha256',$record['pull_wire']),(int)$record['seen_at']);
            $seen=(int)$record['seen_at'];$now=time();
            if($record['request_sha256']!==hash('sha256',$record['pull_wire'])||(int)$record['issued_at']!==$pull['issued_at']||
                $seen>$now+5||$reply['issued_at']>$now+5||abs($seen-$reply['issued_at'])>60||abs($seen-$pull['issued_at'])>60)
                throw new InvalidArgumentException('Heartbeat evidence mismatch.');
            $fresh=$now-$seen<=BranchIntentCodec::HEARTBEAT_FRESH&&$now-$reply['issued_at']<=BranchIntentCodec::HEARTBEAT_FRESH;
            return ['freshness'=>$fresh?'CURRENT':'STALE','last_sync_at'=>utc($seen),'mode'=>$reply['mode'],'version'=>$reply['mode_version']];
        }catch(Throwable){return ['freshness'=>'UNVERIFIED','last_sync_at'=>null,'mode'=>null,'version'=>null];}
    }
    public static function request(Database $db,BranchRuntimeIdentity $identity,BranchWriteFence $fence,BranchMutationJournal $journal):string{
        $s=BranchIntentCodec::runtimeScope($identity,$identity->node());
        if(!$db->hasBoundBranchSource($fence,$journal)||!$fence->isBranchSender($identity->authority(),$s['node'],$s['partition'],$s['epoch']))
            throw new Fault(403,'Verified branch source required.');
        $store=new BranchIntentStore($db);$old=$store->heartbeat($s);$now=time();
        // Same-second manual retry must not create a conflicting fresh nonce.
        if($old!==null&&$now<=(int)$old['issued_at'])throw new Fault(409,'Wait before next heartbeat.');
        return BranchIntentCodec::makePull($s,hex(newId()),$now,$store->unsentReceipts($s),$identity->nodeSecret());
    }
    public static function respond(Database $db,BranchRuntimeIdentity $center,BranchAuthorityManifest $manifest,
        BranchWriteFence $fence,BranchCenterLeaseGate $gate,string $wire):string{
        if(!$db->hasBoundBranchFence($fence)||!$fence->isCentralReceiver($manifest,$center->node())||
            !$gate->matches($db,$manifest,$center->node())||$center->partition()!==$center->organization())
            throw new Fault(403,'Verified center intent receiver required.');
        $hint=BranchIntentCodec::hint($wire);$node=$hint['node']??null;
        if(!is_string($node))throw new Fault(403,'Intent sender missing.');
        $s=BranchIntentCodec::runtimeScope($center,$node);$peer=$center->peers()[$node]['profile'];
        [$branchPub,$centerPub]=self::keys($center,$s);
        $pull=BranchIntentCodec::pull($wire,$s,$branchPub,time());$gate->assertPeer($peer);
        $store=new BranchIntentStore($db);
        return $db->tx(requireId($s['org']),function()use($store,$db,$center,$gate,$peer,$pull,$s,$wire,$branchPub){
            $gate->assertPeer($peer,true);$now=time();$pull=BranchIntentCodec::pull($wire,$s,$branchPub,$now);
            $previous=$store->heartbeat($s);
            if($previous!==null){
                if($previous['request_sha256']===hash('sha256',$wire)&&$previous['pull_wire']===$wire)
                    return $previous['reply_wire']; // exact response, never renew freshness
                if($pull['issued_at']<=(int)$previous['issued_at'])throw new Fault(403,'Older or conflicting intent request.');
            }
            $acks=[];
            foreach($pull['receipts'] as $receipt){
                $r=BranchIntentCodec::receipt($receipt,$s,$branchPub);
                $store->appendReceipt($s,$r,$receipt,false);$acks[]=hash('sha256',$receipt);
            }
            $mode=self::modeInfo($db,$s);
            $intents=$mode['enabled']?$store->pending($s,$now,$mode['mode'],$mode['version']):[];
            foreach($intents as $intent){
                $v=BranchIntentCodec::intent($intent,$s,$center->nodePublic());
                BranchIntentCodec::assertDispatch($v,$now,$mode['mode'],$mode['version']);
            }
            $reply=BranchIntentCodec::makeReply($s,$pull['nonce'],hash('sha256',$wire),$now,$mode['mode'],$mode['version'],$intents,$acks,$center->nodeSecret());
            $gate->assertPeer($peer,true);$store->writeHeartbeat($s,$wire,$reply,$pull['issued_at'],$now);
            return $reply;
        });
    }
    /** Revalidate actual public resources, all package/extras and current local
     * authoritative calendar. No staff identity is invented and this is read-only. */
    public static function checkLocal(Context $ctx,array $r):bool{
        requireModule($ctx,'customers');$unit=$ctx->unit(requireId($r['unit_id']));bookingOpenUnit($ctx,$unit,true);
        foreach($r['resource_ids'] as $id){
            $item=bookingItem($ctx,$id,'bookings',false,true);
            if($item['unit_id']!==$unit['id']||!(bool)$item['is_public']||!$item['published_at']||!$ctx->db->locallyAuthoritativeCatalog($item))return false;
        }
        bookingSelections($ctx,$unit,$r,[],false);
        $availability=bookingAvailability($ctx,$r);
        return $availability['available']===true&&($availability['authority_status']??null)!=='REMOTE_UNVERIFIED';
    }
    public static function applyReply(Database $db,BranchRuntimeIdentity $identity,BranchWriteFence $fence,BranchMutationJournal $journal,
        string $request,string $reply):array{
        $s=BranchIntentCodec::runtimeScope($identity,$identity->node());
        if(!$db->hasBoundBranchSource($fence,$journal)||!$fence->isBranchSender($identity->authority(),$s['node'],$s['partition'],$s['epoch']))
            throw new Fault(403,'Verified branch source required.');
        [$branchPub,$centerPub]=self::keys($identity,$s);$now=time();
        $pull=BranchIntentCodec::pull($request,$s,$branchPub,$now);
        $r=BranchIntentCodec::reply($reply,$s,$centerPub,$pull['nonce'],hash('sha256',$request),$now);
        $store=new BranchIntentStore($db);$sent=array_map(fn($w)=>hash('sha256',$w),$pull['receipts']);
        return $db->tx(requireId($s['org']),function()use($db,$store,$s,$identity,$fence,$r,$pull,$request,$reply,$sent,$centerPub){
            $fence->assertLeaseCurrent();$old=$store->heartbeat($s);$now=time();
            if($old!==null&&$old['request_sha256']===hash('sha256',$request)){
                if($old['reply_wire']!==$reply)throw new Fault(403,'Conflicting exact intent exchange response.');
                return ['status'=>'UNCHANGED','received'=>0,'verified_at'=>utc((int)$old['seen_at'])];
            }
            foreach($r['ack_receipts'] as $sha){
                if(!in_array($sha,$sent,true))throw new Fault(403,'Unsolicited receipt acknowledgment.');
                $store->ackReceipt($s,$sha,$now);
            }
            $received=0;
            foreach($r['intents'] as $wire){
                $v=BranchIntentCodec::intent($wire,$s,$centerPub);
                $existing=$store->get($s,$v['id']);
                if($existing!==null&&$existing['wire']!==$wire)throw new Fault(409,'Conflicting intent delivery.');
                if($existing!==null&&!in_array($existing['state'],['CONTACTING','PENDING'],true))continue;
                // Wire may expire in transit. Never create a late local row.
                if($now>=$v['expires_at'])continue;
                BranchIntentCodec::assertDispatch($v,$now,$r['mode'],$r['mode_version']);
                $requestData=BranchIntentCodec::openIntent($wire,$s,$centerPub,$identity->nodeSecret());
                $store->receive($s,$v,$wire);
                $ok=false;$reason='SLOT_UNAVAILABLE';
                try{$ok=self::checkLocal(new Context($db),$requestData);}
                catch(Fault|InvalidArgumentException){$reason='POLICY_CHANGED';}
                $issued=time();BranchIntentCodec::assertDispatch($v,$issued,$r['mode'],$r['mode_version']);
                $deadline=min($issued+BranchIntentCodec::PENDING_TTL,$fence->leaseEndsAt()??$issued,
                    $v['mode']===BranchIntentCodec::MODE_PENDING?$v['expires_at']:$issued+BranchIntentCodec::PENDING_TTL);
                if($deadline<=$issued){$ok=false;$reason='EXPIRED';}
                $receipt=BranchIntentCodec::makeReceipt($s,$v['id'],hash('sha256',$wire),$ok?'RECEIVED_UNCONFIRMED':'REJECTED',$issued,$ok?$deadline:null,null,$ok?'SLOT_CHECKED':$reason,$identity->nodeSecret());
                $store->appendReceipt($s,BranchIntentCodec::receipt($receipt,$s,$identity->nodePublic()),$receipt,true);
                BranchIntentCodec::assertDispatch($v,time(),$r['mode'],$r['mode_version']);
                $received++;
            }
            $store->writeHeartbeat($s,$request,$reply,$pull['issued_at'],$now);
            $fence->assertLeaseCurrent();return ['status'=>'APPLIED','received'=>$received,'verified_at'=>utc($now)];
        });
    }
}

<?php
declare(strict_types=1);
require_once __DIR__.'/../sync/BranchIntentExchange.php';

/** Visible owner/customer/branch-staff action bridge. Existing runAction
 * provides CSRF, fresh actor and command idempotency in the same transaction. */
final class BranchIntentApplication
{
    private static function runtime(Context $ctx,string $mode):BranchRuntimeBootstrap{
        $r=BranchRuntimeBootstrap::verifiedFor($ctx->db);
        if(!$r||$r->mode()!==$mode)throw new Fault(403,'تتطلب العملية خادمًا مستقلاً موثق المرجعية.');
        return $r;
    }
    private static function centerScope(BranchRuntimeBootstrap $rt,string $unit):array{
        $unit=hex(requireId($unit));$id=$rt->identity();$node=$id->authority()->writer($unit);
        if($unit===$id->organization()||!is_string($node)||$node===$id->node())throw new Fault(403,'الفرع ليس مرجعًا مستقلاً موثقًا.');
        return BranchIntentCodec::runtimeScope($id,$node);
    }
    private static function owner(Context $ctx):bool{
        return $ctx->user!==null&&in_array('OWNER',$ctx->sessionInfo()['roles'],true)&&$ctx->can('org',$ctx->org['id'])&&$ctx->can('settings',$ctx->org['id']);
    }
    private static function customer(Context $ctx):bool{
        if($ctx->user===null||!moduleFlags($ctx->org)['customers'])return false;
        $s=$ctx->sessionInfo();
        return !$s['staff']&&!$s['supplier']&&!$s['mustChangePassword'];
    }
    public static function contextInfo(Context $ctx):?array{
        $rt=class_exists('BranchRuntimeBootstrap',false)?BranchRuntimeBootstrap::verifiedFor($ctx->db):null;if(!$rt)return null;
        try{new BranchIntentStore($ctx->db);}catch(Throwable){return ['mode'=>$rt->mode()==='CENTRAL_FENCED'?'CENTER':'BRANCH','can_create'=>false,'can_review'=>false,'can_manage_mode'=>false];}
        return $rt->mode()==='CENTRAL_FENCED'
          ? ['mode'=>'CENTER','can_create'=>self::customer($ctx),'can_review'=>false,'can_manage_mode'=>self::owner($ctx)]
          : ['mode'=>'BRANCH','can_create'=>false,'can_review'=>$ctx->user!==null&&$ctx->can('bookings',requireId($rt->identity()->partition())),'can_manage_mode'=>false];
    }
    public static function session(Context $ctx):array{
        $s=$ctx->sessionInfo();$info=self::contextInfo($ctx);if($info!==null)$s['remote_booking_context']=$info;return $s;
    }
    public static function projection(Context $ctx,string $unit):?array{
        $rt=class_exists('BranchRuntimeBootstrap',false)?BranchRuntimeBootstrap::verifiedFor($ctx->db):null;if(!$rt||$rt->mode()!=='CENTRAL_FENCED')return null;
        // A verified remote partition must never become a local-looking row
        // merely because a later policy/journal read failed.
        $partition=refId($unit);if($partition===null)return null;
        $writer=$rt->identity()->authority()->writer($unit);
        if($writer===null||$writer===$rt->identity()->node())return null;
        try{$scope=self::centerScope($rt,$unit);$mode=BranchIntentExchange::modeInfo($ctx->db,$scope);}
        catch(Throwable){return ['mode'=>BranchIntentCodec::MODE_STOP,'freshness'=>'UNVERIFIED','last_sync_at'=>null,'can_submit_intent'=>false,'can_manage_mode'=>false];}
        $hb=BranchIntentExchange::heartbeat($ctx->db,$rt->identity(),$scope);
        try{new BranchIntentStore($ctx->db);$ready=true;}catch(Throwable){$ready=false;}
        $current=$hb['freshness']==='CURRENT'&&$hb['mode']===$mode['mode']&&$hb['version']===$mode['version'];
        return ['mode'=>$mode['mode'],'freshness'=>$hb['freshness'],'last_sync_at'=>$hb['last_sync_at'],
            'can_submit_intent'=>$ready&&$mode['enabled']&&($mode['mode']===BranchIntentCodec::MODE_PENDING||$current),
            'can_manage_mode'=>$ready&&self::owner($ctx)];
    }
    public static function setMode(Context $ctx,array $data):array{
        $ctx->signedIn();$rt=self::runtime($ctx,'CENTRAL_FENCED');
        if(!self::owner($ctx))throw new Fault(403,'يقتصر ضبط طريقة الحجز البعيد على مالك المؤسسة.');
        if(array_diff(array_keys($data),['unit_id','mode']))throw new Fault(422,'حقول إعداد الحجز غير صالحة.');
        try{$mode=BranchIntentCodec::mode($data['mode']??null);}catch(InvalidArgumentException){throw new Fault(422,'اختر طريقة استقبال طلبات الفرع.');}
        $unit=hex(requireId($data['unit_id']??null));$s=self::centerScope($rt,$unit);$row=$ctx->unit(requireId($unit));$meta=unpackJson($row['booking_policy']??null);
        new BranchIntentStore($ctx->db); // no update if technical migration unavailable
        if(($meta['remote_booking_mode']??BranchIntentCodec::MODE_STOP)!==$mode){
            $meta['remote_booking_mode']=$mode;
            $row=$ctx->db->update('org_units',$row,['booking_policy'=>$meta],$ctx->actor);
        }
        return ['id'=>$unit,'mode'=>$mode,'row_version'=>(int)$row['row_version']];
    }
    private static function canonical(Context $ctx,array $data,array $s):array{
        $allowed=['unit_id','resource_id','resource_ids','start','end','start_at','end_at','expected_guests','event_type','package_id','extras','requirements','note','customer_name','phone','email'];
        if(array_diff(array_keys($data),$allowed))throw new Fault(422,'طلب الحجز البعيد يتضمن حقولًا غير مدعومة.');
        $unit=$ctx->unit(requireId($data['unit_id']??null));if(hex($unit['id'])!==$s['partition'])throw new Fault(403,'لا يتوافق الفرع مع الطلب.');
        bookingOpenUnit($ctx,$unit,true);$ids=bookingResourceIds($data);
        if(!$ids)throw new Fault(422,'اختر قاعة أو موردًا أولًا.');
        $items=array_map(fn($id)=>bookingItem($ctx,$id,'bookings'),$ids);
        bookingAssertSingleBranch($items);
        foreach($items as $item)if($item['unit_id']!==$unit['id']||!(bool)$item['is_public']||!$item['published_at'])throw new Fault(422,'أحد الموارد غير منشور في الفرع.');
        if(!in_array($items[0]['item_kind'],['HALL','HALL_SECTION'],true))throw new Fault(422,'اختر قاعة أو جناحًا للمناسبة.');
        $policy=bookingPolicy($ctx,$unit);[$from,$to]=bookingInterval($data,$policy['timezone']);
        bookingCheckHorizon($from,$to,$policy,time());$guests=bookingGuestCount($data['expected_guests']??null);
        // Validate selected package/extras/requirements just like the local
        // public booking path. Do not use stale center calendar availability.
        bookingSelections($ctx,$unit,$data,[],false);
        $extras=[];
        foreach(($data['extras']??[]) as $ex){
            $id=is_array($ex)?($ex['item_id']??$ex['id']??null):$ex;
            $q=is_array($ex)?($ex['quantity']??1):1;
            $extras[]=['item_id'=>hex(requireId($id)),'quantity'=>finFormat(finQuantity($q),3)];
        }
        $user=$ctx->signedIn();$kind=strtoupper(str_replace(['-',' '],' ',(string)($data['event_type']??'OTHER')));$kind=str_replace(' ','_',$kind);
        $r=['unit_id'=>hex($unit['id']),'resource_id'=>$ids[0],'resource_ids'=>$ids,
            'start'=>gmdate('Y-m-d\TH:i:s\Z',strtotime($from)),'end'=>gmdate('Y-m-d\TH:i:s\Z',strtotime($to)),
            'expected_guests'=>$guests,'event_type'=>$kind,'package_id'=>empty($data['package_id'])?null:hex(requireId($data['package_id'])),'extras'=>$extras,
            'requirements'=>label($data['requirements']??'',3000,false),'note'=>label($data['note']??'',4000,false),
            'customer_name'=>label($data['customer_name']??$user['display_name']??'',160,false),
            'phone'=>label($data['phone']??$user['phone_e164']??'',48,false),'email'=>label($data['email']??$user['email_normalized']??'',254,false)];
        try{return BranchIntentCodec::request($r,$s);}catch(InvalidArgumentException){throw new Fault(422,'راجع بيانات الطلب ووسيلة الاتصال والإضافات.');}
    }
    public static function create(Context $ctx,array $data,string $requestId):array{
        $user=$ctx->signedIn();if(!self::customer($ctx))throw new Fault(403,'طلبات الفروع البعيدة متاحة لحساب العميل المفعّل.');
        $rt=self::runtime($ctx,'CENTRAL_FENCED');
        $unit=hex(requireId($data['unit_id']??null));$s=self::centerScope($rt,$unit);
        if(!preg_match('/\A[a-zA-Z0-9-]{16,80}\z/D',$requestId))throw new Fault(422,'مرجع الطلب غير صالح.');
        $store=new BranchIntentStore($ctx->db);$request=self::canonical($ctx,$data,$s);
        $id=substr(hash_hmac('sha256',packJson([$s['org'],hex($user['id']),$requestId]),localKey($ctx->db->config,'booking-intent-id:v1')),0,32);
        $digest=hash_hmac('sha256',packJson($request),localKey($ctx->db->config,'booking-intent-request:v1'));
        $old=$store->get($s,$id);
        if($old!==null){
            if($old['owner_id']!==hex($user['id'])||$old['request_digest']!==$digest)throw new Fault(409,'استُخدم مرجع الطلب ببيانات مختلفة.');
            return self::result($old,$store);
        }
        $mode=BranchIntentExchange::modeInfo($ctx->db,$s);$projection=self::projection($ctx,$unit);
        if(!$projection||!$projection['can_submit_intent'])throw new Fault(409,'تعذر التحقق من اتصال الفرع؛ لم يُقبل الطلب.');
        $now=time();$peer=$rt->identity()->peers()[$s['node']]['profile'];
        try{
            $wire=BranchIntentCodec::makeIntent($s,$id,$mode['mode'],$mode['version'],$now,
                $now+($mode['mode']===BranchIntentCodec::MODE_STOP?BranchIntentCodec::LIVE_TTL:BranchIntentCodec::PENDING_TTL),
                $request,$rt->identity()->nodeSecret(),$peer->peerKey());
        }catch(InvalidArgumentException){throw new Fault(422,'بيانات الطلب أطول من الحد الآمن؛ اختصر الملاحظات والمتطلبات.');}
        $v=BranchIntentCodec::intent($wire,$s,$rt->identity()->nodePublic());
        $row=$store->create($s,$v,$wire,hex($user['id']),$digest);return self::result($row,$store);
    }
    private static function result(array $r,BranchIntentStore $store):array{
        $state=$store->effective($r,time());
        return ['id'=>$r['intent_id'],'state'=>$state,'booking_id'=>$r['booking_id'],'message'=>self::message($state)];
    }
    private static function message(string $state):string{return match($state){
        'PENDING'=>'طلب مبدئي غير مؤكد بانتظار اتصال الفرع.',
        'CONTACTING'=>'جارٍ التواصل مع الفرع؛ لم يُقبل الطلب بعد.',
        'RECEIVED_UNCONFIRMED'=>'استلم الفرع الطلب؛ لم يُؤكد حجزًا.',
        'UNDER_REVIEW'=>'أنشأ الفرع طلب حجز تحت المراجعة؛ ليس حجزًا مؤكدًا.',
        'REJECTED'=>'لم يقبل الفرع الطلب.',
        'EXPIRED'=>'انتهت مهلة الطلب دون تأكيد.',
        default=>'حالة الطلب غير متحققة.',
    };}
    private static function currentProof(Context $ctx,BranchRuntimeBootstrap $rt,array $scope,array $row,BranchIntentStore $store):bool{
        $h=BranchIntentExchange::heartbeat($ctx->db,$rt->identity(),$scope);
        return $store->receiptAcked($scope,$row['intent_id'])&&$h['freshness']==='CURRENT'&&$h['mode']===$row['mode']&&$h['version']===(int)$row['mode_version'];
    }
    public static function decide(Context $ctx,string $id,array $data):array{
        $ctx->signedIn();$rt=self::runtime($ctx,'BRANCH_ACTIVE');$scope=BranchIntentCodec::runtimeScope($rt->identity(),$rt->identity()->node());
        $ctx->must('bookings',requireId($scope['partition']));
        if(array_diff(array_keys($data),['decision','expected_digest'])||!in_array($data['decision']??null,['ACCEPT','REJECT'],true))
            throw new Fault(422,'اختر قبول الطلب أو رفضه صراحةً.');
        $store=new BranchIntentStore($ctx->db);$row=$store->get($scope,$id);
        if(!$row||$row['owner_id']!==null||!is_string($data['expected_digest']??null)||!hash_equals($row['wire_sha256'],$data['expected_digest']))
            throw new Fault(403,'لا يمكن مراجعة هذا الطلب.');
        $state=$store->effective($row,time());$accept=$data['decision']==='ACCEPT';
        if(($state==='UNDER_REVIEW'&&$accept)||($state==='REJECTED'&&!$accept))return self::result($row,$store);
        if($state!=='RECEIVED_UNCONFIRMED'||!$store->receiptAcked($scope,$id))throw new Fault(409,'الطلب ليس مستلمًا ومتاحًا للمراجعة.');
        $modeCurrent=self::currentProof($ctx,$rt,$scope,$row,$store);
        if($accept&&!$modeCurrent)throw new Fault(409,'تعذر التحقق من إعدادات الفرع السارية؛ أعد المزامنة قبل القبول.');
        $peer=$rt->identity()->peers()[$scope['node']]['profile'];
        $request=BranchIntentCodec::openIntent($row['wire'],$scope,$peer->peerKey(),$rt->identity()->nodeSecret());
        $booking=null;$result='REJECTED';$reason='STAFF_REJECTED';$review=null;
        if($accept){
            try{$available=BranchIntentExchange::checkLocal($ctx,$request);$reason='SLOT_UNAVAILABLE';}
            catch(Fault|InvalidArgumentException){$available=false;$reason='POLICY_CHANGED';}
            if($available){
                $d=$request+['draft'=>false,'source_channel'=>'WEB'];
                $b=bookingAction($ctx,'booking.create',null,null,$d);
                if(($b['state']??null)!=='UNDER_REVIEW'||!is_string($b['id']??null))throw new Fault(409,'لم يُنشأ طلب حجز تحت المراجعة.');
                $booking=hex(requireId($b['id']));$result='UNDER_REVIEW';$reason='STAFF_ACCEPTED';$review=(int)$row['review_expires_at'];
            }
        }
        $issued=time();
        if($issued>=(int)$row['review_expires_at'])throw new Fault(409,'انتهت مهلة مراجعة الطلب.');
        $wire=BranchIntentCodec::makeReceipt($scope,$id,$row['wire_sha256'],$result,$issued,$review,$booking,$reason,$rt->identity()->nodeSecret());
        $v=BranchIntentCodec::receipt($wire,$scope,$rt->identity()->nodePublic());
        $saved=$store->appendReceipt($scope,$v,$wire,true);
        return self::result($saved,$store);
    }
    private static function iso(mixed $n):?string{return $n===null?null:gmdate('Y-m-d\TH:i:s\Z',(int)$n);}
    private static function reviewerDetail(Context $ctx,BranchRuntimeBootstrap $rt,array $scope,array $r,string $centerPub):array{
        // Private sealed content is disclosed only to the actual verified local
        // booking reviewer, never to public state or center-wide staff.
        if($rt->mode()!=='BRANCH_ACTIVE'||$rt->identity()->node()!==$scope['node']||$r['owner_id']!==null||
           !$ctx->user||!$ctx->can('bookings',requireId($scope['partition'])))throw new Fault(403,'لا يمكن مراجعة تفاصيل هذا الطلب.');
        $q=BranchIntentCodec::openIntent($r['wire'],$scope,$centerPub,$rt->identity()->nodeSecret());
        $named=function(string $id)use($ctx,$scope):array{
            $row=$ctx->db->get('catalog_items',requireId($id));
            $name=$row&&hex($row['org_id'])===$scope['org']&&in_array(hex($row['unit_id']),[$scope['partition'],$scope['org']],true)
                ?$row['name']:'عنصر غير متاح محليًا';
            return ['id'=>$id,'name'=>$name];
        };
        return ['event_type'=>$q['event_type'],'expected_guests'=>$q['expected_guests'],
            'resources'=>array_map($named,$q['resource_ids']),
            'package'=>$q['package_id']===null?null:$named($q['package_id']),
            'extras'=>array_map(fn($x)=>$named($x['item_id'])+['quantity'=>$x['quantity']],$q['extras']),
            'requirements'=>$q['requirements'],'note'=>$q['note'],'customer_name'=>$q['customer_name'],'phone'=>$q['phone'],'email'=>$q['email']];
    }
    private static function item(Context $ctx,BranchRuntimeBootstrap $rt,array $scope,array $r,BranchIntentStore $store,bool $staff):array {
        $identity=$rt->identity();$peer=$identity->peers()[$scope['node']]['profile'];
        $centerPub=$identity->node()===$scope['center']?$identity->nodePublic():$peer->peerKey();
        $v=BranchIntentCodec::intent($r['wire'],$scope,$centerPub);$s=$v['summary'];$state=$store->effective($r,time());
        $decide=$staff&&$state==='RECEIVED_UNCONFIRMED'&&$store->receiptAcked($scope,$r['intent_id']);
        $hall=$ctx->db->get('catalog_items',requireId($s['resource_id']));
        return ['id'=>$r['intent_id'],'unit_id'=>$scope['partition'],'resource_id'=>$s['resource_id'],
            'branch_name'=>$ctx->units[$scope['partition']]['display_name']??'الفرع',
            'resource_name'=>$hall&&hex($hall['unit_id'])===$scope['partition']?$hall['name']:'المورد',
            'start'=>$s['start'],'end'=>$s['end'],'state'=>$state,'message'=>self::message($state),'booking_id'=>$r['booking_id'],
            'event_type'=>$s['event_type'],'expected_guests'=>$s['expected_guests'],
            'request_detail'=>$staff&&$state==='RECEIVED_UNCONFIRMED'?self::reviewerDetail($ctx,$rt,$scope,$r,$centerPub):null,
            'expected_digest'=>$staff?$r['wire_sha256']:null,'can_decide'=>$decide,
            'can_accept'=>$decide&&self::currentProof($ctx,$rt,$scope,$r,$store),'received_at'=>$r['review_expires_at']===null?null:self::iso($r['updated_at']),
            'updated_at'=>self::iso($r['updated_at']),'expires_at'=>self::iso($r['review_expires_at']??$r['submit_expires_at']),
            'mode'=>$r['mode']];
    }
    public static function list(Context $ctx):array{
        $ctx->signedIn();$rt=BranchRuntimeBootstrap::verifiedFor($ctx->db);
        if(!$rt)return ['scope'=>'NONE','items'=>[]];
        $store=new BranchIntentStore($ctx->db);$items=[];$total=0;
        if($rt->mode()==='CENTRAL_FENCED'){
            if(!self::customer($ctx))return ['scope'=>'NONE','items'=>[]];
            foreach($rt->identity()->peers() as $node=>$p){
                $scope=BranchIntentCodec::runtimeScope($rt->identity(),$node);
                $total+=$store->countRows($scope,hex($ctx->user['id']));
                foreach($store->rows($scope,hex($ctx->user['id'])) as $row)$items[]=self::item($ctx,$rt,$scope,$row,$store,false);
            }
            usort($items,fn($a,$b)=>strcmp($b['updated_at'],$a['updated_at']));
            return ['scope'=>'CENTER_CUSTOMER','items'=>array_slice($items,0,100),'total'=>$total,'truncated'=>$total>100];
        }
        $scope=BranchIntentCodec::runtimeScope($rt->identity(),$rt->identity()->node());
        if(!$ctx->can('bookings',requireId($scope['partition'])))return ['scope'=>'NONE','items'=>[]];
        $total=$store->countRows($scope,null);
        foreach($store->rows($scope,null) as $r)$items[]=self::item($ctx,$rt,$scope,$r,$store,true);
        return ['scope'=>'BRANCH_STAFF','items'=>$items,'total'=>$total,'truncated'=>$total>100];
    }
}

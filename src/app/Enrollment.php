<?php
declare(strict_types=1);
require_once __DIR__.'/Deployment.php';
require_once __DIR__.'/MigrationControl.php';

/** An enrollment ticket imports configuration, not an authenticated account or write authority. */
final class Enrollment {
    private static function hashField(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))throw new Fault(422,'مفتاح الربط غير صالح.');
        return $v;
    }
    private static function key(string $type,string $hash):string{return hash('sha256',"MRASIM:enrollment:v1:$type:$hash",true);}
    public static function issue(Context $ctx,array $data):array{
        deploymentOwner($ctx);
        if(!$ctx->db->mysql)throw new Fault(422,'يتطلب الربط خادم MySQL.');
        $digest=self::hashField($data['digest']??null);
        $unit=$ctx->db->get('org_units',requireId($data['unit_id']??''));
        if(!$unit||$unit['org_id']!==$ctx->org['id']||!in_array($unit['unit_kind'],['ORG','BRANCH'],true)||$unit['state']!=='ACTIVE')throw new Fault(404,'الوحدة غير متاحة.');
        $expires=time()+1800;
        audit($ctx->db,'MIGRATION_EVENT',$ctx->org['id'],$unit['id'],$ctx->actor,
            ['expires'=>$expires,'unit_kind'=>$unit['unit_kind'],'scope'=>'CONNECTED_WORKSTATION'],
            ['dedupe_key'=>self::key('issue',$digest),'result_code'=>'ENROLLMENT_ISSUED','entity_id'=>$unit['id']]);
        return ['expires_utc'=>gmdate('c',$expires),'unit_id'=>hex($unit['id']),'message'=>'تم إصدار مفتاح ربط صالح لمدة 30 دقيقة.'];
    }
    public static function redeem(Database $db,string $token,string $requestId):array{
        self::hashField($token);
        if(!preg_match('/\A[a-f0-9]{32}\z/D',$requestId))throw new Fault(422,'مرجع الربط غير صالح.');
        migrationAssertActive($db);$org=migrationRoot($db);
        $digest=hash('sha256',$token);$key=self::key('issue',$digest);
        return $db->tx($org['id'],function()use($db,$org,$digest,$key,$requestId){
            $ticket=$db->one("SELECT * FROM audit_events WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND result_code='ENROLLMENT_ISSUED' AND dedupe_key=?",[bytes($org['id']),bytes($key)]);
            if(!$ticket||($meta=unpackJson($ticket['event_details']))['expires']<time())throw new Fault(403,'مفتاح الربط غير صالح أو منتهي.');
            $unit=$db->get('org_units',$ticket['unit_id']);
            if(!$unit||$unit['org_id']!==$org['id']||$unit['state']!=='ACTIVE'||$unit['unit_kind']!==$meta['unit_kind'])throw new Fault(403,'الوحدة غير متاحة.');
            $useKey=self::key('redeem',$digest);
            $prior=$db->one("SELECT event_details FROM audit_events WHERE dedupe_key=?",[bytes($useKey)]);
            if($prior&&unpackJson($prior['event_details'])['request_id']!==$requestId)throw new Fault(409,'تم استخدام مفتاح الربط.');
            if(!$prior)audit($db,'MIGRATION_EVENT',$org['id'],$unit['id'],'setup:enrollment',['request_id'=>$requestId],['dedupe_key'=>$useKey,'result_code'=>'ENROLLMENT_REDEEMED','entity_id'=>$unit['id']]);
            $plan=migrationPlan($db,$org['id']);
            return ['version'=>1,'org_id'=>hex($org['id']),'org_name'=>$org['display_name'],'unit_id'=>hex($unit['id']),'unit_name'=>$unit['display_name'],
                'unit_kind'=>$unit['unit_kind'],'mode'=>$plan['active_mode'],'scope'=>'CONNECTED_WORKSTATION','login_required'=>true];
        });
    }
}

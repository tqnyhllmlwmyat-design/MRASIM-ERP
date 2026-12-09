<?php
declare(strict_types=1);
require_once __DIR__.'/Core.php';
function deploymentOwner(Context $ctx):void{
    $ctx->signedIn();
    if(!$ctx->can('*',$ctx->org['id']))throw new Fault(403,'إعداد الخوادم متاح لمالك المنشأة فقط.');
}
function deploymentStatus(Context $ctx):array{
    deploymentOwner($ctx);
    $row=$ctx->db->one("SELECT event_details FROM audit_events WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND result_code='DEPLOYMENT_PLAN' ORDER BY reason_code DESC LIMIT 1",[bytes($ctx->org['id'])]);
    return $row?unpackJson($row['event_details']):['revision'=>0,'active_mode'=>'LOCAL','requested_mode'=>'LOCAL','status'=>'LOCAL_ACTIVE','cloud_url'=>'','sync_seconds'=>60];
}
function deploymentPlan(Context $ctx,array $data):array{
    deploymentOwner($ctx);
    if(!$ctx->db->mysql)throw new Fault(422,'إعداد الربط السحابي يتطلب خادم MySQL.');
    $old=deploymentStatus($ctx);
    $version=boundedInt($data['revision']??null,0,2147483646);
    if($version!==$old['revision'])throw new Fault(409,'تغيرت خطة التشغيل؛ حدّث الصفحة.');
    $mode=choiceValue($data['mode']??null,['LOCAL','CLOUD','HYBRID']);
    $url='';
    if($mode!=='LOCAL'){
        $url=label($data['cloud_url']??'',500);
        $p=parse_url($url);
        if(!$p||($p['scheme']??'')!=='https'||!isset($p['host'])||!preg_match('/\A[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\z/iD',$p['host'])||isset($p['user'])||isset($p['pass'])||isset($p['query'])||isset($p['fragment'])||(isset($p['port'])&&$p['port']!==443)||preg_match('~(?:^|/)\.\.?(?:/|$)~',$p['path']??'')||preg_match('/[\s\\\\%]/',$url))throw new Fault(422,'أدخل رابط HTTPS موثوقاً دون بيانات دخول أو معاملات.');
        $url=rtrim($url,'/').'/';
    }
    $seconds=boundedInt($data['sync_seconds']??60,15,300);
    $next=['revision'=>$version+1,'active_mode'=>$old['active_mode'],'requested_mode'=>$mode,'status'=>$mode===$old['active_mode']?($mode==='LOCAL'?'LOCAL_ACTIVE':'ACTIVE'):'AWAITING_MIGRATION_VERIFICATION','cloud_url'=>$url,'sync_seconds'=>$seconds];
    audit($ctx->db,'MIGRATION_EVENT',$ctx->org['id'],$ctx->org['id'],$ctx->actor,$next,['result_code'=>'DEPLOYMENT_PLAN','reason_code'=>sprintf('%010d',$next['revision'])]);
    return $next+['message'=>$mode==='LOCAL'?'تم حفظ التشغيل المحلي.':'حُفظت خطة الربط؛ التشغيل المحلي باقٍ حتى اعتماد نقل البيانات.'];
}

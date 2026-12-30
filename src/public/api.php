<?php
declare(strict_types=1);
require __DIR__.'/../app/bootstrap.php';
require_once __DIR__.'/../app/ModularBridge.php';
require_once __DIR__.'/../app/HybridGateway.php';
webHeaders('application/json');
try {
    $config=require __DIR__.'/../app/config.php';
    HybridGateway::forwardIfConfigured($config,'api.php');
    $route=$_GET['r'] ?? 'session';
    $route=is_string($route)?$route:'';
    // Fresh seed needs the exclusive maintenance lock; do not boot the
    // ordinary shared-lock Context or enter runAction's managed transaction.
    if ($route==='branch-seed-export') {
        ensureMethod('POST');
        if ((int)($_SERVER['CONTENT_LENGTH']??0)>4096) throw new Fault(413,'حجم طلب التهيئة يتجاوز الحد المسموح.');
        require_once __DIR__.'/../app/BranchSeedExport.php';
        $data=inputJSON();$csrf=(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'');
        $result=BranchSeedExport::export($config,$data,$csrf);
        outJson(['ok'=>true,'data'=>$result]);
    }
    // Credential signing uses the same exclusive owner maintenance boundary as
    // seed export; never enter ordinary Context/action transaction first.
    if ($route==='branch-credential-authorize') {
        ensureMethod('POST');
        $max=49152;
        if (!str_starts_with((string)($_SERVER['CONTENT_TYPE']??''),'application/json')) throw new Fault(415,'نوع المحتوى غير مدعوم.');
        if ((int)($_SERVER['CONTENT_LENGTH']??0)>$max) throw new Fault(413,'حجم طلب التفويض يتجاوز الحد المسموح.');
        $raw=file_get_contents('php://input',false,null,0,$max+1);
        if ($raw===false||strlen($raw)>$max) throw new Fault(413,'حجم طلب التفويض يتجاوز الحد المسموح.');
        $data=json_decode($raw,true,12,JSON_THROW_ON_ERROR);
        if (!is_array($data)) throw new Fault(422,'أرسل بيانات طلب صحيحة.');
        require_once __DIR__.'/../app/BranchSeedExport.php';
        try {$result=BranchSeedExport::authorizeCredential($config,$data,(string)($_SERVER['HTTP_X_CSRF_TOKEN']??''));}
        catch (InvalidArgumentException) {throw new Fault(409,'تعذر التحقق من سياق التفويض أو مصدر بيانات الفرع.');}
        outJson(['ok'=>true,'data'=>$result]);
    }
    // Owner-only exact branch external access authorization; no local password
    // accepted by this central endpoint. Separate exclusive verified signer.
    if (in_array($route,['branch-external-authorize','branch-external-options','branch-external-reexport','branch-external-recover'],true)) {
        ensureMethod('POST');
        if(!str_starts_with((string)($_SERVER['CONTENT_TYPE']??''),'application/json'))throw new Fault(415,'نوع المحتوى غير مدعوم.');
        $max=$route==='branch-external-recover'?32768:4096;$raw=file_get_contents('php://input',false,null,0,$max+1);
        if(!is_string($raw)||strlen($raw)>$max)throw new Fault(413,'حجم طلب التفويض يتجاوز الحد المسموح.');
        $data=json_decode($raw,true,12,JSON_THROW_ON_ERROR);
        if(!is_array($data))throw new Fault(422,'أرسل بيانات طلب صحيحة.');
        require_once __DIR__.'/../app/BranchSeedExport.php';
        $csrf=(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'');
        if($route==='branch-external-options'){
            if(array_keys($data)!==['org']||!is_string($data['org']))throw new Fault(422,'حدد المنشأة.');
            $result=BranchSeedExport::externalAccessOptions($config,$data['org'],$csrf);
        }elseif($route==='branch-external-reexport')$result=BranchSeedExport::reexportExternalAccess($config,$data,$csrf);
        elseif($route==='branch-external-recover')$result=BranchSeedExport::recoverExternalAccess($config,$data,$csrf);
        else $result=BranchSeedExport::authorizeExternalAccess($config,$data,$csrf);
        outJson(['ok'=>true,'data'=>$result]);
    }
    if ($route==='branch-topology-prepare') {
        ensureMethod('POST');
        if ((int)($_SERVER['CONTENT_LENGTH']??0)>4096) throw new Fault(413,'حجم طلب المرجعية يتجاوز الحد المسموح.');
        require_once __DIR__.'/../app/BranchSeedExport.php';
        $data=inputJSON();$csrf=(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'');
        try {$result=BranchSeedExport::prepareCentralTopology($config,$data,$csrf);}
        catch (InvalidArgumentException $e) {throw new Fault(409,$e->getMessage());}
        outJson(['ok'=>true,'data'=>$result]);
    }
    if (in_array($route,['branch-binding-issue','branch-center-activate','branch-grant-issue','branch-lease-issue','branch-lease-renew'],true)) {
        ensureMethod('POST');
        $max=$route==='branch-center-activate'?12000000:49152;
        if (!str_starts_with((string)($_SERVER['CONTENT_TYPE']??''),'application/json')) throw new Fault(415,'نوع المحتوى غير مدعوم.');
        if ((int)($_SERVER['CONTENT_LENGTH']??0)>$max) throw new Fault(413,'حجم الطلب يتجاوز الحد المسموح.');
        $raw=file_get_contents('php://input',false,null,0,$max+1);
        if (!is_string($raw)||strlen($raw)>$max) throw new Fault(413,'حجم الطلب يتجاوز الحد المسموح.');
        $data=json_decode($raw,true,16,JSON_THROW_ON_ERROR);
        if(!is_array($data))throw new Fault(422,'أرسل بيانات طلب صحيحة.');
        require_once __DIR__.'/../app/BranchSeedExport.php';
        $csrf=(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'');
        $result=match($route){
            'branch-binding-issue'=>BranchSeedExport::issueBranchBinding($config,$data,$csrf),
            'branch-center-activate'=>BranchSeedExport::activateCentralTopology($config,$data,$csrf),
            'branch-grant-issue'=>BranchSeedExport::issueBranchGrant($config,$data,$csrf),
            'branch-lease-issue'=>BranchSeedExport::issueBranchLease($config,$data,$csrf),
            'branch-lease-renew'=>BranchSeedExport::renewBranchLease($config,$data,$csrf),
        };
        outJson(['ok'=>true,'data'=>$result]);
    }
    if($route==='branch-sync-now'){
        ensureMethod('POST');
        if((int)($_SERVER['CONTENT_LENGTH']??0)>4096)throw new Fault(413,'حجم الطلب يتجاوز الحد المسموح.');
        $ctx=bootContext();require_once __DIR__.'/../app/BranchSyncManual.php';
        $result=branchSyncManual($ctx,inputJSON(),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??''));
        outJson(['ok'=>true,'data'=>$result]);
    }
    ensureMethod(in_array($route,['action','modular-sync','modular-maintenance','modular-booking-preview','modular-command-key','modular-queue-page','modular-audit-page'],true)?'POST':'GET');
    $ctx=bootContext();
    if ($route==='file') serveAttachment($ctx,(string)($_GET['id'] ?? ''));
    if ($route==='backup') serveBackup($ctx,(string)($_GET['id'] ?? ''));
    if ($route==='availability') require_once __DIR__.'/../app/Booking.php';
    $data=match ($route) {
        'session'=>BranchIntentApplication::session($ctx),
        'public'=>publicState($ctx),
        'branch-intents'=>BranchIntentApplication::list($ctx),
        'state'=>stateFor($ctx)+['backups'=>backupRows($ctx)],
        'availability'=>bookingAvailability($ctx,$_GET),
        'action'=>runAction($ctx,inputJSON()),
        'modular-health'=>ModularBridge::health($ctx),
        'modular-audit-page'=>ModularBridge::auditPage($ctx,inputJSON(),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')),
        'modular-audit-verify'=>ModularBridge::auditVerification($ctx),
        'modular-booking-preview'=>ModularBridge::bookingPreview($ctx,inputJSON(),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')),
        'modular-command-key'=>ModularBridge::commandKey($ctx,inputJSON(),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')),
        'modular-queue-page'=>ModularBridge::queuePage($ctx,inputJSON(),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')),
        'modular-db'=>ModularBridge::readDb($ctx),
        'modular-sync'=>ModularBridge::syncMutation($ctx,inputJSON(),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')),
        'modular-maintenance'=>ModularBridge::syncMutation($ctx,inputJSON(),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')),
        default=>throw new Fault(404,'مسار الطلب غير متاح.'),
    };
    outJson(['ok'=>true,'data'=>$data]);
} catch (Throwable $e) {
    [$status,$reason]=toUserError($e);
    outJson(['ok'=>false,'error'=>$reason,'status'=>$status],$status);
}

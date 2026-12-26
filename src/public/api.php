<?php
declare(strict_types=1);
require __DIR__.'/../app/bootstrap.php';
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
    if ($route==='branch-topology-prepare') {
        ensureMethod('POST');
        if ((int)($_SERVER['CONTENT_LENGTH']??0)>4096) throw new Fault(413,'حجم طلب المرجعية يتجاوز الحد المسموح.');
        require_once __DIR__.'/../app/BranchSeedExport.php';
        $data=inputJSON();$csrf=(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'');
        try {$result=BranchSeedExport::prepareCentralTopology($config,$data,$csrf);}
        catch (InvalidArgumentException $e) {throw new Fault(409,$e->getMessage());}
        outJson(['ok'=>true,'data'=>$result]);
    }
    ensureMethod($route==='action'?'POST':'GET');
    $ctx=bootContext();
    if ($route==='file') serveAttachment($ctx,(string)($_GET['id'] ?? ''));
    if ($route==='backup') serveBackup($ctx,(string)($_GET['id'] ?? ''));
    if ($route==='availability') require_once __DIR__.'/../app/Booking.php';
    $data=match ($route) {
        'session'=>$ctx->sessionInfo(),
        'public'=>publicState($ctx),
        'state'=>stateFor($ctx)+['backups'=>backupRows($ctx)],
        'availability'=>bookingAvailability($ctx,$_GET),
        'action'=>runAction($ctx,inputJSON()),
        default=>throw new Fault(404,'مسار الطلب غير متاح.'),
    };
    outJson(['ok'=>true,'data'=>$data]);
} catch (Throwable $e) {
    [$status,$reason]=toUserError($e);
    outJson(['ok'=>false,'error'=>$reason,'status'=>$status],$status);
}

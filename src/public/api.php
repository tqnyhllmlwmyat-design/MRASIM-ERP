<?php
declare(strict_types=1);
require __DIR__.'/../app/bootstrap.php';
require_once __DIR__.'/../app/HybridGateway.php';
webHeaders('application/json');
try {
    HybridGateway::forwardIfConfigured(require __DIR__.'/../app/config.php','api.php');
    $route=$_GET['r'] ?? 'session';
    $route=is_string($route)?$route:'';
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

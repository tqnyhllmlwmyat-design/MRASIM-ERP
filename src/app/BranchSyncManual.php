<?php
declare(strict_types=1);
require_once __DIR__.'/../sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/../sync/BranchSyncRunLock.php';

/** Existing shared maintenance lock is held by bootContext; the exclusive
 * flush lock is the same one used by the managed Windows background worker. */
function branchSyncManual(Context $ctx,array $data,string $csrf):array
{
    if(!is_string($_SESSION['csrf']??null)||!hash_equals($_SESSION['csrf'],$csrf))throw new Fault(419,'انتهت صلاحية نموذج الطلب.');
    if(array_keys($data)!==['org']||!is_string($data['org'])||$data['org']!==hex($ctx->org['id']))throw new Fault(403,'سياق المنشأة غير صالح.');
    $ctx->signedIn();$runtime=BranchRuntimeBootstrap::verifiedFor($ctx->db);
    if(!$runtime||$runtime->mode()!=='BRANCH_ACTIVE'||$runtime->leaseExpiry()<=time())
        throw new Fault(409,'المزامنة المحلية غير متاحة أو انتهت مهلة التفويض.');
    $unit=requireId($runtime->identity()->partition());
    if(!$ctx->can('settings',$unit)&&!$ctx->can('bookings',$unit))throw new Fault(403,'لا تملك صلاحية المزامنة لهذا الفرع.');
    $storage=$ctx->db->config['storage'];$stop=dirname($storage).'/.branch-sync-stop';
    if(file_exists($stop)||is_link($stop))throw new Fault(503,'خدمات الخادم في مرحلة الإيقاف.');
    $lock=BranchSyncRunLock::acquire($storage);
    if(!$lock)throw new Fault(503,'المزامنة تعمل الآن، أعد المحاولة بعد قليل.');
    try{
        if(file_exists($stop)||is_link($stop))throw new Fault(503,'خدمات الخادم في مرحلة الإيقاف.');
        return $runtime->sender()->synchronize(1);
    }
    finally{BranchSyncRunLock::release($lock);}
}

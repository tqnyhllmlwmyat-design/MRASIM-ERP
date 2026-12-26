<?php
declare(strict_types=1);
require_once __DIR__.'/BranchRuntimeIdentity.php';

/** Legacy workflows may never treat a distributed store as a standalone writer.
 * A staged seed or durable activation/fence marker wins over missing config.
 * Normal distributed bootstrap is separate and must explicitly prove authority. */
final class BranchRuntimeBarrier
{
    public static function durableMarker(Database $db):bool
    {
        if(!$db->mysql)return false;
        return $db->one("SELECT id FROM audit_events WHERE
            created_actor IN ('sync-center-fence:v1','system:fresh-seed','sync-local-credential:v1','sync-activation-grant:v1','sync-local-activation:v1','sync-local-activation-proof:v1','sync-local-runtime-activation:v1')
            OR SUBSTR(result_code,1,19)='BRANCH_CENTER_FENCE'
            OR SUBSTR(result_code,1,26)='BRANCH_FRESH_SEED_IMPORTED'
            OR (SUBSTR(result_code,1,23)='BRANCH_LOCAL_CREDENTIAL'
                AND NOT (result_code='BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1' AND event_kind='DOMAIN_ACTION' AND SUBSTR(created_actor,1,5)='user:'))
            OR SUBSTR(result_code,1,19)='BRANCH_GRANT_STAGED'
            OR SUBSTR(result_code,1,23)='BRANCH_LOCAL_ACTIVATION'
            OR SUBSTR(result_code,1,21)='BRANCH_LOCAL_ACCEPTED'
            OR SUBSTR(result_code,1,27)='BRANCH_LOCAL_RUNTIME_ACTIVE'
            LIMIT 1")!==null;
    }
    public static function assertStandalone(Database $db):void
    {
        if(BranchRuntimeIdentity::exists($db->config)||self::durableMarker($db))
            throw new Fault(503,'يتطلب هذا الخادم التحقق من مرجعية المزامنة المستقلة؛ المسار التقليدي غير متاح.');
    }
}

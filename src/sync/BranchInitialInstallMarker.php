<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';

/**
 * Exact non-authorizing schema-install receipt produced by initializeMrasim's
 * genuine non-demo LOCAL Windows setup. This is not a migration, activation,
 * topology or write-authority proof. Only its one validated row ID may be
 * excluded from otherwise unchanged migration-history rejection.
 */
final class BranchInitialInstallMarker
{
    private const ACTOR='setup:install';

    private static function fail():never
    {
        throw new Fault(409,'Native initial schema install evidence is invalid or ambiguous; verified recovery required.');
    }

    /** Raw binary audit ID, or null for a store not created by native setup. */
    public static function verifiedId(Database $db,string $org):?string
    {
        if(strlen($org)!==16)self::fail();
        $root=$db->get('org_units',$org);
        if(!$root||$root['id']!==$org||$root['org_id']!==$org||$root['unit_kind']!=='ORG'||$root['parent_id']!==null||$root['state']!=='ACTIVE')self::fail();
        // A missing/changed marker for a native-created root is not acceptable.
        // Other established engineering stores preserve the prior no-marker
        // behavior; they still face all normal migration/business guards.
        $rows=$db->all("SELECT * FROM audit_events WHERE org_id=? AND created_actor=? AND event_kind='MIGRATION_EVENT' LIMIT 2",
            [bytes($org),self::ACTOR]);
        if(!$rows){
            if($root['created_actor']===self::ACTOR)self::fail();
            return null;
        }
        if(count($rows)!==1||$root['created_actor']!==self::ACTOR)self::fail();
        $r=$rows[0];$details=['action'=>'schema.install','table_count'=>count(MRASIM_ENTITIES)];
        $actual=unpackJson($r['event_details']);$a=$actual;$b=$details;ksort($a);ksort($b);
        if($a!==$b||$r['org_id']!==$org||$r['unit_id']!==$org||$r['created_actor']!==self::ACTOR||$r['event_kind']!=='MIGRATION_EVENT')self::fail();
        foreach(['entity_code','entity_id','record_version','snapshot_schema_version','before_state','after_state','changed_fields','previous_change_digest','effective_context','request_id','dedupe_key','command_digest','result_code','reason_code'] as $field)
            if($r[$field]!==null)self::fail();
        foreach(['id','org_id','unit_id','trace_id'] as $field)
            if(!is_string($r[$field])||strlen($r[$field])!==16)self::fail();
        $at=$r['occurred_at'];
        if(!is_string($at)||preg_match('/\A[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}\z/D',$at)!==1||$root['created_at']>$at||$r['created_at']<$at)self::fail();
        // The native receipt precedes subsequent owner/staff/business activity
        // in this organization. A replacement generated after later activity
        // must not be accepted as a fresh initial installation.
        if($db->one("SELECT id FROM audit_events WHERE org_id=? AND occurred_at<? AND created_actor<>? LIMIT 1",
            [bytes($org),$at,self::ACTOR])!==null)self::fail();
        // Reconstruct only the exact audit() input shape from Seed.php; never
        // accept a generic actor or a user-supplied claimed schema marker.
        $input=['id'=>hex($r['id']),'org_id'=>hex($org),'unit_id'=>hex($org),'event_kind'=>'MIGRATION_EVENT','event_details'=>$details,'trace_id'=>hex($r['trace_id']),'occurred_at'=>$at];
        ksort($input);
        if(!is_string($r['event_digest'])||strlen($r['event_digest'])!==32||!hash_equals($r['event_digest'],hash('sha256',packJson([self::ACTOR,$input]),true)))self::fail();
        $policy=unpackJson($root['booking_policy']);
        if(($policy['is_demo']??null)!==false||($policy['deployment_mode']??null)!=='local')self::fail();
        // Native setup creates one original direct branch and the protected
        // active root OWNER before emitting schema.install. Check their
        // recorded creation scope/time; later normal branch/staff creation is
        // permitted by existing business and command freshness guards.
        $branches=$db->all("SELECT id,created_at FROM org_units WHERE org_id=? AND parent_id=? AND unit_kind='BRANCH' AND created_actor=? LIMIT 2",
            [bytes($org),bytes($org),self::ACTOR]);
        if(count($branches)!==1||$branches[0]['created_at']>$at)self::fail();
        $owners=$db->all("SELECT g.id FROM role_grants g JOIN roles r ON r.org_id=g.org_id AND r.id=g.role_id
            JOIN users u ON u.id=g.user_id JOIN role_permissions p ON p.org_id=r.org_id AND p.role_id=r.id AND p.permission_code='*' AND p.state='ENABLED'
            WHERE g.org_id=? AND g.unit_id=? AND g.created_actor=? AND g.created_at<=? AND g.state='ACTIVE' AND g.audience='STAFF' AND g.scope_mode='SUBTREE'
              AND g.supplier_id IS NULL AND g.parent_grant_id IS NULL AND r.role_code='OWNER' AND r.is_protected=1 AND r.state='ACTIVE'
              AND r.created_actor=? AND r.created_at<=? AND u.created_actor=? AND u.created_at<=? AND u.state='ACTIVE' LIMIT 2",
            [bytes($org),bytes($org),self::ACTOR,$at,self::ACTOR,$at,self::ACTOR,$at]);
        if(count($owners)!==1)self::fail();
        foreach([$org,$branches[0]['id']] as $unit){
            $creation=$db->one("SELECT id FROM audit_events WHERE org_id=? AND entity_id=? AND entity_code='T01' AND record_version=1 AND event_kind='INSERT' AND created_actor=? AND occurred_at<=?",
                [bytes($org),bytes($unit),self::ACTOR,$at]);
            if(!$creation)self::fail();
        }
        return $r['id'];
    }
}

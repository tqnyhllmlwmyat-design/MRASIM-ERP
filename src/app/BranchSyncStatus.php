<?php
declare(strict_types=1);

/** Read-only local status. Staged evidence never grants authority or proves liveness. */
function branchSyncStatus(Context $ctx):?array
{
    $org=$ctx->org['id'];
    $db=$ctx->db;
    $runtime=class_exists('BranchRuntimeBootstrap')?BranchRuntimeBootstrap::verifiedFor($db):null;
    $localBranch=$runtime?->mode()==='BRANCH_ACTIVE'?requireId($runtime->identity()->partition()):null;
    // Only a verified, dedicated branch runtime may expose its own queue to
    // a branch-scoped user. Other stores retain organization-level privacy.
    if($localBranch!==null){
        if(!$ctx->can('settings',$localBranch)&&!$ctx->can('bookings',$localBranch))return null;
    }elseif(!$ctx->can('settings',$org))return null;
    $ctx->signedIn();
    $nodes=[];$authority=[];
    $validId=static fn($v):bool=>is_string($v)&&preg_match('/\A[a-f0-9]{32}\z/D',$v)===1;
    $staged=static fn($d):bool=>is_array($d)&&($d['state']??null)==='STAGED'&&($d['write_authority']??null)===false&&($d['replication_enabled']??null)===false;
    $branchName=static function($unit)use($ctx){
        return $ctx->units[$unit]['display_name']??'';
    };
    $records=$db->all("SELECT unit_id,entity_id,result_code,created_actor,
        CASE WHEN result_code='BRANCH_AUTHORITY_STAGED_V1' THEN JSON_EXTRACT(event_details,'$.summary')
             ELSE JSON_REMOVE(event_details,'$.public_key') END AS event_details,
        occurred_at,reason_code FROM audit_events
        WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND result_code IN ('BRANCH_NODE_STAGED','BRANCH_AUTHORITY_STAGED_V1')
        ORDER BY occurred_at ASC,id ASC",[bytes($org)]);
    foreach($records as $r){
        $d=unpackJson($r['event_details']);
        if($r['result_code']==='BRANCH_NODE_STAGED'){
            $unit=$d['branch']??null;$node=$d['node']??null;
            if(!$staged($d)||!$validId($unit)||!$validId($node)||($d['org']??null)!==hex($org)||hex($r['unit_id'])!==$unit||
                hex($r['entity_id'])!==$node||($ctx->units[$unit]['unit_kind']??null)!=='BRANCH')continue;
            $nodes[$node]=['node'=>$node,'branch'=>$unit,'branch_name'=>$branchName($unit),'state'=>'STAGED',
                'write_authority'=>false,'replication_enabled'=>false,'recorded_at'=>$r['occurred_at']];
        }else{
            $s=$d;
            if(!$staged($s)||$r['created_actor']!=='sync-authority-state:v1')continue;
            $unit=$s['partition']??null;$node=$s['node']??null;$revision=$s['revision']??null;$epoch=$s['epoch']??null;
            if(!$validId($unit)||!$validId($node)||($s['org']??null)!==hex($org)||hex($r['unit_id'])!==$unit||hex($r['entity_id'])!==$node||
                !isset($ctx->units[$unit])||!is_int($revision)||$revision<1||$revision>2147483647||!is_int($epoch)||$epoch<1||$epoch>2147483647||
                $r['reason_code']!==sprintf('%010d',$revision))continue;
            if(isset($authority[$node])&&$authority[$node]['revision']>=$revision)continue;
            $authority[$node]=['node'=>$node,'partition'=>$unit,'branch_name'=>$branchName($unit),'state'=>'STAGED',
                'revision'=>$revision,'epoch'=>$epoch,'write_authority'=>false,'replication_enabled'=>false,'recorded_at'=>$r['occurred_at']];
        }
    }
    // Only aggregate immutable metadata. Never select/decrypt the queued packet or receipt here.
    $q=$db->one("SELECT COUNT(*) AS queued,
        COALESCE(SUM(CASE WHEN EXISTS(SELECT 1 FROM audit_events d WHERE d.org_id=q.org_id AND d.unit_id=q.unit_id
            AND d.created_actor=q.created_actor AND d.entity_id=q.entity_id AND d.reason_code=q.reason_code
            AND d.event_kind='MIGRATION_EVENT' AND d.result_code='BRANCH_BATCH_OUT_DELIVERED_V1') THEN 1 ELSE 0 END),0) AS acknowledged
        FROM audit_events q WHERE q.org_id=? AND q.event_kind='MIGRATION_EVENT' AND q.result_code='BRANCH_BATCH_OUT_PENDING_V1'
        AND q.created_actor LIKE 'sync-outbox:%'",[bytes($org)]);
    $receipt=$db->one("SELECT MAX(d.occurred_at) AS last_receipt_at FROM audit_events d
        WHERE d.org_id=? AND d.event_kind='MIGRATION_EVENT' AND d.result_code='BRANCH_BATCH_OUT_DELIVERED_V1' AND d.created_actor LIKE 'sync-outbox:%'
        AND EXISTS(SELECT 1 FROM audit_events q WHERE q.org_id=d.org_id AND q.unit_id=d.unit_id AND q.created_actor=d.created_actor
            AND q.entity_id=d.entity_id AND q.reason_code=d.reason_code AND q.event_kind='MIGRATION_EVENT' AND q.result_code='BRANCH_BATCH_OUT_PENDING_V1')",
        [bytes($org)]);
    $in=$db->one("SELECT COUNT(*) AS applied,MAX(occurred_at) AS last_applied_at FROM audit_events
        WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND result_code='BRANCH_BATCH_APPLIED_V1' AND created_actor LIKE 'sync-inbox:%'",[bytes($org)]);
    $queued=(int)($q['queued']??0);$acked=(int)($q['acknowledged']??0);
    $stop=$db->config['storage']??null;
    $stopping=is_string($stop)&&(file_exists(dirname($stop).'/.branch-sync-stop')||is_link(dirname($stop).'/.branch-sync-stop'));
    $manual=$localBranch!==null&&!$stopping&&$runtime->leaseExpiry()>time();
    // The latest authenticated applied projection is local evidence, not a
    // claim of continuous center connectivity or unchanged remote settings.
    $policy=$localBranch===null?null:$runtime->sender()->policyStatus();
    $journal=$db->one("SELECT COUNT(*) AS attempts,MAX(occurred_at) AS last_attempt_at,
        COALESCE(SUM(CASE WHEN result_code IN ('BRANCH_SYNC_ATTEMPT_RETRY','BRANCH_SYNC_RUNTIME_RETRY') THEN 1 ELSE 0 END),0) AS retries,
        MAX(CASE WHEN result_code IN ('BRANCH_SYNC_ATTEMPT_ACKNOWLEDGED','BRANCH_SYNC_RUNTIME_SUCCESS') THEN occurred_at ELSE NULL END) AS last_success_at
        FROM audit_events WHERE org_id=? AND (result_code LIKE 'BRANCH_SYNC_ATTEMPT_%' OR result_code LIKE 'BRANCH_SYNC_RUNTIME_%')",
        [bytes($org)]);
    return ['connection'=>'UNKNOWN','attempt_history'=>['records'=>(int)($journal['attempts']??0),'last_attempt_at'=>$journal['last_attempt_at']??null,
        'last_success_at'=>$journal['last_success_at']??null],
        'runtime_active' =>$runtime!==null,'manual_sync_allowed'=>$manual,'mode'=>$runtime?->mode()??'STAGING_ONLY',
        'local_partition'=>$localBranch===null?null:hex($localBranch),'local_node'=>$runtime?->identity()->node(),
        'lease_expires_at'=>$runtime?->leaseExpiry()===null?null:utc($runtime->leaseExpiry()),
        'global_policy'=>$policy,'nodes'=>array_values($nodes),'authority'=>array_values($authority),
        'outbox'=>['queued'=>$queued,'pending'=>$queued-$acked,'acknowledged'=>$acked,'last_receipt_at'=>$receipt['last_receipt_at']??null],
        'inbox'=>['applied'=>(int)($in['applied']??0),'last_applied_at'=>$in['last_applied_at']??null],
        'errors'=>['recorded_retries'=>(int)($journal['retries']??0),'historical_coverage'=>'SINCE_JOURNAL_INTRODUCED']];
}

/** Keep private transport/authentication wire out of the ordinary audit screen too.
 * The durable evidence remains in the DB; this is presentation redaction only. */
function branchSyncSafeAudit(array $row):array
{
    $v=safeRow('audit_events',$row);$result=$v['result_code']??'';
    if(is_string($result)&&str_starts_with($result,'BRANCH_')){
        $v['event_details']=['event'=>$result,'evidence'=>'LOCAL_JOURNAL'];
        // Do not expose arbitrary historical after/before snapshots on these internal events.
        unset($v['before_state'],$v['after_state'],$v['effective_context'],$v['changed_fields']);
    }
    return $v;
}

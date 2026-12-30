<?php
declare(strict_types=1);

/**
 * Build 47 projection and command gateway. Never accept whole-table snapshots
 * or claim persistence when only a client-side mutation/audit has occurred.
 */
final class ModularBridge
{
    public const BUILD_VERSION = '48.0.0-modular-sql';
    // Do not collapse the two existing Yemeni monetary units during migration.
    public const SUPPORTED_CURRENCIES = ['YER-OLD','YER-NEW','SAR','USD'];
    // Explicit command allowlist; all authorization and state transitions are
    // enforced by the same transactional domain handlers as the legacy portals.
    private const COMMANDS = [
        'org.update','settings.setup','branch.save','branch.move','catalog.save',
        'catalog.typeSave','catalog.typeDelete','catalog.categorySave','catalog.categoryDelete',
        'catalog.mediaCover','catalog.mediaArchive','catalog.mediaTheme','supplier.save','supplier.beneficiary',
        'role.save','grant.save','grant.revoke','user.state','auth.invite','notification.read',
        'settings.channels','attachment.upload','finance.account','backup.create','backup.verify','branch.remoteBookingMode',
        'booking.create','booking.createHold','booking.acceptHold','booking.edit','booking.submit','booking.review','booking.unavailable',
        'booking.alternative','booking.respond','booking.hold','booking.release','booking.approve','booking.confirm',
        'booking.move','booking.cancel','booking.start','booking.close','booking.linkClient',
        'calendar.block','calendar.release','document.create','document.edit','document.issue','document.accept',
        'document.revise','document.void','work.requirements','work.create','work.complaint','work.edit',
        'work.issue','work.respond','work.progress','work.internalLine','work.taskBlock','work.addLine','work.removeLine','work.submit','work.inspect','work.check','work.recordDamage',
        'work.exception','work.reassign','work.return','work.complete','work.close','work.cancel',
        'finance.receive','finance.verify','finance.approve','finance.execute','finance.cancel','finance.expense',
        'finance.advance','finance.staffBeneficiary','finance.staffAdvance','finance.staffSettle','finance.manual','finance.opening','finance.credit','finance.reverse','finance.transfer','finance.cashClose','finance.beneficiary',
        'finance.refund','finance.depositRefund','finance.depositDeduct','finance.apply','finance.payout','finance.offset',
        'approval.decide','approval.approve','approval.reject','approval.return','complaint.save',
        'customer.save','sync.ackConflict','settings.runtime','settings.diagnostic','document.createIssue','document.reviseIssue','document.verifyDigest','document.invoiceSources',
    ];

    public static function requireStaff(Context $ctx): void
    {
        $ctx->signedIn();
        if (!array_filter($ctx->grants, static fn(array $g): bool => $g['audience'] === 'STAFF')) {
            throw new Fault(403, 'هذه الواجهة مخصصة لموظفي الإدارة المصرح لهم فقط.');
        }
    }

    public static function verifyCsrf(string $headerToken): void
    {
        $expected = (string)($_SESSION['csrf'] ?? '');
        if ($expected === '' || !hash_equals($expected, $headerToken)) {
            throw new Fault(419, 'انتهت صلاحية الطلب. حدّث الصفحة.');
        }
    }

    public static function health(Context $ctx): array
    {
        self::requireStaff($ctx);
        $ctx->must('settings');
        $rows = $ctx->db->mysql
            ? $ctx->db->all('SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()')
            : $ctx->db->all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
        $names = array_column($rows, 'name');
        return [
            'build'=>self::BUILD_VERSION, 'driver'=>$ctx->db->mysql ? 'mysql' : 'sqlite',
            'table_count'=>count($names), 'core_23_ready'=>!array_diff([...array_keys(MRASIM_ENTITIES),'complaints','sync_conflicts'],$names),
            'complaints_table'=>in_array('complaints',$names,true), 'sync_conflicts_table'=>in_array('sync_conflicts',$names,true),
            'live_branch_sync_ready'=>in_array('mrasim_booking_intents_v1',$names,true),
            'supported_currencies'=>self::SUPPORTED_CURRENCIES, 'server_time_utc'=>utc(),
        ];
    }

    public static function readDb(Context $ctx): array
    {
        self::requireStaff($ctx);
        // This original projection enforces branch and role scope, redacts
        // private fields and preserves the existing portal/domain semantics.
        $state = stateFor($ctx);
        $session = $state['session'];
        $org = $state['org'];
        $units = array_values($state['branches']);
        $units=array_values(array_filter($units,static fn($u)=>$u['id']!==$org['id']));
        array_unshift($units,$org);
        foreach ($units as &$u) { $u['name'] = $u['display_name'] ?? ''; $u['code'] = $u['unit_code'] ?? ''; }
        unset($u);
        foreach ($units as &$u) if ($u['unit_kind']==='ORG' && isset($u['approval_policy'])) $u['approval_policy']['server_mail_enabled']=(bool)($ctx->db->config['mail_enabled']??false);
        unset($u);
        $users = array_values($state['users']);
        $customerIds = array_filter(array_column($state['bookings'],'customer_user_id'));
        $customers = modularCustomers($ctx,$state);
        $items = array_values($state['items']);
        foreach ($items as &$i) {
            $i['attributes'] = $i['price_rules']['attributes'] ?? [];
            $i['category'] = $i['price_rules']['category'] ?? '';
            $i['offering'] = $i['price_rules']['offering'] ?? '';
        }
        unset($i);
        $types=modularCatalogTypes($org);
        $categories=modularCatalogCategories($org,$items);
        $media=modularCatalogMedia($items,$state['attachments'],$org);
        $bookings=modularBookings($ctx,$state['bookings']);
        $suppliers = array_values($state['suppliers']);
        foreach ($suppliers as &$s) {
            $s['name']=$s['supplier_name']??'';$s['code']=$s['supplier_code']??'';
            $c=$s['business_contact']??[];
            foreach(['city','contact_person','category_id','currency_code','payment_terms_days'] as $field)$s[$field]=$c[$field]??null;
            $s['phone_e164']=$c['phone']??'';$s['currency_code']??=$org['default_currency'];
            $s['portal_enabled']=(bool)array_filter($state['grants'],static fn($g)=>($g['supplier_id']??null)===$s['id']&&($g['state']??null)==='ACTIVE');
        }
        unset($s);
        $complaints = self::scopedRows($ctx, 'complaints', ['bookings','operations','inspect','audit']);
        $bookingMap=array_column($bookings,null,'id');
        foreach ($complaints as &$c) {
            $c['ticket_no']=$c['complaint_no']; [$c['title'],$c['description']]=array_pad(explode("\n",$c['summary'],2),2,'');
            $c['customer_id']=$c['customer_user_id']; $c['due_at']=$c['sla_due_at'];
            $c['resolution_summary']=$c['resolution_note'];
            $resolution=unpackJson($c['resolution_note']);
            if(($resolution['schema']??null)==='MRASIM_COMPLAINT_RESOLUTION_V1'){
                $c['root_cause']=$resolution['root_cause']??'';
                $c['resolution_summary']=$resolution['summary']??'';
                $c['compensation']=$resolution['compensation_proposed']??'NONE';
            }
            $c['booking_no']=$bookingMap[$c['booking_id']]['booking_no']??'—';
            $c['customer_name']=$bookingMap[$c['booking_id']]['customer_name']??'—';
            $c['state']=match($c['state']){'IN_PROGRESS'=>'INVESTIGATING','ESCALATED'=>'AWAITING_CUSTOMER',default=>$c['state']};
        }
        unset($c);
        $conflicts = self::scopedRows($ctx, 'sync_conflicts', ['settings','audit']);
        foreach ($conflicts as &$c) {
            $local=is_array($c['local_payload'])?$c['local_payload']:unpackJson($c['local_payload']);
            $remote=is_array($c['remote_payload'])?$c['remote_payload']:unpackJson($c['remote_payload']);
            unset($c['local_payload'],$c['remote_payload']);
            $c['entity_type']=$c['entity_code'];$c['status']=match($c['state']){'OPEN'=>'OPEN','DISMISSED'=>'ACKNOWLEDGED',default=>'RESOLVED'};
            $c['attempts']=(int)($local['attempts']??1);
            $c['batch_sha256']=$remote['sha256']??null;
            $c['field_diffs']=[['field'=>'sequence','local_val'=>$c['local_version'],'remote_val'=>$c['remote_version']]];
            foreach(array_slice($remote['changes']??[],0,50) as $change){
                if(!is_array($change)||!isset($change['table'],$change['id'],$change['op'],$change['before_version'],$change['after_version']))continue;
                $c['field_diffs'][]=['field'=>$change['table'].':'.$change['id'].' '.$change['op'],
                    'local_val'=>$change['before_version'],'remote_val'=>$change['after_version']];
            }
            $c['local_updated_at']=$local['last_attempt_at']??$c['created_at'];$c['remote_updated_at']=$c['created_at'];
        }
        $queue=[];
        if(is_array($state['branch_sync'])&&$state['branch_sync']['runtime_active']){
            $rows=$ctx->db->all("SELECT q.id,q.unit_id,q.entity_id,q.reason_code,q.occurred_at,
                EXISTS(SELECT 1 FROM audit_events d WHERE d.org_id=q.org_id AND d.unit_id=q.unit_id AND d.created_actor=q.created_actor AND d.entity_id=q.entity_id AND d.reason_code=q.reason_code AND d.event_kind='MIGRATION_EVENT' AND d.result_code='BRANCH_BATCH_OUT_DELIVERED_V1') AS acked
                FROM audit_events q WHERE q.org_id=? AND q.event_kind='MIGRATION_EVENT' AND q.result_code='BRANCH_BATCH_OUT_PENDING_V1' AND q.created_actor LIKE 'sync-outbox:%' ORDER BY acked ASC,q.occurred_at DESC LIMIT 500",[bytes($ctx->org['id'])]);
            foreach($rows as $q){
                if(!$ctx->can('settings',$q['unit_id'])&&!$ctx->can('bookings',$q['unit_id']))continue;
                $queue[]=['id'=>hex($q['id']),'unit_id'=>hex($q['unit_id']),'entity_id'=>hex($q['entity_id']),
                    'entity_type'=>'BRANCH_BATCH','operation'=>'DELIVERY','status'=>(int)$q['acked']?'SYNCED':'PENDING',
                    'idempotency_key'=>$q['reason_code'],'payload_summary'=>'دفعة موقعة — لا تعرض البيانات الداخلية',
                    'created_at'=>$q['occurred_at'],'last_error'=>null,'attempts'=>null];
            }
        }
        $diagnostics=[];
        foreach($state['audit'] as $a){
            if(($a['result_code']??'')!=='DIAGNOSTIC_RUN')continue;
            $r=$a['event_details']['result']??null;if(!is_array($r))continue;
            $diagnostics[]=['id'=>$a['id'],'ran_at'=>$a['occurred_at'],'ran_by'=>$a['created_actor'],
                'unit_id'=>$a['unit_id'],'server_mode'=>$r['driver'],'overall_status'=>$r['database']&&$r['storage_writable']?'WARN':'FAIL',
                'modules_expected'=>35,'modules_loaded'=>null,'screens_expected'=>49,'screens_mounted'=>null,
                'tb_balanced'=>null,'orphan_count'=>null,'duration_ms'=>null,'checks'=>[
                    ['id'=>'DB','category'=>'الخادم','title'=>'اتصال SQL','status'=>$r['database']?'PASS':'FAIL','metric'=>$r['driver'],'detail'=>'استعلام خادمي SELECT 1'],
                    ['id'=>'STORAGE','category'=>'الخادم','title'=>'قابلية الكتابة','status'=>$r['storage_writable']?'PASS':'FAIL','metric'=>$r['php'],'detail'=>'فحص مجلد البيانات']
                ]];
        }
        unset($c);
        $runtime=[];
        foreach ($ctx->units as $u) {
            if (!$ctx->can('settings',$u['id'])) continue;
            $policy=is_array($u['runtime_policy']??null)?$u['runtime_policy']:unpackJson($u['runtime_policy']??null);
            $runtime[]=['id'=>hex($u['id']),'unit_id'=>hex($u['id']),'unit_code'=>$u['unit_code'],
                'unit_name'=>$u['display_name'],'mode'=>$policy['mode']??null,'row_version'=>(int)$u['row_version']];
        }
        $approvals=$state['approvals'];
        $workRows=$state['workOrders'];$workLines=$state['workLines'];
        $wm=array_column($workRows,null,'id');$lm=array_column($workLines,null,'id');
        $userMap=array_column($users,null,'id');$beneficiaries=[];
        foreach($approvals as &$ap){
            $ap['maker_user_id']=$ap['requested_by_user_id'];$ap['maker_name']=$userMap[$ap['maker_user_id']]['display_name']??'—';
            $ap['title']=$ap['request_summary']['title']??$ap['decision_kind'];
            $ap['payload']=$ap['request_summary'];$ap['note']=$ap['reason']??'';
            $ap['target_id']=$ap['target_operation_id']??$ap['target_supplier_id']??$ap['target_booking_id']??$ap['target_line_id']??$ap['target_document_id'];
            $ap['entity_ref']=$ap['target_id'];$ap['amount']=$ap['authorized_amount']??0;
            if(isset($lm[$ap['target_line_id']])){
                $line=$lm[$ap['target_line_id']];$ap['target_id']=$ap['entity_ref']=$line['work_order_id'];
                $ap['booking_id']=$wm[$line['work_order_id']]['booking_id']??null;
            }
        }unset($ap);
        foreach($suppliers as $s){
            $pending=array_values(array_filter($approvals,static fn($a)=>$a['decision_kind']==='BENEFICIARY_CHANGE'&&$a['state']==='PENDING'&&$a['target_supplier_id']===$s['id']));
            if(!$s['beneficiary_mask']&&!$pending)continue;
            $beneficiaries[]=['id'=>$s['id'],'owner_id'=>$s['id'],'owner_kind'=>'SUPPLIER','owner_name'=>$s['name'],
                'unit_id'=>$s['managing_unit_id'],'currency_code'=>$s['currency_code'],'account_mask'=>$s['beneficiary_mask'],
                'state'=>$pending?'PENDING_APPROVAL':'ACTIVE','is_default'=>true,'row_version'=>$s['row_version'],
                'beneficiary_version'=>$s['beneficiary_version'],'beneficiary_verified_at'=>$s['beneficiary_verified_at'],
                'holder_name'=>$s['name'],'pending_change'=>$pending?['approval_id'=>$pending[0]['id'],'to_mask'=>$pending[0]['request_summary']['beneficiary_mask']??'']:null];
        }
        $grants=array_column($state['grants'],null,'id');$latest=[];
        foreach($approvals as $a){
            $body=$a['request_summary'];
            if($a['decision_kind']!=='BENEFICIARY_CHANGE'||($body['purpose']??null)!=='STAFF_BENEFICIARY'||!in_array($a['state'],['APPROVED','PENDING'],true))continue;
            $g=$grants[$a['target_grant_id']]??null;
            if(!$g||$g['state']!=='ACTIVE'||(int)$g['row_version']!==(int)$a['target_version'])continue;
            $key=$a['unit_id'].'|'.$body['staff_user_id'].'|'.$a['currency_code'].'|'.$a['state'];
            if(!isset($latest[$key])||strcmp($latest[$key]['created_at'],$a['created_at'])<0)$latest[$key]=$a;
        }
        foreach($latest as $a){
            $b=$a['request_summary'];$u=$userMap[$b['staff_user_id']]??[];
            $beneficiaries[]=['id'=>$a['id'],'owner_id'=>$b['staff_user_id'],'owner_kind'=>$b['owner_kind'],'owner_name'=>$u['display_name']??'—',
                'unit_id'=>$a['unit_id'],'currency_code'=>$a['currency_code'],'account_mask'=>$b['account_mask'],'account_hash'=>$b['account_hash'],
                'holder_name'=>$b['holder_name'],'channel_id'=>$b['channel_id'],'channel_name'=>$b['channel_id'],
                'state'=>$a['state']==='APPROVED'?'ACTIVE':'PENDING_APPROVAL','is_default'=>$a['state']==='APPROVED',
                'row_version'=>$a['row_version'],'beneficiary_version'=>$a['row_version'],'beneficiary_verified_at'=>$a['decided_at'],
                'pending_change'=>$a['state']==='PENDING'?['approval_id'=>$a['id'],'to_mask'=>$b['account_mask']]:null];
        }
        foreach($workLines as &$line){
            $related=array_filter($approvals,static fn($a)=>$a['target_line_id']===$line['id']&&$a['decision_kind']==='DELIVERY_ACCEPT');
            $line['submitted_quantity']=array_sum(array_map(static fn($a)=>(float)($a['submitted_quantity']??0),array_filter($related,static fn($a)=>$a['state']==='PENDING')));
            $line['accepted_quantity']=array_sum(array_map(static fn($a)=>(float)($a['accepted_quantity']??0),array_filter($related,static fn($a)=>in_array($a['state'],['APPROVED','PARTIAL'],true))));
            $line['line_total']=(float)$line['quantity_ordered']*(float)$line['agreed_unit_cost'];
            $line['currency_code']=$wm[$line['work_order_id']]['currency_code']??null;
            if($line['line_kind']==='DAMAGE'){
                foreach($state['attachments'] as $proof)if(($proof['target_work_line_id']??null)===$line['id']&&$proof['file_purpose']==='DAMAGE_PROOF'&&$proof['state']==='CLEAN'){$line['damage_proof_id']=$proof['id'];break;}
            }
        }unset($line);
        $internalTasks=[];
        foreach($workRows as &$w){
            $w['booking_no']=$w['booking_ref'];$lines=array_values(array_filter($workLines,static fn($l)=>$l['work_order_id']===$w['id']));
            $w['ordered_amount']=array_sum(array_column($lines,'line_total'));
            $w['submitted_amount']=array_sum(array_map(static fn($l)=>(float)$l['submitted_quantity']*(float)$l['agreed_unit_cost'],$lines));
            $w['accepted_amount']=array_sum(array_map(static fn($l)=>(float)$l['accepted_quantity']*(float)$l['agreed_unit_cost'],$lines));
            if($w['work_kind']==='INTERNAL_TASK'){
                $t=$w;$t['state']=match($w['state']){'ISSUED','DRAFT'=>'TODO','CLOSED','DELIVERED'=>'DONE','RETURNED'=>'BLOCKED',default=>$w['state']};
                $t['notes']=$w['specification'];$t['department']=$w['task_department']??'';$t['priority']=$w['task_priority']??'NORMAL';
                $t['required_for_closure']=(bool)array_filter($lines,static fn($l)=>$l['is_required']);
                $t['checklist']=array_map(static fn($l)=>['id'=>$l['id'],'text'=>$l['description'],'done'=>in_array($l['state'],['ACCEPTED','CLOSED'],true)],$lines);
                $internalTasks[]=$t;
            }
        }unset($w);
        $documents=$state['documents'];
        foreach($documents as &$doc){
            $doc['doc_no']=$doc['document_no']??'—';$doc['group_id']=$doc['series_id'];$doc['version']=$doc['revision_no'];
            $doc['booking_no']=$doc['booking_ref']??'';$doc['valid_until']=substr($doc['due_at']??'',0,10);
            $doc['terms_text']=$doc['terms_snapshot']['terms']??'';$doc['notes']=$doc['terms_text'];
            $doc['seal_hash']=$doc['content_digest']??null;$doc['seal_short']=substr($doc['seal_hash']??'',0,12);
            $doc['signed_at']=$doc['accepted_at']??null;
            $doc['deposit_amount']=$doc['terms_snapshot']['deposit_required']??0;
        }unset($doc);
        $docLines=$state['documentLines'];
        foreach($docLines as &$line){$line['description']=$line['description_snapshot'];$line['qty']=$line['quantity'];$line['total']=$line['net_amount'];}unset($line);
        $cashCloses=[];$operations=$state['operations'];$ledger=$state['ledger'];
        // Receipt metadata is an immutable domain event, not a posting date or proof of payment.
        $receiptMeta=[];
        foreach($ctx->db->all("SELECT entity_id,result_code,event_details FROM audit_events WHERE org_id=? AND result_code IN ('RECEIPT_CAPTURE_V1','RECEIPT_MATCH_V1') ORDER BY occurred_at,id",[bytes($ctx->org['id'])]) as $event){
            if(!$event['entity_id'])continue;
            $receiptMeta[hex($event['entity_id'])][$event['result_code']]=unpackJson($event['event_details']);
        }
        foreach($operations as &$op){
            $op['maker_user_id']=$op['requested_by_user_id']??null;
            if(array_key_exists('receipt_metadata',$op)){
                $capture=$op['receipt_metadata']??($receiptMeta[$op['id']]['RECEIPT_CAPTURE_V1']??[]);
                foreach(['transaction_date','proof_reference','notes','match_note'] as $f)if(isset($capture[$f]))$op[$f]=$capture[$f];
                if(!isset($op['match_note'])&&isset($receiptMeta[$op['id']]['RECEIPT_MATCH_V1']['match_note']))$op['match_note']=$receiptMeta[$op['id']]['RECEIPT_MATCH_V1']['match_note'];
                unset($op['receipt_metadata']);
            }
            $op['target_account_id']=$op['counter_fund_account_id']??null;
            $op['journal_id']=$op['state']==='POSTED'?$op['id']:null;$op['booking_no']=$op['booking_ref'];
            foreach($documents as $d)if(($d['operation_id']??null)===$op['id']){$op['voucher_no']=$d['document_no'];if(isset($d['terms_snapshot']['transaction_date']))$op['transaction_date']=$d['terms_snapshot']['transaction_date'];break;}
            if(!empty($op['staff_user_id'])){
                $op['custodian_user_id']=$op['staff_user_id'];$op['custodian_name']=$userMap[$op['staff_user_id']]['display_name']??'—';
                $op['advance_id']=$op['op_kind']==='STAFF_ADVANCE'?$op['id']:$op['source_op_id'];
            }
            foreach($approvals as $ap)if(($ap['target_operation_id']??null)===$op['id']){
                $summary=$ap['request_summary'];
                foreach(['due_date','advance_amount','expense_amount','lines','transaction_date'] as $key)if(isset($summary[$key]))$op[$key]=$summary[$key];
                if(isset($op['expense_amount'])){$op['cash_return_amount']=max(0,(float)$op['advance_amount']-(float)$op['expense_amount']);$op['cash_topup_amount']=max(0,(float)$op['expense_amount']-(float)$op['advance_amount']);$op['settlement_case']=$op['cash_return_amount']>0?'RETURN':($op['cash_topup_amount']>0?'TOPUP':'EXACT');}
                $op['purpose']=$summary['reason']??'';$op['notes']=$ap['request_summary']['reason']??'';$op['reason']=$op['notes'];
                $op['maker_user_id']=$ap['requested_by_user_id'];$op['requested_by_user_id']=$ap['requested_by_user_id'];$op['decided_by_user_id']=$ap['decided_by_user_id'];$op['subject_digest']=$ap['subject_digest'];
                $op['damage_proof_ref']=$ap['request_summary']['damage_proof_id']??null;if($op['op_kind']==='DEPOSIT_DEDUCT')$op['damage_line_id']=$op['work_line_id'];
            }
        }unset($op);
        $reversed=[];foreach($operations as $o)if($o['op_kind']==='REVERSAL'&&$o['state']==='POSTED')$reversed[$o['source_op_id']]=true;
        $staffAdvances=[];
        foreach($operations as $o){
            if($o['op_kind']!=='STAFF_ADVANCE'||$o['state']!=='POSTED')continue;
            $a=$o;$a['operation_id']=$o['id'];$a['amount']=$o['settlement_amount'];$a['currency_code']=$o['settlement_currency'];
            $a['remaining_amount']=$a['amount'];$a['state']='ACTIVE';$a['issued_at']=$o['posted_at'];
            if(isset($reversed[$o['id']])){$a['state']='REVERSED';$a['remaining_amount']=0;}
            else foreach($operations as $settlement){
                if($settlement['op_kind']!=='STAFF_SETTLEMENT'||$settlement['source_op_id']!==$o['id']||isset($reversed[$settlement['id']]))continue;
                if($settlement['state']==='POSTED'){
                    $a['state']='SETTLED';$a['remaining_amount']=0;$a['settlement_no']=$settlement['voucher_no']??$settlement['id'];
                    $a['settled_expense_amount']=$settlement['expense_amount']??0;$a['cash_return_amount']=$settlement['cash_return_amount']??0;
                    $a['cash_topup_amount']=$settlement['cash_topup_amount']??0;$a['settled_at']=$settlement['posted_at'];break;
                }
                if(in_array($settlement['state'],['AWAITING_APPROVAL','APPROVED','EXECUTION_PENDING'],true))$a['state']='SETTLEMENT_PENDING';
            }
            $staffAdvances[]=$a;
        }
        foreach($ledger as &$entry){$entry['journal_id']=$entry['operation_id'];$entry['posted_at']=$entry['created_at'];}unset($entry);
        foreach($approvals as $ap)if($ap['decision_kind']==='CASH_CLOSE'){
            $summary=$ap['request_summary'];$cashCloses[]=$ap+[
                'account_id'=>$summary['account_id'],'period_from'=>$summary['from'],'period_to'=>$summary['to'],
                'expected_balance'=>$summary['book_balance'],'counted_amount'=>$summary['counted_amount'],
                'variance'=>$summary['difference'],'period_inflows'=>$summary['period_debit'],'period_outflows'=>$summary['period_credit'],
                'opening_balance'=>(float)$summary['book_balance']-(float)$summary['period_debit']+(float)$summary['period_credit'],
                'maker_user_id'=>$ap['requested_by_user_id'],'reviewer_user_id'=>$ap['decided_by_user_id'],
                'approval_id'=>$ap['id'],'reason'=>$summary['reason']??''];
            $last=count($cashCloses)-1;$cashCloses[$last]['state']=match($ap['state']){'PENDING'=>'PENDING_APPROVAL','APPROVED'=>'CLOSED',default=>$ap['state']};
        }
        return [
            'meta'=>[
                'system'=>'MRASIM_ERP','kernelVersion'=>self::BUILD_VERSION,'schemaContract'=>'build48-23-tables-sql',
                'orgId'=>$org['id'],'orgName'=>$org['display_name'],'publicSlug'=>$org['public_slug'],'currencyDefault'=>$org['default_currency'],
                'supportedCurrencies'=>self::SUPPORTED_CURRENCIES,'csrfToken'=>$session['csrf'],
                'actorUserId'=>$session['user']['id'],'actorName'=>$session['user']['display_name'],
                'permissions'=>$session['permissions'],'roles'=>$session['roles'],'roleLabels'=>$session['roleLabels'],
                'modulesEnabled'=>$session['modules'],'units'=>$session['units'],
                'driver'=>$ctx->db->mysql?'mysql':'sqlite',
            ],
            'org_units'=>$units,'roles'=>$state['roles'],'users'=>$users,'auth_records'=>$state['authRecords'],
            'role_permissions'=>$state['rolePermissions'],'role_grants'=>$state['grants'],
            'suppliers'=>$suppliers,'beneficiaries'=>$beneficiaries,
            'catalog_items'=>$items,'catalog_types'=>$types,'catalog_categories'=>$categories,'catalog_media'=>$media,'customers'=>$customers,'bookings'=>$bookings,'calendar_blocks'=>$state['blocks'],
            'complaints'=>$complaints,'documents'=>$documents,'document_lines'=>$docLines,
            'internal_tasks'=>$internalTasks,
            'work_orders'=>$workRows,'work_order_lines'=>$workLines,'approvals'=>$approvals,
            'financial_accounts'=>$state['accounts'],'financial_operations'=>$operations,'ledger_entries'=>$ledger,
            'attachments'=>$state['attachments'],'notifications'=>$state['notifications'],'audit_events'=>$state['audit'],
            'cash_closes'=>$cashCloses,
            'staff_advances'=>$staffAdvances,
            'runtime_config'=>$runtime,'branch_export_packages'=>[],
            // Keep the existing authenticated transport status; do not expose raw intent payloads.
            'branch_sync'=>$state['branch_sync'],'sync_queue'=>$queue,'sync_conflicts'=>$conflicts,
            'backup_snapshots'=>backupRows($ctx),'diagnostic_runs'=>$diagnostics,
        ];
    }

    private static function scopedRows(Context $ctx,string $table,array $permissions): array
    {
        // Explicit projections only; never suppress unexpected database errors.
        if (!in_array($table,['complaints','sync_conflicts'],true)) throw new LogicException('Unknown modular projection.');
        $rows = $ctx->db->all("SELECT * FROM `$table` WHERE org_id=? ORDER BY created_at DESC",[bytes($ctx->org['id'])]);
        return array_values(array_map(static fn($r)=>safeRow($table,$r),array_filter($rows,
            static fn($r)=> (bool)array_filter($permissions,static fn($p)=>$ctx->can($p,$r['unit_id'])))));
    }

    /** Read-only verification of persisted events; not a digital signature or external trust anchor. */
    public static function queuePage(Context $ctx,array $filter,string $csrfHeader):array
    {
        self::requireStaff($ctx);self::verifyCsrf($csrfHeader);
        $status=branchSyncStatus($ctx);if($status===null)throw new Fault(403,'ليس لديك نطاق مزامنة.');
        $page=boundedInt($filter['page']??1,1,1000000);$size=50;
        $org=$ctx->org['id'];$allowed=[];
        foreach($ctx->units as $u)if($ctx->can('settings',$u['id'])||$ctx->can('bookings',$u['id']))$allowed[]=bytes($u['id']);
        if(!$allowed)return ['page'=>$page,'total'=>0,'rows'=>[],'page_size'=>$size];
        $args=[bytes($org),...$allowed];$marks=implode(',',array_fill(0,count($allowed),'?'));
        $where="q.org_id=? AND q.unit_id IN ($marks) AND q.event_kind='MIGRATION_EVENT' AND q.result_code='BRANCH_BATCH_OUT_PENDING_V1' AND q.created_actor LIKE 'sync-outbox:%'";
        if(!empty($filter['unit_id'])&&$filter['unit_id']!=='ALL'){$where.=' AND q.unit_id=?';$args[]=bytes(requireId($filter['unit_id']));}
        if($status['local_partition']!==null){$where.=' AND q.unit_id=?';$args[]=bytes(requireId($status['local_partition']));}
        if(!empty($filter['batch'])){$where.=' AND q.entity_id=?';$args[]=bytes(requireId($filter['batch']));}
        foreach(['from'=>'>=','to'=>'<='] as $key=>$op)if(!empty($filter[$key])){
            $date=$filter[$key];if(!is_string($date)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date))throw new Fault(422,'التاريخ غير صالح.');
            $where.=" AND q.occurred_at $op ?";$args[]=$date.($key==='from'?' 00:00:00.000000':' 23:59:59.999999');
        }
        $match="d.org_id=q.org_id AND d.unit_id=q.unit_id AND d.created_actor=q.created_actor AND d.entity_id=q.entity_id AND d.reason_code=q.reason_code";
        $acked="EXISTS(SELECT 1 FROM audit_events d WHERE $match AND d.event_kind='MIGRATION_EVENT' AND d.result_code='BRANCH_BATCH_OUT_DELIVERED_V1')";
        $lastAttempt="SELECT d.result_code FROM audit_events d WHERE $match AND d.result_code IN ('BRANCH_SYNC_ATTEMPT_RETRY','BRANCH_SYNC_ATTEMPT_ACKNOWLEDGED') ORDER BY d.occurred_at DESC,d.id DESC LIMIT 1";
        $state=$filter['status']??'ALL';
        if($state==='PENDING')$where.=" AND NOT $acked";
        elseif($state==='RETRYING')$where.=" AND NOT $acked AND ($lastAttempt)='BRANCH_SYNC_ATTEMPT_RETRY'";
        elseif($state==='SYNCED')$where.=" AND $acked";
        elseif($state!=='ALL')throw new Fault(422,'حالة الطابور غير مدعومة.');
        $total=$ctx->db->one("SELECT COUNT(*) AS n FROM audit_events q WHERE $where",$args);
        $offset=($page-1)*$size;
        $rows=$ctx->db->all("SELECT q.id,q.unit_id,q.entity_id,q.reason_code,q.occurred_at,$acked AS acked,
            (SELECT COUNT(*) FROM audit_events d WHERE $match AND d.result_code='BRANCH_SYNC_ATTEMPT_STARTED') AS attempts,
            ($lastAttempt) AS last_outcome,
            (SELECT d.occurred_at FROM audit_events d WHERE $match AND d.result_code LIKE 'BRANCH_SYNC_ATTEMPT_%' ORDER BY d.occurred_at DESC,d.id DESC LIMIT 1) AS last_attempt_at,
            (SELECT d.event_details FROM audit_events d WHERE $match AND d.result_code LIKE 'BRANCH_SYNC_ATTEMPT_%' ORDER BY d.occurred_at DESC,d.id DESC LIMIT 1) AS last_attempt_metadata,
            (SELECT MAX(d.occurred_at) FROM audit_events d WHERE $match AND d.result_code='BRANCH_BATCH_OUT_DELIVERED_V1') AS acknowledged_at
            FROM audit_events q WHERE $where ORDER BY q.occurred_at DESC,q.id DESC LIMIT $size OFFSET $offset",$args);
        return ['page'=>$page,'total'=>(int)$total['n'],'page_size'=>$size,'rows'=>array_map(static function($q){
            $details=unpackJson($q['last_attempt_metadata']);
            $node=static fn($v)=>is_string($v)&&preg_match('/\A[a-f0-9]{32}\z/D',$v)?$v:null;
            $phase=$details['phase']??null;
            $next=$details['next_attempt_at']??null;
            return ['id'=>hex($q['id']),'unit_id'=>hex($q['unit_id']),'entity_id'=>hex($q['entity_id']),
                'status'=>(int)$q['acked']?'SYNCED':($q['last_outcome']==='BRANCH_SYNC_ATTEMPT_RETRY'?'RETRYING':'PENDING'),
                'attempts'=>(int)$q['attempts'],'last_outcome'=>$q['last_outcome'],'created_at'=>$q['occurred_at'],
                'last_attempt_at'=>$q['last_attempt_at'],'acknowledged_at'=>$q['acknowledged_at'],
                'source_node'=>$node($details['source_node']??null),'recipient_node'=>$node($details['recipient_node']??null),
                'error_category'=>$q['last_outcome']==='BRANCH_SYNC_ATTEMPT_RETRY'&&in_array($phase,['ATTACHMENTS','DELIVERY','ACKNOWLEDGEMENT'],true)?$phase:null,
                'next_attempt_at'=>is_string($next)&&preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{6}$/D',$next)?$next:null];
        },$rows)];
    }

    public static function auditPage(Context $ctx,array $filter,string $csrfHeader):array
    {
        self::requireStaff($ctx);self::verifyCsrf($csrfHeader);
        $org=$ctx->org['id'];$allowed=[];
        foreach($ctx->units as $u)if($ctx->can('audit',$u['id']))$allowed[]=bytes($u['id']);
        if(!$allowed)throw new Fault(403,'لا توجد صلاحية لعرض سجل التدقيق.');
        $where='org_id=? AND (unit_id IN ('.implode(',',array_fill(0,count($allowed),'?')).')';
        if($ctx->can('audit',$org))$where.=' OR unit_id IS NULL';
        $where.=')';
        $args=[bytes($org),...$allowed];
        foreach(['unit_id','entity_id'] as $key)if(!empty($filter[$key])){$where.=" AND $key=?";$args[]=bytes(requireId($filter[$key]));}
        foreach(['event_kind','entity_code'] as $key)if(!empty($filter[$key])){
            $where.=" AND $key=?";$args[]=label($filter[$key],32);
        }
        foreach(['from'=>'>=','to'=>'<='] as $key=>$operator)if(!empty($filter[$key])){
            $date=$filter[$key];if(!is_string($date)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date))throw new Fault(422,'التاريخ غير صالح.');
            $where.=" AND occurred_at $operator ?";$args[]=$date.($key==='from'?' 00:00:00.000000':' 23:59:59.999999');
        }
        $page=boundedInt($filter['page']??1,1,1000000);$size=50;$offset=($page-1)*$size;
        $total=$ctx->db->one("SELECT COUNT(*) AS n FROM audit_events WHERE $where",$args);
        $rows=$ctx->db->all("SELECT id,unit_id,entity_id,entity_code,event_kind,result_code,record_version,occurred_at,event_digest
          FROM audit_events WHERE $where ORDER BY occurred_at DESC,id DESC LIMIT $size OFFSET $offset",$args);
        return ['total'=>(int)$total['n'],'page'=>$page,'page_size'=>$size,'rows'=>array_map(static fn($row)=>safeRow('audit_events',$row),$rows)];
    }

    public static function auditVerification(Context $ctx): array
    {
        self::requireStaff($ctx);$ctx->must('audit',$ctx->org['id']);
        $db=$ctx->db;$org=$ctx->org['id'];$cutoff=utc();
        $report=['total'=>0,'valid'=>0,'broken'=>0,'legacyUnchained'=>0,'legacy_matched'=>0,'chained'=>0,'missing_predecessor'=>0,'cutoff'=>$cutoff];
        $last=null;
        do{
            $sql='SELECT * FROM audit_events WHERE org_id=? AND created_at<=?';
            $args=[bytes($org),$cutoff];
            if($last!==null){$sql.=' AND id>?';$args[]=bytes($last);}
            $rows=$db->all($sql.' ORDER BY id LIMIT 250',$args);
            foreach($rows as $r){
                $last=$r['id'];
                if(!$ctx->can('audit',$r['unit_id']??$org))continue;
                ++$report['total'];$broken=false;
                $context=unpackJson($r['effective_context']);
                $v2=($context['_mrasim_digest_v2']??null)===2;
                if($v2){
                    try{$broken=!hash_equals($r['event_digest'],auditDigestV2($r,true));}
                    catch(Throwable){$broken=true;}
                }else{
                    try{$legacyMatch=auditLegacyMatches($r);}catch(Throwable){$legacyMatch=false;}
                    if($legacyMatch)++$report['legacy_matched'];else ++$report['legacyUnchained'];
                }
                if($r['entity_code']!==null&&$r['entity_id']!==null&&(int)$r['record_version']>1){
                    ++$report['chained'];
                    $prev=$db->one('SELECT event_digest FROM audit_events WHERE org_id=? AND entity_code=? AND entity_id=? AND record_version=?',
                        [bytes($org),$r['entity_code'],bytes($r['entity_id']),(int)$r['record_version']-1]);
                    if(!$prev){++$report['missing_predecessor'];}
                    elseif($r['previous_change_digest']===null||!hash_equals($prev['event_digest'],$r['previous_change_digest']))$broken=true;
                }
                if($broken)++$report['broken'];
                elseif($v2||($legacyMatch??false))++$report['valid'];
                unset($legacyMatch);
            }
        }while(count($rows)===250);
        $report['status']=$report['broken']?'WARN':(($report['legacyUnchained']||$report['missing_predecessor'])?'PARTIAL':'RECOMPUTED');
        return $report;
    }

    public static function bookingPreview(Context $ctx,array $data,string $csrfHeader): array
    {
        self::requireStaff($ctx);
        self::verifyCsrf($csrfHeader);
        require_once __DIR__.'/Booking.php';
        require_once __DIR__.'/Finance.php';
        return bookingDepositPreview($ctx,$data);
    }

    /** Opaque retry identity; only the fingerprint, never financial payload, is persisted in the browser. */
    public static function commandKey(Context $ctx,array $payload,string $csrfHeader): array
    {
        self::requireStaff($ctx);self::verifyCsrf($csrfHeader);
        $name=$payload['command']??null;$data=$payload['data']??null;
        if(!is_string($name)||!in_array($name,self::COMMANDS,true)||!is_array($data))
            throw new Fault(422,'إجراء غير صالح.');
        $id=isset($payload['id'])&&$payload['id']!==''?hex(requireId($payload['id'])):null;
        $version=isset($payload['version'])?boundedInt($payload['version'],1,2147483647):null;
        // Match runAction's payload digest semantics, including JSON field order.
        return ['key'=>hash_hmac('sha256',packJson([hex($ctx->org['id']),$ctx->actor,$name,$id,$version,$data]),localKey($ctx->db->config,'modular-command-retry-v1'))];
    }

    public static function syncMutation(Context $ctx,array $payload,string $csrfHeader): array
    {
        self::requireStaff($ctx);
        self::verifyCsrf($csrfHeader);
        $action = $payload['command'] ?? null;
        if (!is_string($action)||!in_array($action,self::COMMANDS,true)) {
            throw new Fault(422,'هذا الإجراء غير مربوط بالمسار الخادمي بعد. استخدم واجهة الإدارة الأصلية لإتمامه.');
        }
        $data=$payload['data']??null;
        if(!is_array($data)) throw new Fault(422,'بيانات الإجراء غير صالحة.');
        foreach (['currency','currency_code','default_currency','deposit_currency','source_currency','settlement_currency'] as $field) {
            if(isset($data[$field])&&$data[$field]!==''&&!in_array($data[$field],self::SUPPORTED_CURRENCIES,true))
                throw new Fault(422,'رمز العملة غير مدعوم.');
        }
        // Same action engine as Build 46: permissions, transaction, optimistic
        // version, request id, domain validation, accounting and branch journal.
        if($action==='auth.invite' && isset($data['token'])) throw new Fault(422,'قبول الدعوة إجراء مستقل لصاحب الحساب.');
        $request=['action'=>$action,'data'=>$data,'requestId'=>$payload['requestId']??''];
        if (isset($payload['id'])) $request['id']=$payload['id'];
        if (isset($payload['version'])) $request['version']=$payload['version'];
        return runAction($ctx,$request);
    }
}

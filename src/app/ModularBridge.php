<?php
declare(strict_types=1);

/**
 * Build 47 projection and command gateway. Never accept whole-table snapshots
 * or claim persistence when only a client-side mutation/audit has occurred.
 */
final class ModularBridge
{
    public const BUILD_VERSION = '47.0.0-modular-sql';
    // Do not collapse the two existing Yemeni monetary units during migration.
    public const SUPPORTED_CURRENCIES = ['YER', 'YER-OLD', 'YER-NEW', 'SAR', 'USD'];
    private const COMMANDS = [
        'org.update','settings.setup','branch.save','branch.move','catalog.save',
        'supplier.save','supplier.beneficiary','role.save','grant.save','grant.revoke',
        'user.state','notification.read','settings.channels','attachment.upload',
        'finance.account','backup.create','branch.remoteBookingMode',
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
        if (!in_array($org['id'], array_column($units,'id'), true)) array_unshift($units,$org);
        foreach ($units as &$u) { $u['name'] = $u['display_name'] ?? ''; $u['code'] = $u['unit_code'] ?? ''; }
        unset($u);
        $users = array_values($state['users']);
        $customerIds = array_filter(array_column($state['bookings'],'customer_user_id'));
        $customers = array_values(array_filter($users, static fn($u)=>in_array($u['id'],$customerIds,true)));
        $items = array_values($state['items']);
        foreach ($items as &$i) {
            $i['attributes'] = $i['price_rules']['attributes'] ?? [];
            $i['category'] = $i['price_rules']['category'] ?? '';
            $i['offering'] = $i['price_rules']['offering'] ?? '';
        }
        unset($i);
        $suppliers = array_values($state['suppliers']);
        foreach ($suppliers as &$s) { $s['name']=$s['supplier_name']??''; $s['code']=$s['supplier_code']??''; }
        unset($s);
        $complaints = self::scopedRows($ctx, 'complaints', ['bookings','operations','inspect','audit']);
        foreach ($complaints as &$c) {
            $c['ticket_no']=$c['complaint_no']; $c['title']=$c['summary'];
            $c['customer_id']=$c['customer_user_id']; $c['due_at']=$c['sla_due_at'];
            $c['resolution_summary']=$c['resolution_note'];
        }
        unset($c);
        $conflicts = self::scopedRows($ctx, 'sync_conflicts', ['settings','audit']);
        foreach ($conflicts as &$c) unset($c['local_payload'],$c['remote_payload']);
        unset($c);
        $runtime=[];
        foreach ($ctx->units as $u) {
            if (!$ctx->can('settings',$u['id'])) continue;
            $policy=is_array($u['runtime_policy']??null)?$u['runtime_policy']:unpackJson($u['runtime_policy']??null);
            $runtime[]=['id'=>hex($u['id']),'unit_id'=>hex($u['id']),'unit_code'=>$u['unit_code'],
                'unit_name'=>$u['display_name'],'mode'=>$policy['mode']??null,'row_version'=>(int)$u['row_version']];
        }
        return [
            'meta'=>[
                'system'=>'MRASIM_ERP','kernelVersion'=>self::BUILD_VERSION,'schemaContract'=>'build47-23-tables-sql',
                'orgId'=>$org['id'],'orgName'=>$org['display_name'],'currencyDefault'=>$org['default_currency'],
                'supportedCurrencies'=>self::SUPPORTED_CURRENCIES,'csrfToken'=>$session['csrf'],
                'actorUserId'=>$session['user']['id'],'actorName'=>$session['user']['display_name'],
                'permissions'=>$session['permissions'],'roles'=>$session['roles'],'roleLabels'=>$session['roleLabels'],
                'modulesEnabled'=>$session['modules'],'units'=>$session['units'],
                'driver'=>$ctx->db->mysql?'mysql':'sqlite',
            ],
            'org_units'=>$units,'roles'=>$state['roles'],'users'=>$users,'auth_records'=>$state['authRecords'],
            'role_permissions'=>$state['rolePermissions'],'role_grants'=>$state['grants'],
            'suppliers'=>$suppliers,'beneficiaries'=>array_values(array_filter($suppliers,static fn($s)=>!empty($s['beneficiary_mask']))),
            'catalog_items'=>$items,'customers'=>$customers,'bookings'=>$state['bookings'],'calendar_blocks'=>$state['blocks'],
            'complaints'=>$complaints,'documents'=>$state['documents'],'document_lines'=>$state['documentLines'],
            'internal_tasks'=>array_values(array_filter($state['workOrders'],static fn($w)=>($w['work_kind']??'')==='INTERNAL_TASK')),
            'work_orders'=>$state['workOrders'],'work_order_lines'=>$state['workLines'],'approvals'=>$state['approvals'],
            'financial_accounts'=>$state['accounts'],'financial_operations'=>$state['operations'],'ledger_entries'=>$state['ledger'],
            'attachments'=>$state['attachments'],'notifications'=>$state['notifications'],'audit_events'=>$state['audit'],
            'cash_closes'=>array_values(array_filter($state['approvals'],static fn($a)=>($a['decision_kind']??'')==='CASH_CLOSE')),
            'staff_advances'=>array_values(array_filter($state['operations'],static fn($a)=>!empty($a['staff_user_id']))),
            'runtime_config'=>$runtime,'branch_export_packages'=>[],
            // Keep the existing authenticated transport status; do not expose raw intent payloads.
            'branch_sync'=>$state['branch_sync'],'sync_queue'=>[],'sync_conflicts'=>$conflicts,
            'backup_snapshots'=>backupRows($ctx),'diagnostic_runs'=>[],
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
        $request=['action'=>$action,'data'=>$data,'requestId'=>$payload['requestId']??''];
        if (isset($payload['id'])) $request['id']=$payload['id'];
        if (isset($payload['version'])) $request['version']=$payload['version'];
        return runAction($ctx,$request);
    }
}

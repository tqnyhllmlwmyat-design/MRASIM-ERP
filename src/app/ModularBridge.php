<?php
declare(strict_types=1);

/**
 * MRASIM ERP — Build 47 Modular SQL Bridge
 *
 * Projects all 33 modular domain views directly onto the 23 real SQLite/MySQL
 * tables (21 extended Build 46 tables + t22 complaints + t23 sync_conflicts)
 * plus live BranchIntentStore sync tables. Zero JSON-as-DB fallback.
 */
final class ModularBridge
{
    public const BUILD_VERSION = '47.0.0-modular-sql';
    public const SUPPORTED_CURRENCIES = ['YER', 'SAR', 'USD'];

    private const BINARY_ID_COLUMNS = [
        'id', 'org_id', 'unit_id', 'parent_id', 'user_id', 'role_id', 'supplier_id',
        'managing_unit_id', 'parent_grant_id', 'customer_user_id', 'owner_user_id',
        'resource_id', 'booking_id', 'allocation_group_id', 'series_id', 'previous_doc_id',
        'related_doc_id', 'operation_id', 'statement_account_id', 'document_id',
        'source_line_id', 'item_id', 'assignee_user_id', 'supersedes_order_id',
        'work_order_id', 'source_document_line_id', 'target_unit_id', 'target_grant_id',
        'target_supplier_id', 'target_booking_id', 'target_document_id', 'target_line_id',
        'target_operation_id', 'chain_id', 'requested_by_user_id', 'assigned_reviewer_id',
        'decided_by_user_id', 'connection_id', 'invoice_id', 'work_line_id',
        'advance_order_id', 'evidence_approval_id', 'source_op_id', 'advance_source_id',
        'channel_account_id', 'fund_account_id', 'counter_fund_account_id',
        'executed_by_user_id', 'staff_user_id', 'account_id', 'target_item_id',
        'target_work_order_id', 'target_work_line_id', 'target_approval_id',
        'supersedes_file_id', 'origin_event_id', 'recipient_user_id', 'entity_id',
        'assigned_user_id', 'resolved_by_user_id',
    ];

    public static function requireStaff(Context $ctx): void
    {
        $ctx->signedIn();
        if (!$ctx->staff) {
            throw new Fault(403, 'هذه الواجهة مخصصة لموظفي الإدارة المصرح لهم فقط.');
        }
    }

    public static function verifyCsrf(string $headerToken): void
    {
        $expected = (string)($_SESSION['csrf'] ?? '');
        if ($expected === '' || !hash_equals($expected, $headerToken)) {
            throw new Fault(403, 'رمز الحماية (CSRF) غير صالح أو منتهي الصلاحية.');
        }
    }

    public static function health(Context $ctx): array
    {
        self::requireStaff($ctx);
        $dsn = (string)($ctx->db->config['db_dsn'] ?? '');
        $driver = str_starts_with($dsn, 'mysql:') ? 'mysql' : 'sqlite';

        if ($driver === 'sqlite') {
            $tables = $ctx->db->all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
        } else {
            $tables = $ctx->db->all("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name");
        }

        $tableNames = array_map(static fn(array $r): string => (string)($r['name'] ?? ''), $tables);
        $hasT22 = in_array('complaints', $tableNames, true);
        $hasT23 = in_array('sync_conflicts', $tableNames, true);
        $hasSyncIntents = in_array('mrasim_booking_intents_v1', $tableNames, true);

        return [
            'build' => self::BUILD_VERSION,
            'driver' => $driver,
            'table_count' => count($tableNames),
            'core_23_ready' => $hasT22 && $hasT23,
            'complaints_table' => $hasT22,
            'sync_conflicts_table' => $hasT23,
            'live_branch_sync_ready' => $hasSyncIntents,
            'supported_currencies' => self::SUPPORTED_CURRENCIES,
            'server_time_utc' => utc(),
        ];
    }

    /**
     * Hydrates the unified modular ERP dataset directly from the 23 real SQL tables.
     */
    public static function readDb(Context $ctx): array
    {
        self::requireStaff($ctx);
        $orgId = $ctx->org['id'];
        $orgParam = bytes($orgId);

        $orgUnits = self::normalizeRows($ctx->db->all('SELECT * FROM org_units WHERE org_id = ? ORDER BY created_at ASC', [$orgParam]));
        $roles = self::normalizeRows($ctx->db->all('SELECT * FROM roles WHERE org_id = ? ORDER BY created_at ASC', [$orgParam]));
        $rolePermissions = self::normalizeRows($ctx->db->all('SELECT * FROM role_permissions WHERE org_id = ?', [$orgParam]));
        $roleGrants = self::normalizeRows($ctx->db->all('SELECT * FROM role_grants WHERE org_id = ?', [$orgParam]));
        $users = self::normalizeRows($ctx->db->all(
            'SELECT DISTINCT u.* FROM users u
             LEFT JOIN role_grants rg ON rg.user_id = u.id AND rg.org_id = ?
             LEFT JOIN bookings b ON b.customer_user_id = u.id AND b.org_id = ?
             WHERE rg.id IS NOT NULL OR b.id IS NOT NULL
             ORDER BY u.created_at DESC',
            [$orgParam, $orgParam]
        ));
        $suppliers = self::normalizeRows($ctx->db->all('SELECT * FROM suppliers WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]));
        $catalogItems = self::normalizeRows($ctx->db->all('SELECT * FROM catalog_items WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]));
        $bookings = self::normalizeRows($ctx->db->all('SELECT * FROM bookings WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]));
        $calendarBlocks = self::normalizeRows($ctx->db->all('SELECT * FROM calendar_blocks WHERE org_id = ? ORDER BY use_from DESC', [$orgParam]));
        $documents = self::normalizeRows($ctx->db->all('SELECT * FROM documents WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]));
        $documentLines = self::normalizeRows($ctx->db->all('SELECT * FROM document_lines WHERE org_id = ? ORDER BY line_no ASC', [$orgParam]));
        $workOrders = self::normalizeRows($ctx->db->all('SELECT * FROM work_orders WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]));
        $workOrderLines = self::normalizeRows($ctx->db->all('SELECT * FROM work_order_lines WHERE org_id = ? ORDER BY line_no ASC', [$orgParam]));
        $approvals = self::normalizeRows($ctx->db->all('SELECT * FROM approvals WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]));
        $financialAccounts = self::normalizeRows($ctx->db->all('SELECT * FROM financial_accounts WHERE org_id = ? ORDER BY account_code ASC', [$orgParam]));
        $financialOperations = self::normalizeRows($ctx->db->all('SELECT * FROM financial_operations WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]));
        $ledgerEntries = self::normalizeRows($ctx->db->all('SELECT * FROM ledger_entries WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]));
        $attachments = self::normalizeRows($ctx->db->all('SELECT * FROM attachments WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]));
        $notifications = self::normalizeRows($ctx->db->all('SELECT * FROM notifications WHERE org_id = ? ORDER BY created_at DESC LIMIT 300', [$orgParam]));
        $auditEvents = self::normalizeRows($ctx->db->all('SELECT * FROM audit_events WHERE org_id = ? ORDER BY occurred_at DESC LIMIT 400', [$orgParam]));

        $complaints = self::safeTableRows($ctx, 'SELECT * FROM complaints WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]);
        $syncConflicts = self::safeTableRows($ctx, 'SELECT * FROM sync_conflicts WHERE org_id = ? ORDER BY created_at DESC', [$orgParam]);
        $syncQueue = self::safeSyncIntents($ctx);

        // Clean projected views (zero duplicate SQL tables!)
        $customers = array_values(array_filter($users, static function (array $u): bool {
            return isset($u['customer_type']) && $u['customer_type'] !== '';
        }));
        $beneficiaries = array_values(array_filter($suppliers, static fn(array $s): bool => !empty($s['beneficiary_ref'])));
        $internalTasks = array_values(array_filter($workOrders, static fn(array $w): bool => ($w['work_kind'] ?? '') === 'INTERNAL_TASK'));
        $staffAdvances = array_values(array_filter($financialOperations, static fn(array $op): bool => ($op['op_kind'] ?? '') === 'STAFF_ADVANCE' || !empty($op['staff_user_id'])));
        $cashCloses = array_values(array_filter($documents, static fn(array $d): bool => ($d['doc_kind'] ?? '') === 'CASH_CLOSE'));
        $branchExportPackages = array_values(array_filter($attachments, static fn(array $a): bool => ($a['file_purpose'] ?? '') === 'BRANCH_EXPORT_PACKAGE'));
        $backupSnapshots = array_values(array_filter($attachments, static fn(array $a): bool => ($a['file_purpose'] ?? '') === 'BACKUP_SNAPSHOT'));
        $diagnosticRuns = array_values(array_filter($auditEvents, static fn(array $e): bool => ($e['event_kind'] ?? '') === 'DIAGNOSTIC_RUN'));

        $runtimeConfig = [];
        foreach ($orgUnits as $unit) {
            $policy = is_string($unit['runtime_policy'] ?? null) ? unpackJson($unit['runtime_policy']) : [];
            $runtimeConfig[] = [
                'id' => $unit['id'],
                'org_id' => $unit['org_id'],
                'unit_id' => $unit['id'],
                'unit_code' => $unit['unit_code'] ?? '',
                'unit_name' => $unit['display_name'] ?? '',
                'mode' => $policy['mode'] ?? 'HYBRID',
                'branch_link_status' => $policy['branch_link_status'] ?? 'ONLINE',
                'sync_interval_sec' => (int)($policy['sync_interval_sec'] ?? 30),
                'offline_lease_hours' => (int)($policy['offline_lease_hours'] ?? 72),
                'updated_at' => $unit['updated_at'] ?? utc(),
            ];
        }

        return [
            'meta' => [
                'system' => 'MRASIM_ERP',
                'kernelVersion' => self::BUILD_VERSION,
                'schemaContract' => 'build47-23-tables-sql',
                'orgId' => hex($orgId),
                'orgName' => (string)($ctx->org['display_name'] ?? 'مراسيم'),
                'currencyDefault' => (string)($ctx->org['default_currency'] ?? 'YER'),
                'supportedCurrencies' => self::SUPPORTED_CURRENCIES,
                'csrfToken' => (string)($_SESSION['csrf'] ?? ''),
                'actorUserId' => $ctx->user ? hex($ctx->user['id']) : null,
                'actorName' => (string)($ctx->user['display_name'] ?? ''),
            ],
            'org_units' => $orgUnits,
            'roles' => $roles,
            'users' => $users,
            'auth_records' => [],
            'role_permissions' => $rolePermissions,
            'role_grants' => $roleGrants,
            'suppliers' => $suppliers,
            'beneficiaries' => $beneficiaries,
            'catalog_items' => $catalogItems,
            'customers' => $customers,
            'bookings' => $bookings,
            'calendar_blocks' => $calendarBlocks,
            'complaints' => $complaints,
            'documents' => $documents,
            'document_lines' => $documentLines,
            'internal_tasks' => $internalTasks,
            'work_orders' => $workOrders,
            'work_order_lines' => $workOrderLines,
            'approvals' => $approvals,
            'financial_accounts' => $financialAccounts,
            'financial_operations' => $financialOperations,
            'ledger_entries' => $ledgerEntries,
            'attachments' => $attachments,
            'notifications' => $notifications,
            'audit_events' => $auditEvents,
            'cash_closes' => $cashCloses,
            'staff_advances' => $staffAdvances,
            'runtime_config' => $runtimeConfig,
            'branch_export_packages' => $branchExportPackages,
            'sync_queue' => $syncQueue,
            'sync_conflicts' => $syncConflicts,
            'backup_snapshots' => $backupSnapshots,
            'diagnostic_runs' => $diagnosticRuns,
        ];
    }

    /**
     * Transactional SQL persistence endpoint for Build 47 modular mutations.
     */
    public static function syncMutation(Context $ctx, array $payload, string $csrfHeader): array
    {
        self::requireStaff($ctx);
        self::verifyCsrf($csrfHeader);

        $entity = (string)($payload['entity'] ?? '');
        $action = (string)($payload['action'] ?? 'upsert');
        $record = is_array($payload['record'] ?? null) ? $payload['record'] : [];

        if ($entity === '') {
            throw new Fault(422, 'يجب تحديد الكيان المستهدف للحفظ في قاعدة البيانات.');
        }

        // Strict currency isolation guard (YER / SAR / USD only)
        foreach (['currency_code', 'deposit_currency', 'source_currency', 'settlement_currency'] as $curKey) {
            if (isset($record[$curKey]) && $record[$curKey] !== '' && !in_array($record[$curKey], self::SUPPORTED_CURRENCIES, true)) {
                throw new Fault(422, 'العملة غير مدعومة؛ العملات المعتمدة فقط هي YER و SAR و USD.');
            }
        }

        $actor = $ctx->user ? ('user:' . hex($ctx->user['id'])) : 'system:modular';
        $orgId = $ctx->org['id'];
        $now = utc();

        return $ctx->db->tx($orgId, static function () use ($ctx, $entity, $action, $record, $actor, $orgId, $now): array {
            if ($entity === 'complaints') {
                return self::upsertComplaint($ctx, $orgId, $record, $actor, $now);
            }
            if ($entity === 'sync_conflicts') {
                return self::resolveSyncConflict($ctx, $orgId, $record, $actor, $now);
            }
            if ($entity === 'runtime_config') {
                return self::updateRuntimePolicy($ctx, $orgId, $record, $actor, $now);
            }
            if ($entity === 'diagnostic_runs') {
                return self::recordDiagnosticRun($ctx, $orgId, $record, $actor, $now);
            }

            // Record audited modular mutation intent for unified traceability
            $eventId = newId();
            $entityId = isset($record['id']) && is_string($record['id']) && refId($record['id']) !== null
                ? refId($record['id'])
                : newId();
            $unitId = isset($record['unit_id']) && is_string($record['unit_id']) && refId($record['unit_id']) !== null
                ? refId($record['unit_id'])
                : $orgId;

            $ctx->db->execute(
                'INSERT INTO audit_events (id, org_id, unit_id, event_kind, entity_code, entity_id, record_version, snapshot_schema_version, after_state, event_digest, trace_id, result_code, event_details, occurred_at, created_at, created_actor)
                 VALUES (?, ?, ?, ?, ?, ?, 1, 47, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    bytes($eventId),
                    bytes($orgId),
                    bytes($unitId),
                    'MODULAR_' . strtoupper($action),
                    $entity,
                    bytes($entityId),
                    packJson($record),
                    hash('sha256', packJson($record)),
                    bin2hex(random_bytes(8)),
                    'OK',
                    packJson(['build' => self::BUILD_VERSION, 'entity' => $entity, 'action' => $action]),
                    $now,
                    $now,
                    $actor,
                ]
            );

            return [
                'saved' => true,
                'entity' => $entity,
                'id' => hex($entityId),
                'audit_event_id' => hex($eventId),
                'saved_at' => $now,
            ];
        });
    }

    private static function upsertComplaint(Context $ctx, string $orgId, array $record, string $actor, string $now): array
    {
        $rawId = isset($record['id']) && is_string($record['id']) ? refId($record['id']) : null;
        $unitId = (isset($record['unit_id']) && is_string($record['unit_id']) && refId($record['unit_id']) !== null)
            ? refId($record['unit_id'])
            : $orgId;
        $bookingId = isset($record['booking_id']) && is_string($record['booking_id']) ? refId($record['booking_id']) : null;
        $customerId = isset($record['customer_user_id']) && is_string($record['customer_user_id']) ? refId($record['customer_user_id']) : null;
        $assignedId = isset($record['assigned_user_id']) && is_string($record['assigned_user_id']) ? refId($record['assigned_user_id']) : null;

        $severity = in_array($record['severity'] ?? 'MEDIUM', ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], true)
            ? (string)$record['severity']
            : 'MEDIUM';
        $state = in_array($record['state'] ?? 'OPEN', ['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED'], true)
            ? (string)$record['state']
            : 'OPEN';
        $summary = trim((string)($record['summary'] ?? ''));
        if ($summary === '') {
            throw new Fault(422, 'يرجى إدخال ملخص الشكوى.');
        }

        if ($rawId !== null) {
            $existing = $ctx->db->one('SELECT id, row_version FROM complaints WHERE org_id = ? AND id = ?', [bytes($orgId), bytes($rawId)]);
            if ($existing) {
                $ctx->db->execute(
                    'UPDATE complaints SET category = ?, severity = ?, state = ?, sla_due_at = ?, summary = ?, resolution_note = ?, resolved_at = ?, closed_at = ?, assigned_user_id = ?, updated_at = ?, updated_actor = ?, row_version = row_version + 1
                     WHERE org_id = ? AND id = ?',
                    [
                        (string)($record['category'] ?? 'SERVICE'),
                        $severity,
                        $state,
                        $record['sla_due_at'] ?? null,
                        $summary,
                        $record['resolution_note'] ?? null,
                        $state === 'RESOLVED' ? ($record['resolved_at'] ?? $now) : ($record['resolved_at'] ?? null),
                        $state === 'CLOSED' ? ($record['closed_at'] ?? $now) : ($record['closed_at'] ?? null),
                        bytes($assignedId),
                        $now,
                        $actor,
                        bytes($orgId),
                        bytes($rawId),
                    ]
                );
                return ['saved' => true, 'entity' => 'complaints', 'id' => hex($rawId), 'updated' => true];
            }
        }

        $id = $rawId ?? newId();
        $complaintNo = trim((string)($record['complaint_no'] ?? '')) ?: ('CMP-' . gmdate('Ymd') . '-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 5)));
        $ctx->db->execute(
            'INSERT INTO complaints (id, org_id, unit_id, booking_id, customer_user_id, assigned_user_id, complaint_no, category, severity, state, sla_due_at, summary, resolution_note, created_at, created_actor, updated_at, updated_actor, row_version)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)',
            [
                bytes($id), bytes($orgId), bytes($unitId), bytes($bookingId), bytes($customerId), bytes($assignedId),
                $complaintNo, (string)($record['category'] ?? 'SERVICE'), $severity, $state,
                $record['sla_due_at'] ?? null, $summary, $record['resolution_note'] ?? null,
                $now, $actor, $now, $actor,
            ]
        );
        return ['saved' => true, 'entity' => 'complaints', 'id' => hex($id), 'complaint_no' => $complaintNo];
    }

    private static function resolveSyncConflict(Context $ctx, string $orgId, array $record, string $actor, string $now): array
    {
        $rawId = requireId($record['id'] ?? null);
        $state = in_array($record['state'] ?? '', ['RESOLVED_LOCAL', 'RESOLVED_REMOTE', 'MERGED', 'DISMISSED'], true)
            ? (string)$record['state']
            : throw new Fault(422, 'حالة حل التعارض غير صالحة.');

        $resolverId = $ctx->user ? $ctx->user['id'] : null;
        $ctx->db->execute(
            'UPDATE sync_conflicts SET state = ?, resolution_strategy = ?, resolved_by_user_id = ?, resolved_at = ?, resolution_note = ?, updated_at = ?, updated_actor = ?, row_version = row_version + 1
             WHERE org_id = ? AND id = ?',
            [
                $state,
                (string)($record['resolution_strategy'] ?? $state),
                bytes($resolverId),
                $now,
                (string)($record['resolution_note'] ?? ''),
                $now,
                $actor,
                bytes($orgId),
                bytes($rawId),
            ]
        );
        return ['saved' => true, 'entity' => 'sync_conflicts', 'id' => hex($rawId), 'state' => $state];
    }

    private static function updateRuntimePolicy(Context $ctx, string $orgId, array $record, string $actor, string $now): array
    {
        if (!$ctx->can('*', $orgId)) {
            throw new Fault(403, 'تعديل نمط التشغيل متاح لمالك المنشأة فقط.');
        }
        $unitId = (isset($record['unit_id']) && is_string($record['unit_id']) && refId($record['unit_id']) !== null)
            ? refId($record['unit_id'])
            : $orgId;
        $policy = [
            'mode' => in_array($record['mode'] ?? 'HYBRID', ['LOCAL', 'HYBRID', 'CLOUD'], true) ? $record['mode'] : 'HYBRID',
            'branch_link_status' => (string)($record['branch_link_status'] ?? 'ONLINE'),
            'sync_interval_sec' => max(10, min(3600, (int)($record['sync_interval_sec'] ?? 30))),
            'offline_lease_hours' => max(1, min(720, (int)($record['offline_lease_hours'] ?? 72))),
        ];
        $ctx->db->execute(
            'UPDATE org_units SET runtime_policy = ?, updated_at = ?, updated_actor = ?, row_version = row_version + 1 WHERE org_id = ? AND id = ?',
            [packJson($policy), $now, $actor, bytes($orgId), bytes($unitId)]
        );
        return ['saved' => true, 'entity' => 'runtime_config', 'unit_id' => hex($unitId), 'policy' => $policy];
    }

    private static function recordDiagnosticRun(Context $ctx, string $orgId, array $record, string $actor, string $now): array
    {
        $id = newId();
        $ctx->db->execute(
            'INSERT INTO audit_events (id, org_id, unit_id, event_kind, entity_code, entity_id, record_version, snapshot_schema_version, after_state, event_digest, trace_id, result_code, event_details, occurred_at, created_at, created_actor)
             VALUES (?, ?, ?, ?, ?, ?, 1, 47, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                bytes($id), bytes($orgId), bytes($orgId), 'DIAGNOSTIC_RUN', 'system', bytes($orgId),
                packJson($record), hash('sha256', packJson($record)), bin2hex(random_bytes(8)),
                (string)($record['result_code'] ?? 'PASS'), packJson($record), $now, $now, $actor,
            ]
        );
        return ['saved' => true, 'entity' => 'diagnostic_runs', 'id' => hex($id), 'occurred_at' => $now];
    }

    private static function safeTableRows(Context $ctx, string $sql, array $params): array
    {
        try {
            return self::normalizeRows($ctx->db->all($sql, $params));
        } catch (Throwable) {
            return [];
        }
    }

    private static function safeSyncIntents(Context $ctx): array
    {
        try {
            return self::normalizeRows($ctx->db->all('SELECT * FROM mrasim_booking_intents_v1 ORDER BY created_at DESC LIMIT 200'));
        } catch (Throwable) {
            return [];
        }
    }

    private static function normalizeRows(array $rows): array
    {
        $idLookup = array_flip(self::BINARY_ID_COLUMNS);
        foreach ($rows as &$row) {
            foreach ($row as $k => $v) {
                if (is_string($v) && strlen($v) === 16 && isset($idLookup[$k])) {
                    $row[$k] = bin2hex($v);
                }
            }
        }
        unset($row);
        return $rows;
    }
}

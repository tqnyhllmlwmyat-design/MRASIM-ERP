<?php
declare(strict_types=1);
require_once __DIR__.'/BranchSyncStatus.php';

const MRASIM_APPROVAL_READ = ['approve','operations','inspect','finance','roles','audit','confirm','documents'];

/** Returns scoped, presentation-safe rows. All writes use their own permission checks. */
function tenantRows(Context $ctx, string $table, string $suffix = '', array $parameters = []): array
{
    return $ctx->db->all("SELECT * FROM $table WHERE org_id=? ".$suffix, [bytes($ctx->org['id']), ...$parameters]);
}

function tableRows(Context $ctx, string $table, array $permissions, string $scopeKey = 'unit_id'): array
{
    if (!array_filter($permissions, fn ($p) => $ctx->can($p))) return [];
    return array_values(array_filter(
        tenantRows($ctx, $table, 'ORDER BY created_at DESC,id DESC'),
        fn ($r) => (bool) array_filter($permissions, fn ($p) => $ctx->can($p, $r[$scopeKey] ?? $ctx->org['id']))
    ));
}

function rowIndex(array $rows): array
{
    $out = [];
    foreach ($rows as $row) $out[$row['id']] = $row;
    return $out;
}

function rowGroup(array $rows, string $field): array
{
    $out = [];
    foreach ($rows as $row) if (!empty($row[$field])) $out[$row[$field]][] = $row;
    return $out;
}

function catalogDecoration(array $row): array
{
    $p = is_array($row['price_rules'] ?? null) ? $row['price_rules'] : unpackJson($row['price_rules'] ?? null);
    $photos = ['hall','banquet','royal','romance','reception','garden','ceremony','table'];
    $base = basename((string) ($p['photo'] ?? 'hall'), '.webp');
    $row['photo'] = 'assets/'.(in_array($base, $photos, true) ? $base : 'hall').'.webp';
    $row['category'] = (string) ($p['category'] ?? '');
    $row['offering'] = (string) ($p['offering'] ?? '');
    $row['type'] = $row['category'];
    return $row;
}

function decorateUnit(array $row): array
{
    $contact = $row['public_contact'] ?? [];
    $contact = is_array($contact) ? $contact : unpackJson($contact);
    $row['address'] = $contact['address'] ?? $contact['address_text'] ?? '';
    $row['phone'] = $contact['phone'] ?? $contact['display_phone'] ?? '';
    $row['photo'] = match ($row['unit_code'] ?? '') {
        'HAWBAN', 'HB', 'BR1' => 'assets/hall.webp',
        'RIFAI', 'ALRIFAI', 'RF', 'BR2' => 'assets/royal.webp',
        'KHASHABA', 'KSH', 'BR3' => 'assets/garden.webp',
        default => 'assets/reception.webp',
    };
    return $row;
}

function publicState(Context $ctx): array
{
    $public = $ctx->publicInfo();
    if ($public['org'] === null) return $public;
    $public['org'] = decorateUnit($public['org']);
    $public['branches'] = array_map('decorateUnit', $public['branches'] ?? []);
    if(class_exists('BranchIntentApplication',false))foreach($public['branches'] as &$remoteBranch){
        $remote=BranchIntentApplication::projection($ctx,$remoteBranch['id']);if($remote!==null)$remoteBranch['remote_booking']=$remote;
    }
    unset($remoteBranch);
    $public['items'] = array_map('catalogDecoration', $public['items'] ?? []);
    $assets = rowGroup(tenantRows($ctx, 'attachments', "AND access_class='PUBLIC_ASSET' AND state='CLEAN' AND file_purpose='HALL_MEDIA' ORDER BY created_at DESC"), 'target_item_id');
    foreach ($public['items'] as &$item) {
        $options=$assets[refId($item['id'])]??[];
        $raw=$ctx->db->get('catalog_items',requireId($item['id']));
        $rules=unpackJson($raw['price_rules']??null);
        $cover=$rules['cover_media_id']??null;
        $image=$options[0]??null;
        if($cover){
            $image=null;
            foreach($options as $candidate)if(hex($candidate['id'])===$cover){$image=$candidate;break;}
        }
        if ($image) $item['photo'] = './api.php?r=file&id='.hex($image['id']).'&org='.rawurlencode($ctx->org['public_slug']);
    }
    unset($item);
    return $public;
}

function visibleBooking(Context $ctx, array $booking, string $permission = 'bookings'): bool
{
    return $ctx->owns($booking) || $ctx->can($permission, $booking['unit_id'])
        || $ctx->can('audit', $booking['unit_id']);
}

function visibleDocument(Context $ctx, array $row, ?array $booking): bool
{
    return $ctx->can('documents', $row['unit_id']) || $ctx->can('finance', $row['unit_id'])
        || $ctx->can('approve', $row['unit_id']) || $ctx->can('audit', $row['unit_id'])
        || ($booking && $ctx->owns($booking) && $row['state'] !== 'DRAFT');
}

function visibleWork(Context $ctx, array $row, ?array $booking): bool
{
    if ($ctx->can('operations', $row['unit_id']) || $ctx->can('inspect', $row['unit_id'])
        || $ctx->can('reports', $row['unit_id']) || $ctx->can('audit', $row['unit_id'])) return true;
    if ($row['supplier_id'] && $ctx->can('portal', $row['unit_id'], $row['supplier_id'])) return $row['state'] !== 'DRAFT';
    return $booking && $ctx->owns($booking) && $row['work_kind'] === 'COMPLAINT';
}

function visibleOperation(Context $ctx, array $row, ?array $booking): bool
{
    if (array_filter(['finance','approve','pay','audit'], fn ($p) => $ctx->can($p, $row['unit_id']))) return true;
    if ($row['supplier_id'] && $ctx->can('portal', $row['unit_id'], $row['supplier_id'])) return true;
    $customerKinds = ['CUSTOMER_PAY','APPLY_UNAPPLIED','CUSTOMER_REFUND','DEPOSIT_IN','DEPOSIT_REFUND','DEPOSIT_DEDUCT'];
    return $booking && $ctx->owns($booking) && in_array($row['op_kind'], $customerKinds, true);
}

function bookingParty(Context $ctx, array $b, array $users): array
{
    $customer = $users[$b['customer_user_id'] ?? ''] ?? null;
    $policy = unpackJson($b['policy_snapshot'] ?? null);
    if ($customer) return ['name' => $customer['display_name'], 'email' => $customer['email_normalized'], 'phone' => $customer['phone_e164']];
    if (is_string($b['guest_contact_encrypted'] ?? null) && $b['guest_contact_encrypted'] !== '') {
        try {
            $value = unpackJson(decryptLocal($ctx->db->config, $b['guest_contact_encrypted']));
            if ($value) return ['name' => $value['name'] ?? $value['customer_name'] ?? '', 'phone' => $value['phone'] ?? '', 'email' => $value['email'] ?? ''];
        } catch (Throwable) {
            // Migrated ciphertext can use an older storage key.
        }
    }
    return ['name' => $policy['customer_name'] ?? '', 'phone' => '', 'email' => ''];
}

function stateFor(Context $ctx): array
{
    $user = $ctx->signedIn();
    $session = class_exists('BranchIntentApplication',false)?BranchIntentApplication::session($ctx):$ctx->sessionInfo();
    $root = $ctx->org['id'];
    $now = utc();
    $allBranches = $ctx->units;
    $allItems = rowIndex(tenantRows($ctx, 'catalog_items', 'ORDER BY name'));
    $allBookings = rowIndex(tenantRows($ctx, 'bookings', 'ORDER BY event_start_at DESC,created_at DESC'));
    $allBlocks = rowGroup(tenantRows($ctx, 'calendar_blocks', 'ORDER BY created_at DESC'), 'booking_id');
    $allUsers = rowIndex($ctx->db->all(
        'SELECT DISTINCT u.* FROM users u
         LEFT JOIN role_grants g ON u.id=g.user_id AND g.org_id=?
         LEFT JOIN bookings b ON (b.customer_user_id=u.id OR b.owner_user_id=u.id) AND b.org_id=?
         WHERE g.id IS NOT NULL OR b.id IS NOT NULL OR u.id=?',
        [bytes($root), bytes($root), bytes($user['id'])]
    ));
    $allDocs = tenantRows($ctx, 'documents', 'ORDER BY created_at DESC');
    $allWork = tenantRows($ctx, 'work_orders', 'ORDER BY due_at ASC');
    $allOps = tenantRows($ctx, 'financial_operations', 'ORDER BY created_at DESC');
    $docByBooking = rowGroup($allDocs, 'booking_id');
    $opByBooking = rowGroup($allOps, 'booking_id');
    $approvalsAll = tenantRows($ctx, 'approvals', 'ORDER BY created_at DESC');
    $approvalByDoc = rowGroup($approvalsAll, 'target_document_id');
    $supplierLookup = rowIndex(tenantRows($ctx, 'suppliers', 'ORDER BY supplier_name'));
    $sessions = $ctx->db->all("SELECT * FROM auth_records WHERE user_id=? AND credential_kind IN ('SESSION','DEVICE','PASSWORD','TOTP','PASSKEY','FEDERATED') ORDER BY created_at DESC", [bytes($user['id'])]);
    $bookings = [];
    $blocks = [];
    $documents = [];
    $operations = [];
    $work = [];
    foreach ($allBookings as $b) {
        if (!visibleBooking($ctx, $b) && !array_filter(
            ['confirm','documents','operations','inspect','finance','pay','approve','reports'],
            fn ($p) => $ctx->can($p, $b['unit_id'])
        )) continue;
        $row = safeRow('bookings', $b);
        $active = array_values(array_filter($allBlocks[$b['id']] ?? [], fn ($v) => $v['state'] === 'ACTIVE'));
        $candidate = array_values(array_filter($active, fn ($v) => in_array($v['block_kind'], ['HOLD','CONFIRMED','REQUEST'], true)))[0] ?? $active[0] ?? ($allBlocks[$b['id']][0] ?? null);
        $row['resource_id'] = $candidate ? hex($candidate['resource_id']) : null;
        $row['hall_name'] = $candidate ? ($allItems[$candidate['resource_id']]['name'] ?? '') : '';
        $row['hold_expires_at'] = null;
        foreach ($active as $value) {
            if ($value['block_kind'] === 'HOLD' && $value['expires_at']) $row['hold_expires_at'] = $value['expires_at'];
            if (in_array($value['block_kind'], ['ALTERNATIVE','MOVE_OFFER'], true)) {
                $row['alternative'] = safeRow('calendar_blocks', $value) + ['hall_name' => $allItems[$value['resource_id']]['name'] ?? ''];
            }
        }
        $row['hold_expired'] = $b['state'] === 'ON_HOLD' && $row['hold_expires_at'] && $row['hold_expires_at'] <= $now;
        $row['branch_name'] = $allBranches[hex($b['unit_id'])]['display_name'] ?? '';
        $party = bookingParty($ctx, $b, $allUsers);
        $row['customer_name'] = $party['name'] ?: 'طلب حضوري';
        $row['phone'] = $party['phone'];
        $row['email'] = $party['email'];
        $currency = $b['deposit_currency'] ?? $ctx->org['default_currency'];
        $row['currency_code'] = $currency;
        $row['financial_by_currency']=[];
        foreach(['YER-OLD','YER-NEW','SAR','USD'] as $code){
            $financial=[];
            $financial['invoice_amount'] = 0.0;
            foreach ($docByBooking[$b['id']] ?? [] as $doc) {
                if ($doc['state'] !== 'ISSUED' || $doc['currency_code'] !== $code) continue;
                if ($doc['doc_kind'] === 'INVOICE') $financial['invoice_amount'] += (float) $doc['total_amount'];
                if ($doc['doc_kind'] === 'CREDIT_NOTE') $financial['invoice_amount'] -= (float) $doc['total_amount'];
            }
            $financial['paid_amount'] = 0.0;
            $financial['deposit_balance'] = 0.0;
            $financial['unapplied_amount'] = 0.0;
            foreach ($opByBooking[$b['id']] ?? [] as $op) {
                if ($op['state'] !== 'POSTED' || $op['settlement_currency'] !== $code) continue;
                $amount = (float) $op['settlement_amount'];
                if ($op['op_kind'] === 'CUSTOMER_PAY' && $op['effect_bucket'] === 'RECEIVABLE' || $op['op_kind'] === 'APPLY_UNAPPLIED') $financial['paid_amount'] += $amount;
                if ($op['op_kind'] === 'CUSTOMER_REFUND' && $op['effect_bucket'] === 'RECEIVABLE') $financial['paid_amount'] -= $amount;
                if ($op['op_kind'] === 'CUSTOMER_PAY' && $op['effect_bucket'] === 'UNAPPLIED') $financial['unapplied_amount'] += $amount;
                if ($op['op_kind'] === 'APPLY_UNAPPLIED' || ($op['op_kind'] === 'CUSTOMER_REFUND' && $op['effect_bucket'] === 'UNAPPLIED')) $financial['unapplied_amount'] -= $amount;
                if ($op['op_kind'] === 'DEPOSIT_IN') $financial['deposit_balance'] += $amount;
                if (in_array($op['op_kind'], ['DEPOSIT_REFUND','DEPOSIT_DEDUCT'], true)) $financial['deposit_balance'] -= $amount;
                if ($op['op_kind'] === 'REVERSAL') {
                    $source = empty($op['source_op_id'])?null:$ctx->db->get('financial_operations', $op['source_op_id']);
                    if($source){
                        if($source['op_kind']==='DEPOSIT_IN')$financial['deposit_balance']-=$amount;
                        if(in_array($source['op_kind'],['DEPOSIT_REFUND','DEPOSIT_DEDUCT'],true))$financial['deposit_balance']+=$amount;
                        if($source['op_kind']==='APPLY_UNAPPLIED'||($source['op_kind']==='CUSTOMER_REFUND'&&$source['effect_bucket']==='UNAPPLIED'))$financial['unapplied_amount']+=$amount;
                        if($source['op_kind']==='CUSTOMER_PAY'&&$source['effect_bucket']==='UNAPPLIED')$financial['unapplied_amount']-=$amount;
                    }
                    if ($source && ($source['effect_bucket'] ?? '') === 'RECEIVABLE') {
                        if (in_array($source['op_kind'], ['CUSTOMER_PAY','APPLY_UNAPPLIED'], true)) $financial['paid_amount'] -= $amount;
                        if ($source['op_kind'] === 'CUSTOMER_REFUND') $financial['paid_amount'] += $amount;
                    }
                }
            }
    
            $financial['received_amount']=$financial['paid_amount']+$financial['unapplied_amount'];
            $row['financial_by_currency'][$code]=$financial;
        }
        $row+=$row['financial_by_currency'][$currency]??['invoice_amount'=>0,'paid_amount'=>0,'deposit_balance'=>0,'unapplied_amount'=>0,'received_amount'=>0];
        $row['quote_amount']=null;$row['quote_currency']=null;
        foreach($docByBooking[$b['id']]??[] as $doc){
            if($doc['state']==='ISSUED'&&$doc['doc_kind']==='QUOTE'&&($doc['due_at']??'')>$now){
                $row['quote_amount']=(float)$doc['total_amount'];$row['quote_currency']=$doc['currency_code'];break;
            }
        }
        $bookings[] = $row;
    }
    foreach (tenantRows($ctx, 'calendar_blocks', 'ORDER BY use_from ASC') as $r) {
        $b = $allBookings[$r['booking_id'] ?? ''] ?? null;
        if (!$ctx->can('bookings', $r['unit_id']) && !$ctx->can('confirm', $r['unit_id'])
            && !$ctx->can('operations', $r['unit_id']) && !$ctx->can('reports', $r['unit_id'])
            && !($b && $ctx->owns($b))) continue;
        $value = safeRow('calendar_blocks', $r);
        if ($r['block_kind'] === 'HOLD' && $r['state'] === 'ACTIVE' && $r['expires_at'] <= $now) $value['state'] = 'EXPIRED';
        $value['hall_name'] = $allItems[$r['resource_id']]['name'] ?? '';
        $value['booking_ref'] = $b['booking_ref'] ?? '';
        $blocks[] = $value;
    }
    foreach ($allDocs as $row) {
        $b = $allBookings[$row['booking_id'] ?? ''] ?? null;
        if (!visibleDocument($ctx, $row, $b)) continue;
        $v = safeRow('documents', $row);
        $v['booking_ref'] = $b['booking_ref'] ?? '';
        $v['customer_name'] = $v['party_snapshot']['customer_name'] ?? ($b ? (bookingParty($ctx, $b, $allUsers)['name'] ?: '') : '');
        $v['branch_name'] = $allBranches[hex($row['unit_id'])]['display_name'] ?? '';
        $accepted = array_values(array_filter(
            $approvalByDoc[$row['id']] ?? [],
            fn ($a) => $a['state'] === 'APPROVED' && (int) $a['is_final_step'] === 1
                && in_array($a['decision_kind'], ['QUOTE_ACCEPT','DOCUMENT_APPROVAL'], true)
                && $a['subject_digest'] === $row['content_digest']
        ))[0] ?? null;
        $v['accepted_at'] = $accepted['decided_at'] ?? null;
        $documents[$row['id']] = $v;
    }
    foreach ($allWork as $row) {
        $b = $allBookings[$row['booking_id']] ?? null;
        if (!visibleWork($ctx, $row, $b)) continue;
        $v = safeRow('work_orders', $row);
        $v['booking_ref'] = $b['booking_ref'] ?? '';
        $v['supplier_name'] = $supplierLookup[$row['supplier_id'] ?? '']['supplier_name'] ?? '';
        $v['branch_name'] = $allBranches[hex($row['unit_id'])]['display_name'] ?? '';
        $work[$row['id']] = $v;
    }
    foreach ($allOps as $row) {
        $b = $allBookings[$row['booking_id'] ?? ''] ?? null;
        if (!visibleOperation($ctx, $row, $b)) continue;
        $v = safeRow('financial_operations', $row);
        if(array_filter(['finance','approve','pay','audit'],fn($p)=>$ctx->can($p,$row['unit_id'])))
            $v['receipt_metadata']=receiptMetadata($row['receipt_metadata']??null);
        $v['booking_ref'] = $b['booking_ref'] ?? '';
        $v['supplier_name'] = $supplierLookup[$row['supplier_id'] ?? '']['supplier_name'] ?? '';
        if (!array_filter(['finance','approve','pay','audit'], fn ($p) => $ctx->can($p, $row['unit_id']))) {
            foreach (['executed_by_user_id','beneficiary_snapshot_ref','beneficiary_version','beneficiary_mask','operation_key','counter_fund_account_id','channel_account_id','fund_account_id','fx_source'] as $private) unset($v[$private]);
        }
        $operations[$row['id']] = $v;
    }

    $userRows = [];
    if ($ctx->can('users') || $ctx->can('roles') || $ctx->can('bookings')) {
        $allowedUserIds = [$user['id'] => true];
        foreach (tenantRows($ctx, 'role_grants') as $g) {
            if ($ctx->can('users', $g['unit_id']) || $ctx->can('roles', $g['unit_id'])) $allowedUserIds[$g['user_id']] = true;
        }
        foreach ($allBookings as $b) {
            if ($ctx->can('bookings', $b['unit_id']) && $b['customer_user_id']) $allowedUserIds[$b['customer_user_id']] = true;
        }
        $userRows = array_map(fn ($r) => safeRow('users', $r), array_values(array_intersect_key($allUsers, $allowedUserIds)));
    }
    $roleRows = tableRows($ctx, 'roles', ['roles','users']);
    if (!$roleRows && ($ctx->can('roles') || $ctx->can('users'))) $roleRows = tenantRows($ctx, 'roles', 'ORDER BY label');
    $items = array_map(fn ($r) => catalogDecoration(safeRow('catalog_items', $r)), tableRows($ctx, 'catalog_items', ['catalog','bookings','confirm','operations','reports']));
    $branches = [];
    foreach ($allBranches as $k => $r) {
        if ($r['unit_kind'] !== 'BRANCH') continue;
        if (in_array($k, $session['units'] ?? [], true) || $ctx->can('org', $r['id'])) {
            $decorated=decorateUnit($ctx->safeUnit($r));
            $remote=class_exists('BranchIntentApplication',false)?BranchIntentApplication::projection($ctx,$k):null;
            if($remote!==null)$decorated['remote_booking']=$remote;
            $branches[]=$decorated;
        }
    }

    $inspectionByLine = rowGroup($approvalsAll, 'target_line_id');
    $workLines = [];
    foreach (tenantRows($ctx, 'work_order_lines', 'ORDER BY line_no ASC') as $row) {
        if (!isset($work[$row['work_order_id']])) continue;
        $proj = safeRow('work_order_lines', $row);
        $proj['accepted_quantity'] = array_sum(array_column(array_filter($inspectionByLine[$row['id']] ?? [], fn ($app) => in_array($app['state'], ['APPROVED','PARTIAL'], true) && (int) $app['is_final_step'] === 1), 'accepted_quantity'));
        $workLines[] = $proj;
    }

    $approvalRows = tableRows($ctx, 'approvals', MRASIM_APPROVAL_READ);
    foreach ($approvalRows as &$approval) {
        $reviewer = $allUsers[$approval['decided_by_user_id'] ?? '']['display_name'] ?? '';
        $approval = safeRow('approvals', $approval);
        $approval['reviewer_name'] = $reviewer;
    }
    unset($approval);
    $attachments = [];
    foreach (tenantRows($ctx, 'attachments', 'ORDER BY created_at DESC') as $file) {
        if ($file['state'] === 'CLEAN' && canReadFile($ctx, $file)) $attachments[] = safeRow('attachments', $file);
    }
    $noticeRows = tenantRows($ctx, 'notifications', 'AND (recipient_user_id=?) ORDER BY created_at DESC LIMIT 250', [bytes($user['id'])]);
    $deliveryRows = tableRows($ctx, 'notifications', ['settings']);
    $auditRows = array_values(array_filter(
        tenantRows($ctx, 'audit_events', 'ORDER BY occurred_at DESC,id DESC LIMIT 1500'),
        fn ($r) => $ctx->can('audit', $r['unit_id'] ?? $root) || $ctx->can('settings', $r['unit_id'] ?? $root)
    ));
    $suppliers = tableRows($ctx, 'suppliers', ['suppliers','operations','finance','pay','reports','approve','audit'], 'managing_unit_id');
    $ownedSuppliers = array_values(array_filter($supplierLookup, fn ($r) => $ctx->can('portal', $r['managing_unit_id'], $r['id']) || $ctx->can('portal', null, $r['id'])));
    $suppliers = rowIndex([...$suppliers, ...$ownedSuppliers]);
    $accountRows = tableRows($ctx, 'financial_accounts', ['finance','approve','pay','audit']);
    $paymentUnits=[];
    foreach ($allBookings as $booking) if ($ctx->owns($booking)) $paymentUnits[$booking['unit_id']]=true;
    $paymentAccounts=[];
    foreach (tenantRows($ctx,'financial_accounts') as $account) {
        if ($account['account_kind']!=='BANK'||$account['state']!=='ACTIVE'||!isset($paymentUnits[$account['unit_id']])||empty($account['display_reference'])) continue;
        $paymentAccounts[]=['id'=>hex($account['id']),'unit_id'=>hex($account['unit_id']),'currency_code'=>$account['currency_code'],'account_name'=>$account['account_name'],'display_reference'=>$account['display_reference']];
    }
    $authRecords = array_map(function ($row) use ($ctx) {
        $v = safeRow('auth_records', $row);
        $v['current'] = $row['id'] === ($ctx->sessionRecord['id'] ?? null);
        return $v;
    }, $sessions);
    return [
        'session'=>$session, 'org'=>decorateUnit($session['org']), 'branches'=>$branches, 'items'=>$items, 'bookings'=>$bookings, 'blocks'=>$blocks,
        'documents'=>array_values($documents), 'documentLines'=>array_map(fn ($r) => safeRow('document_lines', $r), array_values(array_filter(
            tenantRows($ctx, 'document_lines', 'ORDER BY line_no ASC'), fn ($r) => isset($documents[$r['document_id']])
        ))),
        'workOrders'=>array_values($work), 'workLines'=>$workLines, 'suppliers'=>array_map(fn ($r) => safeRow('suppliers', $r), array_values($suppliers)),
        'approvals'=>$approvalRows, 'operations'=>array_values($operations), 'accounts'=>array_map(fn ($r) => safeRow('financial_accounts', $r), $accountRows), 'paymentAccounts'=>$paymentAccounts,
        'ledger'=>array_map(fn ($r) => safeRow('ledger_entries', $r), array_values(array_filter(
            tenantRows($ctx, 'ledger_entries', 'ORDER BY created_at DESC,line_no ASC'), fn ($r) => isset($operations[$r['operation_id']]) &&
                (bool) array_filter(['finance','approve','pay','audit'], fn ($p) => $ctx->can($p, refId($operations[$r['operation_id']]['unit_id'])))
        ))),
        'users'=>$userRows, 'roles'=>array_map(fn ($r) => safeRow('roles', $r), $roleRows),
        'rolePermissions'=>($ctx->can('roles') || $ctx->can('users')) ? array_map(fn ($r) => safeRow('role_permissions', $r), tenantRows($ctx, 'role_permissions')) : [],
        'grants'=>array_map(fn ($r) => safeRow('role_grants', $r), tableRows($ctx, 'role_grants', ['roles','users','audit'])),
        'attachments'=>$attachments, 'notifications'=>array_map(fn ($r) => safeRow('notifications', $r), $noticeRows),
        'deliveries'=>array_map(fn ($r) => safeRow('notifications', $r), $deliveryRows),
        'audit'=>array_map(fn ($r) => branchSyncSafeAudit($r), $auditRows), 'authRecords'=>$authRecords,
        'permissionCatalog'=>['org','users','roles','catalog','bookings','confirm','documents','operations','inspect','suppliers','finance','approve','pay','reports','audit','settings','portal'],
        'deployment'=>$ctx->can('*',$root)?deploymentStatus($ctx):null,
        'branch_sync'=>branchSyncStatus($ctx),
        'server_utc'=>$now,
        'platform'=>['database'=>$ctx->db->mysql ? 'MySQL' : 'SQLite','pwa'=>true,'mail'=>$ctx->db->config['mail_enabled'] ?? false],
    ];
}

function attachmentTarget(string $type): array
{
    return match ($type) {
        'booking' => ['bookings','target_booking_id'],
        'document' => ['documents','target_document_id'],
        'operation','payment' => ['financial_operations','target_operation_id'],
        'work','order','work_order' => ['work_orders','target_work_order_id'],
        'work_line' => ['work_order_lines','target_work_line_id'],
        'approval' => ['approvals','target_approval_id'],
        'item','hall' => ['catalog_items','target_item_id'],
        default => throw new Fault(422, 'حدد نوع المرفق.'),
    };
}

function canReadFile(Context $ctx, array $file): bool
{
    if ($file['state'] !== 'CLEAN') return false;
    $unit = $file['unit_id'];
    $cls = $file['access_class'];
    if (moduleFlags($ctx->org)['customers'] && $cls === 'PUBLIC_ASSET' && $file['target_item_id']) {
        $item = $ctx->db->get('catalog_items', $file['target_item_id']);
        $branch = $item ? $ctx->db->get('org_units', $item['unit_id']) : null;
        if ($item && $branch && $item['is_public'] && $item['state'] === 'ACTIVE' && $branch['public_listing'] && $branch['state'] === 'ACTIVE' && $ctx->org['public_listing']) return true;
    }
    if (!$ctx->user) return false;
    if ($ctx->can('audit', $unit) || $ctx->can('settings', $unit)) return true;
    if ($file['target_booking_id']) {
        $record = $ctx->db->get('bookings', $file['target_booking_id']);
        return $record && ($ctx->can('bookings', $unit) || ($cls === 'CUSTOMER_VISIBLE' && $ctx->owns($record)));
    }
    if ($file['target_operation_id']) {
        $record = $ctx->db->get('financial_operations', $file['target_operation_id']);
        $booking = !empty($record['booking_id']) ? $ctx->db->get('bookings', $record['booking_id']) : null;
        return $record && ($ctx->can('finance', $unit) || $ctx->can('approve', $unit)
            || ($cls !== 'STAFF_ONLY' && visibleOperation($ctx, $record, $booking)));
    }
    if ($file['target_document_id']) {
        $record = $ctx->db->get('documents', $file['target_document_id']);
        $booking = !empty($record['booking_id']) ? $ctx->db->get('bookings', $record['booking_id']) : null;
        return $record && ($ctx->can('documents', $unit) || ($cls === 'CUSTOMER_VISIBLE' && visibleDocument($ctx, $record, $booking)));
    }
    if ($file['target_work_order_id'] || $file['target_work_line_id']) {
        $line = $file['target_work_line_id'] ? $ctx->db->get('work_order_lines', $file['target_work_line_id']) : null;
        $id = $file['target_work_order_id'] ?? ($line['work_order_id'] ?? '');
        $record = $ctx->db->get('work_orders', $id);
        return $record && ($ctx->can('operations', $unit) || $ctx->can('inspect', $unit) || $ctx->can('approve', $unit)
            || ($cls === 'SUPPLIER_VISIBLE' && $record['supplier_id'] && $ctx->can('portal', $unit, $record['supplier_id'])));
    }
    return $file['target_item_id'] ? $ctx->can('catalog', $unit) : $ctx->can('approve', $unit);
}

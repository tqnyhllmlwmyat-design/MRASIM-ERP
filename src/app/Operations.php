<?php
declare(strict_types=1);

function workAudit(Context $ctx, array $order, string $action, array $extra = []): array
{
    return audit($ctx->db, 'DOMAIN_ACTION', $order['org_id'], $order['unit_id'], $ctx->actor, [
        'action' => $action, 'work_order_id' => hex($order['id']), 'order_no' => $order['order_no'], 'state' => $order['state'],
    ] + $extra);
}

function workScope(Context $ctx, array $order, bool $allowSupplier = false, string $permission = 'operations'): void
{
    if ($allowSupplier && $order['supplier_id'] && $ctx->can('portal', $order['unit_id'], $order['supplier_id'])) {
        return;
    }
    $ctx->must($permission, $order['unit_id']);
}

function workSupplier(Context $ctx, array $booking, mixed $id): array
{
    requireModule($ctx,'suppliers');
    $supplier = $ctx->record('suppliers', $id);
    if ($supplier['managing_unit_id'] !== $booking['unit_id'] && $supplier['managing_unit_id'] !== $ctx->org['id'] &&
        !$ctx->can('suppliers', $supplier['managing_unit_id']) && !$ctx->can('operations', $supplier['managing_unit_id'])) {
        throw new Fault(403, 'المورد خارج نطاق التوريد المتاح للفرع.');
    }
    if ($supplier['state'] !== 'ACTIVE') {
        throw new Fault(422, 'اختر موردًا نشطًا.');
    }
    return $supplier;
}

function workAssignee(Context $ctx, string $unit, mixed $id): ?string
{
    if (!$id) {
        return null;
    }
    $person = $ctx->record('users', $id);
    $grants = $ctx->db->all(
        "SELECT g.unit_id,g.scope_mode FROM role_grants g JOIN roles r ON r.id=g.role_id AND r.org_id=g.org_id
         JOIN role_permissions p ON p.role_id=r.id AND p.org_id=r.org_id
         WHERE g.org_id=? AND g.user_id=? AND g.audience='STAFF' AND g.state='ACTIVE' AND r.state='ACTIVE'
         AND p.permission_code IN ('operations','inspect','*') AND p.state='ENABLED'
         AND g.valid_from<=? AND (g.valid_to IS NULL OR g.valid_to>?)",
        [bytes($ctx->org['id']), bytes($person['id']), utc(), utc()]
    );
    if ($person['state'] === 'ACTIVE') {
        foreach ($grants as $grant) {
            if (workflowGrantCovers($ctx, $grant, $unit)) {
                return $person['id'];
            }
        }
    }
    throw new Fault(422, 'الموظف المحدد لا يملك تفويض تشغيل في هذا الفرع.');
}

function workLines(Context $ctx, array $order): array
{
    return $ctx->db->all(
        'SELECT * FROM work_order_lines WHERE org_id=? AND work_order_id=? ORDER BY line_no',
        [bytes($order['org_id']), bytes($order['id'])]
    );
}

function workLine(Context $ctx, array $order, mixed $lineId = null): array
{
    if (!$lineId) {
        $lines = workLines($ctx, $order);
        if (count($lines) === 1) {
            return $lines[0];
        }
        throw new Fault(422, 'اختر بند العمل المطلوب.');
    }
    $line = $ctx->record('work_order_lines', $lineId);
    if ($line['work_order_id'] !== $order['id']) {
        throw new Fault(422, 'البند لا يتبع أمر العمل المحدد.');
    }
    return $line;
}

function workAccepted(Context $ctx, array $line): int
{
    $total = 0;
    foreach ($ctx->db->all(
        "SELECT accepted_quantity FROM approvals WHERE org_id=? AND target_line_id=? AND decision_kind='DELIVERY_ACCEPT'
         AND state IN ('APPROVED','PARTIAL') AND is_final_step=1 AND accepted_quantity IS NOT NULL",
        [bytes($line['org_id']), bytes($line['id'])]
    ) as $decision) {
        $total += finQuantity($decision['accepted_quantity']);
    }
    return $total;
}

function workNewLines(Context $ctx, array $order, array $input, array $booking): void
{
    if ($input === [] || count($input) > 120) {
        throw new Fault(422, 'أدخل من بند واحد إلى 120 بند عمل.');
    }
    $offset=(int)($ctx->db->one('SELECT MAX(line_no) AS n FROM work_order_lines WHERE org_id=? AND work_order_id=?',[bytes($order['org_id']),bytes($order['id'])])['n']??0);
    foreach (array_values($input) as $index => $entry) {
        if (!is_array($entry)) {
            throw new Fault(422, 'بيانات بند العمل غير صالحة.');
        }
        $supplier = $order['work_kind'] === 'SUPPLIER_ORDER';
        $check = in_array($order['work_kind'], ['READINESS_CHECK', 'HANDOVER_CHECK'], true);
        $kind = strtoupper((string) ($entry['line_kind'] ?? ($supplier ? 'SERVICE' : ($check ? 'CHECK_ITEM' : 'TASK'))));
        if (!in_array($kind, ['MATERIAL', 'SERVICE', 'TASK', 'CHECK_ITEM', 'DAMAGE'], true)) {
            throw new Fault(422, 'نوع بند العمل غير صالح.');
        }
        $ordered = finQuantity($entry['quantity'] ?? $entry['quantity_ordered'] ?? 1);
        $cost = $entry['unit_cost'] ?? $entry['agreed_unit_cost'] ?? $entry['unit_price'] ?? null;
        $unitCost = $supplier ? finMoney($cost, true) : null;
        if ($unitCost !== null) {
            finProduct($ordered, $unitCost);
        }
        $unitCode = strtoupper(trim((string) ($entry['unit_code'] ?? 'ITEM')));
        if (!preg_match('/^[A-Z0-9][A-Z0-9_-]{0,23}$/D', $unitCode)) {
            throw new Fault(422, 'رمز وحدة البند غير صالح.');
        }
        $source = null;
        if (!empty($entry['source_document_line_id'])) {
            $source = $ctx->record('document_lines', $entry['source_document_line_id']);
            $document = $ctx->db->get('documents', $source['document_id']);
            if (!$document || $document['booking_id'] !== $order['booking_id'] || $document['state'] !== 'ISSUED') {
                throw new Fault(422, 'البند التجاري لا يطابق الحجز أو وثيقته الصادرة.');
            }
        }
        $due = empty($entry['due_at']) ? null : workflowDate($entry['due_at'], $booking['display_timezone']);
        if ($due !== null && $due > $order['due_at']) {
            throw new Fault(422, 'موعد البند يتجاوز موعد أمر العمل.');
        }
        $ctx->db->insert('work_order_lines', [
            'org_id' => $order['org_id'], 'work_order_id' => $order['id'], 'source_document_line_id' => $source['id'] ?? null,
            'line_no' => $offset + $index + 1, 'line_kind' => $kind,
            'description' => label($entry['description'] ?? $entry['title'] ?? $order['title'], 500),
            'unit_code' => $unitCode, 'quantity_ordered' => finFormat($ordered, 3),
            'agreed_unit_cost' => $unitCost === null ? null : finFormat($unitCost),
            'is_required' => array_key_exists('is_required', $entry) ? (int) filter_var($entry['is_required'], FILTER_VALIDATE_BOOL) : 1,
            'due_at' => $due, 'state' => 'OPEN',
        ], $ctx->actor);
    }
}

function workSave(Context $ctx, array $data, bool $complaint = false, ?array $previous = null): array
{
    $user = $ctx->signedIn();
    if ($previous && str_starts_with($previous['order_no'],'REQ-')) throw new Fault(409,'القائمة مولدة من متطلبات الحجز؛ استخدم إعادة الإسناد وتسجيل إنجاز البنود.');
    $booking = $ctx->record('bookings', $previous ? hex($previous['booking_id']) : ($data['booking_id'] ?? ''));
    if (!$complaint || !$ctx->owns($booking)) {
        $ctx->must('operations', $booking['unit_id']);
    }
    $kind = $previous['work_kind'] ?? ($complaint ? 'COMPLAINT' : strtoupper((string) ($data['work_kind'] ?? (!empty($data['supplier_id']) ? 'SUPPLIER_ORDER' : 'INTERNAL_TASK'))));
    if (!in_array($kind, ['SUPPLIER_ORDER', 'INTERNAL_TASK', 'READINESS_CHECK', 'HANDOVER_CHECK', 'COMPLAINT'], true)) {
        throw new Fault(422, 'نوع أمر العمل غير صالح.');
    }
    if ($kind === 'COMPLAINT') {
        finState($booking, ['UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD', 'CONFIRMED', 'IN_PROGRESS', 'CLOSED', 'CANCELLED', 'UNAVAILABLE']);
    } else {
        finState($booking, ['UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD', 'CONFIRMED', 'IN_PROGRESS']);
    }
    if ($kind==='SUPPLIER_ORDER') requireModule($ctx,'suppliers');
    $supplier = $kind === 'SUPPLIER_ORDER' ? workSupplier($ctx, $booking, $data['supplier_id'] ?? hex($previous['supplier_id'] ?? null)) : null;
    if ($previous && $previous['state'] === 'ISSUED' && ($supplier['id'] ?? null) !== $previous['supplier_id']) {
        throw new Fault(409, 'لتغيير مورد أمر صادر، استخدم إجراء إعادة الإسناد.');
    }
    $title = label($data['title'] ?? $previous['title'] ?? null, 180);
    $specification = label(($data['specification'] ?? $data['note'] ?? $data['description'] ?? $previous['specification'] ?? '') ?: $title, 8000);
    $due = $complaint ? ($previous['due_at'] ?? utc(time() + 72 * 3600)) : (!empty($data['due_at'])
        ? workflowDate($data['due_at'], $booking['display_timezone']) : ($previous['due_at'] ?? null));
    if ($due === null) throw new Fault(422, 'حدّد موعد تسليم أمر العمل.');
    $draft = $previous ? $previous['state'] === 'DRAFT' : !$complaint && filter_var($data['draft'] ?? false, FILTER_VALIDATE_BOOL);
    if (!$draft && $due <= utc()) {
        throw new Fault(422, 'اختر موعد تسليم لاحقًا.');
    }
    $responseDue = null;
    if ($supplier !== null) {
        $responseDue = !empty($data['response_due_at']) ? workflowDate($data['response_due_at'], $booking['display_timezone']) : min($due, utc(time() + 48 * 3600));
        if ($responseDue > $due || (!$draft && $responseDue <= utc())) {
            throw new Fault(422, 'حدد مهلة رد صالحة قبل موعد التسليم.');
        }
    }
    $limit = $data['advance_limit'] ?? $previous['advance_limit'] ?? '';
    $advanceLimit = $supplier && $limit !== '' ? finMoney($limit, true) : 0;
    $advanceCondition = $supplier ? label($data['advance_condition'] ?? $previous['advance_condition'] ?? null, 500, $advanceLimit > 0) : null;
    $assignee = $complaint ? $booking['owner_user_id'] : workAssignee($ctx, $booking['unit_id'], $data['assignee_user_id'] ?? hex($previous['assignee_user_id'] ?? null));
    $values = [
        'supplier_id' => $supplier['id'] ?? null, 'assignee_user_id' => $assignee,
        'work_kind' => $kind, 'title' => $title,
         'specification' => $specification,
        'task_department'=>$kind==='INTERNAL_TASK'?label($data['department']??$previous['task_department']??'',64,false):null,
        'task_priority'=>$kind==='INTERNAL_TASK'?choiceValue($data['priority']??$previous['task_priority']??'NORMAL',['NORMAL','HIGH','CRITICAL']):'NORMAL',
        'state' => $draft ? 'DRAFT' : 'ISSUED',
        'currency_code' => $supplier ? finCurrency($ctx, $booking['unit_id'], $data['currency'] ?? $previous['currency_code'] ?? null) : null,
        'advance_limit' => $advanceLimit ? finFormat($advanceLimit) : null,
        'advance_condition' => $advanceCondition ?: null,
        'issued_at' => $draft ? null : ($previous['issued_at'] ?? utc()), 'due_at' => $due, 'response_due_at' => $responseDue,
    ];
    if ($previous) {
        $order = $ctx->db->update('work_orders', $previous, $values, $ctx->actor);
    } else {
        $order = $ctx->db->insert('work_orders', $values + [
            'org_id' => $booking['org_id'], 'unit_id' => $booking['unit_id'], 'booking_id' => $booking['id'],
            'order_no' => 'WO-' . strtoupper(substr(hex(newId()), 0, 12)),
        ], $ctx->actor);
    }
    if (!$previous || array_key_exists('lines', $data)) {
        $input = $data['lines'] ?? [['description' => $title, 'quantity' => $data['quantity'] ?? 1, 'unit_cost' => $data['unit_cost'] ?? null]];
        if (!is_array($input)) throw new Fault(422, 'أدخل بنود أمر العمل.');
        if ($previous) {
            foreach (workLines($ctx, $order) as $line) {
                if ($line['state'] !== 'OPEN' || $line['checked_at'] !== null) {
                    throw new Fault(409, 'بدأ تنفيذ أحد البنود، وتعذّر استبدال قائمة البنود.');
                }
            }
            $ctx->db->deleteEditableLines('work_order_lines',$order['org_id'],$order['id'],$ctx->actor);
        }
        workNewLines($ctx, $order, $input, $booking);
    }
    foreach (workLines($ctx, $order) as $line) {
        if ($line['due_at'] !== null && $line['due_at'] > $due) throw new Fault(422, 'موعد البند يتجاوز موعد أمر العمل.');
    }
    if ($advanceLimit > 0) {
        $total = 0;
        foreach (workLines($ctx, $order) as $line) {
            $total += finProduct(finQuantity($line['quantity_ordered']), finMoney($line['agreed_unit_cost'], true));
        }
        if ($advanceLimit > $total) {
            throw new Fault(422, 'حد المقدّم يتجاوز القيمة المتفق عليها للأمر.');
        }
    }
    $event = workAudit($ctx, $order, $previous ? 'work.edited' : ($complaint ? 'work.complaint' : 'work.created'), [
        'booking_id' => hex($booking['id']), 'user_id' => hex($user['id']),
    ]);
    if (!$draft && $supplier !== null) {
        workflowSupplierNotice($ctx, $event, $order['unit_id'], $supplier['id'], 'SUPPLIER_ORDER_ISSUED', [
            'id' => hex($order['id']), 'order_no' => $order['order_no'], 'title' => $order['title'], 'message' => $previous ? 'حُدّث تكليف التوريد' : 'تم إصدار تكليف توريد',
        ]);
    }
    if (!$draft && $assignee !== null && $assignee !== $user['id']) {
        workflowNotify($ctx, $event, $order['unit_id'], $assignee, 'STAFF', 'WORK_ASSIGNED', [
            'id' => hex($order['id']), 'order_no' => $order['order_no'], 'title' => $order['title'], 'message' => 'تم إسناد أمر عمل',
        ]);
    }
    return workflowResult($order, ['order_no' => $order['order_no']]);
}

function workIssue(Context $ctx, array $order, array $data): array
{
    finState($order, ['DRAFT', 'ISSUED']);
    if ($order['state'] === 'ISSUED' && $order['response_code'] !== 'PROPOSE') {
        throw new Fault(409, 'أمر العمل صادر بالفعل.');
    }
    $booking = $ctx->db->get('bookings', $order['booking_id']);
    $due = !empty($data['due_at']) ? workflowDate($data['due_at'], $booking['display_timezone']) : $order['due_at'];
    if ($due <= utc()) {
        throw new Fault(422, 'حدّد موعد تسليم صالحًا لإصدار الأمر.');
    }
    $responseDue = $order['supplier_id'] ? min($due, utc(time() + 48 * 3600)) : null;
    $order = $ctx->db->update('work_orders', $order, [
        'state' => 'ISSUED', 'issued_at' => utc(), 'due_at' => $due, 'response_due_at' => $responseDue,
        'response_code' => null, 'response_at' => null, 'response_note' => null,
    ], $ctx->actor);
    $event = workAudit($ctx, $order, 'work.issued', ['due_at' => $due]);
    if ($order['supplier_id']) {
        workflowSupplierNotice($ctx, $event, $order['unit_id'], $order['supplier_id'], 'SUPPLIER_ORDER_ISSUED', [
            'id' => hex($order['id']), 'order_no' => $order['order_no'], 'title' => $order['title'], 'message' => 'أصبح أمر التوريد جاهزًا للرد',
        ]);
    }
    return workflowResult($order);
}

function workRespond(Context $ctx, array $order, array $data): array
{
    if (!$order['supplier_id']) {
        throw new Fault(422, 'الرد متاح على أوامر التوريد.');
    }
    $ctx->must('portal', $order['unit_id'], $order['supplier_id']);
    finState($order, ['ISSUED']);
    if ($order['response_at'] !== null || ($order['response_due_at'] && $order['response_due_at'] <= utc())) {
        throw new Fault(409, 'انتهت صلاحية الرد الحالي. راجع مسؤول التكليف.');
    }
    $response = strtoupper((string) ($data['response'] ?? $data['response_code'] ?? ''));
    if (!in_array($response, ['ACCEPT', 'DECLINE', 'PROPOSE'], true)) {
        throw new Fault(422, 'اختر قبولًا أو اعتذارًا أو اقتراح موعد.');
    }
    $note = label($data['note'] ?? $data['response_note'] ?? null, 500, $response !== 'ACCEPT');
    $proposed = null;
    if ($response === 'PROPOSE') {
        $booking = $ctx->db->get('bookings', $order['booking_id']);
        $proposed = workflowDate($data['proposed_at'] ?? null, $booking['display_timezone']);
        if ($proposed <= utc()) {
            throw new Fault(422, 'اقترح موعد تسليم لاحقًا.');
        }
        $suffix = ' · ' . clockAt($proposed, $booking['display_timezone']);
        $note = label($note . $suffix, 500);
    }
    $order = $ctx->db->update('work_orders', $order, [
        'state' => ['ACCEPT' => 'ACCEPTED', 'DECLINE' => 'DECLINED', 'PROPOSE' => 'ISSUED'][$response],
        'response_code' => $response, 'response_at' => utc(), 'response_note' => $note ?: null,
    ], $ctx->actor);
    $event = workAudit($ctx, $order, 'work.responded', ['response' => $response, 'proposed_at' => $proposed, 'note' => $note]);
    if ($order['assignee_user_id']) {
        workflowNotify($ctx, $event, $order['unit_id'], $order['assignee_user_id'], 'STAFF', 'SUPPLIER_ORDER_RESPONSE', [
            'id' => hex($order['id']), 'order_no' => $order['order_no'], 'message' => 'ورد رد المورد على التكليف', 'response' => $response,
        ]);
    }
    return workflowResult($order);
}

function workProgress(Context $ctx, array $order, array $data): array
{
    $supplier = $order['work_kind'] === 'SUPPLIER_ORDER';
    finState($order, $supplier ? ['ACCEPTED', 'IN_PROGRESS', 'PART_ACCEPTED', 'RETURNED'] : ['ISSUED', 'ACCEPTED', 'IN_PROGRESS', 'PART_ACCEPTED', 'RETURNED']);
    $progress = filter_var($data['progress'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 100]]);
    if ($progress === false) {
        throw new Fault(422, 'أدخل نسبة إنجاز بين 0 و100.');
    }
    $note = label($data['note'] ?? null, 700, false);
    $lines = !empty($data['line_id']) ? [workLine($ctx, $order, $data['line_id'])] : workLines($ctx, $order);
    $changed = false;
    foreach ($lines as $line) {
        if (in_array($line['state'], ['OPEN', 'IN_PROGRESS', 'RETURNED', 'PART_ACCEPTED'], true)) {
            $ctx->db->update('work_order_lines', $line, [
                'state' => $line['state'] === 'PART_ACCEPTED' ? 'PART_ACCEPTED' : 'IN_PROGRESS', 'note' => $note ?: $line['note'],
            ], $ctx->actor);
            $changed = true;
        }
    }
    if (!$changed) {
        throw new Fault(409, 'لا توجد بنود مفتوحة لتحديث الإنجاز.');
    }
    $order = $ctx->db->update('work_orders', $order, [
        'state' => $order['state'] === 'PART_ACCEPTED' ? 'PART_ACCEPTED' : 'IN_PROGRESS',
    ], $ctx->actor);
    workAudit($ctx, $order, 'work.progress', ['progress' => $progress, 'note' => $note, 'line_id' => $data['line_id'] ?? null]);
    return workflowResult($order, ['progress' => $progress]);
}

function workProofs(Context $ctx, array $order, array $line, ?array $ids): array
{
    if ($ids !== null && count($ids) > 12) {
        throw new Fault(422, 'اختر حتى 12 مرفقًا لبند التسليم.');
    }
    if (!$ids) {
        $files = $ctx->db->all(
            "SELECT * FROM attachments WHERE org_id=? AND unit_id=? AND (target_work_line_id=? OR target_work_order_id=?)
             AND state='CLEAN' AND file_purpose='DELIVERY_PROOF' ORDER BY created_at DESC,id LIMIT 1",
            [bytes($order['org_id']), bytes($order['unit_id']), bytes($line['id']), bytes($order['id'])]
        );
    } else {
        $files = [];
        foreach ($ids as $id) {
            $files[] = $ctx->record('attachments', $id);
        }
    }
    $proofs = [];
    foreach ($files as $file) {
        if ($file['state'] !== 'CLEAN' || $file['file_purpose'] !== 'DELIVERY_PROOF' ||
            $file['unit_id'] !== $order['unit_id'] ||
            ($file['target_work_line_id'] !== $line['id'] && $file['target_work_order_id'] !== $order['id'])) {
            throw new Fault(422, 'إثبات التسليم لا يتبع البند أو أمر العمل.');
        }
        $proofs[hex($file['id'])] = hex($file['sha256_digest']);
    }
    ksort($proofs);
    if ($order['supplier_id'] && $proofs === []) {
        throw new Fault(422, 'أرفق إثبات التسليم على أمر التوريد أو بنده قبل الإرسال.');
    }
    return $proofs;
}

function workDeliveryDigest(array $order, array $line, array $summary): string
{
    ksort($summary);
    return hash('sha256', packJson([
        hex($order['id']), hex($order['booking_id']), hex($order['supplier_id']), $order['currency_code'],
        hex($line['id']), $line['description'], finFormat(finQuantity($line['quantity_ordered']), 3),
        $line['agreed_unit_cost'] === null ? null : finFormat(finMoney($line['agreed_unit_cost'], true)), $summary,
    ]), true);
}

function workSubmit(Context $ctx, array $order, array $data): array
{
    $user = $ctx->signedIn();
    $states = ['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED', 'PART_ACCEPTED', 'RETURNED'];
    if (!$order['supplier_id']) {
        $states[] = 'ISSUED';
    }
    finState($order, $states);
    if (in_array($order['work_kind'], ['READINESS_CHECK', 'HANDOVER_CHECK'], true)) {
        throw new Fault(422, 'سجّل نتيجة بند الفحص من نموذج الفحص.');
    }
    $note = label($data['note'] ?? null, 700, false);
    $requests = $data['lines'] ?? null;
    if ($requests === null && (!empty($data['line_id']) || isset($data['quantity']))) {
        $requests = [$data];
    }
    if ($requests === null) {
        $requests = [];
        foreach (workLines($ctx, $order) as $line) {
            if (in_array($line['state'], ['OPEN', 'IN_PROGRESS', 'PART_ACCEPTED', 'RETURNED'], true)) {
                $requests[] = ['line_id' => hex($line['id']), 'quantity' => finFormat(finQuantity($line['quantity_ordered']) - workAccepted($ctx, $line), 3)];
            }
        }
    }
    if (!is_array($requests) || $requests === [] || count($requests) > 120) {
        throw new Fault(422, 'اختر بندًا أو أكثر من البنود المتبقية للتسليم.');
    }
    $approvalIds = [];
    foreach ($requests as $request) {
        if (!is_array($request)) {
            throw new Fault(422, 'بيانات كمية التسليم غير صالحة.');
        }
        $line = workLine($ctx, $order, $request['line_id'] ?? $request['id'] ?? null);
        finState($line, ['OPEN', 'IN_PROGRESS', 'PART_ACCEPTED', 'RETURNED']);
        $remaining = finQuantity($line['quantity_ordered']) - workAccepted($ctx, $line);
        $quantity = isset($request['quantity']) && $request['quantity'] !== '' ? finQuantity($request['quantity']) : $remaining;
        if ($quantity <= 0 || $quantity > $remaining) {
            throw new Fault(409, 'كمية التسليم تتجاوز كمية البند المتبقية.');
        }
        $ids = $request['attachment_ids'] ?? $data['attachment_ids'] ?? null;
        if ($ids !== null && !is_array($ids)) {
            throw new Fault(422, 'قائمة إثباتات التسليم غير صالحة.');
        }
        $proofs = workProofs($ctx, $order, $line, $ids);
        $lineNote = label($request['note'] ?? $note, 700, false);
        $deliveredAt = utc();
        if (!empty($request['delivered_at'])) {
            $booking = $ctx->db->get('bookings', $order['booking_id']);
            $deliveredAt = workflowDate($request['delivered_at'], $booking['display_timezone']);
            if ($deliveredAt > utc()) {
                throw new Fault(422, 'وقت التسليم المسجل في المستقبل.');
            }
        }
        $line = $ctx->db->update('work_order_lines', $line, [
            'state' => 'SUBMITTED', 'note' => $lineNote ?: $line['note'],
        ], $ctx->actor);
        $summary = [
            'version' => 1, 'work_order_id' => hex($order['id']), 'order_no' => $order['order_no'],
            'title' => $line['description'], 'quantity' => finFormat($quantity, 3),
            'proofs' => $proofs, 'note' => $lineNote, 'delivered_at' => $deliveredAt,
        ];
        $approval = $ctx->db->insert('approvals', [
            'org_id' => $order['org_id'], 'unit_id' => $order['unit_id'], 'target_line_id' => $line['id'],
            'decision_kind' => 'DELIVERY_ACCEPT', 'chain_id' => newId(), 'step_no' => 1, 'attempt_no' => 1, 'is_final_step' => 1,
            'target_version' => $line['row_version'], 'subject_digest' => workDeliveryDigest($order, $line, $summary),
            'policy_snapshot' => ['version' => 1, 'independent_receiver' => true], 'request_summary' => $summary,
            'requested_by_user_id' => $user['id'], 'state' => 'PENDING', 'submitted_quantity' => finFormat($quantity, 3),
            'evidence_delivered_at' => $deliveredAt,
        ], $ctx->actor);
        $approvalIds[] = hex($approval['id']);
    }
    $order = $ctx->db->update('work_orders', $order, ['state' => 'SUBMITTED'], $ctx->actor);
    $event = workAudit($ctx, $order, 'work.delivery.submitted', ['approval_ids' => $approvalIds]);
    if ($order['assignee_user_id'] && $order['assignee_user_id'] !== $user['id']) {
        workflowNotify($ctx, $event, $order['unit_id'], $order['assignee_user_id'], 'STAFF', 'WORK_INSPECTION_REQUIRED', [
            'id' => hex($order['id']), 'order_no' => $order['order_no'], 'message' => 'تم تقديم تسليم بانتظار الفحص',
        ]);
    }
    return workflowResult($order, ['approval_id' => $approvalIds[0], 'approval_ids' => $approvalIds]);
}

function workRecalculate(Context $ctx, array $order): array
{
    $lines = workLines($ctx, $order);
    $allResolved = true;
    $hasPending = false;
    $hasAccepted = false;
    $hasReturned = false;
    foreach ($lines as $line) {
        $resolved = in_array($line['state'], ['ACCEPTED', 'CLOSED'], true);
        $hasPending = $hasPending || $line['state'] === 'SUBMITTED';
        $hasAccepted = $hasAccepted || $resolved || $line['state'] === 'PART_ACCEPTED';
        $hasReturned = $hasReturned || $line['state'] === 'RETURNED';
        if ($order['supplier_id'] || $line['is_required']) {
            $allResolved = $allResolved && $resolved;
        }
    }
    $next = match (true) {
        $hasPending => 'SUBMITTED',
        $allResolved => 'DELIVERED',
        $hasAccepted => 'PART_ACCEPTED',
        $hasReturned => 'RETURNED',
        default => 'IN_PROGRESS',
    };
    return $ctx->db->update('work_orders', $order, ['state' => $next, 'completed_at' => $next === 'DELIVERED' ? utc() : null], $ctx->actor);
}

function workDecideApproval(Context $ctx, array $approval, array $data): array
{
    $ctx->must('inspect', $approval['unit_id']);
    $user = finIndependentDecision($ctx, $approval);
    finState($approval, ['PENDING']);
    $line = $ctx->db->get('work_order_lines', $approval['target_line_id']);
    $order = $line === null ? null : $ctx->db->get('work_orders', $line['work_order_id']);
    if ($order === null || $order['org_id'] !== $approval['org_id'] || $order['unit_id'] !== $approval['unit_id']) {
        throw new Fault(409, 'بند طلب الاستلام أو الفحص غير موجود.');
    }
    finState($order, ['ISSUED', 'ACCEPTED', 'IN_PROGRESS', 'SUBMITTED', 'PART_ACCEPTED', 'RETURNED']);
    workflowVersion($line, (int) $approval['target_version']);
    $summary = unpackJson($approval['request_summary']);
    if (!hash_equals($approval['subject_digest'], workDeliveryDigest($order, $line, $summary))) {
        throw new Fault(409, 'تغيرت بيانات موضوع الفحص. يلزم تقديم طلب جديد.');
    }
    $decision = finDecision($data);
    $reason = label($data['note'] ?? $data['reason'] ?? null, 700, in_array($decision, ['REJECTED', 'RETURNED'], true));
    if ($approval['decision_kind'] === 'CHECK_EXCEPTION') {
        return workDecideException($ctx, $approval, $order, $line, $user['id'], $decision, $reason);
    }
    finState($line, ['SUBMITTED']);
    $submitted = finQuantity($approval['submitted_quantity']);
    $already = workAccepted($ctx, $line);
    $ordered = finQuantity($line['quantity_ordered']);
    $supplied = $data['accepted_quantity'] ?? $data['quantity'] ?? null;
    $accepted = match ($decision) {
        'APPROVED' => $supplied === null || $supplied === '' ? $submitted : finQuantity($supplied),
        'PARTIAL' => finQuantity($supplied),
        default => 0,
    };
    if ($accepted > $submitted || $accepted + $already > $ordered) {
        throw new Fault(409, 'الكمية المقبولة تتجاوز المقدّم أو المتبقي من البند.');
    }
    if ($accepted > 0 && $accepted < $submitted) {
        $decision = 'PARTIAL';
    } elseif ($decision === 'PARTIAL') {
        throw new Fault(422, 'للجزئي اختر كمية أقل من الكمية المقدّمة.');
    }
    $amount = null;
    if ($accepted > 0) {
        $currentProofs = workProofs($ctx, $order, $line, array_keys($summary['proofs'] ?? []));
        foreach (($summary['proofs'] ?? []) as $id => $digest) {
            if (($currentProofs[$id] ?? null) !== $digest) {
                throw new Fault(409, 'تغيّر دليل التسليم المطلوب لاعتماد الكمية.');
            }
        }
        if ($order['supplier_id'] && empty($summary['proofs'])) {
            throw new Fault(409, 'ينقص الطلب إثبات التسليم المثبت.');
        }
        if ($line['agreed_unit_cost'] !== null) {
            $amount = finFormat(finProduct($accepted, finMoney($line['agreed_unit_cost'], true)));
        }
    }
    $approval = $ctx->db->update('approvals', $approval, [
        'state' => $decision, 'decided_at' => utc(), 'decided_by_user_id' => $user['id'],
        'accepted_quantity' => $accepted === 0 ? null : finFormat($accepted, 3),
        'authorized_amount' => $amount, 'currency_code' => $amount === null ? null : $order['currency_code'],
        'reason' => $reason ?: null,
    ], $ctx->actor);
    $next = $already + $accepted >= $ordered ? 'ACCEPTED' : ($already + $accepted > 0 ? 'PART_ACCEPTED' : 'RETURNED');
    $line = $ctx->db->update('work_order_lines', $line, [
        'state' => $next, 'checked_at' => utc(), 'note' => $reason ?: $line['note'],
    ], $ctx->actor);
    $accrual = $accepted > 0 ? financeSupplierAccrual($ctx, $order, $line, $approval, $accepted) : null;
    $order = workRecalculate($ctx, $order);
    $event = workAudit($ctx, $order, 'work.delivery.inspected', [
        'approval_id' => hex($approval['id']), 'line_id' => hex($line['id']),
        'accepted_quantity' => finFormat($accepted, 3), 'decision' => $decision, 'accrual_id' => hex($accrual['id'] ?? null),
    ]);
    if ($order['supplier_id']) {
        workflowSupplierNotice($ctx, $event, $order['unit_id'], $order['supplier_id'], 'SUPPLIER_DELIVERY_INSPECTED', [
            'id' => hex($order['id']), 'order_no' => $order['order_no'], 'decision' => $decision,
            'message' => $accepted > 0 ? 'تم اعتماد الكمية المستلمة' : 'أُعيد بند التسليم بعد الفحص',
        ]);
    }
    return workflowResult($order, [
        'approval_id' => hex($approval['id']), 'approval_state' => $approval['state'],
        'line_id' => hex($line['id']), 'accrual_id' => hex($accrual['id'] ?? null),
    ]);
}

function workInspect(Context $ctx, array $order, array $data): array
{
    if (!empty($data['approval_id'])) {
        $approval = $ctx->record('approvals', $data['approval_id']);
        $line = workLine($ctx, $order, hex($approval['target_line_id']));
    } else {
        $line = workLine($ctx, $order, $data['line_id'] ?? null);
        $approval = $ctx->db->one(
            "SELECT * FROM approvals WHERE org_id=? AND target_line_id=? AND decision_kind='DELIVERY_ACCEPT' AND state='PENDING'
             ORDER BY created_at DESC,id LIMIT 1",
            [bytes($order['org_id']), bytes($line['id'])]
        );
    }
    if ($approval === null || $approval['target_line_id'] !== $line['id'] || $approval['decision_kind'] !== 'DELIVERY_ACCEPT') {
        throw new Fault(409, 'لا يوجد طلب تسليم معلّق لهذا البند.');
    }
    return workDecideApproval($ctx, $approval, $data);
}

/** An inspector records a damage estimate and its evidence atomically.
 * The financial deduction remains a separate, independently approved movement. */
function workRecordDamage(Context $ctx,array $order,array $data):array
{
    $ctx->must('inspect',$order['unit_id']);
    if($order['work_kind']!=='HANDOVER_CHECK'||$order['supplier_id']!==null)throw new Fault(422,'تسجيل الضرر خاص بمحضر تسليم الحجز.');
    finState($order,['ISSUED','ACCEPTED','IN_PROGRESS','PART_ACCEPTED','RETURNED','DELIVERED']);
    $qty=finQuantity($data['quantity']??null);$cost=finMoney($data['unit_cost']??null,true);finProduct($qty,$cost);
    $next=(int)($ctx->db->one('SELECT MAX(line_no) AS n FROM work_order_lines WHERE org_id=? AND work_order_id=?',[bytes($order['org_id']),bytes($order['id'])])['n']??0)+1;
    if($next>120)throw new Fault(422,'بلغ محضر التسليم حد البنود.');
    $line=$ctx->db->insert('work_order_lines',[
        'org_id'=>$order['org_id'],'work_order_id'=>$order['id'],'line_no'=>$next,'line_kind'=>'DAMAGE',
        'description'=>label($data['description']??'',500),'unit_code'=>'ITEM','quantity_ordered'=>finFormat($qty,3),
        'agreed_unit_cost'=>finFormat($cost),'is_required'=>0,'state'=>'OPEN','note'=>label($data['note']??'',700,false)
    ],$ctx->actor);
    $proof=uploadAttachment($ctx,['target_type'=>'work_line','target_id'=>hex($line['id']),'file_purpose'=>'DAMAGE_PROOF',
        'name'=>$data['file_name']??'','content'=>$data['content']??'']);
    workAudit($ctx,$order,'work.damage.recorded',['line_id'=>hex($line['id']),'attachment_id'=>$proof['id'],'estimated_amount'=>finFormat(finProduct($qty,$cost))]);
    return workflowResult($order,['line_id'=>hex($line['id']),'attachment_id'=>$proof['id']]);
}

function workCheck(Context $ctx, array $order, array $data): array
{
    if (!in_array($order['work_kind'], ['READINESS_CHECK', 'HANDOVER_CHECK'], true)) {
        throw new Fault(422, 'الفحص الميداني خاص بالجاهزية والتسليم.');
    }
    finState($order, ['ISSUED', 'ACCEPTED', 'IN_PROGRESS', 'PART_ACCEPTED', 'RETURNED']);
    $line = workLine($ctx, $order, $data['line_id'] ?? null);
    finState($line, ['OPEN', 'IN_PROGRESS', 'RETURNED', 'PART_ACCEPTED']);
    $result = strtoupper((string) ($data['result'] ?? $data['check_result'] ?? ''));
    if (!in_array($result, ['PASS', 'FAIL', 'NA'], true)) {
        throw new Fault(422, 'اختر نتيجة فحص صريحة.');
    }
    $note = label($data['note'] ?? $data['reason'] ?? null, 700, $result !== 'PASS');
    $line = $ctx->db->update('work_order_lines', $line, [
        'state' => $result === 'FAIL' ? 'RETURNED' : 'ACCEPTED', 'check_result' => $result,
        'checked_at' => utc(), 'note' => $note ?: null,
    ], $ctx->actor);
    $order = workRecalculate($ctx, $order);
    workAudit($ctx, $order, 'work.check.recorded', ['line_id' => hex($line['id']), 'result' => $result]);
    return workflowResult($order, ['line_id' => hex($line['id']), 'check_result' => $result]);
}

function workRequestException(Context $ctx, array $order, array $data): array
{
    $line = workLine($ctx, $order, $data['line_id'] ?? null);
    if (!in_array($order['work_kind'], ['READINESS_CHECK', 'HANDOVER_CHECK'], true) || $line['check_result'] !== 'FAIL' || $line['state'] !== 'RETURNED') {
        throw new Fault(409, 'اطلب الاستثناء لبند فحص غير مجتاز.');
    }
    if ($ctx->db->one(
        "SELECT id FROM approvals WHERE org_id=? AND target_line_id=? AND decision_kind='CHECK_EXCEPTION' AND state='PENDING'",
        [bytes($order['org_id']), bytes($line['id'])]
    )) {
        throw new Fault(409, 'للبند طلب استثناء قائم.');
    }
    $summary = [
        'version' => 1, 'work_order_id' => hex($order['id']), 'order_no' => $order['order_no'],
        'title' => $line['description'], 'reason' => label($data['reason'] ?? $data['note'] ?? null, 700), 'check_result' => 'FAIL',
    ];
    $approval = $ctx->db->insert('approvals', [
        'org_id' => $order['org_id'], 'unit_id' => $order['unit_id'], 'target_line_id' => $line['id'],
        'decision_kind' => 'CHECK_EXCEPTION', 'chain_id' => newId(), 'step_no' => 1, 'attempt_no' => 1, 'is_final_step' => 1,
        'target_version' => $line['row_version'], 'subject_digest' => workDeliveryDigest($order, $line, $summary),
        'policy_snapshot' => ['version' => 1, 'independent_inspector' => true], 'request_summary' => $summary,
        'requested_by_user_id' => $ctx->signedIn()['id'], 'state' => 'PENDING',
    ], $ctx->actor);
    workAudit($ctx, $order, 'work.exception.requested', ['approval_id' => hex($approval['id'])]);
    return workflowResult($order, ['approval_id' => hex($approval['id'])]);
}

function workDecideException(Context $ctx, array $approval, array $order, array $line, string $reviewer, string $decision, string $reason): array
{
    if ($decision === 'PARTIAL') {
        throw new Fault(422, 'اختر اعتماد الاستثناء أو رفضه أو إعادته.');
    }
    $approval = $ctx->db->update('approvals', $approval, [
        'state' => $decision, 'reason' => $reason ?: null, 'decided_at' => utc(), 'decided_by_user_id' => $reviewer,
    ], $ctx->actor);
    if ($decision === 'APPROVED') {
        $ctx->db->update('work_order_lines', $line, [
            'state' => 'ACCEPTED', 'check_result' => 'NA', 'checked_at' => utc(),
            'note' => $reason ?: unpackJson($approval['request_summary'])['reason'],
        ], $ctx->actor);
        $order = workRecalculate($ctx, $order);
    }
    workAudit($ctx, $order, 'work.exception.decided', ['approval_id' => hex($approval['id']), 'decision' => $decision]);
    return workflowResult($order, ['approval_id' => hex($approval['id']), 'approval_state' => $approval['state']]);
}

function workInvalidateDecisions(Context $ctx, array $order, string $reason): void
{
    $person = $ctx->signedIn();
    foreach ($ctx->db->all(
        "SELECT a.* FROM approvals a JOIN work_order_lines l ON l.id=a.target_line_id AND l.org_id=a.org_id
         WHERE l.org_id=? AND l.work_order_id=? AND a.state='PENDING' AND a.decision_kind IN ('DELIVERY_ACCEPT','CHECK_EXCEPTION')",
        [bytes($order['org_id']), bytes($order['id'])]
    ) as $approval) {
        $ctx->db->update('approvals', $approval, [
            'state' => 'INVALIDATED', 'decided_by_user_id' => $person['id'], 'decided_at' => utc(), 'reason' => $reason,
        ], $ctx->actor);
    }
}

function workReassign(Context $ctx, array $order, array $data): array
{
    finState($order, ['DRAFT', 'ISSUED', 'ACCEPTED', 'DECLINED', 'IN_PROGRESS', 'SUBMITTED', 'PART_ACCEPTED', 'RETURNED']);
    $reason = label($data['reason'] ?? $data['note'] ?? null, 700);
    if (!$order['supplier_id']) {
        $assignee = workAssignee($ctx, $order['unit_id'], $data['assignee_user_id'] ?? null);
        if ($assignee === null || $assignee === $order['assignee_user_id']) {
            throw new Fault(422, 'اختر موظف تشغيل آخر.');
        }
        $order = $ctx->db->update('work_orders', $order, ['assignee_user_id' => $assignee], $ctx->actor);
        $event = workAudit($ctx, $order, 'work.reassigned', ['reason' => $reason]);
        workflowNotify($ctx, $event, $order['unit_id'], $assignee, 'STAFF', 'WORK_ASSIGNED', [
            'id' => hex($order['id']), 'order_no' => $order['order_no'], 'title' => $order['title'], 'message' => 'تم إسناد أمر عمل',
        ]);
        return workflowResult($order);
    }
    $booking = $ctx->db->get('bookings', $order['booking_id']);
    $supplier = workSupplier($ctx, $booking, $data['supplier_id'] ?? '');
    if ($supplier['id'] === $order['supplier_id']) {
        throw new Fault(422, 'اختر موردًا آخر لإسناد الكمية المتبقية.');
    }
    $due = !empty($data['due_at']) ? workflowDate($data['due_at'], $booking['display_timezone']) : $order['due_at'];
    if ($due <= utc()) {
        throw new Fault(422, 'اختر موعد تسليم جديدًا في المستقبل.');
    }
    $remainingLines = [];
    foreach (workLines($ctx, $order) as $line) {
        $remaining = finQuantity($line['quantity_ordered']) - workAccepted($ctx, $line);
        if ($remaining > 0) {
            $remainingLines[] = [
                'description' => $line['description'], 'line_kind' => $line['line_kind'], 'unit_code' => $line['unit_code'],
                'quantity' => finFormat($remaining, 3), 'unit_cost' => $line['agreed_unit_cost'],
                'source_document_line_id' => hex($line['source_document_line_id']), 'is_required' => $line['is_required'],
            ];
        }
    }
    if ($remainingLines === []) {
        throw new Fault(409, 'لا توجد كمية متبقية لإعادة الإسناد.');
    }
    $next = $ctx->db->insert('work_orders', [
        'org_id' => $order['org_id'], 'unit_id' => $order['unit_id'], 'booking_id' => $order['booking_id'],
        'supplier_id' => $supplier['id'], 'assignee_user_id' => $order['assignee_user_id'], 'supersedes_order_id' => $order['id'],
        'order_no' => 'WO-' . strtoupper(substr(hex(newId()), 0, 12)), 'work_kind' => 'SUPPLIER_ORDER',
        'title' => $order['title'], 'specification' => $order['specification'], 'state' => 'ISSUED', 'currency_code' => $order['currency_code'],
        'issued_at' => utc(), 'due_at' => $due, 'response_due_at' => min($due, utc(time() + 48 * 3600)),
    ], $ctx->actor);
    workNewLines($ctx, $next, $remainingLines, $booking);
    workInvalidateDecisions($ctx, $order, $reason);
    $old = $ctx->db->update('work_orders', $order, ['state' => 'CANCELLED', 'closed_at' => utc()], $ctx->actor);
    $event = workAudit($ctx, $next, 'work.reassigned', [
        'previous_order_id' => hex($old['id']), 'reason' => $reason,
        'remaining_quantities' => array_column($remainingLines, 'quantity'),
    ]);
    workflowSupplierNotice($ctx, $event, $next['unit_id'], $supplier['id'], 'SUPPLIER_ORDER_ISSUED', [
        'id' => hex($next['id']), 'order_no' => $next['order_no'], 'title' => $next['title'], 'message' => 'تم إسناد تكليف توريد جديد',
    ]);
    $oldEvent = workAudit($ctx, $old, 'work.replaced', ['replacement_order_id' => hex($next['id'])]);
    workflowSupplierNotice($ctx, $oldEvent, $old['unit_id'], $old['supplier_id'], 'SUPPLIER_ORDER_REMAINING_CANCELLED', [
        'id' => hex($old['id']), 'order_no' => $old['order_no'], 'message' => 'أُلغي الجزء المتبقي من التكليف',
    ]);
    return workflowResult($next, ['supersedes_order_id' => hex($old['id'])]);
}

function workReturn(Context $ctx, array $order, array $data): array
{
    finState($order, ['SUBMITTED']);
    $reason = label($data['reason'] ?? $data['note'] ?? null, 700);
    $approvals = $ctx->db->all(
        "SELECT a.* FROM approvals a JOIN work_order_lines l ON l.id=a.target_line_id AND l.org_id=a.org_id
         WHERE l.org_id=? AND l.work_order_id=? AND a.state='PENDING' AND a.decision_kind='DELIVERY_ACCEPT'
         ORDER BY l.line_no",
        [bytes($order['org_id']), bytes($order['id'])]
    );
    if ($approvals === []) {
        throw new Fault(409, 'لا توجد تسليمات معلقة لإعادتها.');
    }
    $result = [];
    foreach ($approvals as $approval) {
        $result = workDecideApproval($ctx, $approval, ['decision' => 'RETURNED', 'note' => $reason]);
    }
    return $result;
}

function workAutoInternal(Context $ctx,array $booking): bool {
    if (!moduleFlags($ctx->org)['suppliers']) return true;
    return !$ctx->db->one("SELECT id FROM suppliers WHERE org_id=? AND state='ACTIVE' AND managing_unit_id IN (?,?) LIMIT 1",[bytes($booking['org_id']),bytes($booking['unit_id']),bytes($booking['org_id'])]);
}
function workRequirementLines(array $meta, ?array $commercialLines=null): array {
    $lines=[['description'=>'تجهيز القاعة وفق الموعد والسعة المعتمدة','quantity'=>1,'line_kind'=>'TASK','is_required'=>true]];
    $items=$meta['selected_extras']??[];
    if (!empty($meta['selected_package'])) array_unshift($items,$meta['selected_package']);
    if ($commercialLines!==null) {
        foreach ($commercialLines as $line) if ($line['line_kind']==='SERVICE') $lines[]=['description'=>label($line['description_snapshot'],500),'quantity'=>$line['quantity'],'unit_code'=>$line['unit_code'],'source_document_line_id'=>hex($line['id']),'line_kind'=>'TASK','is_required'=>true];
    } else foreach ($items as $item) {
        $lines[]=['description'=>label($item['name']??'',500),'quantity'=>$item['quantity']??1,'line_kind'=>'TASK','is_required'=>true];
    }
    foreach (preg_split('/\R/u',(string)($meta['requirements']??'')) as $line) {
        if (trim($line)!=='') $lines[]=['description'=>label(trim($line),500),'quantity'=>1,'line_kind'=>'TASK','is_required'=>true];
    }
    if (count($lines)>120) throw new Fault(422,'قائمة المتطلبات تتجاوز 120 بندًا.');
    return $lines;
}
function workRequirements(Context $ctx,array $booking): array {
    $ref='REQ-'.strtoupper(hex($booking['id']));
    $existing=$ctx->db->one('SELECT * FROM work_orders WHERE org_id=? AND order_no=?',[bytes($ctx->org['id']),$ref]);
    if ($existing) return workflowResult($existing);
    require_once __DIR__.'/Booking.php';
    $document=bookingDocument($ctx,$booking,'CONTRACT');
    if (!$document || !bookingAcceptance($ctx,$document)) $document=bookingDocument($ctx,$booking,'QUOTE');
    $commercial=$document && bookingAcceptance($ctx,$document)?bookingDocLines($ctx,$document):null;
    $lines=workRequirementLines(bookingMeta($booking),$commercial);
    $order=$ctx->db->insert('work_orders',[
        'org_id'=>$booking['org_id'],'unit_id'=>$booking['unit_id'],'booking_id'=>$booking['id'],
        'order_no'=>$ref,'work_kind'=>'INTERNAL_TASK','title'=>'قائمة تنفيذ متطلبات المناسبة',
        'specification'=>'متطلبات الحجز المعتمدة؛ التنفيذ بواسطة فريق المنشأة.',
        'supplier_id'=>null,'assignee_user_id'=>null,'state'=>'ISSUED','issued_at'=>utc(),
        'due_at'=>$booking['event_end_at'],
    ],$ctx->actor);
    workNewLines($ctx,$order,$lines,$booking);
    workAudit($ctx,$order,'work.requirements.created',['count'=>count($lines)]);
    return workflowResult($order);
}
function workTaskBlock(Context $ctx,array $order,array $data):array {
    if($order['work_kind']!=='INTERNAL_TASK')throw new Fault(422,'الإجراء للمهام الداخلية.');
    finState($order,['ISSUED','IN_PROGRESS','ACCEPTED','PART_ACCEPTED']);
    $reason=label($data['reason']??'',700);
    $row=$ctx->db->update('work_orders',$order,['state'=>'RETURNED','response_note'=>mb_substr($reason,0,500)],$ctx->actor);
    workAudit($ctx,$row,'work.task.blocked',['reason'=>$reason]);return workflowResult($row);
}
function workManageChecklist(Context $ctx,array $order,array $data,bool $remove):array{
    if(!in_array($order['work_kind'],['INTERNAL_TASK','READINESS_CHECK','HANDOVER_CHECK'],true))throw new Fault(422,'نوع القائمة غير صالح.');
    finState($order,['DRAFT','ISSUED']);
    if(str_starts_with($order['order_no'],'REQ-'))throw new Fault(409,'لا تعدّل قائمة المتطلبات المولدة.');
    $lines=workLines($ctx,$order);
    if($remove){
        $line=workLine($ctx,$order,$data['line_id']??null);
        if($line['state']!=='OPEN'||$line['checked_at']!==null||count($lines)<2)throw new Fault(409,'لا تحذف بندًا بدأ تنفيذه أو البند الوحيد.');
        // Preserve row history; current domain only permits whole editable-list replacement.
        if(array_filter($lines,static fn($l)=>$l['state']!=='OPEN'||$l['checked_at']!==null))throw new Fault(409,'بدأ تنفيذ القائمة، لا يمكن حذف البنود.');
        $replacement=[];foreach($lines as $l)if($l['id']!==$line['id'])$replacement[]=['description'=>$l['description'],'line_kind'=>$l['line_kind'],'quantity'=>$l['quantity_ordered'],'is_required'=>$l['is_required']];
        $ctx->db->deleteEditableLines('work_order_lines',$order['org_id'],$order['id'],$ctx->actor);
        workNewLines($ctx,$order,$replacement,$ctx->record('bookings',hex($order['booking_id'])));
    }else{
        if(count($lines)>=120)throw new Fault(422,'الحد الأقصى 120 بندًا.');
        workNewLines($ctx,$order,[['description'=>label($data['description']??'',500),'is_required'=>moduleBool($data['is_required']??true)]],$ctx->record('bookings',hex($order['booking_id'])));
    }
    $row=$ctx->db->update('work_orders',$order,[],$ctx->actor);
    workAudit($ctx,$row,$remove?'work.line.removed':'work.line.added',[]);return workflowResult($row);
}
function workInternalLine(Context $ctx,array $order,array $data): array {
    if ($order['work_kind']!=='INTERNAL_TASK') throw new Fault(422,'الإجراء للمهام الداخلية فقط.');
    finState($order,['ISSUED','ACCEPTED','IN_PROGRESS','PART_ACCEPTED','RETURNED','DELIVERED']);
    $line=workLine($ctx,$order,$data['line_id']??null);
    finState($line,['OPEN','IN_PROGRESS','RETURNED','PART_ACCEPTED','ACCEPTED']);
    $done=moduleBool($data['done']??null);
    $ctx->db->update('work_order_lines',$line,['state'=>$done?'ACCEPTED':'OPEN','checked_at'=>$done?utc():null,'check_result'=>$done?'PASS':null],$ctx->actor);
    $order=workRecalculate($ctx,$order);
    workAudit($ctx,$order,'work.internalLine',['line_id'=>hex($line['id']),'done'=>$done]);
    return workflowResult($order);
}
function workComplete(Context $ctx, array $order, array $data): array
{
    $kind = $order['work_kind'];
    $quick = in_array($kind, ['INTERNAL_TASK', 'COMPLAINT'], true);
    finState($order, $quick ? ['ISSUED', 'ACCEPTED', 'IN_PROGRESS', 'PART_ACCEPTED', 'DELIVERED', 'RETURNED'] : ['DELIVERED']);
    $note = label($data['note'] ?? $data['reason'] ?? null, 700, false);
    foreach (workLines($ctx, $order) as $line) {
        if ($line['state'] === 'SUBMITTED' || ((!$quick || $kind==='INTERNAL_TASK') && $line['is_required'] && !in_array($line['state'],['ACCEPTED','CLOSED'],true))) {
            throw new Fault(409, 'احسم قرارات الاستلام والفحص قبل إغلاق الأمر.');
        }
        if ($line['state'] !== 'CLOSED') {
            $ctx->db->update('work_order_lines', $line, ['state' => 'CLOSED', 'note' => $note ?: $line['note']], $ctx->actor);
        }
    }
    $order = $ctx->db->update('work_orders', $order, [
        'state' => 'CLOSED', 'completed_at' => $order['completed_at'] ?: utc(), 'closed_at' => utc(),
    ], $ctx->actor);
    $event = workAudit($ctx, $order, 'work.closed', ['note' => $note]);
    if ($kind === 'COMPLAINT') {
        $booking = $ctx->db->get('bookings', $order['booking_id']);
        if ($booking['customer_user_id'] ?? null) {
            workflowNotify($ctx, $event, $order['unit_id'], $booking['customer_user_id'], 'CUSTOMER', 'COMPLAINT_CLOSED', [
                'id' => hex($order['id']), 'order_no' => $order['order_no'], 'message' => 'أُغلقت متابعة شكوى الحجز',
            ]);
        }
    }
    return workflowResult($order);
}

function workCancel(Context $ctx, array $order, array $data): array
{
    finState($order, ['DRAFT', 'ISSUED', 'ACCEPTED', 'DECLINED', 'IN_PROGRESS', 'SUBMITTED', 'PART_ACCEPTED', 'RETURNED']);
    $reason = label($data['reason'] ?? $data['note'] ?? null, 700);
    if (str_starts_with($order['order_no'],'REQ-')) {
        $booking=$ctx->db->get('bookings',$order['booking_id']);
        if ($booking && in_array($booking['state'],['CONFIRMED','IN_PROGRESS'],true)) throw new Fault(409,'لا تُلغى قائمة المتطلبات الإلزامية أثناء نشاط المناسبة.');
    }
    workInvalidateDecisions($ctx, $order, $reason);
    $order = $ctx->db->update('work_orders', $order, ['state' => 'CANCELLED', 'closed_at' => utc()], $ctx->actor);
    $event = workAudit($ctx, $order, 'work.cancelled', ['reason' => $reason]);
    if ($order['supplier_id']) {
        workflowSupplierNotice($ctx, $event, $order['unit_id'], $order['supplier_id'], 'SUPPLIER_ORDER_CANCELLED', [
            'id' => hex($order['id']), 'order_no' => $order['order_no'], 'message' => 'أُلغي أمر التوريد',
        ]);
    }
    return workflowResult($order);
}

function opsAction(Context $ctx, string $name, ?string $idHex, ?int $version, array $data): array
{
    $ctx->signedIn();
    if (str_starts_with($name, 'operation.')) {
        $name = 'work.' . substr($name, strlen('operation.'));
    }
    if ($name==='work.requirements') {
        $booking=$ctx->record('bookings',$idHex??($data['booking_id']??''));
        $ctx->must('operations',$booking['unit_id']);
        finState($booking,['CONFIRMED','IN_PROGRESS']);
        require_once __DIR__.'/Booking.php';
        return workRequirements($ctx,$booking);
    }
    if ($name === 'work.create' || $name === 'work.complaint') {
        return workSave($ctx, $data, $name === 'work.complaint');
    }
    $order = $ctx->record('work_orders', $idHex ?: ($data['work_order_id'] ?? $data['order_id'] ?? ''));
    if ($name === 'work.respond') {
        if (!$order['supplier_id']) {
            throw new Fault(422, 'الرد متاح على أوامر التوريد.');
        }
        $ctx->must('portal', $order['unit_id'], $order['supplier_id']);
    } else {
        workScope($ctx, $order, in_array($name, ['work.progress', 'work.submit'], true), match ($name) {
            'work.inspect', 'work.check','work.recordDamage', 'work.return' => 'inspect',
            default => 'operations',
        });
    }
    workflowVersion($order, $version);
    if ($name === 'work.edit') {
        finState($order, ['DRAFT', 'ISSUED']);
        return workSave($ctx, $data, $order['work_kind'] === 'COMPLAINT', $order);
    }
    return match ($name) {
        'work.issue' => workIssue($ctx, $order, $data),
        'work.respond' => workRespond($ctx, $order, $data),
        'work.progress' => workProgress($ctx, $order, $data),
        'work.internalLine' => workInternalLine($ctx,$order,$data),
        'work.taskBlock' => workTaskBlock($ctx,$order,$data),
        'work.addLine','work.removeLine' => workManageChecklist($ctx,$order,$data,$name==='work.removeLine'),
        'work.submit' => workSubmit($ctx, $order, $data),
        'work.inspect' => workInspect($ctx, $order, $data),
        'work.check' => workCheck($ctx, $order, $data),
        'work.recordDamage' => workRecordDamage($ctx,$order,$data),
        'work.exception' => workRequestException($ctx, $order, $data),
        'work.reassign' => workReassign($ctx, $order, $data),
        'work.return' => workReturn($ctx, $order, $data),
        'work.complete', 'work.close' => workComplete($ctx, $order, $data),
        'work.cancel' => workCancel($ctx, $order, $data),
        default => throw new Fault(404, 'إجراء التشغيل غير موجود.'),
    };
}

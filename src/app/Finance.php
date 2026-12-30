<?php
declare(strict_types=1);

/* Monetary values are converted once to integer ten-thousandths. This range also
   preserves four decimal places when reading SQLite's numeric affinity. */
const FIN_MONEY_MAX = 999_999_999_999_999;
const FIN_RESERVED = "'AWAITING_APPROVAL','APPROVED','EXECUTION_PENDING','VERIFIED','POSTED'";

function finScaled(mixed $value, int $scale, bool $zero = false): int
{
    if (is_float($value)) {
        if (!is_finite($value) || round($value, $scale) !== $value) {
            throw new Fault(422, 'عدد المنازل العشرية يتجاوز الدقة المسموحة.');
        }
        $value = number_format($value, $scale, '.', '');
    }
    if ((!is_string($value) && !is_int($value)) ||
        !preg_match('/^([0-9]{1,11})(?:\.([0-9]{1,' . $scale . '}))?$/D', trim((string) $value), $parts)) {
        throw new Fault(422, 'أدخل قيمة رقمية موجبة ضمن الدقة المسموحة.');
    }
    $scaled = (int) ($parts[1] . str_pad($parts[2] ?? '', $scale, '0'));
    if (!$zero && $scaled === 0) {
        throw new Fault(422, 'يجب أن تكون القيمة أكبر من صفر.');
    }
    return $scaled;
}

function finMoney(mixed $value, bool $zero = false): int
{
    return finScaled($value, 4, $zero);
}

function finQuantity(mixed $value, bool $zero = false): int
{
    return finScaled($value, 3, $zero);
}

function finFormat(int $value, int $scale = 4): string
{
    $digits = str_pad(ltrim((string) $value, '-'), $scale + 1, '0', STR_PAD_LEFT);
    return ($value < 0 ? '-' : '') . substr($digits, 0, -$scale) . '.' . substr($digits, -$scale);
}

function finProduct(int $quantity, int $cost): int
{
    if ($cost !== 0 && $quantity > intdiv(FIN_MONEY_MAX * 1000 + 499, $cost)) {
        throw new Fault(422, 'قيمة البند الإجمالية تتجاوز حد القيد.');
    }
    return intdiv($quantity * $cost + 500, 1000);
}

function workflowVersion(array $row, ?int $version): void
{
    if ($version === null || $version !== (int) $row['row_version']) {
        throw new Fault(409, 'تغيّرت البيانات. حدّث الصفحة ثم أعد المحاولة.');
    }
}

function workflowDate(mixed $value, string $zone): string
{
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?$/D', $value)) {
        throw new Fault(422, 'أدخل تاريخًا ووقتًا صالحين.');
    }
    $local = str_replace('T', ' ', $value);
    if (strlen($local) === 16) {
        $local .= ':00';
    }
    try {
        $time = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $local, new DateTimeZone($zone));
    } catch (Exception) {
        throw new Fault(422, 'تعذر تفسير التوقيت المحلي.');
    }
    if ($time === false || $time->format('Y-m-d H:i:s') !== $local) {
        throw new Fault(422, 'هذا التوقيت المحلي غير صالح.');
    }
    return $time->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
}

function workflowResult(array $row, array $extra = []): array
{
    return ['id' => hex($row['id']), 'state' => $row['state'], 'row_version' => (int) $row['row_version']] + $extra;
}

function workflowNotify(Context $ctx, array $event, string $unit, string $recipient, string $audience, string $template, array $data): void
{
    if (($audience==='CUSTOMER' && !moduleFlags($ctx->org)['customers']) || ($audience==='SUPPLIER' && !moduleFlags($ctx->org)['suppliers'])) return;
    $user = $ctx->db->get('users', $recipient);
    if ($user === null || $user['state'] !== 'ACTIVE') {
        return;
    }
    $ctx->db->insert('notifications', [
        'org_id' => $ctx->org['id'],
        'unit_id' => $unit,
        'origin_event_id' => $event['id'],
        'recipient_user_id' => $recipient,
        'audience' => $audience,
        'channel' => 'APP',
        'template_key' => $template,
        'template_version' => '1',
        'template_data' => $data,
        'dedupe_key' => hash('sha256', $event['id'] . $recipient . $template, true),
        'state' => 'DELIVERED',
        'attempt_count' => 1,
        'max_attempts' => 3,
        'sent_at' => utc(),
        'delivered_at' => utc(),
    ], $ctx->actor);
}

function workflowGrantCovers(Context $ctx, array $grant, string $unit): bool
{
    $seen = [];
    for ($cursor = $unit; $cursor !== null; $cursor = $ctx->units[hex($cursor)]['parent_id'] ?? null) {
        if ($cursor === $grant['unit_id']) {
            return true;
        }
        if ($grant['scope_mode'] !== 'SUBTREE' || isset($seen[hex($cursor)])) {
            break;
        }
        $seen[hex($cursor)] = true;
    }
    return false;
}

function workflowSupplierNotice(Context $ctx, array $event, string $unit, string $supplier, string $template, array $data): void
{
    $grants = $ctx->db->all(
        "SELECT DISTINCT g.user_id,g.unit_id,g.scope_mode FROM role_grants g JOIN roles r ON r.id=g.role_id AND r.org_id=g.org_id
         JOIN role_permissions p ON p.role_id=r.id AND p.org_id=r.org_id
         JOIN suppliers s ON s.id=g.supplier_id AND s.org_id=g.org_id
         WHERE g.org_id=? AND g.supplier_id=? AND g.state='ACTIVE' AND r.state='ACTIVE' AND s.state='ACTIVE'
         AND p.permission_code IN ('portal','*') AND p.state='ENABLED' AND g.valid_from<=? AND (g.valid_to IS NULL OR g.valid_to>?)",
        [bytes($ctx->org['id']), bytes($supplier), utc(), utc()]
    );
    $notified = [];
    foreach ($grants as $grant) {
        $recipient = hex($grant['user_id']);
        if (!isset($notified[$recipient]) && workflowGrantCovers($ctx, $grant, $unit)) {
            workflowNotify($ctx, $event, $unit, $grant['user_id'], 'SUPPLIER', $template, $data);
            $notified[$recipient] = true;
        }
    }
}

function finCurrency(Context $ctx, string $unit, mixed $value = null): string
{
    $branch = $ctx->unit($unit);
    $currency = strtoupper(trim((string) ($value === null || $value === '' ? ($branch['default_currency'] ?: $ctx->org['default_currency']) : $value)));
    if (!in_array($currency,MRASIM_CURRENCIES,true)) {
        throw new Fault(422, 'رمز العملة غير صالح.');
    }
    return $currency;
}

function finState(array $row, array $allowed): void
{
    if (!in_array($row['state'], $allowed, true)) {
        throw new Fault(409, 'لا يمكن تنفيذ الإجراء في الحالة الحالية.');
    }
}

function finReference(mixed $value): string
{
    $reference = is_string($value) || is_int($value) ? strtoupper(trim((string) $value)) : '';
    if (!preg_match('~^[A-Z0-9][A-Z0-9._:/# -]{0,159}$~D', $reference)) {
        throw new Fault(422, 'أدخل رقم مرجع باستخدام الأرقام أو الحروف اللاتينية.');
    }
    return $reference;
}

function finUniqueReference(Context $ctx, string $account, string $namespace, string $reference): void
{
    if ($ctx->db->one(
        'SELECT id FROM financial_operations WHERE org_id=? AND channel_account_id=? AND reference_namespace=? AND external_reference=?',
        [bytes($ctx->org['id']), bytes($account), $namespace, $reference]
    )) {
        throw new Fault(409, 'هذا المرجع مسجّل لهذه القناة بالفعل.');
    }
}

function finChannel(Context $ctx, string $unit, string $currency, array $data, string $fallback = 'CASH'): array
{
    $kind = strtoupper((string) ($data['channel'] ?? $fallback));
    if (!in_array($kind, ['CASH', 'BANK'], true)) {
        throw new Fault(422, 'اختر صندوقًا نقديًا أو حسابًا بنكيًا مُعدًا.');
    }
    $id = $data['account_id'] ?? $data['channel_account_id'] ?? null;
    $account = $id ? $ctx->record('financial_accounts', $id) : $ctx->db->one(
        "SELECT * FROM financial_accounts WHERE org_id=? AND unit_id=? AND account_kind=? AND currency_code=?
         AND state='ACTIVE' ORDER BY account_code LIMIT 1",
        [bytes($ctx->org['id']), bytes($unit), $kind, $currency]
    );
    $account ??= ensureAccount($ctx->db, $ctx->org['id'], $unit, $kind, $currency, $ctx->actor);
    if ($account['unit_id'] !== $unit || $account['currency_code'] !== $currency || $account['account_kind'] !== $kind || $account['state'] !== 'ACTIVE') {
        throw new Fault(422, 'حساب القناة لا يطابق الفرع أو العملة أو حالته غير نشطة.');
    }
    return $account;
}

function finNewOperation(Context $ctx, string $unit, string $kind, int $amount, string $currency, array $fields = []): array
{
    if ($amount <= 0 || $amount > FIN_MONEY_MAX) {
        throw new Fault(422, 'مبلغ الحركة خارج حد القيد.');
    }
    return $ctx->db->insert('financial_operations', $fields + [
        'org_id' => $ctx->org['id'],
        'unit_id' => $unit,
        'op_kind' => $kind,
        'state' => 'VERIFIED',
        'operation_key' => $kind . ':' . hex(newId()),
        'channel' => 'INTERNAL',
        'source_amount' => finFormat($amount),
        'source_currency' => $currency,
        'settlement_amount' => finFormat($amount),
        'settlement_currency' => $currency,
        'rounding_version' => 'DECIMAL4_HALF_UP_V1',
    ], $ctx->actor);
}

function finPostingAccount(Context $ctx, array $op, string $kind): array
{
    return ensureAccount($ctx->db, $ctx->org['id'], $op['unit_id'], $kind, $op['settlement_currency'], $ctx->actor);
}

/** Organization policy closes completed calendar days in the organization zone.
 * Actual posting time remains server UTC; reversals post only into open periods. */
function finAssertOrganizationPeriod(Context $ctx,?string $transactionDate,string $stamp):void
{
    $policy=unpackJson($ctx->org['approval_policy']??null);
    $closed=finTransactionDate($policy['finance_closed_through']??null);
    if($closed===null)return;
    $posting=(new DateTimeImmutable($stamp,new DateTimeZone('UTC')))->setTimezone(new DateTimeZone($ctx->org['timezone_name']))->format('Y-m-d');
    if($posting<=$closed||($transactionDate!==null&&finTransactionDate($transactionDate)<=$closed))
        throw new Fault(409,'الفترة المالية للمنشأة مقفلة؛ اختر تاريخ معاملة في فترة مفتوحة.');
}

/** Closed cash statements are [from,to). Transaction dates are descriptive
 * and never change the ledger's actual UTC posting date. */
function finAssertPostingPeriod(Context $ctx,array $account,string $stamp):void
{
    if($ctx->db->one("SELECT id FROM documents WHERE org_id=? AND statement_account_id=? AND doc_kind='CASH_STATEMENT' AND state='ISSUED'
        AND statement_from<=? AND statement_to>? LIMIT 1",[bytes($account['org_id']),bytes($account['id']),$stamp,$stamp]))
        throw new Fault(409,'الفترة المحاسبية للحساب مغلقة.');
}
function finCheckTransactionPeriod(Context $ctx,array $op,array $summary):void
{
    $date=$summary['transaction_date']??null;
    finAssertOrganizationPeriod($ctx,$date,utc());
    $accounts=[];
    foreach(['fund_account_id','channel_account_id','counter_fund_account_id'] as $field)
        if(!empty($op[$field]))$accounts[]=$op[$field];
    foreach($summary['lines']??[] as $line)if(isset($line['account_id']))$accounts[]=requireId($line['account_id']);
    $now=utc();
    foreach(array_unique($accounts) as $id){
        $account=$ctx->db->get('financial_accounts',$id);
        if(!$account||$account['org_id']!==$op['org_id'])continue;
        finAssertPostingPeriod($ctx,$account,$now);
        if($date!==null){
            $day=finTransactionDate($date);
            $zone=new DateTimeZone($ctx->unit($account['unit_id'])['timezone_name']??$ctx->org['timezone_name']);
            $start=new DateTimeImmutable($day.' 00:00:00',$zone);
            $from=$start->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.u');
            $to=$start->modify('+1 day')->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.u');
            if($ctx->db->one("SELECT id FROM documents WHERE org_id=? AND statement_account_id=? AND doc_kind='CASH_STATEMENT' AND state='ISSUED'
              AND statement_from<? AND statement_to>? LIMIT 1",[bytes($account['org_id']),bytes($account['id']),$to,$from]))
                throw new Fault(409,'تاريخ المعاملة يقع في فترة صندوق مغلقة.');
        }
    }
}
function finPostLines(Context $ctx, array $op, array $lines): array
{
    if ($op['state'] === 'POSTED') {
        return $op;
    }
    finState($op, ['VERIFIED', 'APPROVED', 'EXECUTION_PENDING']);
    if (count($lines) < 2) {
        throw new Fault(409, 'تعذر تكوين أسطر القيد.');
    }
    $balance = [];
    $postingTime=utc();
    finAssertOrganizationPeriod($ctx,null,$postingTime);
    foreach ($lines as $offset => [$account, $direction, $amount, $description]) {
        if ($account['org_id'] !== $op['org_id'] || $account['currency_code'] === null ||
            $account['state'] === 'ARCHIVED' || $amount <= 0 || $amount > FIN_MONEY_MAX) {
            throw new Fault(409, 'حساب القيد أو مبلغه غير صالح.');
        }
        finAssertPostingPeriod($ctx,$account,$postingTime);
        $currency = $account['currency_code'];
        $balance[$currency] = ($balance[$currency] ?? 0) + ($direction === 'DEBIT' ? $amount : -$amount);
        $ctx->db->insert('ledger_entries', [
            'org_id' => $op['org_id'],
            'operation_id' => $op['id'],
            'account_id' => $account['id'],
            'line_no' => $offset + 1,
            'direction' => $direction,
            'currency_code' => $currency,
            'amount' => finFormat($amount),
            'description' => $description,
            'created_at'=>$postingTime,
        ], $ctx->actor);
    }
    foreach ($balance as $difference) {
        if ($difference !== 0) {
            throw new Fault(409, 'تعذر تثبيت قيد متوازن لكل عملة.');
        }
    }
    return $ctx->db->update('financial_operations', $op, ['state' => 'POSTED', 'posted_at' => $postingTime], $ctx->actor);
}

function finPost(Context $ctx, array $op, string|array $debit, string|array $credit, string $description): array
{
    $debit = is_string($debit) ? finPostingAccount($ctx, $op, $debit) : $debit;
    $credit = is_string($credit) ? finPostingAccount($ctx, $op, $credit) : $credit;
    if ($debit['id'] === $credit['id'] || $debit['currency_code'] !== $op['settlement_currency'] ||
        $credit['currency_code'] !== $op['settlement_currency']) {
        throw new Fault(409, 'حسابا القيد أو عملتهما لا يطابقان الحركة.');
    }
    $amount = finMoney($op['settlement_amount']);
    return finPostLines($ctx, $op, [[$debit, 'DEBIT', $amount, $description], [$credit, 'CREDIT', $amount, $description]]);
}

function finDocument(Context $ctx, string $unit, string $kind, string $currency, int $amount, array $fields, array $terms, array $party): array
{
    $branch = $ctx->unit($unit);
    $timezone = $branch['timezone_name'] ?: $ctx->org['timezone_name'];
    $year = (int) (new DateTimeImmutable('now', new DateTimeZone($timezone)))->format('Y');
    $counter = $ctx->db->one(
        'SELECT MAX(number_seq) AS last_number FROM documents WHERE org_id=? AND unit_id=? AND doc_kind=? AND issuer_year=?',
        [bytes($ctx->org['id']), bytes($unit), $kind, $year]
    );
    $sequence = (int) ($counter['last_number'] ?? 0) + 1;
    $prefix = [
        'PAYMENT_RECEIPT' => 'RC', 'DEPOSIT_RECEIPT' => 'DR', 'REFUND_VOUCHER' => 'RV',
        'SUPPLIER_VOUCHER' => 'SV', 'EXPENSE_VOUCHER' => 'EV', 'CASH_STATEMENT' => 'CS',
        'STAFF_ADVANCE_VOUCHER'=>'AV','STAFF_SETTLEMENT_VOUCHER'=>'STV','JOURNAL_VOUCHER'=>'JV',
        'CREDIT_NOTE' => 'CN',
    ][$kind];
    $number = sprintf('%s-%s-%d-%06d', $prefix, $branch['unit_code'], $year, $sequence);
    $party += ['version' => 1, 'branch_name' => $branch['display_name'], 'org_name' => $ctx->org['display_name']];
    $terms += ['version' => 1];
    $values = [
        'org_id' => $ctx->org['id'],
        'unit_id' => $unit,
        'doc_kind' => $kind,
        'series_id' => newId(),
        'revision_no' => 1,
        'issuer_year' => $year,
        'number_seq' => $sequence,
        'document_no' => $number,
        'state' => 'ISSUED',
        'currency_code' => $currency,
        'total_amount' => finFormat($amount),
        'issued_at' => utc(),
        'template_version' => 'MRASIM_FIN_V1',
        'party_snapshot' => $party,
        'terms_snapshot' => $terms,
        'content_digest' => hash('sha256', packJson([$number, $kind, $currency, finFormat($amount), $party, $terms, array_map(
            static fn($value) => is_string($value) && strlen($value) === 16 ? hex($value) : $value,
            $fields
        )]), true),
    ];
    return $ctx->db->insert('documents', $fields + $values, $ctx->actor);
}

function finVoucher(Context $ctx, array $op, string $kind, string $note = '', ?string $transactionDate=null): array
{
    $booking = $op['booking_id'] ? $ctx->db->get('bookings', $op['booking_id']) : null;
    $supplier = $op['supplier_id'] ? $ctx->db->get('suppliers', $op['supplier_id']) : null;
    $customer = ($booking['customer_user_id'] ?? null) ? $ctx->db->get('users', $booking['customer_user_id']) : null;
    return finDocument($ctx, $op['unit_id'], $kind, $op['settlement_currency'], finMoney($op['settlement_amount']), [
        'booking_id' => $op['booking_id'],
        'operation_id' => $op['id'],
        'related_doc_id' => $op['invoice_id'],
    ], [
        'reference' => $op['external_reference'],
        'channel' => $op['channel'],
        'purpose' => $op['payment_purpose'] ?: $op['op_kind'],
        'effect_bucket' => $op['effect_bucket'],
        'reason' => $note,
        'source_operation_id' => hex($op['source_op_id']),
        'transaction_date'=>$transactionDate,
    ], [
        'booking_ref' => $booking['booking_ref'] ?? null,
        'supplier_name' => $supplier['supplier_name'] ?? null,
        'customer_name' => $customer['display_name'] ?? null,
        'staff_name'=>!empty($op['staff_user_id'])?($ctx->db->get('users',$op['staff_user_id'])['display_name']??null):null,
    ]);
}

function finInvoice(Context $ctx, mixed $id, ?array $booking = null): array
{
    $invoice = $ctx->record('documents', $id);
    if ($invoice['doc_kind'] !== 'INVOICE' || $invoice['state'] !== 'ISSUED' || !$invoice['booking_id'] ||
        ($booking !== null && ($invoice['booking_id'] !== $booking['id'] || $invoice['unit_id'] !== $booking['unit_id']))) {
        throw new Fault(422, 'اختر فاتورة صادرة للحجز نفسه.');
    }
    return $invoice;
}

function finInvoiceDue(Context $ctx, array $invoice): int
{
    $entries = $ctx->db->all(
        "SELECT l.direction,l.amount FROM ledger_entries l JOIN financial_operations o ON o.id=l.operation_id AND o.org_id=l.org_id
         JOIN financial_accounts a ON a.id=l.account_id AND a.org_id=l.org_id
         WHERE l.org_id=? AND o.invoice_id=? AND o.state='POSTED' 
         AND a.account_kind='RECEIVABLE' AND l.currency_code=?",
        [bytes($ctx->org['id']), bytes($invoice['id']), $invoice['currency_code']]
    );
    $due = 0;
    foreach ($entries as $entry) {
        $amount = finMoney($entry['amount']);
        $due += $entry['direction'] === 'DEBIT' ? $amount : -$amount;
    }
    return $due;
}

function invoicePosting(Context $ctx, array $doc): void
{
    if ($doc['doc_kind'] !== 'INVOICE' || $doc['state'] !== 'ISSUED' || $doc['org_id'] !== $ctx->org['id']) {
        throw new Fault(409, 'يتطلب قيد الذمم فاتورة صادرة صالحة.');
    }
    $amount = finMoney($doc['total_amount'], true);
    $key = 'INVOICE:' . hex($doc['id']);
    if ($amount === 0 || $ctx->db->one('SELECT id FROM financial_operations WHERE org_id=? AND operation_key=?', [bytes($ctx->org['id']), $key])) {
        return;
    }
    $op = finNewOperation($ctx, $doc['unit_id'], 'INVOICE_ISSUE', $amount, $doc['currency_code'], [
        'operation_key' => $key,
        'booking_id' => $doc['booking_id'],
        'invoice_id' => $doc['id'],
        'effect_bucket' => 'RECEIVABLE',
    ]);
    finPost($ctx, $op, 'RECEIVABLE', 'PREPAID_REVENUE', 'إثبات ذمم الفاتورة ' . $doc['document_no']);
}

function financeAppliedAmount(Context $ctx, array $booking, ?string $currency = null): string
{
    $currency ??= $booking['deposit_currency'] ?: finCurrency($ctx, $booking['unit_id']);
    $entries = $ctx->db->all(
        "SELECT l.direction,l.amount
         FROM ledger_entries l JOIN financial_operations o ON o.id=l.operation_id AND o.org_id=l.org_id
         JOIN financial_accounts a ON a.id=l.account_id AND a.org_id=l.org_id
         LEFT JOIN financial_operations s ON s.id=o.source_op_id AND s.org_id=o.org_id
         WHERE l.org_id=? AND o.booking_id=? AND o.state='POSTED' AND a.account_kind='RECEIVABLE'
         AND l.currency_code=? AND (
           o.op_kind IN ('CUSTOMER_PAY','APPLY_UNAPPLIED','CUSTOMER_REFUND')
           OR (o.op_kind='REVERSAL' AND s.op_kind IN ('CUSTOMER_PAY','APPLY_UNAPPLIED','CUSTOMER_REFUND'))
         )",
        [bytes($ctx->org['id']), bytes($booking['id']), $currency]
    );
    $total = 0;
    foreach ($entries as $entry) {
        $amount = finMoney($entry['amount']);
        $total += $entry['direction'] === 'CREDIT' ? $amount : -$amount;
    }
    return finFormat(max(0, $total));
}

function financeRecognizeBooking(Context $ctx, array $booking): void
{
    if ($booking['state'] !== 'CLOSED' || $booking['org_id'] !== $ctx->org['id']) {
        throw new Fault(409, 'يتطلب إثبات الإيراد حجزًا مقفلًا.');
    }
    foreach ($ctx->db->all(
        "SELECT * FROM documents WHERE org_id=? AND booking_id=? AND doc_kind='INVOICE' AND state='ISSUED'",
        [bytes($ctx->org['id']), bytes($booking['id'])]
    ) as $invoice) {
        finRecognizeInvoice($ctx, $booking, $invoice);
    }
}

function finRecognizeInvoice(Context $ctx, array $booking, array $invoice): void
{
    $rows = $ctx->db->all(
        "SELECT l.direction,l.amount
         FROM ledger_entries l JOIN financial_operations o ON o.id=l.operation_id AND o.org_id=l.org_id
         JOIN financial_accounts a ON a.id=l.account_id AND a.org_id=l.org_id
         WHERE l.org_id=? AND o.invoice_id=? AND o.state='POSTED' AND a.account_kind='PREPAID_REVENUE' AND l.currency_code=?",
        [bytes($ctx->org['id']), bytes($invoice['id']), $invoice['currency_code']]
    );
    $pending = 0;
    foreach ($rows as $row) {
        $amount = finMoney($row['amount']);
        $pending += $row['direction'] === 'CREDIT' ? $amount : -$amount;
    }
    if ($pending <= 0) {
        return;
    }
    $op = finNewOperation($ctx, $booking['unit_id'], 'REVENUE_RECOGNIZE', $pending, $invoice['currency_code'], [
        'operation_key' => 'REVENUE:' . hex($invoice['id']),
        'invoice_id' => $invoice['id'],
        'booking_id' => $booking['id'],
        'effect_bucket' => 'REVENUE',
    ]);
    finPost($ctx, $op, 'PREPAID_REVENUE', 'REVENUE', 'إثبات إيراد المناسبة عند الإقفال');
}

function finCanApplyRent(Context $ctx, array $booking): bool
{
    if (in_array($booking['state'], ['CONFIRMED', 'IN_PROGRESS', 'CLOSED'], true)) {
        return true;
    }
    return $booking['state'] === 'ON_HOLD' && $ctx->db->one(
        "SELECT id FROM calendar_blocks WHERE org_id=? AND booking_id=? AND block_kind='HOLD' AND state='ACTIVE' AND expires_at>? LIMIT 1",
        [bytes($ctx->org['id']), bytes($booking['id']), utc()]
    ) !== null;
}

function finReceive(Context $ctx, array $data, bool $customer): array
{
    $ctx->signedIn();
    $booking = $ctx->record('bookings', $data['booking_id'] ?? '');
    if ($customer) {
        if (!$ctx->owns($booking)) {
            throw new Fault(403, 'هذه الدفعة مرتبطة بحجز خارج حسابك.');
        }
        finState($booking, ['UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD', 'CONFIRMED', 'IN_PROGRESS', 'CLOSED']);
    } else {
        $ctx->must('finance', $booking['unit_id']);
    }
    $purpose = strtoupper((string) ($data['purpose'] ?? 'RENT'));
    if (!in_array($purpose, ['RENT', 'DEPOSIT', 'ADVANCE'], true)) {
        throw new Fault(422, 'غرض الدفع غير صالح.');
    }
    $invoiceId = $data['invoice_id'] ?? null;
    $invoice = $invoiceId ? finInvoice($ctx, $invoiceId, $booking) : null;
    if ($purpose === 'RENT' && $invoice === null) {
        throw new Fault(422, 'اختر الفاتورة المطلوبة لهذه الدفعة.');
    }
    if ($purpose === 'DEPOSIT' && $invoice !== null) {
        throw new Fault(422, 'سجّل تأمين التلفيات على الحجز مباشرة.');
    }
    $currency = finCurrency($ctx, $booking['unit_id'], $data['currency'] ?? $invoice['currency_code'] ?? null);
    if ($invoice !== null && $currency !== $invoice['currency_code']) {
        throw new Fault(422, 'استخدم عملة الفاتورة في مسار المطابقة اليدوية.');
    }
    if ($customer && (strtoupper((string) ($data['channel'] ?? 'BANK')) !== 'BANK')) {
        throw new Fault(422, 'يُسجّل إثبات العميل على قناة التحويل البنكي المحددة للفرع.');
    }
    if ($customer && !empty($data['channel_account_id'])) {
        $selected=$ctx->record('financial_accounts',$data['channel_account_id']);
        if ($selected['unit_id']!==$booking['unit_id'] || $selected['currency_code']!==$currency || $selected['account_kind']!=='BANK' || $selected['state']!=='ACTIVE'||empty($selected['display_reference']))
            throw new Fault(422,'حساب الدفع غير متاح لهذه العملية.');
    }
    if ($customer && !empty($data['account_id'])) throw new Fault(422,'استخدم حساب قناة الدفع المعتمد.');
    $account = finChannel($ctx, $booking['unit_id'], $currency, $data, $customer ? 'BANK' : 'CASH');
    $reference = finReference($data['reference'] ?? '');
    finUniqueReference($ctx, $account['id'], 'MANUAL_RECEIPT', $reference);
    $metadata=receiptMetadata(['transaction_date'=>finTransactionDate($data['transaction_date']??null),
        'proof_reference'=>$data['proof_reference']??'','notes'=>$data['notes']??'']);
    $op = finNewOperation(
        $ctx,
        $booking['unit_id'],
        $purpose === 'DEPOSIT' ? 'DEPOSIT_IN' : 'CUSTOMER_PAY',
        finMoney($data['amount'] ?? null),
        $currency,
        [
            'booking_id' => $booking['id'],
            'invoice_id' => $invoice['id'] ?? null,
            'state' => 'PENDING_VERIFICATION',
            'channel' => $account['account_kind'],
            'channel_account_id' => $account['id'],
            'fund_account_id' => $account['id'],
            'reference_namespace' => 'MANUAL_RECEIPT',
            'external_reference' => $reference,
            'payment_purpose' => ['RENT' => 'INSTALLMENT', 'DEPOSIT' => 'SECURITY', 'ADVANCE' => 'BOOKING_ADVANCE'][$purpose],
            'effect_bucket' => $purpose === 'DEPOSIT' ? 'DEPOSIT' : null,
            'result_code' => $customer ? 'CUSTOMER_PROOF_SUBMITTED' : 'STAFF_CAPTURE',
            'receipt_metadata'=>$metadata,
        ]
    );
    finCheckTransactionPeriod($ctx,$op,['transaction_date'=>$metadata['transaction_date']]);
    $event = audit($ctx->db, 'DOMAIN_ACTION', $op['org_id'], $op['unit_id'], $ctx->actor, [
        'action' => 'receive.captured', 'operation_id' => hex($op['id']), 'booking_id' => hex($booking['id']),
        'transaction_date'=>finTransactionDate($data['transaction_date']??null),
        'proof_reference'=>label($data['proof_reference']??'',160,false),
        'notes'=>label($data['notes']??'',700,false),
    ], ['entity_id'=>$op['id'],'result_code'=>'RECEIPT_CAPTURE_V1']);
    if ($customer && $booking['owner_user_id']) {
        workflowNotify($ctx, $event, $op['unit_id'], $booking['owner_user_id'], 'STAFF', 'PAYMENT_REVIEW_REQUIRED', [
            'id' => hex($op['id']), 'booking_ref' => $booking['booking_ref'], 'message' => 'إثبات دفعة جديد بانتظار المطابقة',
        ]);
    }
    return workflowResult($op);
}

function finVerify(Context $ctx, array $op, array $data): array
{
    $user = $ctx->signedIn();
    $ctx->must('approve', $op['unit_id']);
    finState($op, ['PENDING_VERIFICATION', 'REQUIRES_REVIEW']);
    if (!in_array($op['op_kind'], ['CUSTOMER_PAY', 'DEPOSIT_IN'], true) || !$op['channel_account_id'] || !$op['booking_id']) {
        throw new Fault(422, 'اختر محاولة قبض يدوي للمطابقة.');
    }
    if ($op['created_actor'] === $ctx->actor) {
        throw new Fault(403, 'يجب أن يطابق القبض مستخدم مستقل عن مسجّله.');
    }
    $account = $ctx->db->get('financial_accounts', $op['channel_account_id']);
    if ($account === null || $account['org_id'] !== $op['org_id'] || $account['unit_id'] !== $op['unit_id'] ||
        $account['currency_code'] !== $op['source_currency'] || $account['account_kind'] !== $op['channel'] || $account['state'] === 'ARCHIVED') {
        throw new Fault(409, 'لم تعد قناة القبض صالحة للمطابقة.');
    }
    $booking = $ctx->db->get('bookings', $op['booking_id']);
    $invoice = $op['invoice_id'] ? $ctx->db->get('documents', $op['invoice_id']) : null;
    $decision = strtolower((string) ($data['decision'] ?? 'verify'));
    if (!in_array($decision, ['verify', 'approve', 'review', 'reject'], true)) {
        throw new Fault(422, 'قرار المطابقة غير صالح.');
    }
    $note = label($data['note'] ?? $data['reason'] ?? null, 700, false);
    $mismatch = (isset($data['amount']) && finMoney($data['amount']) !== finMoney($op['source_amount'])) ||
        (isset($data['currency']) && finCurrency($ctx, $op['unit_id'], $data['currency']) !== $op['source_currency']) ||
        (!empty($data['reference']) && finReference($data['reference']) !== $op['external_reference']);
    if ($decision === 'reject' || $decision === 'review' || $mismatch) {
        if ($note === '' && !$mismatch) {
            throw new Fault(422, 'دوّن سبب قرار المطابقة.');
        }
        $op = $ctx->db->update('financial_operations', $op, [
            'state' => $decision === 'reject' ? 'REJECTED' : 'REQUIRES_REVIEW',
            'result_code' => $decision === 'reject' ? 'VERIFICATION_REJECTED' : ($mismatch ? 'EVIDENCE_MISMATCH' : 'REVIEW_REQUIRED'),
        ], $ctx->actor);
        audit($ctx->db, 'DOMAIN_ACTION', $op['org_id'], $op['unit_id'], $ctx->actor, [
            'action' => 'receive.reviewed', 'operation_id' => hex($op['id']), 'decision' => $op['state'], 'reason' => $note,
        ]);
        return workflowResult($op);
    }
    $proof = $ctx->db->one(
        "SELECT id,sha256_digest FROM attachments WHERE org_id=? AND unit_id=? AND target_operation_id=?
         AND file_purpose='PAYMENT_PROOF' AND state='CLEAN' ORDER BY created_at DESC,id LIMIT 1",
        [bytes($op['org_id']), bytes($op['unit_id']), bytes($op['id'])]
    );
    $customer = $booking !== null && $booking['customer_user_id'] !== null &&
        $op['created_actor'] === 'user:' . hex($booking['customer_user_id']);
    if ($op['channel'] === 'BANK' && $proof === null && ($customer || $note === '')) {
        throw new Fault(422, $customer ? 'أرفق إثبات التحويل للحركة قبل المطابقة.' : 'أرفق الإثبات أو دوّن نتيجة المطابقة من كشف الحساب.');
    }
    if ($booking === null || $booking['unit_id'] !== $op['unit_id']) {
        throw new Fault(409, 'تعذر العثور على الحجز الصحيح للقبض.');
    }
    $bucket = 'UNAPPLIED';
    if ($op['op_kind'] === 'DEPOSIT_IN') {
        $bucket = 'DEPOSIT';
    } elseif ($invoice !== null && $invoice['state'] === 'ISSUED' && $invoice['doc_kind'] === 'INVOICE' &&
        $invoice['booking_id'] === $booking['id'] && $invoice['currency_code'] === $op['settlement_currency'] &&
        finCanApplyRent($ctx, $booking) && finInvoiceDue($ctx, $invoice) >= finMoney($op['settlement_amount'])) {
        $bucket = 'RECEIVABLE';
    }
    $capture=$ctx->db->one("SELECT event_details FROM audit_events WHERE org_id=? AND entity_id=? AND result_code='RECEIPT_CAPTURE_V1' ORDER BY occurred_at DESC,id DESC LIMIT 1",
        [bytes($op['org_id']),bytes($op['id'])]);
    $historic=unpackJson($capture['event_details']??null);
    $captured=receiptMetadata($op['receipt_metadata']??null)??receiptMetadata(array_intersect_key($historic,array_flip(['transaction_date','proof_reference','notes']))+['transaction_date'=>null]);
    $captured['match_note']=$note;
    finCheckTransactionPeriod($ctx,$op,['transaction_date'=>$captured['transaction_date']]);
    $op = $ctx->db->update('financial_operations', $op, [
        'receipt_metadata'=>$captured,
        'state' => 'VERIFIED',
        'effect_bucket' => $bucket,
        'verified_at' => utc(),
        'executed_by_user_id' => $user['id'],
        'result_code' => $bucket === 'UNAPPLIED' ? 'VERIFIED_UNAPPLIED' : 'MATCHED',
    ], $ctx->actor);
    $credit = ['DEPOSIT' => 'DEPOSIT_LIABILITY', 'UNAPPLIED' => 'CUSTOMER_FUNDS_HELD', 'RECEIVABLE' => 'RECEIVABLE'][$bucket];
    $op = finPost($ctx, $op, $account, $credit, 'إثبات قبض متحقق');
    $doc = finVoucher($ctx, $op, $bucket === 'DEPOSIT' ? 'DEPOSIT_RECEIPT' : 'PAYMENT_RECEIPT', $note,finTransactionDate($captured['transaction_date']??null));
    $event = audit($ctx->db, 'DOMAIN_ACTION', $op['org_id'], $op['unit_id'], $ctx->actor, [
        'action' => 'receive.posted', 'operation_id' => hex($op['id']), 'effect_bucket' => $bucket,
        'proof_id' => hex($proof['id'] ?? null), 'proof_digest' => hex($proof['sha256_digest'] ?? null), 'match_note' => $note,
    ],['entity_id'=>$op['id'],'result_code'=>'RECEIPT_MATCH_V1']);
    if ($booking['customer_user_id']) {
        workflowNotify($ctx, $event, $op['unit_id'], $booking['customer_user_id'], 'CUSTOMER', 'PAYMENT_RECEIPT_ISSUED', [
            'id' => hex($doc['id']), 'document_no' => $doc['document_no'], 'message' => 'صدر سند قبض الدفعة',
        ]);
    }
    return workflowResult($op, ['document_id' => hex($doc['id']), 'effect_bucket' => $bucket]);
}

function finActiveSource(Context $ctx, array $source): void
{
    finState($source, ['POSTED']);
    if ($ctx->db->one(
        "SELECT id FROM financial_operations WHERE org_id=? AND source_op_id=? AND op_kind='REVERSAL' AND state IN (" . FIN_RESERVED . ")",
        [bytes($source['org_id']), bytes($source['id'])]
    )) {
        throw new Fault(409, 'الحركة الأصلية مرتبطة بطلب عكس أو قيد عكسي.');
    }
}

function finSourceRemaining(Context $ctx, array $source, array $kinds, ?string $excludedId = null, string $link = 'source_op_id'): int
{
    $remaining = finMoney($source['settlement_amount']);
    $id = $source['id'];
    $links = array_fill(0, count($kinds), '?');
    $rows = $ctx->db->all(
        "SELECT o.* FROM financial_operations o WHERE o.org_id=? AND o.`$link`=? AND o.op_kind IN (" . implode(',', $links) . ")
         AND o.state IN (" . FIN_RESERVED . ")
         AND NOT EXISTS (SELECT 1 FROM financial_operations r WHERE r.org_id=o.org_id AND r.source_op_id=o.id
         AND r.op_kind='REVERSAL' AND r.state='POSTED')",
        [bytes($source['org_id']), bytes($id), ...$kinds]
    );
    foreach ($rows as $row) {
        if ($row['id'] !== $excludedId) {
            $remaining -= finMoney($row['settlement_amount']);
        }
    }
    return $remaining;
}

function finApprovalDigest(array $op, array $summary): string
{
    $subject = [];
    foreach ([
        'id', 'org_id', 'unit_id', 'booking_id', 'invoice_id', 'supplier_id', 'work_line_id', 'advance_order_id',
        'source_op_id', 'advance_source_id', 'op_kind', 'channel', 'channel_account_id', 'fund_account_id',
        'counter_fund_account_id', 'source_currency', 'settlement_currency', 'effect_bucket', 'payment_purpose',
        'beneficiary_version', 'beneficiary_mask', 'beneficiary_snapshot_ref',
    ] as $key) {
        $value = $op[$key] ?? null;
        $subject[$key] = str_ends_with($key, '_id') || $key === 'id' ? hex($value) : $value;
    }
    if(!empty($op['staff_user_id']))$subject['staff_user_id']=hex($op['staff_user_id']);
    $subject['source_amount'] = finFormat(finMoney($op['source_amount']));
    $subject['settlement_amount'] = finFormat(finMoney($op['settlement_amount']));
    if (isset($summary['amount'])) {
        $summary['amount'] = finFormat(finMoney($summary['amount']));
    }
    if(in_array($op['op_kind'],['STAFF_ADVANCE','STAFF_SETTLEMENT','MANUAL_ADJUST','OPENING_BALANCE'],true)){
        if(isset($summary['staff_beneficiary']))ksort($summary['staff_beneficiary']);
        if(isset($summary['lines']))foreach($summary['lines'] as &$line)ksort($line);
        unset($line);
    }
    ksort($summary);
    return hash('sha256', packJson([$subject, $summary]), true);
}

function finApproval(Context $ctx, array $op, array $summary): array
{
    finCheckTransactionPeriod($ctx,$op,$summary);
    $user = $ctx->signedIn();
    $approval = $ctx->db->insert('approvals', [
        'org_id' => $op['org_id'],
        'unit_id' => $op['unit_id'],
        'target_operation_id' => $op['id'],
        'decision_kind' => 'FINANCIAL_APPROVAL',
        'chain_id' => newId(),
        'step_no' => 1,
        'attempt_no' => 1,
        'is_final_step' => 1,
        'target_version' => $op['row_version'],
        'subject_digest' => finApprovalDigest($op, $summary),
        'policy_snapshot' => ['version' => 1, 'separate_maker_reviewer_executor' => true],
        'request_summary' => $summary,
        'requested_by_user_id' => $user['id'],
        'state' => 'PENDING',
        'authorized_amount' => $op['settlement_amount'],
        'currency_code' => $op['settlement_currency'],
    ], $ctx->actor);
    audit($ctx->db, 'DOMAIN_ACTION', $op['org_id'], $op['unit_id'], $ctx->actor, [
        'action' => 'finance.approval.requested', 'operation_id' => hex($op['id']), 'approval_id' => hex($approval['id']),
    ]);
    return workflowResult($op, ['approval_id' => hex($approval['id'])]);
}

function finFindApproval(Context $ctx, array $op): array
{
    $approval = $ctx->db->one(
        "SELECT * FROM approvals WHERE org_id=? AND target_operation_id=? AND decision_kind='FINANCIAL_APPROVAL' ORDER BY created_at DESC,id LIMIT 1",
        [bytes($op['org_id']), bytes($op['id'])]
    );
    if ($approval === null) {
        throw new Fault(409, 'لم يُعثر على طلب اعتماد الحركة.');
    }
    return $approval;
}

function finIndependentDecision(Context $ctx, array $approval): array
{
    $user = $ctx->signedIn();
    if ($approval['requested_by_user_id'] === $user['id'] ||
        ($approval['assigned_reviewer_id'] && $approval['assigned_reviewer_id'] !== $user['id'])) {
        throw new Fault(403, 'يتطلب الطلب مراجعًا مستقلًا ومخوّلًا.');
    }
    return $user;
}

function finDecision(array $data): string
{
    return match (strtoupper((string) ($data['decision'] ?? $data['state'] ?? 'APPROVE'))) {
        'APPROVE', 'APPROVED', 'ACCEPT' => 'APPROVED',
        'REJECT', 'REJECTED', 'DECLINE' => 'REJECTED',
        'RETURN', 'RETURNED' => 'RETURNED',
        'PARTIAL', 'PART_ACCEPTED' => 'PARTIAL',
        default => throw new Fault(422, 'القرار المطلوب غير صالح.'),
    };
}

function finDecideMovement(Context $ctx, array $approval, array $data, ?array $op = null): array
{
    $ctx->must('approve', $approval['unit_id']);
    $user = finIndependentDecision($ctx, $approval);
    finState($approval, ['PENDING']);
    $op ??= $ctx->db->get('financial_operations', $approval['target_operation_id']);
    if ($op === null || $op['org_id'] !== $approval['org_id'] || $op['unit_id'] !== $approval['unit_id']) {
        throw new Fault(409, 'هدف الموافقة غير صالح.');
    }
    finState($op, ['AWAITING_APPROVAL']);
    if ((int) $op['row_version'] !== (int) $approval['target_version'] ||
        !hash_equals($approval['subject_digest'], finApprovalDigest($op, unpackJson($approval['request_summary'])))) {
        throw new Fault(409, 'تغيّرت القيم المعروضة للموافقة. يلزم طلب جديد.');
    }
    $decision = finDecision($data);
    if ($decision === 'PARTIAL') {
        throw new Fault(422, 'يتطلب اعتماد مبلغ مختلف طلبًا جديدًا.');
    }
    $reason = label($data['reason'] ?? $data['note'] ?? null, 700, $decision !== 'APPROVED');
    if ($decision === 'APPROVED') {
        finValidateMovement($ctx, $op, unpackJson($approval['request_summary']), 'approve');
    }
    $approval = $ctx->db->update('approvals', $approval, [
        'state' => $decision, 'decided_at' => utc(), 'decided_by_user_id' => $user['id'], 'reason' => $reason ?: null,
    ], $ctx->actor);
    $op = $ctx->db->update('financial_operations', $op, [
        'state' => $decision === 'APPROVED' ? 'APPROVED' : 'REJECTED',
        'result_code' => $decision === 'RETURNED' ? 'RETURNED_FOR_REVISION' : 'DECISION_' . $decision,
    ], $ctx->actor);
    audit($ctx->db, 'DOMAIN_ACTION', $op['org_id'], $op['unit_id'], $ctx->actor, [
        'action' => 'finance.approval.decided', 'operation_id' => hex($op['id']), 'approval_id' => hex($approval['id']), 'decision' => $decision,
    ]);
    return workflowResult($op, ['approval_id' => hex($approval['id']), 'approval_state' => $approval['state']]);
}

function finSourceRule(string $kind): ?array
{
    return match ($kind) {
        'CUSTOMER_REFUND' => [['CUSTOMER_PAY', 'APPLY_UNAPPLIED'], ['CUSTOMER_REFUND', 'APPLY_UNAPPLIED']],
        'APPLY_UNAPPLIED' => [['CUSTOMER_PAY'], ['CUSTOMER_REFUND', 'APPLY_UNAPPLIED']],
        'DEPOSIT_REFUND', 'DEPOSIT_DEDUCT' => [['DEPOSIT_IN'], ['DEPOSIT_REFUND', 'DEPOSIT_DEDUCT']],
        'SUPPLIER_PAYOUT', 'ADVANCE_OFFSET' => [['SUPPLIER_ACCRUAL'], ['SUPPLIER_PAYOUT', 'ADVANCE_OFFSET']],
        default => null,
    };
}

function finProofForDamage(Context $ctx, array $source, mixed $id): array
{
    if (!$id) {
        throw new Fault(422, 'اختر دليل تلفيات مثبتًا للحجز.');
    }
    $proof = $ctx->record('attachments', $id);
    $orderId = $proof['target_work_order_id'];
    if ($proof['target_work_line_id']) {
        $line = $ctx->db->get('work_order_lines', $proof['target_work_line_id']);
        $orderId = $line['work_order_id'] ?? $orderId;
    }
    $order = $orderId ? $ctx->db->get('work_orders', $orderId) : null;
    if ($proof['state'] !== 'CLEAN' || $proof['file_purpose'] !== 'DAMAGE_PROOF' || $proof['unit_id'] !== $source['unit_id'] ||
        ($proof['target_booking_id'] !== $source['booking_id'] && ($order['booking_id'] ?? null) !== $source['booking_id'])) {
        throw new Fault(422, 'لا يطابق دليل التلفيات الحجز المحدد.');
    }
    return $proof;
}

function finBeneficiary(Context $ctx, string $supplierId, string $channel): array
{
    $supplier = $ctx->db->get('suppliers', $supplierId);
    if ($supplier === null || $supplier['org_id'] !== $ctx->org['id']) {
        throw new Fault(404, 'ملف المورد غير موجود.');
    }
    if ($channel === 'BANK' && (!$supplier['beneficiary_ref'] || !$supplier['beneficiary_verified_at'] ||
        (int) $supplier['beneficiary_version'] < 1)) {
        throw new Fault(422, 'يجب اعتماد بيانات المستفيد البنكي للمورد أولًا.');
    }
    return [
        'beneficiary_version' => (int) $supplier['beneficiary_version'],
        'beneficiary_mask' => $supplier['beneficiary_mask'],
        'beneficiary_snapshot_ref' => $channel === 'BANK' ? $supplier['beneficiary_ref'] : null,
    ];
}

function finTransactionDate(mixed $value): ?string
{
    if($value===null||$value==='')return null;
    if(!is_string($value)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$value)||!checkdate((int)substr($value,5,2),(int)substr($value,8,2),(int)substr($value,0,4)))throw new Fault(422,'تاريخ المعاملة غير صالح.');
    return $value;
}

function finMovementSummary(array $data): array
{
    $summary = ['version' => 1, 'reason' => label($data['reason'] ?? $data['note'] ?? null, 700)];
    if(($date=finTransactionDate($data['transaction_date']??null))!==null)$summary['transaction_date']=$date;
    if (!empty($data['reference'])) {
        $summary['proposed_reference'] = finReference($data['reference']);
    }
    return $summary;
}

function finRequestFromSource(Context $ctx, string $kind, array $source, ?int $version, array $data): array
{
    $ctx->must('finance', $source['unit_id']);
    workflowVersion($source, $version);
    finActiveSource($ctx, $source);
    $amount = finMoney($data['amount'] ?? null);
    $currency = $source['settlement_currency'];
    if (!empty($data['currency']) && finCurrency($ctx, $source['unit_id'], $data['currency']) !== $currency) {
        throw new Fault(422, 'عملة الحركة تختلف عن عملة أصلها.');
    }
    $summary = finMovementSummary($data);
    $fields = [
        'state' => 'AWAITING_APPROVAL',
        'booking_id' => $source['booking_id'],
        'invoice_id' => $source['invoice_id'],
        'supplier_id' => $source['supplier_id'],
        'work_line_id' => $source['work_line_id'],
        'advance_order_id' => $source['advance_order_id'],
        'source_op_id' => $source['id'],
        'effect_bucket' => $source['effect_bucket'],
        'payment_purpose' => $source['payment_purpose'],
    ];
    if (in_array($kind, ['CUSTOMER_REFUND', 'DEPOSIT_REFUND', 'SUPPLIER_PAYOUT'], true)) {
        $defaultChannel = in_array($source['channel'], ['CASH', 'BANK'], true) ? $source['channel'] : 'CASH';
        $account = finChannel($ctx, $source['unit_id'], $currency, $data, $defaultChannel);
        $fields += ['channel' => $account['account_kind'], 'channel_account_id' => $account['id'], 'fund_account_id' => $account['id']];
        if ($kind === 'SUPPLIER_PAYOUT') {
            if (!$source['supplier_id']) {
                throw new Fault(422, 'المستحق غير مرتبط بمورد.');
            }
            $fields += finBeneficiary($ctx, $source['supplier_id'], $account['account_kind']);
        }
    } elseif ($kind === 'APPLY_UNAPPLIED') {
        $booking = $ctx->db->get('bookings', $source['booking_id']);
        $invoice = finInvoice($ctx, $data['invoice_id'] ?? hex($source['invoice_id']), $booking);
        $fields['invoice_id'] = $invoice['id'];
        $fields['effect_bucket'] = 'RECEIVABLE';
    } elseif ($kind === 'DEPOSIT_DEDUCT') {
        $proof = finProofForDamage($ctx, $source, $data['evidence_id'] ?? $data['attachment_id'] ?? null);
        if($proof['target_work_line_id']){
            $line=$ctx->db->get('work_order_lines',$proof['target_work_line_id']);
            if(!$line||$line['line_kind']!=='DAMAGE'||!in_array($line['state'],['ACCEPTED','CLOSED'],true))throw new Fault(409,'لم يحسم بند الضرر في محضر التسليم.');
            $fields['work_line_id']=$line['id'];
        }
        $summary['damage_proof_id'] = hex($proof['id']);
        $summary['damage_proof_digest'] = hex($proof['sha256_digest']);
    } elseif ($kind === 'ADVANCE_OFFSET') {
        $advance = $ctx->record('financial_operations', $data['advance_source_id'] ?? '');
        $fields['advance_source_id'] = $advance['id'];
    }
    $op = finNewOperation($ctx, $source['unit_id'], $kind, $amount, $currency, $fields);
    finValidateMovement($ctx, $op, $summary, 'request');
    return finApproval($ctx, $op, $summary);
}

function finRequestExpense(Context $ctx, array $data): array
{
    $booking = !empty($data['booking_id']) ? $ctx->record('bookings', $data['booking_id']) : null;
    $unit = $booking['unit_id'] ?? requireId($data['unit_id'] ?? '');
    $ctx->must('finance', $unit);
    $currency = finCurrency($ctx, $unit, $data['currency'] ?? null);
    $account = finChannel($ctx, $unit, $currency, $data);
    $summary = finMovementSummary($data);
    $op = finNewOperation($ctx, $unit, 'DIRECT_EXPENSE', finMoney($data['amount'] ?? null), $currency, [
        'booking_id' => $booking['id'] ?? null,
        'channel' => $account['account_kind'],
        'channel_account_id' => $account['id'],
        'fund_account_id' => $account['id'],
        'state' => 'AWAITING_APPROVAL',
        'effect_bucket' => 'EXPENSE',
    ]);
    return finApproval($ctx, $op, $summary);
}

function finRequestAdvance(Context $ctx, array $order, ?int $version, array $data): array
{
    requireModule($ctx,'suppliers');
    $ctx->must('finance', $order['unit_id']);
    workflowVersion($order, $version);
    if ($order['work_kind'] !== 'SUPPLIER_ORDER' || !$order['supplier_id'] || !$order['currency_code']) {
        throw new Fault(422, 'اختر أمر توريد صالحًا للمقدّم.');
    }
    $currency = $order['currency_code'];
    $account = finChannel($ctx, $order['unit_id'], $currency, $data);
    $summary = finMovementSummary($data);
    $op = finNewOperation($ctx, $order['unit_id'], 'SUPPLIER_ADVANCE', finMoney($data['amount'] ?? null), $currency, [
        'booking_id' => $order['booking_id'],
        'supplier_id' => $order['supplier_id'],
        'advance_order_id' => $order['id'],
        'channel' => $account['account_kind'],
        'channel_account_id' => $account['id'],
        'fund_account_id' => $account['id'],
        'state' => 'AWAITING_APPROVAL',
        'effect_bucket' => 'SUPPLIER_ADVANCE',
    ] + finBeneficiary($ctx, $order['supplier_id'], $account['account_kind']));
    finValidateMovement($ctx, $op, $summary, 'request');
    return finApproval($ctx, $op, $summary);
}

function finRequestCredit(Context $ctx, array $invoice, ?int $version, array $data): array
{
    $ctx->must('finance', $invoice['unit_id']);
    workflowVersion($invoice, $version);
    $summary = finMovementSummary($data);
    $op = finNewOperation($ctx, $invoice['unit_id'], 'CREDIT_ADJUST', finMoney($data['amount'] ?? null), $invoice['currency_code'], [
        'booking_id' => $invoice['booking_id'],
        'invoice_id' => $invoice['id'],
        'state' => 'AWAITING_APPROVAL',
        'effect_bucket' => 'RECEIVABLE',
    ]);
    finValidateMovement($ctx, $op, $summary, 'request');
    return finApproval($ctx, $op, $summary);
}

function finRequestReversal(Context $ctx, array $source, ?int $version, array $data): array
{
    $ctx->must('finance', $source['unit_id']);
    workflowVersion($source, $version);
    finActiveSource($ctx, $source);
    if (!in_array($source['op_kind'], ['CUSTOMER_PAY', 'DEPOSIT_IN', 'APPLY_UNAPPLIED', 'DIRECT_EXPENSE', 'CUSTOMER_REFUND',
        'DEPOSIT_REFUND', 'DEPOSIT_DEDUCT', 'SUPPLIER_PAYOUT', 'SUPPLIER_ADVANCE', 'ADVANCE_OFFSET', 'INTERNAL_TRANSFER','STAFF_ADVANCE','STAFF_SETTLEMENT','MANUAL_ADJUST','OPENING_BALANCE'], true)) {
        throw new Fault(422, 'يحتاج هذا القيد إلى وثيقة تصحيح خاصة.');
    }
    $summary = finMovementSummary($data);
    $fields = [
        'booking_id' => $source['booking_id'],
        'invoice_id' => $source['invoice_id'],
        'supplier_id' => $source['supplier_id'],
        'work_line_id' => $source['work_line_id'],
        'source_op_id' => $source['id'],
        'staff_user_id'=>$source['staff_user_id']??null,
        'state' => 'AWAITING_APPROVAL',
        'effect_bucket' => $source['effect_bucket'],
    ];
    $previous = $ctx->db->one(
        "SELECT * FROM financial_operations WHERE org_id=? AND source_op_id=? AND op_kind='REVERSAL'",
        [bytes($source['org_id']), bytes($source['id'])]
    );
    if ($previous !== null) {
        finState($previous, ['REJECTED', 'CANCELLED']);
        $op = $ctx->db->update('financial_operations', $previous, $fields + ['result_code' => null], $ctx->actor);
    } else {
        $op = finNewOperation($ctx, $source['unit_id'], 'REVERSAL', finMoney($source['settlement_amount']), $source['settlement_currency'], $fields);
    }
    finValidateMovement($ctx, $op, $summary, 'request');
    return finApproval($ctx, $op, $summary);
}

function finCashEntries(Context $ctx, array $cash, ?string $before = null, ?string $from = null): array
{
    $sql = 'SELECT direction,amount,created_at FROM ledger_entries WHERE org_id=? AND account_id=?';
    $params = [bytes($cash['org_id']), bytes($cash['id'])];
    if ($before !== null) {
        $sql .= ' AND created_at<?';
        $params[] = $before;
    }
    $totals = ['balance' => 0, 'period_debit' => 0, 'period_credit' => 0];
    foreach ($ctx->db->all($sql, $params) as $entry) {
        $amount = finMoney($entry['amount']);
        $debit = $entry['direction'] === 'DEBIT';
        $totals['balance'] += $debit ? $amount : -$amount;
        if ($from === null || $entry['created_at'] >= $from) {
            $totals[$debit ? 'period_debit' : 'period_credit'] += $amount;
        }
    }
    return $totals;
}

function finRequestTransfer(Context $ctx, array $source, ?int $version, array $data): array
{
    $destination = $ctx->record('financial_accounts', $data['destination_account_id'] ?? '');
    $ctx->must('finance', $source['unit_id']);
    $ctx->must('finance', $destination['unit_id']);
    workflowVersion($source, $version);
    if ($source['id'] === $destination['id'] || $source['currency_code'] !== $destination['currency_code'] ||
        !in_array($source['account_kind'], ['CASH', 'BANK'], true) || !in_array($destination['account_kind'], ['CASH', 'BANK'], true)) {
        throw new Fault(422, 'اختر حسابي أموال مختلفين بالعملة نفسها.');
    }
    $summary = finMovementSummary($data);
    $op = finNewOperation($ctx, $source['unit_id'], 'INTERNAL_TRANSFER', finMoney($data['amount'] ?? null), $source['currency_code'], [
        'channel' => $source['account_kind'],
        'channel_account_id' => $source['id'],
        'fund_account_id' => $source['id'],
        'counter_fund_account_id' => $destination['id'],
        'state' => 'AWAITING_APPROVAL',
    ]);
    finValidateMovement($ctx, $op, $summary, 'request');
    return finApproval($ctx, $op, $summary);
}

function finValidateMovement(Context $ctx, array $op, array $summary, string $stage): void
{
    finCheckTransactionPeriod($ctx,$op,$summary);
    $kind = $op['op_kind'];
    $amount = finMoney($op['settlement_amount']);
    $source = $op['source_op_id'] ? $ctx->db->get('financial_operations', $op['source_op_id']) : null;
    if(in_array($kind,['STAFF_ADVANCE','STAFF_SETTLEMENT','MANUAL_ADJUST','OPENING_BALANCE'],true))finValidateBuild47($ctx,$op,$summary,$stage);
    $rule = finSourceRule($kind);
    if ($rule !== null) {
        if ($source === null || $source['org_id'] !== $op['org_id'] || $source['unit_id'] !== $op['unit_id'] ||
            $source['settlement_currency'] !== $op['settlement_currency'] || !in_array($source['op_kind'], $rule[0], true)) {
            throw new Fault(422, 'نوع الحركة الأصلية أو عملتها غير مناسب لهذا الإجراء.');
        }
        finActiveSource($ctx, $source);
        if ($amount > finSourceRemaining($ctx, $source, $rule[1], $op['id'])) {
            throw new Fault(409, 'المبلغ يتجاوز الرصيد المتاح بعد العمليات المثبتة والمعلقة.');
        }
    }
    if ($kind === 'APPLY_UNAPPLIED') {
        $booking = $ctx->db->get('bookings', $op['booking_id']);
        $invoice = finInvoice($ctx, hex($op['invoice_id']), $booking);
        if ($source['effect_bucket'] !== 'UNAPPLIED' || !finCanApplyRent($ctx, $booking) ||
            $invoice['currency_code'] !== $op['settlement_currency']) {
            throw new Fault(409, 'المبلغ أو حالة الحجز لا يسمحان بتطبيق هذه الدفعة.');
        }
        if (finInvoiceDue($ctx, $invoice) < $amount) {
            throw new Fault(409, 'المبلغ يتجاوز رصيد الفاتورة المستحق.');
        }
    }
    if ($kind === 'DEPOSIT_DEDUCT') {
        $proof = finProofForDamage($ctx, $source, $summary['damage_proof_id'] ?? null);
        if($op['work_line_id']){
            $line=$ctx->db->get('work_order_lines',$op['work_line_id']);
            if(!$line||$line['line_kind']!=='DAMAGE'||$proof['target_work_line_id']!==$line['id']||!in_array($line['state'],['ACCEPTED','CLOSED'],true))
                throw new Fault(409,'بند الضرر لا يطابق الإثبات المعتمد.');
            $remaining=finProduct(finQuantity($line['quantity_ordered']),finMoney($line['agreed_unit_cost'],true));
            foreach($ctx->db->all("SELECT o.settlement_amount FROM financial_operations o WHERE o.org_id=? AND o.work_line_id=? AND o.id<>? AND o.op_kind='DEPOSIT_DEDUCT' AND o.state IN (".FIN_RESERVED.") AND NOT EXISTS(SELECT 1 FROM financial_operations r WHERE r.org_id=o.org_id AND r.source_op_id=o.id AND r.op_kind='REVERSAL' AND r.state='POSTED')",[bytes($op['org_id']),bytes($line['id']),bytes($op['id'])]) as $prior)$remaining-=finMoney($prior['settlement_amount']);
            if($amount>$remaining)throw new Fault(409,'المبلغ يتجاوز تقدير الضرر المتبقي.');
        }
        if (hex($proof['sha256_digest']) !== ($summary['damage_proof_digest'] ?? null)) {
            throw new Fault(409, 'تغير دليل التلفيات. يلزم طلب جديد.');
        }
    }
    if (in_array($kind, ['SUPPLIER_PAYOUT', 'SUPPLIER_ADVANCE'], true)) {
        $snapshot = finBeneficiary($ctx, $op['supplier_id'], $op['channel']);
        if ((int) $op['beneficiary_version'] !== $snapshot['beneficiary_version'] ||
            $op['beneficiary_snapshot_ref'] !== $snapshot['beneficiary_snapshot_ref'] ||
            $op['beneficiary_mask'] !== $snapshot['beneficiary_mask']) {
            throw new Fault(409, 'تغيّر مستفيد الصرف. ألغِ الطلب وأنشئ طلبًا بالقيم الجديدة.');
        }
    }
    if ($kind === 'SUPPLIER_ADVANCE') {
        $order = $ctx->db->get('work_orders', $op['advance_order_id']);
        if ($order === null || !$order['advance_limit'] || !$order['advance_condition'] ||
            !in_array($order['state'], ['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED', 'PART_ACCEPTED'], true)) {
            throw new Fault(409, 'أمر التوريد غير مؤهل لصرف مقدّم تعاقدي.');
        }
        $remaining = finMoney($order['advance_limit']);
        foreach ($ctx->db->all(
            "SELECT o.settlement_amount FROM financial_operations o WHERE o.org_id=? AND o.advance_order_id=?
             AND o.op_kind='SUPPLIER_ADVANCE' AND o.id<>? AND o.state IN (" . FIN_RESERVED . ")
             AND NOT EXISTS (SELECT 1 FROM financial_operations r WHERE r.source_op_id=o.id AND r.org_id=o.org_id AND r.op_kind='REVERSAL' AND r.state='POSTED')",
            [bytes($op['org_id']), bytes($order['id']), bytes($op['id'])]
        ) as $row) {
            $remaining -= finMoney($row['settlement_amount']);
        }
        if ($amount > $remaining) {
            throw new Fault(409, 'المبلغ يتجاوز حد المقدّم المتاح لأمر التوريد.');
        }
    }
    if ($kind === 'ADVANCE_OFFSET') {
        $advance = $ctx->db->get('financial_operations', $op['advance_source_id']);
        if ($advance === null || $advance['op_kind'] !== 'SUPPLIER_ADVANCE' || $advance['supplier_id'] !== $source['supplier_id'] ||
            $advance['booking_id'] !== $source['booking_id'] || $advance['unit_id'] !== $source['unit_id'] ||
            $advance['settlement_currency'] !== $op['settlement_currency'] ||
            $amount > finSourceRemaining($ctx, $advance, ['ADVANCE_OFFSET'], $op['id'], 'advance_source_id')) {
            throw new Fault(409, 'المقدّم غير مطابق للمستحق أو رصيده غير كافٍ.');
        }
        finActiveSource($ctx, $advance);
    }
    if ($kind === 'CREDIT_ADJUST') {
        $invoice = finInvoice($ctx, hex($op['invoice_id']));
        $remaining = finMoney($invoice['total_amount'], true);
        foreach ($ctx->db->all(
            "SELECT settlement_amount FROM financial_operations WHERE org_id=? AND invoice_id=? AND id<>?
             AND op_kind='CREDIT_ADJUST' AND state IN (" . FIN_RESERVED . ")",
            [bytes($op['org_id']), bytes($invoice['id']), bytes($op['id'])]
        ) as $row) {
            $remaining -= finMoney($row['settlement_amount']);
        }
        if ($amount > $remaining) {
            throw new Fault(409, 'المبلغ يتجاوز رصيد الفاتورة القابل للتصحيح.');
        }
    }
    if ($kind === 'REVERSAL') {
        if ($source === null || $source['state'] !== 'POSTED' || $ctx->db->one(
            "SELECT id FROM financial_operations WHERE org_id=? AND id<>?
             AND (source_op_id=? OR advance_source_id=?) AND state IN (" . FIN_RESERVED . ") LIMIT 1",
            [bytes($op['org_id']), bytes($op['id']), bytes($source['id']), bytes($source['id'])]
        )) {
            throw new Fault(409, 'عالج العمليات التابعة قبل طلب عكس هذا القيد.');
        }
    }
    if ($op['fund_account_id']) {
        $fund = $ctx->db->get('financial_accounts', $op['fund_account_id']);
        if ($fund === null || $fund['state'] === 'ARCHIVED' || ($stage === 'request' && $fund['state'] !== 'ACTIVE') ||
            $fund['currency_code'] !== $op['source_currency'] || $fund['unit_id'] !== $op['unit_id'] || $fund['org_id'] !== $op['org_id']) {
            throw new Fault(409, 'حساب أموال الحركة لم يعد صالحًا.');
        }
    }
    if ($kind === 'INTERNAL_TRANSFER') {
        $destination = $ctx->db->get('financial_accounts', $op['counter_fund_account_id']);
        if ($destination === null || $destination['state'] !== 'ACTIVE' || $destination['currency_code'] !== $op['settlement_currency'] ||
            $destination['org_id'] !== $op['org_id'] || finCashEntries($ctx, $fund)['balance'] < $amount) {
            throw new Fault(409, 'تعذر التحويل. تحقّق من رصيد المصدر وحالة الحساب المستلم.');
        }
        $ctx->must(['request' => 'finance', 'approve' => 'approve', 'execute' => 'pay'][$stage], $destination['unit_id']);
    }
}

function finExecuteMovement(Context $ctx, array $op, array $data): array
{
    $user = $ctx->signedIn();
    $ctx->must('pay', $op['unit_id']);
    finState($op, ['APPROVED']);
    $approval = finFindApproval($ctx, $op);
    finState($approval, ['APPROVED']);
    if ($approval['requested_by_user_id'] === $user['id'] || !$approval['decided_by_user_id'] || $approval['decided_by_user_id'] === $user['id']) {
        throw new Fault(403, 'يتطلب التنفيذ مستخدمًا مستقلًا عن مقدم الطلب ومراجعه.');
    }
    $summary = unpackJson($approval['request_summary']);
    if (!hash_equals($approval['subject_digest'], finApprovalDigest($op, $summary))) {
        throw new Fault(409, 'القيم المعتمدة لا تطابق الحركة الحالية.');
    }
    finValidateMovement($ctx, $op, $summary, 'execute');
    $kind = $op['op_kind'];
    $changes = ['executed_at' => utc(), 'executed_by_user_id' => $user['id'], 'result_code' => 'EXECUTION_CONFIRMED'];
    $notice = label($data['note'] ?? null, 700, false);
    if (in_array($op['channel'], ['CASH', 'BANK'], true)) {
        $reference = finReference($data['reference'] ?? $summary['proposed_reference'] ?? '');
        finUniqueReference($ctx, $op['channel_account_id'], 'MANUAL_DISBURSEMENT', $reference);
        $changes += ['reference_namespace' => 'MANUAL_DISBURSEMENT', 'external_reference' => $reference];
    }
    $op = $ctx->db->update('financial_operations', $op, $changes, $ctx->actor);
    $account = $op['fund_account_id'] ? $ctx->db->get('financial_accounts', $op['fund_account_id']) : null;
    $source = $op['source_op_id'] ? $ctx->db->get('financial_operations', $op['source_op_id']) : null;
    if(in_array($kind,['STAFF_ADVANCE','STAFF_SETTLEMENT','MANUAL_ADJUST','OPENING_BALANCE'],true)){
        $op=finPostLines($ctx,$op,finBuild47Lines($ctx,$op,$summary));
    }elseif ($kind === 'REVERSAL') {
        $lines = [];
        foreach ($ctx->db->all(
            'SELECT * FROM ledger_entries WHERE org_id=? AND operation_id=? ORDER BY line_no',
            [bytes($op['org_id']), bytes($source['id'])]
        ) as $entry) {
            $lines[] = [$ctx->db->get('financial_accounts', $entry['account_id']), $entry['direction'] === 'DEBIT' ? 'CREDIT' : 'DEBIT',
                finMoney($entry['amount']), 'عكس القيد الأصلي'];
        }
        $op = finPostLines($ctx, $op, $lines);
    } else {
        [$from, $to, $description] = match ($kind) {
            'CUSTOMER_REFUND' => [$source['effect_bucket'] === 'UNAPPLIED' ? 'CUSTOMER_FUNDS_HELD' : 'RECEIVABLE', $account, 'رد دفعة العميل'],
            'DEPOSIT_REFUND' => ['DEPOSIT_LIABILITY', $account, 'رد تأمين التلفيات'],
            'DEPOSIT_DEDUCT' => ['DEPOSIT_LIABILITY', 'DAMAGE_RECOVERY', 'خصم تعويض معتمد من التأمين'],
            'APPLY_UNAPPLIED' => ['CUSTOMER_FUNDS_HELD', 'RECEIVABLE', 'تطبيق الدفعة على ذمم الفاتورة'],
            'SUPPLIER_PAYOUT' => ['SUPPLIER_PAYABLE', $account, 'صرف مستحق المورد'],
            'SUPPLIER_ADVANCE' => ['SUPPLIER_ADVANCE', $account, 'صرف مقدم تعاقدي للمورد'],
            'ADVANCE_OFFSET' => ['SUPPLIER_PAYABLE', 'SUPPLIER_ADVANCE', 'تسوية مقدم المورد مع المستحق'],
            'DIRECT_EXPENSE' => ['OPERATING_EXPENSE', $account, 'إثبات مصروف مباشر'],
            'CREDIT_ADJUST' => [finCreditAccount($ctx, $op), 'RECEIVABLE', 'تصحيح قيمة الفاتورة بإشعار دائن'],
            'INTERNAL_TRANSFER' => [$ctx->db->get('financial_accounts', $op['counter_fund_account_id']), $account, 'تحويل داخلي بين حسابي الأموال'],
            default => throw new Fault(422, 'نوع الحركة غير مدعوم في التنفيذ اليدوي.'),
        };
        $op = finPost($ctx, $op, $from, $to, $description);
    }
    $voucherKind = match ($kind) {
        'CUSTOMER_REFUND', 'DEPOSIT_REFUND' => 'REFUND_VOUCHER',
        'SUPPLIER_PAYOUT', 'SUPPLIER_ADVANCE' => 'SUPPLIER_VOUCHER',
        'DIRECT_EXPENSE' => 'EXPENSE_VOUCHER',
        'STAFF_ADVANCE'=>'STAFF_ADVANCE_VOUCHER','STAFF_SETTLEMENT'=>'STAFF_SETTLEMENT_VOUCHER','MANUAL_ADJUST','OPENING_BALANCE'=>'JOURNAL_VOUCHER',
        'CREDIT_ADJUST' => 'CREDIT_NOTE',
        default => null,
    };
$doc = $voucherKind === null ? null : finVoucher($ctx, $op, $voucherKind, $summary['reason'],finTransactionDate($summary['transaction_date']??null));
    $event = audit($ctx->db, 'DOMAIN_ACTION', $op['org_id'], $op['unit_id'], $ctx->actor, [
        'action' => 'finance.executed', 'operation_id' => hex($op['id']), 'approval_id' => hex($approval['id']),
        'document_id' => hex($doc['id'] ?? null), 'note' => $notice,
    ]);
    if ($voucherKind === 'SUPPLIER_VOUCHER') {
        workflowSupplierNotice($ctx, $event, $op['unit_id'], $op['supplier_id'], 'SUPPLIER_PAYOUT_CONFIRMED', [
            'id' => hex($op['id']), 'document_no' => $doc['document_no'], 'message' => 'تم إثبات دفعة المورد',
        ]);
    } elseif ($doc && in_array($voucherKind, ['REFUND_VOUCHER', 'CREDIT_NOTE'], true) && $op['booking_id']) {
        $booking = $ctx->db->get('bookings', $op['booking_id']);
        if ($booking['customer_user_id'] ?? null) {
            workflowNotify($ctx, $event, $op['unit_id'], $booking['customer_user_id'], 'CUSTOMER', 'SETTLEMENT_DOCUMENT_ISSUED', [
                'id' => hex($doc['id']), 'document_no' => $doc['document_no'], 'message' => 'صدرت وثيقة تسوية مالية',
            ]);
        }
    }
    return workflowResult($op, ['document_id' => hex($doc['id'] ?? null)]);
}

function finCreditAccount(Context $ctx, array $op): string
{
    return $ctx->db->one(
        "SELECT id FROM financial_operations WHERE org_id=? AND invoice_id=? AND op_kind='REVENUE_RECOGNIZE' AND state='POSTED' LIMIT 1",
        [bytes($op['org_id']), bytes($op['invoice_id'])]
    ) ? 'REVENUE' : 'PREPAID_REVENUE';
}

function finCancelMovement(Context $ctx, array $op, array $data): array
{
    $ctx->must('finance', $op['unit_id']);
    finState($op, ['AWAITING_APPROVAL', 'APPROVED', 'PENDING_VERIFICATION', 'REQUIRES_REVIEW']);
    $reason = label($data['reason'] ?? $data['note'] ?? null, 700);
    if ($op['state'] === 'AWAITING_APPROVAL') {
        $approval = finFindApproval($ctx, $op);
        finState($approval, ['PENDING']);
        $ctx->db->update('approvals', $approval, [
            'state' => 'INVALIDATED', 'decided_at' => utc(), 'decided_by_user_id' => $ctx->signedIn()['id'], 'reason' => $reason,
        ], $ctx->actor);
    }
    $op = $ctx->db->update('financial_operations', $op, ['state' => 'CANCELLED', 'result_code' => 'CANCELLED_MANUALLY'], $ctx->actor);
    audit($ctx->db, 'DOMAIN_ACTION', $op['org_id'], $op['unit_id'], $ctx->actor, [
        'action' => 'finance.cancelled', 'operation_id' => hex($op['id']), 'reason' => $reason,
    ]);
    return workflowResult($op);
}

function financeSupplierAccrual(Context $ctx, array $order, array $line, array $approval, int $quantity): ?array
{
    if ($order['work_kind'] !== 'SUPPLIER_ORDER' || $order['supplier_id'] === null || $line['agreed_unit_cost'] === null ||
        !in_array($approval['state'], ['APPROVED', 'PARTIAL'], true)) {
        return null;
    }
    $amount = finProduct($quantity, finMoney($line['agreed_unit_cost'], true));
    if ($amount === 0) {
        return null;
    }
    $key = 'ACCRUAL:' . hex($approval['id']);
    $existing = $ctx->db->one('SELECT * FROM financial_operations WHERE org_id=? AND operation_key=?', [bytes($order['org_id']), $key]);
    if ($existing !== null) {
        return $existing;
    }
    $op = finNewOperation($ctx, $order['unit_id'], 'SUPPLIER_ACCRUAL', $amount, $order['currency_code'], [
        'operation_key' => $key,
        'booking_id' => $order['booking_id'],
        'supplier_id' => $order['supplier_id'],
        'work_line_id' => $line['id'],
        'evidence_approval_id' => $approval['id'],
        'effect_bucket' => 'SUPPLIER_PAYABLE',
    ]);
    return finPost($ctx, $op, 'SUPPLIER_COST', 'SUPPLIER_PAYABLE', 'إثبات مستحق المورد عن الكمية المستلمة');
}

function finCashOverlap(Context $ctx, array $account, string $from, string $to, ?string $except = null): void
{
    if ($ctx->db->one(
        "SELECT id FROM documents WHERE org_id=? AND statement_account_id=? AND doc_kind='CASH_STATEMENT' AND state='ISSUED'
         AND statement_from<? AND statement_to>? LIMIT 1",
        [bytes($account['org_id']), bytes($account['id']), $to, $from]
    )) {
        throw new Fault(409, 'تتداخل الفترة مع كشف صندوق صادر.');
    }
    foreach ($ctx->db->all(
        "SELECT id,request_summary FROM approvals WHERE org_id=? AND unit_id=? AND decision_kind='CASH_CLOSE' AND state='PENDING'",
        [bytes($account['org_id']), bytes($account['unit_id'])]
    ) as $approval) {
        if ($approval['id'] === $except) {
            continue;
        }
        $pending = unpackJson($approval['request_summary']);
        if (($pending['account_id'] ?? null) === hex($account['id']) && $pending['from'] < $to && $pending['to'] > $from) {
            throw new Fault(409, 'تتداخل الفترة مع طلب إقفال صندوق جارٍ.');
        }
    }
}

function finCashDigest(array $summary): string
{
    ksort($summary);
    return hash('sha256', packJson($summary), true);
}

function finRequestCashClose(Context $ctx, array $account, array $data): array
{
    $ctx->must('finance', $account['unit_id']);
    if ($account['account_kind'] !== 'CASH' || $account['state'] === 'ARCHIVED') {
        throw new Fault(422, 'اختر صندوقًا نقديًا صالحًا للإقفال.');
    }
    $branch = $ctx->unit($account['unit_id']);
    $timezone = $branch['timezone_name'] ?: $ctx->org['timezone_name'];
    $from = workflowDate($data['from'] ?? $data['statement_from'] ?? null, $timezone);
    $to = workflowDate($data['to'] ?? $data['statement_to'] ?? null, $timezone);
    if ($from >= $to || $to > utc()) {
        throw new Fault(422, 'اختر فترة صندوق منتهية ببداية تسبق نهايتها.');
    }
    finCashOverlap($ctx, $account, $from, $to);
    $counted = finMoney($data['counted_amount'] ?? $data['actual_amount'] ?? null, true);
    $entries = finCashEntries($ctx, $account, $to, $from);
    $difference = $counted - $entries['balance'];
    $summary = [
        'version' => 1, 'account_id' => hex($account['id']), 'account_name' => $account['account_name'],
        'currency' => $account['currency_code'], 'from' => $from, 'to' => $to,
        'counted_amount' => finFormat($counted), 'book_balance' => finFormat($entries['balance']),
        'period_debit' => finFormat($entries['period_debit']), 'period_credit' => finFormat($entries['period_credit']),
        'difference' => finFormat($difference), 'reason' => label($data['reason'] ?? $data['note'] ?? null, 700, $difference !== 0),
    ];
    $approval = $ctx->db->insert('approvals', [
        'org_id' => $account['org_id'],
        'unit_id' => $account['unit_id'],
        'target_unit_id' => $account['unit_id'],
        'decision_kind' => 'CASH_CLOSE',
        'chain_id' => newId(),
        'step_no' => 1,
        'attempt_no' => 1,
        'is_final_step' => 1,
        'target_version' => $account['row_version'],
        'subject_digest' => finCashDigest($summary),
        'policy_snapshot' => ['version' => 1, 'independent_reviewer' => true],
        'request_summary' => $summary,
        'requested_by_user_id' => $ctx->signedIn()['id'],
        'authorized_amount' => finFormat($counted),
        'currency_code' => $account['currency_code'],
        'state' => 'PENDING',
    ], $ctx->actor);
    return workflowResult($approval, ['account_id' => hex($account['id']), 'summary' => $summary]);
}

function finDecideCashClose(Context $ctx, array $approval, array $data): array
{
    $ctx->must('approve', $approval['unit_id']);
    $user = finIndependentDecision($ctx, $approval);
    finState($approval, ['PENDING']);
    $decision = finDecision($data);
    if ($decision === 'PARTIAL') {
        throw new Fault(422, 'اختر اعتماد الفترة أو رفضها أو إعادتها.');
    }
    $reason = label($data['reason'] ?? $data['note'] ?? null, 700, $decision !== 'APPROVED');
    $doc = null;
    if ($decision === 'APPROVED') {
        $summary = unpackJson($approval['request_summary']);
        if (!isset($summary['account_id']) || !hash_equals($approval['subject_digest'], finCashDigest($summary))) {
            throw new Fault(409, 'تغيرت قيم طلب إقفال الصندوق.');
        }
        $account = $ctx->record('financial_accounts', $summary['account_id']);
        workflowVersion($account, (int) $approval['target_version']);
        if ($account['account_kind'] !== 'CASH' || $account['state'] === 'ARCHIVED' || $account['unit_id'] !== $approval['unit_id']) {
            throw new Fault(409, 'حساب الصندوق غير مؤهل لإصدار الكشف.');
        }
        finCashOverlap($ctx, $account, $summary['from'], $summary['to'], $approval['id']);
        $entries = finCashEntries($ctx, $account, $summary['to'], $summary['from']);
        if ($summary['book_balance'] !== finFormat($entries['balance']) ||
            $summary['period_debit'] !== finFormat($entries['period_debit']) || $summary['period_credit'] !== finFormat($entries['period_credit'])) {
            throw new Fault(409, 'تغيّر قيد الصندوق للفترة. أعد طلب الإقفال بالأرقام الحالية.');
        }
        $doc = finDocument($ctx, $account['unit_id'], 'CASH_STATEMENT', $account['currency_code'], finMoney($summary['counted_amount'], true), [
            'statement_account_id' => $account['id'], 'statement_from' => $summary['from'], 'statement_to' => $summary['to'],
        ], $summary + ['review_note' => $reason, 'approval_id' => hex($approval['id'])], []);
    }
    $approval = $ctx->db->update('approvals', $approval, [
        'state' => $decision, 'decided_at' => utc(), 'decided_by_user_id' => $user['id'], 'reason' => $reason ?: null,
    ], $ctx->actor);
    audit($ctx->db, 'DOMAIN_ACTION', $approval['org_id'], $approval['unit_id'], $ctx->actor, [
        'action' => 'cash.close.decided', 'approval_id' => hex($approval['id']), 'document_id' => hex($doc['id'] ?? null), 'decision' => $decision,
    ]);
    return workflowResult($approval, ['document_id' => hex($doc['id'] ?? null)]);
}

function finSaveAccount(Context $ctx, ?array $account, ?int $version, array $data): array
{
    $unit = $account['unit_id'] ?? requireId($data['unit_id'] ?? '');
    $ctx->must('finance', $unit);
    $kind = strtoupper((string) ($data['account_kind'] ?? $account['account_kind'] ?? ''));
    if (!in_array($kind, ['CASH', 'BANK'], true)) {
        throw new Fault(422, 'تُدار الصناديق والحسابات البنكية عبر هذا النموذج.');
    }
    $name = label($data['account_name'] ?? $data['name'] ?? $account['account_name'] ?? null, 180);
    $state = strtoupper((string) ($data['state'] ?? $account['state'] ?? 'ACTIVE'));
    if (!in_array($state, ['ACTIVE', 'RECONCILIATION_ONLY', 'ARCHIVED'], true)) {
        throw new Fault(422, 'حالة الحساب المالي غير صالحة.');
    }
    $reference = label($data['display_reference'] ?? $account['display_reference'] ?? null, 120, false);
    $changes = ['account_name' => $name, 'state' => $state, 'display_reference' => $reference ?: null];
    if ($account === null) {
        $code = strtoupper(trim((string) ($data['account_code'] ?? '')));
        if ($code === '') {
            $code = $kind . '-' . strtoupper(substr(hex(newId()), 0, 8));
        }
        if (!preg_match('/^[A-Z0-9][A-Z0-9_-]{0,39}$/D', $code) || $state === 'ARCHIVED') {
            throw new Fault(422, 'أدخل رمز حساب صالحًا وحالة تسمح بإنشائه.');
        }
        if ($ctx->db->one('SELECT id FROM financial_accounts WHERE org_id=? AND unit_id=? AND account_code=?', [bytes($ctx->org['id']), bytes($unit), $code])) {
            throw new Fault(409, 'رمز الحساب مستخدم في هذا الفرع.');
        }
        $account = $ctx->db->insert('financial_accounts', $changes + [
            'org_id' => $ctx->org['id'], 'unit_id' => $unit, 'account_kind' => $kind, 'account_code' => $code,
            'currency_code' => finCurrency($ctx, $unit, $data['currency'] ?? $data['currency_code'] ?? null),
        ], $ctx->actor);
        $opening=finMoney(($data['opening_balance']??'')===''?'0':$data['opening_balance'],true);
        if($opening>0){$request=finOpeningRequest($ctx,['account_id'=>hex($account['id']),'amount'=>finFormat($opening),'reason'=>'إثبات الرصيد الافتتاحي للحساب الجديد']);return workflowResult($account,['opening_request_id'=>$request['id']]);}
        return workflowResult($account);
    }
    workflowVersion($account, $version);
    $newCurrency = finCurrency($ctx, $unit, $data['currency'] ?? $data['currency_code'] ?? $account['currency_code']);
    if ($kind !== $account['account_kind'] || $newCurrency !== $account['currency_code'] ||
        (!empty($data['account_code']) && strtoupper(trim((string) $data['account_code'])) !== $account['account_code'])) {
        throw new Fault(409, 'رمز الحساب ونوعه وعملته ثابتة بعد إنشائه.');
    }
    if ($state === 'ARCHIVED' && $account['state'] !== 'ARCHIVED') {
        $active = $ctx->db->one(
            "SELECT id FROM financial_operations WHERE org_id=? AND (fund_account_id=? OR counter_fund_account_id=? OR channel_account_id=?)
             AND state IN ('PENDING_VERIFICATION','REQUIRES_REVIEW','VERIFIED','AWAITING_APPROVAL','APPROVED','EXECUTION_PENDING') LIMIT 1",
            [bytes($account['org_id']), bytes($account['id']), bytes($account['id']), bytes($account['id'])]
        );
        if ($active || finCashEntries($ctx, $account)['balance'] !== 0) {
            throw new Fault(409, 'عالج رصيد الحساب وحركاته المعلقة قبل الأرشفة.');
        }
    }
    return workflowResult($ctx->db->update('financial_accounts', $account, $changes, $ctx->actor));
}

/** Staff custody, manual adjustments and opening balance requests. No posted JSON snapshots. */

function finStaffGrant(Context $ctx,string $unit,mixed $id):array{
    $user=$ctx->db->get('users',requireId($id));
    if(!$user||$user['state']!=='ACTIVE')throw new Fault(422,'الموظف غير نشط.');
    foreach($ctx->db->all("SELECT g.*,r.role_code FROM role_grants g JOIN roles r ON r.id=g.role_id AND r.org_id=g.org_id WHERE g.org_id=? AND g.user_id=? AND g.audience='STAFF' AND g.state='ACTIVE' AND r.state='ACTIVE' AND g.valid_from<=? AND (g.valid_to IS NULL OR g.valid_to>?) ORDER BY g.id",[bytes($ctx->org['id']),bytes($user['id']),utc(),utc()]) as $g)
        if(workflowGrantCovers($ctx,$g,$unit))return $g;
    throw new Fault(403,'الموظف ليس مفوضًا في نطاق الفرع.');
}
function finStaffBeneficiaryDigest(array $body):string{
    ksort($body);return hash('sha256',packJson($body),true);
}
function finStaffBeneficiaryRequest(Context $ctx,array $data):array{
    $unit=requireId($data['unit_id']??'');$ctx->must('finance',$unit);
    $grant=finStaffGrant($ctx,$unit,$data['staff_user_id']??'');
    $currency=finCurrency($ctx,$unit,$data['currency']??null);
    if(!in_array($currency,['YER-OLD','YER-NEW','SAR','USD'],true))throw new Fault(422,'عملة الحركة غير مدعومة.');
    $reference=label($data['reference']??'',120);$holder=label($data['holder_name']??'',120);
    $channel=choiceValue($data['channel']??'BANK',['BANK','CASH']);
    if($channel==='BANK'&&strlen($reference)<4)throw new Fault(422,'مرجع الحساب غير صالح.');
    $body=['purpose'=>'STAFF_BENEFICIARY','staff_user_id'=>hex($grant['user_id']),'currency_code'=>$currency,
        'owner_kind'=>$grant['role_code']==='OWNER'?'OWNER':'STAFF','channel_id'=>$channel,
        'holder_name'=>$holder,'account_mask'=>$channel==='CASH'?'نقدي مباشر':'•••• '.substr($reference,-4),
        'account_hash'=>hash('sha256',$channel.'|'.$holder.'|'.$reference),'title'=>'اعتماد مستفيد موظف أو مالك'];
    $approval=$ctx->db->insert('approvals',['org_id'=>$ctx->org['id'],'unit_id'=>$unit,'target_grant_id'=>$grant['id'],
        'decision_kind'=>'BENEFICIARY_CHANGE','chain_id'=>newId(),'step_no'=>1,'attempt_no'=>1,'is_final_step'=>1,
        'target_version'=>$grant['row_version'],'subject_digest'=>finStaffBeneficiaryDigest($body),
        'policy_snapshot'=>['independent'=>true],'request_summary'=>$body,'requested_by_user_id'=>$ctx->signedIn()['id'],
        'state'=>'PENDING','currency_code'=>$currency],$ctx->actor);
    return workflowResult($approval);
}
function finStaffBeneficiarySnapshot(Context $ctx,string $unit,string $staff,string $currency,string $channel):array{
    if($channel==='CASH')return ['channel'=>'CASH','mask'=>'نقدي مباشر'];
    $grant=finStaffGrant($ctx,$unit,hex($staff));
    foreach($ctx->db->all("SELECT * FROM approvals WHERE org_id=? AND unit_id=? AND target_grant_id=? AND decision_kind='BENEFICIARY_CHANGE' AND currency_code=? AND state='APPROVED' ORDER BY decided_at DESC,id DESC",[bytes($ctx->org['id']),bytes($unit),bytes($grant['id']),$currency]) as $a){
        $b=unpackJson($a['request_summary']);
        if(($b['purpose']??null)!=='STAFF_BENEFICIARY'||($b['staff_user_id']??null)!==hex($staff))continue;
        if((int)$a['target_version']!==(int)$grant['row_version']||($b['channel_id']??null)!=='BANK'||!hash_equals($a['subject_digest'],finStaffBeneficiaryDigest($b)))break;
        return ['approval_id'=>hex($a['id']),'channel'=>'BANK','mask'=>$b['account_mask'],'reference_hash'=>$b['account_hash']];
    }
    throw new Fault(422,'يحتاج الصرف البنكي إلى مستفيد معتمد في الفرع والعملة.');
}

function finStaffIdentity(Context $ctx,string $unit,mixed $id):array{
    $user=$ctx->db->get('users',requireId($id));
    if(!$user||$user['state']!=='ACTIVE')throw new Fault(422,'الموظف غير نشط.');
    foreach($ctx->db->all("SELECT g.* FROM role_grants g JOIN roles r ON r.id=g.role_id AND r.org_id=g.org_id WHERE g.org_id=? AND g.user_id=? AND g.audience='STAFF' AND g.state='ACTIVE' AND r.state='ACTIVE' AND g.valid_from<=? AND (g.valid_to IS NULL OR g.valid_to>?)",[bytes($ctx->org['id']),bytes($user['id']),utc(),utc()]) as $g)
        if(workflowGrantCovers($ctx,$g,$unit))return $user;
    throw new Fault(403,'الموظف ليس مفوضًا في نطاق الفرع.');
}
function finStaffAdvanceRequest(Context $ctx,array $data):array{
    $unit=requireId($data['unit_id']??'');$ctx->must('finance',$unit);
    $staff=finStaffIdentity($ctx,$unit,$data['staff_user_id']??'');
    $currency=finCurrency($ctx,$unit,$data['currency']??null);
    if(!in_array($currency,['YER-OLD','YER-NEW','SAR','USD'],true))throw new Fault(422,'عملة الحركة غير مدعومة.');
    $account=finChannel($ctx,$unit,$currency,$data);
    $summary=finMovementSummary($data);
    $due=label($data['due_date']??'',10);
    if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$due)||!checkdate((int)substr($due,5,2),(int)substr($due,8,2),(int)substr($due,0,4)))throw new Fault(422,'موعد تسوية العهدة غير صالح.');
    $summary['due_date']=$due;
    $snapshot=finStaffBeneficiarySnapshot($ctx,$unit,$staff['id'],$currency,$account['account_kind']);
    $summary['staff_beneficiary']=$snapshot;
    $op=finNewOperation($ctx,$unit,'STAFF_ADVANCE',finMoney($data['amount']??null),$currency,[
        'staff_user_id'=>$staff['id'],'channel'=>$account['account_kind'],'channel_account_id'=>$account['id'],'fund_account_id'=>$account['id'],
        'state'=>'AWAITING_APPROVAL','effect_bucket'=>'STAFF_ADVANCE','beneficiary_mask'=>$snapshot['mask']??null
    ]);
    finValidateBuild47($ctx,$op,$summary,'request');return finApproval($ctx,$op,$summary);
}
function finStaffSettleRequest(Context $ctx,array $source,?int $version,array $data):array{
    $ctx->must('finance',$source['unit_id']);workflowVersion($source,$version);finActiveSource($ctx,$source);
    if($source['op_kind']!=='STAFF_ADVANCE'||!$source['staff_user_id'])throw new Fault(422,'اختر عهدة موظف مرحّلة.');
    $a=finMoney($source['settlement_amount']);$e=finMoney($data['expense_amount']??null,true);
    $summary=finMovementSummary($data);$summary['advance_amount']=finFormat($a);$summary['expense_amount']=finFormat($e);
    $fields=['staff_user_id'=>$source['staff_user_id'],'source_op_id'=>$source['id'],'state'=>'AWAITING_APPROVAL','effect_bucket'=>'STAFF_ADVANCE'];
    if($a!==$e){
        $cash=finChannel($ctx,$source['unit_id'],$source['settlement_currency'],$data);
        if($e>$a)$summary['staff_beneficiary']=finStaffBeneficiarySnapshot($ctx,$source['unit_id'],$source['staff_user_id'],$source['settlement_currency'],$cash['account_kind']);
        $fields+=['channel'=>$cash['account_kind'],'channel_account_id'=>$cash['id'],'fund_account_id'=>$cash['id']];
    }
    $op=finNewOperation($ctx,$source['unit_id'],'STAFF_SETTLEMENT',max($a,$e),$source['settlement_currency'],$fields);
    finValidateBuild47($ctx,$op,$summary,'request');return finApproval($ctx,$op,$summary);
}
function finManualRequest(Context $ctx,array $data):array{
    $unit=requireId($data['unit_id']??'');$ctx->must('finance',$unit);
    $currency=finCurrency($ctx,$unit,$data['currency']??$data['currency_code']??null);
    if(!in_array($currency,['YER-OLD','YER-NEW','SAR','USD'],true))throw new Fault(422,'عملة الحركة غير مدعومة.');
    $summary=finMovementSummary($data);
    $list=$data['lines']??null;if(!is_array($list)||count($list)<2||count($list)>100)throw new Fault(422,'أدخل من سطرين إلى مائة سطر قيد.');
    $sum=['DEBIT'=>0,'CREDIT'=>0];$summary['lines']=[];
    foreach($list as $l){
        if(!is_array($l))throw new Fault(422,'سطر القيد غير صالح.');
        $account=$ctx->record('financial_accounts',$l['account_id']??'');
        $direction=choiceValue($l['direction']??'',['DEBIT','CREDIT']);$amount=finMoney($l['amount']??null);
        $sum[$direction]+=$amount;
        if($sum[$direction]>FIN_MONEY_MAX)throw new Fault(422,'مجموع القيد يتجاوز الحد.');
        $summary['lines'][]=['account_id'=>hex($account['id']),'direction'=>$direction,'amount'=>finFormat($amount),'description'=>label($l['description']??'',500,false)];
    }
    if($sum['DEBIT']!==$sum['CREDIT'])throw new Fault(422,'القيد غير متوازن.');
    $op=finNewOperation($ctx,$unit,'MANUAL_ADJUST',$sum['DEBIT'],$currency,['state'=>'AWAITING_APPROVAL','effect_bucket'=>'ADJUSTMENT']);
    finValidateBuild47($ctx,$op,$summary,'request');return finApproval($ctx,$op,$summary);
}
function finOpeningRequest(Context $ctx,array $data):array{
    $account=$ctx->record('financial_accounts',$data['account_id']??'');
    $ctx->must('finance',$account['unit_id']);$summary=finMovementSummary($data);
    $op=finNewOperation($ctx,$account['unit_id'],'OPENING_BALANCE',finMoney($data['amount']??null),$account['currency_code'],[
        'fund_account_id'=>$account['id'],'state'=>'AWAITING_APPROVAL','effect_bucket'=>'OPENING_BALANCE'
    ]);
    finValidateBuild47($ctx,$op,$summary,'request');return finApproval($ctx,$op,$summary);
}
function finValidateBuild47(Context $ctx,array $op,array $summary,string $stage):void{
    $kind=$op['op_kind'];$amount=finMoney($op['settlement_amount']);
    $fund=$op['fund_account_id']?$ctx->db->get('financial_accounts',$op['fund_account_id']):null;
    if($fund&&($fund['unit_id']!==$op['unit_id']||$fund['org_id']!==$op['org_id']||$fund['currency_code']!==$op['settlement_currency']||$fund['state']!=='ACTIVE'||!in_array($fund['account_kind'],['CASH','BANK'],true)))throw new Fault(409,'حساب الخزينة غير مطابق.');
    if($kind==='STAFF_ADVANCE'){
        finStaffIdentity($ctx,$op['unit_id'],hex($op['staff_user_id']));
        if(!$fund||finCashEntries($ctx,$fund)['balance']<$amount)throw new Fault(409,'رصيد الصرف غير كافٍ.');
        if(finStaffBeneficiarySnapshot($ctx,$op['unit_id'],$op['staff_user_id'],$op['settlement_currency'],$op['channel'])!=($summary['staff_beneficiary']??null))throw new Fault(409,'تغير المستفيد المعتمد.');
    }elseif($kind==='STAFF_SETTLEMENT'){
        $source=$ctx->db->get('financial_operations',$op['source_op_id']);if(!$source||$source['op_kind']!=='STAFF_ADVANCE'||$source['org_id']!==$op['org_id']||$source['unit_id']!==$op['unit_id']||$source['staff_user_id']!==$op['staff_user_id']||$source['settlement_currency']!==$op['settlement_currency'])throw new Fault(409,'العهدة غير مطابقة.');
        finActiveSource($ctx,$source);
        $a=finMoney($source['settlement_amount']);$e=finMoney($summary['expense_amount']??null,true);
        if($a!==finMoney($summary['advance_amount'])||$amount!==max($a,$e)||($a!==$e&&!$fund))throw new Fault(409,'قيم التسوية غير مطابقة.');
        if($ctx->db->one("SELECT id FROM financial_operations o WHERE o.org_id=? AND o.source_op_id=? AND o.id<>? AND o.op_kind='STAFF_SETTLEMENT' AND o.state IN (".FIN_RESERVED.") AND NOT EXISTS(SELECT 1 FROM financial_operations r WHERE r.org_id=o.org_id AND r.source_op_id=o.id AND r.op_kind='REVERSAL' AND r.state='POSTED')",[bytes($op['org_id']),bytes($source['id']),bytes($op['id'])]))throw new Fault(409,'توجد تسوية مثبتة أو معلقة لهذه العهدة.');
        if($e>$a){
            if(finCashEntries($ctx,$fund)['balance']<$e-$a)throw new Fault(409,'رصيد تعويض الفرق غير كافٍ.');
            if(finStaffBeneficiarySnapshot($ctx,$op['unit_id'],$op['staff_user_id'],$op['settlement_currency'],$op['channel'])!=($summary['staff_beneficiary']??null))throw new Fault(409,'تغير المستفيد المعتمد.');
        }
    }elseif($kind==='OPENING_BALANCE'){
        if(!$fund)throw new Fault(422,'اختر حساب خزينة.');
        if($ctx->db->one("SELECT id FROM ledger_entries WHERE org_id=? AND account_id=? LIMIT 1",[bytes($op['org_id']),bytes($fund['id'])])||$ctx->db->one("SELECT id FROM financial_operations WHERE org_id=? AND fund_account_id=? AND id<>? AND op_kind='OPENING_BALANCE' AND state IN (".FIN_RESERVED.")",[bytes($op['org_id']),bytes($fund['id']),bytes($op['id'])]))throw new Fault(409,'الرصيد الافتتاحي متاح فقط للحساب الذي لم تبدأ حركته.');
    }elseif($kind==='MANUAL_ADJUST'){
        $sum=['DEBIT'=>0,'CREDIT'=>0];$accounts=[];
        foreach($summary['lines']??[] as $l){
            $account=$ctx->db->get('financial_accounts',requireId($l['account_id']));
            // Control and treasury accounts are posted only by their own domain operations.
            if(!$account||$account['org_id']!==$op['org_id']||$account['unit_id']!==$op['unit_id']||$account['currency_code']!==$op['settlement_currency']||$account['state']!=='ACTIVE'||!in_array($account['account_kind'],['REVENUE','DAMAGE_RECOVERY','SUPPLIER_COST','OPERATING_EXPENSE','COLLECTION_FEE','OPENING_EQUITY'],true))throw new Fault(422,'القيد اليدوي يقتصر على حسابات النتائج وحقوق الملكية؛ حسابات الرقابة تستخدم مسارها النظامي.');
            $direction=choiceValue($l['direction'],['DEBIT','CREDIT']);$sum[$direction]+=finMoney($l['amount']);$accounts[hex($account['id'])]=true;
        }
        if(count($accounts)<2||$sum['DEBIT']!==$amount||$sum['CREDIT']!==$amount)throw new Fault(422,'القيد غير متوازن أو لا يتضمن حسابين مختلفين.');
    }
}
function finBuild47Lines(Context $ctx,array $op,array $summary):array{
    $kind=$op['op_kind'];$amount=finMoney($op['settlement_amount']);$fund=$op['fund_account_id']?$ctx->db->get('financial_accounts',$op['fund_account_id']):null;
    if($kind==='STAFF_ADVANCE')return [[finPostingAccount($ctx,$op,'STAFF_ADVANCE'),'DEBIT',$amount,'صرف عهدة موظف'],[$fund,'CREDIT',$amount,'صرف عهدة موظف']];
    if($kind==='OPENING_BALANCE')return [[$fund,'DEBIT',$amount,'رصيد افتتاحي'],[finPostingAccount($ctx,$op,'OPENING_EQUITY'),'CREDIT',$amount,'حقوق ملكية افتتاحية']];
    if($kind==='MANUAL_ADJUST')return array_map(fn($l)=>[$ctx->db->get('financial_accounts',requireId($l['account_id'])),$l['direction'],finMoney($l['amount']),$l['description']?:$summary['reason']],$summary['lines']);
    $a=finMoney($summary['advance_amount']);$e=finMoney($summary['expense_amount'],true);$lines=[];
    if($e>0)$lines[]=[finPostingAccount($ctx,$op,'OPERATING_EXPENSE'),'DEBIT',$e,'المصروف الفعلي للعهدة'];
    if($a>$e)$lines[]=[$fund,'DEBIT',$a-$e,'رد فائض العهدة'];
    $lines[]=[finPostingAccount($ctx,$op,'STAFF_ADVANCE'),'CREDIT',$a,'تسوية وإقفال العهدة'];
    if($e>$a)$lines[]=[$fund,'CREDIT',$e-$a,'تعويض فرق المصروف'];
    return $lines;
}
function financeAction(Context $ctx, string $name, ?string $idHex, ?int $version, array $data): array
{
    $ctx->signedIn();
    $sourceKind = match ($name) {
        'finance.refund' => 'CUSTOMER_REFUND',
        'finance.depositRefund' => 'DEPOSIT_REFUND',
        'finance.depositDeduct' => 'DEPOSIT_DEDUCT',
        'finance.apply' => 'APPLY_UNAPPLIED',
        'finance.payout' => 'SUPPLIER_PAYOUT',
        'finance.offset' => 'ADVANCE_OFFSET',
        default => null,
    };
    if ($sourceKind !== null) {
        return finRequestFromSource($ctx, $sourceKind, $ctx->record('financial_operations', $idHex ?: ($data['source_op_id'] ?? '')), $version, $data);
    }
    if (in_array($name, ['finance.verify', 'finance.approve', 'finance.execute', 'finance.cancel'], true)) {
        $op = $ctx->record('financial_operations', $idHex ?: ($data['operation_id'] ?? ''));
        $ctx->must(match ($name) {
            'finance.verify', 'finance.approve' => 'approve',
            'finance.execute' => 'pay',
            default => 'finance',
        }, $op['unit_id']);
        workflowVersion($op, $version);
        return match ($name) {
            'finance.verify' => finVerify($ctx, $op, $data),
            'finance.approve' => finDecideMovement($ctx, finFindApproval($ctx, $op), $data, $op),
            'finance.execute' => finExecuteMovement($ctx, $op, $data),
            'finance.cancel' => finCancelMovement($ctx, $op, $data),
        };
    }
    if (in_array($name, ['approval.decide', 'approval.approve', 'approval.reject', 'approval.return'], true)) {
        $approval = $ctx->record('approvals', $idHex ?: ($data['approval_id'] ?? ''));
        $ctx->must(in_array($approval['decision_kind'], ['DELIVERY_ACCEPT', 'CHECK_EXCEPTION'], true) ? 'inspect' : 'approve', $approval['unit_id']);
        workflowVersion($approval, $version);
        if ($name !== 'approval.decide') {
            $data['decision'] = substr($name, strlen('approval.'));
        }
        return match ($approval['decision_kind']) {
            'FINANCIAL_APPROVAL' => finDecideMovement($ctx, $approval, $data),
            'CASH_CLOSE' => finDecideCashClose($ctx, $approval, $data),
            'DELIVERY_ACCEPT', 'CHECK_EXCEPTION' => workDecideApproval($ctx, $approval, $data),
            'BENEFICIARY_CHANGE' => beneficiaryDecision($ctx, $approval, $version, $data),
            default => throw new Fault(422, 'يتبع هذا الطلب مسار موافقة مختلفًا.'),
        };
    }
    return match ($name) {
        'finance.receive' => finReceive($ctx, $data, false),
        'finance.paymentAttempt' => finReceive($ctx, $data, true),
        'finance.expense' => finRequestExpense($ctx, $data),
        'finance.staffBeneficiary'=>finStaffBeneficiaryRequest($ctx,$data),
        'finance.staffAdvance'=>finStaffAdvanceRequest($ctx,$data),
        'finance.staffSettle'=>finStaffSettleRequest($ctx,$ctx->record('financial_operations',$idHex??($data['source_op_id']??'')),$version,$data),
        'finance.manual'=>finManualRequest($ctx,$data),
        'finance.opening'=>finOpeningRequest($ctx,$data),

        'finance.advance' => finRequestAdvance($ctx, $ctx->record('work_orders', $idHex ?: ($data['order_id'] ?? '')), $version, $data),
        'finance.credit' => finRequestCredit($ctx, finInvoice($ctx, $idHex ?: ($data['invoice_id'] ?? '')), $version, $data),
        'finance.reverse' => finRequestReversal($ctx, $ctx->record('financial_operations', $idHex ?: ($data['source_op_id'] ?? '')), $version, $data),
        'finance.transfer' => finRequestTransfer($ctx, $ctx->record('financial_accounts', $idHex ?: ($data['source_account_id'] ?? '')), $version, $data),
        'finance.cashClose' => finRequestCashClose($ctx, $ctx->record('financial_accounts', $idHex ?: ($data['account_id'] ?? '')), $data),
        'finance.account' => finSaveAccount($ctx, $idHex ? $ctx->record('financial_accounts', $idHex) : null, $version, $data),
        'finance.beneficiary' => beneficiaryRequest($ctx, $idHex ?: (string) ($data['supplier_id'] ?? ''), $version, $data),
        default => throw new Fault(404, 'الإجراء المالي غير موجود.'),
    };
}

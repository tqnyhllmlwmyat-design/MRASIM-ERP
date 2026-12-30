<?php
declare(strict_types=1);

/** Neutralize cells before CSV serialization, including hidden leading controls. */
function printCsvCell(mixed $value):string
{
    $text=(string)($value??'');
    return preg_match('/^(?:[\x00-\x1f\x7f]|[\s\x00-\x1f\x7f\x{FEFF}]*[=+@\-])/u',$text)===1?"'".$text:$text;
}

const PRINT_KINDS = [
    'BOOKING_ACK'=>'إشعار حجز','QUOTE'=>'عرض سعر','CONTRACT'=>'عقد حجز','INVOICE'=>'فاتورة خدمات','CREDIT_NOTE'=>'إشعار دائن',
    'PAYMENT_RECEIPT'=>'سند قبض','DEPOSIT_RECEIPT'=>'سند قبض تأمين','REFUND_VOUCHER'=>'سند استرداد','SUPPLIER_VOUCHER'=>'سند صرف مورد',
    'STAFF_ADVANCE_VOUCHER'=>'سند عهدة موظف','STAFF_SETTLEMENT_VOUCHER'=>'سند تسوية عهدة','JOURNAL_VOUCHER'=>'سند قيد محاسبي','EXPENSE_VOUCHER'=>'سند مصروف','CASH_STATEMENT'=>'كشف إقفال صندوق',
];

function displayState(string $state): string
{
    return [
        'DRAFT'=>'مسودة','UNDER_REVIEW'=>'قيد المراجعة','AWAITING_ALTERNATIVE'=>'بانتظار بديل','ON_HOLD'=>'احتفاظ مؤقت',
        'CONFIRMED'=>'مؤكد','IN_PROGRESS'=>'قيد التنفيذ','CLOSED'=>'مقفل','CANCELLED'=>'ملغى','UNAVAILABLE'=>'متعذر',
        'ISSUED'=>'صادر','SUPERSEDED'=>'مستبدل','VOIDED'=>'ملغى','OPEN'=>'مفتوح','APPROVED'=>'معتمد',
        'PENDING'=>'معلق','PARTIAL'=>'جزئي','POSTED'=>'مرحل','RETURNED'=>'معاد','REJECTED'=>'مرفوض',
        'ACCEPTED'=>'مقبول','PART_ACCEPTED'=>'قبول جزئي','DELIVERED'=>'مسلّم','SUBMITTED'=>'مقدّم','DECLINED'=>'معتذر عنه',
        'PENDING_VERIFICATION'=>'قيد المطابقة','REQUIRES_REVIEW'=>'يتطلب مراجعة','AWAITING_APPROVAL'=>'بانتظار الاعتماد',
        'EXECUTION_PENDING'=>'بانتظار التنفيذ','FAILED'=>'متعذر','INVALIDATED'=>'أعيد للتحقق',
    ][$state] ?? $state;
}

function printTime(?string $time,string $tz,bool $hours=true): string
{
    if (empty($time)) return '—';
    return clockAt($time,$tz) ? (new DateTimeImmutable($time,new DateTimeZone('UTC')))
        ->setTimezone(new DateTimeZone($tz))->format($hours?'Y-m-d H:i':'Y-m-d') : '—';
}

function printMoney(mixed $value,?string $currency=null): string
{
    $num=number_format((float)$value, 4,'.',',');
    $num=rtrim(rtrim($num,'0'),'.');
    return $num.($currency?' '.$currency:'');
}

function printDocRecord(Context $ctx,string $id): array
{
    $row=$ctx->record('documents',$id);
    $book=$row['booking_id'] ? $ctx->db->get('bookings',$row['booking_id']) : null;
    if (!visibleDocument($ctx,$row,$book)) throw new Fault(404,'الوثيقة غير متاحة.');
    $tz=$ctx->org['timezone_name'];
    $party=unpackJson($row['party_snapshot']);
    $terms=unpackJson($row['terms_snapshot']);
    $unit=$ctx->db->get('org_units',$row['unit_id']);
    $customer=$party['customer_name'] ?? $party['party_name'] ?? $party['customer'] ?? $party['name'] ?? '';
    if (!is_scalar($customer) || $customer==='') {
        $users=$book && $book['customer_user_id'] ? [$book['customer_user_id']=>$ctx->db->get('users',$book['customer_user_id'])] : [];
        $customer=$book ? bookingParty($ctx,$book,$users)['name'] : ($party['supplier_name'] ?? $party['payer'] ?? '');
    }
    $lines=tenantRows($ctx,'document_lines','AND document_id=? ORDER BY line_no ASC',[bytes($row['id'])]);
    $accepted=$ctx->db->one(
        "SELECT decided_at FROM approvals WHERE org_id=? AND target_document_id=? AND subject_digest=? AND state='APPROVED' AND is_final_step=1 AND decision_kind IN ('QUOTE_ACCEPT','DOCUMENT_APPROVAL') ORDER BY decided_at DESC LIMIT 1",
        [bytes($ctx->org['id']),bytes($row['id']),bytes($row['content_digest'])]
    );
    $summary=[
        'الفرع'=>$party['branch_name'] ?? $unit['display_name'] ?? '—',
        'الحجز'=>$book['booking_ref'] ?? '—', 'الطرف'=>(string)$customer,
        'الإصدار'=>(string)$row['revision_no'], 'تاريخ الإصدار'=>printTime($row['issued_at'],$tz),
    ];
    if (!empty($terms['transaction_date'])) $summary['تاريخ المعاملة']=$terms['transaction_date'];
    if ($row['due_at']) $summary['تاريخ الاستحقاق']=printTime($row['due_at'],$tz,false);
    if ($accepted) $summary['وقت قبول الوثيقة']=printTime($accepted['decided_at'],$tz);
    if ($row['operation_id']) {
        $op=$ctx->db->get('financial_operations',$row['operation_id']);
        if ($op && !empty($op['external_reference'])) $summary['مرجع الحركة']=$op['external_reference'];
        if($op&&array_filter(['finance','approve','pay','audit'],fn($p)=>$ctx->can($p,$op['unit_id']))){
            $receipt=receiptMetadata($op['receipt_metadata']??null);
            foreach(['proof_reference'=>'مرجع الإثبات المدخل','notes'=>'ملاحظات التسجيل','match_note'=>'ملاحظات المطابقة'] as $f=>$label)
                if(!empty($receipt[$f]))$summary[$label]=$receipt[$f];
        }
    }
    $body=[];
    $termText=$terms['terms'] ?? $terms['text'] ?? $terms['conditions'] ?? '';
    if (is_string($termText) && $termText !== '') $body[]=$termText;
    elseif (is_array($termText)) foreach ($termText as $t) if (is_string($t)) $body[]=$t;
    foreach (['statement_note','notes','note','payment_purpose'] as $key) {
        if (is_string($terms[$key] ?? null) && $terms[$key] !== '') $body[]=$terms[$key];
    }
    return [
        'title'=>PRINT_KINDS[$row['doc_kind']] ?? 'وثيقة',
        'ref'=>$row['document_no'] ?: strtoupper(substr($id,0,12)),
        'status'=>displayState($row['state']),
        'brand'=>$party['legal_name'] ?? $party['organization_name'] ?? $ctx->org['legal_name'] ?? $ctx->org['display_name'],
        'draft'=>$row['state']==='DRAFT',
        'summary'=>$summary,
        'columns'=>['رقم','البيان','الكمية','سعر الوحدة','الإجمالي'],
        'rows'=>array_map(fn($line)=>[
            (string)$line['line_no'],$line['description_snapshot'],printMoney($line['quantity']),
            printMoney($line['unit_price']),printMoney($line['net_amount'])
        ],$lines),
        'total'=>$row['total_amount']!==null ? printMoney($row['total_amount'],$row['currency_code']) : '',
        'body'=>$body,'signatures'=>in_array($row['doc_kind'],['CONTRACT','CASH_STATEMENT','SUPPLIER_VOUCHER','EXPENSE_VOUCHER'],true),
    ];
}

function printBookingRecord(Context $ctx,string $id): array
{
    $row=$ctx->record('bookings',$id);
    if (!visibleBooking($ctx,$row) && !$ctx->can('confirm',$row['unit_id'])) throw new Fault(404,'الحجز غير متاح.');
    $tz=$row['display_timezone'];
    $resources=[];
    foreach (tenantRows($ctx,'calendar_blocks','AND booking_id=? ORDER BY use_from ASC',[bytes($row['id'])]) as $block) {
        $item=$ctx->db->get('catalog_items',$block['resource_id']);
        $resources[]=[$item['name'] ?? '—',printTime($block['use_from'],$tz),printTime($block['use_to'],$tz),displayState($block['state'])];
    }
    $users=$row['customer_user_id'] ? [$row['customer_user_id']=>$ctx->db->get('users',$row['customer_user_id'])] : [];
    $party=bookingParty($ctx,$row,$users);
    return ['title'=>'ملخص حجز','ref'=>$row['booking_ref'],'status'=>displayState($row['state']),
        'summary'=>['الفرع'=>$ctx->db->get('org_units',$row['unit_id'])['display_name'] ?? '—','العميل'=>$party['name'],
            'نوع المناسبة'=>$row['event_type'],'عدد الضيوف'=>$row['expected_guests'],'الموعد'=>printTime($row['event_start_at'],$tz)],
        'columns'=>['القاعة أو المورد','من','إلى','حالة التخصيص'],'rows'=>$resources,
        'body'=>[$row['note'] ?? ''],'signatures'=>false,'draft'=>$row['state']==='DRAFT'];
}

function printWorkRecord(Context $ctx,string $id): array
{
    $row=$ctx->record('work_orders',$id);
    $booking=$ctx->db->get('bookings',$row['booking_id']);
    if (!visibleWork($ctx,$row,$booking)) throw new Fault(404,'أمر العمل غير متاح.');
    $supplier=$row['supplier_id'] ? $ctx->db->get('suppliers',$row['supplier_id']) : null;
    $lines=tenantRows($ctx,'work_order_lines','AND work_order_id=? ORDER BY line_no',[bytes($row['id'])]);
    return ['title'=>$row['work_kind']==='SUPPLIER_ORDER'?'أمر توريد':'محضر عمل','ref'=>$row['order_no'],'status'=>displayState($row['state']),
        'summary'=>['الموضوع'=>$row['title'],'الحجز'=>$booking['booking_ref'] ?? '—','المورد'=>$supplier['supplier_name'] ?? 'عمل داخلي',
            'التسليم'=>printTime($row['due_at'],$ctx->org['timezone_name'])],
        'columns'=>['الرقم','بند التنفيذ','الكمية المطلوبة','الحالة'],
        'rows'=>array_map(fn($r)=>[$r['line_no'],$r['description'],printMoney($r['quantity_ordered']),displayState($r['state'])],$lines),
        'body'=>[$row['specification']],'signatures'=>true];
}

function printApprovalRecord(Context $ctx,string $id): array
{
    $row=$ctx->record('approvals',$id);
    if (!array_filter(MRASIM_APPROVAL_READ,fn($perm)=>$ctx->can($perm,$row['unit_id']))) {
        throw new Fault(404,'قرار الاعتماد غير متاح.');
    }
    $reviewer=$row['decided_by_user_id'] ? $ctx->db->get('users',$row['decided_by_user_id']) : null;
    return ['title'=>'محضر قرار اعتماد','ref'=>strtoupper(substr($id,0,12)), 'status'=>displayState($row['state']),
        'summary'=>['النوع'=>$row['decision_kind'],'المراجع'=>$reviewer['display_name'] ?? '—',
            'القرار'=>printTime($row['decided_at'],$ctx->org['timezone_name']),
            'الكمية المقبولة'=>$row['accepted_quantity']===null?'—':printMoney($row['accepted_quantity']),
            'المبلغ المخوّل'=>$row['authorized_amount']===null?'—':printMoney($row['authorized_amount'],$row['currency_code'])],
        'columns'=>[],'rows'=>[],'body'=>[$row['reason'] ?? ''],'signatures'=>false];
}

function reportWindow(Context $ctx,array $params): array
{
    $zone=new DateTimeZone($ctx->org['timezone_name']);
    $today=new DateTimeImmutable('today',$zone);
    $from=$params['from'] ?? $today->modify('-29 days')->format('Y-m-d');
    $to=$params['to'] ?? $today->format('Y-m-d');
    foreach ([$from,$to] as $value) {
        if (!is_string($value) || !preg_match('/^(\d{4})-(\d\d)-(\d\d)$/D',$value,$m) || !checkdate((int)$m[2],(int)$m[3],(int)$m[1])) {
            throw new Fault(422,'نطاق التاريخ غير صالح.');
        }
    }
    $start=new DateTimeImmutable($from.' 00:00:00',$zone);
    $end=(new DateTimeImmutable($to.' 00:00:00',$zone))->modify('+1 day');
    if ($end<=$start || $start->diff($end)->days>366) throw new Fault(422,'اختر فترة تقرير تصل إلى سنة.');
    return [$from,$to,utc($start->getTimestamp()),utc($end->getTimestamp())];
}

function mergedDuration(array $windows): int
{
    if (!$windows) return 0;
    usort($windows,fn($a,$b)=>$a[0]<=>$b[0]);
    [$start,$end]=array_shift($windows);
    $hours=0;
    foreach ($windows as [$s,$e]) {
        if ($s<=$end) $end=max($end,$e);
        else { $hours+=$end-$start; $start=$s; $end=$e; }
    }
    return $hours+$end-$start;
}

function printReport(Context $ctx, array $params): array
{
    $ctx->signedIn();
    $unit=empty($params['unit'])?null:requireId($params['unit']);
    if ($unit) $ctx->unit($unit);
    if (!$ctx->can('reports',$unit) && !$ctx->can('audit',$unit)) throw new Fault(403,'تحتاج صلاحية عرض التقارير.');
    $type=choiceValue($params['report'] ?? 'bookings',['occupancy','bookings','financial','suppliers','operations','cash','audit']);
    [$from,$to,$floor,$ceil]=reportWindow($ctx,$params);
    $tz=$ctx->org['timezone_name'];
    $currency=(string)($params['currency'] ?? $ctx->org['default_currency']);
    if (!preg_match('/^[A-Z][A-Z0-9-]{2,11}$/D',$currency)) throw new Fault(422,'رمز العملة غير صالح.');
    $scope=static function (array $row) use ($ctx,$unit,$type): bool {
        $rowUnit=refId($row['unit_id'] ?? '') ?? $ctx->org['id'];
        if ($unit!==null && $rowUnit!==$unit) return false;
        if ($type==='audit') return $ctx->can('audit',$rowUnit);
        if (!$ctx->can('reports',$rowUnit) && !$ctx->can('audit',$rowUnit)) return false;
        return !in_array($type,['financial','cash'],true) || (bool) array_filter(
            ['finance','approve','pay','audit'],fn($perm)=>$ctx->can($perm,$rowUnit)
        );
    };
    $window=fn($value)=>!empty($value) && $value>=$floor && $value<$ceil;
    $data=stateFor($ctx);
    $rows=[];
    $head=''; $columns=[]; $body=[];
    if ($type==='bookings') {
        $head='تقرير الحجوزات';
        $columns=['المرجع','الفرع','القاعة','المناسبة','وقت المناسبة','الضيوف','الحالة'];
        foreach (array_filter($data['bookings'],$scope) as $r) {
            if ($window($r['event_start_at'])) $rows[]=[$r['booking_ref'],$r['branch_name'],$r['hall_name'],$r['event_type'],
                printTime($r['event_start_at'],$tz),$r['expected_guests'],displayState($r['state'])];
        }
    } elseif ($type==='occupancy') {
        $head='إشغال القاعات';
        $columns=['القاعة','ساعات الحجز','ساعات الحظر','نسبة الإشغال من الساعات المتاحة'];
        $ranges=[];
        $items=rowIndex($data['items']);
        $start=strtotime($floor); $end=strtotime($ceil);
        foreach (array_filter($data['blocks'],$scope) as $r) {
            if (!in_array($r['block_kind'],['CONFIRMED','BLACKOUT'],true) || $r['state']!=='ACTIVE') continue;
            $item=$items[$r['resource_id']] ?? null;
            $hall=$item && $item['item_kind']==='HALL_SECTION' ? ($items[$item['parent_id']] ?? $item) : $item;
            if (!$hall || $hall['item_kind']!=='HALL') continue;
            $a=max($start,strtotime($r['busy_from'])); $b=min($end,strtotime($r['busy_to']));
            if ($b>$a) $ranges[$hall['id']][$r['block_kind']][]=[$a,$b];
        }
        foreach (array_filter($data['items'],$scope) as $hall) {
            if ($hall['item_kind']!=='HALL' || ($hall['state']??'')!=='ACTIVE') continue;
            $slot=$ranges[$hall['id']] ?? [];
            $occupied=mergedDuration($slot['CONFIRMED'] ?? []);
            $blocked=mergedDuration($slot['BLACKOUT'] ?? []);
            $open=max(0,$end-$start-$blocked);
            $rows[]=[$hall['name'],number_format($occupied/3600,1),number_format($blocked/3600,1),$open>0?number_format(100*$occupied/$open,1).'%':'—'];
        }
        $body[]='احتُسبت الفترات المخصّصة داخل نطاق التقرير بعد دمج الفترات المتداخلة لأجنحة القاعة وطرح أوقات الحظر.';
    } elseif ($type==='financial' || $type==='cash') {
        $head=$type==='cash'?'حركات الصناديق':'تقرير الحركات المالية';
        $columns=['مرجع الحجز','نوع الحركة','القناة','المبلغ','الحالة','التاريخ'];
        $sum=[];
        foreach (array_filter($data['operations'],$scope) as $r) {
            if (!$window($r['posted_at'] ?? $r['created_at']) || $r['settlement_currency']!==$currency || $type==='cash' && $r['channel']!=='CASH') continue;
            $rows[]=[$r['booking_ref'] ?: '—',$r['op_kind'],$r['channel'],printMoney($r['settlement_amount'],$currency),displayState($r['state']),
                printTime($r['posted_at'] ?? $r['created_at'],$tz)];
            if ($r['state']==='POSTED') $sum[$r['op_kind']]=($sum[$r['op_kind']] ?? 0)+(float)$r['settlement_amount'];
        }
        if (!$ctx->can('finance',$unit) && !$ctx->can('approve',$unit) && !$ctx->can('pay',$unit) && !$ctx->can('audit',$unit)) throw new Fault(403,'تحتاج صلاحية قراءة الحركات المالية.');
        foreach (['CUSTOMER_PAY'=>'المقبوض','DEPOSIT_IN'=>'التأمينات','CUSTOMER_REFUND'=>'المسترد','SUPPLIER_PAYOUT'=>'صرف الموردين'] as $kind=>$text) {
            $body[]=$text.' · '.printMoney($sum[$kind]??0,$currency);
        }
    } elseif ($type==='audit') {
        if (!$ctx->can('audit',$unit)) throw new Fault(403,'تحتاج صلاحية سجل التدقيق.');
        $head='سجل التدقيق';
        $columns=['التاريخ','نوع الحدث','المعاملة','نتيجة الحدث'];
        foreach (array_filter($data['audit'],$scope) as $r) if ($window($r['occurred_at'])) {
            $rows[]=[printTime($r['occurred_at'],$tz),$r['event_kind'],$r['event_details']['action'] ?? $r['entity_code'] ?? '',$r['result_code'] ?? ''];
        }
    } else {
        $head=$type==='operations'?'تقرير التجهيز والتشغيل':'تقرير أداء الموردين';
        $columns=['التكليف','المناسبة','المورد','العمل','التسليم','حالة التنفيذ'];
        foreach (array_filter($data['workOrders'],$scope) as $r) if ($window($r['due_at']) && ($type==='operations' || $r['supplier_id'])) {
            $rows[]=[$r['order_no'],$r['booking_ref'],$r['supplier_name'],$r['title'],printTime($r['due_at'],$tz),displayState($r['state'])];
        }
    }
    return ['title'=>$head,'ref'=>$from.' – '.$to,'status'=>'','summary'=>[
        'الفترة'=>$from.' — '.$to,'النطاق'=>$unit ? $ctx->unit($unit)['display_name'] : 'الفروع المخوّل عرضها','عدد السجلات'=>(string)count($rows),
        'العملة'=>$currency], 'columns'=>$columns,'rows'=>$rows,'body'=>$body,'signatures'=>false];
}

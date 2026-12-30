<?php
declare(strict_types=1);

function expectVersion(array $row, ?int $version): void
{
    if ($version === null || (int) $row['row_version'] !== $version) throw new Fault(409, 'تغيّرت نسخة السجل. حدّث الصفحة ثم أعد المحاولة.');
}

function boundedInt(mixed $value, int $min, int $max): int
{
    $value = filter_var($value, FILTER_VALIDATE_INT);
    if ($value === false || $value < $min || $value > $max) throw new Fault(422, 'القيمة العددية خارج النطاق المسموح.');
    return $value;
}

function decimalValue(mixed $value, int $max = 1000000000): string
{
    if (!is_scalar($value) || !preg_match('/^\d{1,12}(?:\.\d{1,4})?$/D', (string) $value) || (float) $value > $max) {
        throw new Fault(422, 'أدخل مبلغًا صحيحًا بالدقة المسموح بها.');
    }
    return number_format((float) $value, 4, '.', '');
}

function choiceValue(mixed $value, array $values): string
{
    if (!is_string($value) || !in_array($value, $values, true)) throw new Fault(422, 'الخيار المحدد غير صالح.');
    return $value;
}

function resourceCode(mixed $value, string $prefix): string
{
    $code = strtoupper(trim((string) $value));
    if ($code === '') $code = $prefix.'-'.strtoupper(bin2hex(random_bytes(4)));
    if (!preg_match('/^[A-Z0-9]{1,12}[A-Z0-9_-]{0,19}$/D', $code)) throw new Fault(422, 'الرمز يتطلب أحرفًا لاتينية أو أرقامًا.');
    return $code;
}

function orgSave(Context $ctx, array $data, ?int $version=null): array
{
    $ctx->must('org', $ctx->org['id']);
    $org = $ctx->org;
    if($version!==null) expectVersion($org,$version);
    $policy = unpackJson($org['booking_policy']);
    $approval=unpackJson($org['approval_policy']);
    if(array_key_exists('finance_closed_through',$data)){
        require_once __DIR__.'/Finance.php';
        $ctx->must('finance',$org['id']);
        if($version===null)throw new Fault(409,'حدّث إعدادات المنشأة قبل إقفال فترة مالية.');
        $date=finTransactionDate($data['finance_closed_through']);
        $old=finTransactionDate($approval['finance_closed_through']??null);
        $today=(new DateTimeImmutable('now',new DateTimeZone($org['timezone_name'])))->format('Y-m-d');
        if($date===null||$date>=$today||($old!==null&&$date<$old))
            throw new Fault(422,'الإقفال يشمل الأيام المنتهية فقط ولا يمكن إرجاع حد فترة مقفلة.');
        $approval['finance_closed_through']=$date;
    }

    if (array_key_exists('deposit_mode', $data)) {
        $mode=choiceValue($data['deposit_mode'],['NONE','PERCENT','FIXED']);
        unset($policy['deposit_percent']);
        $policy['deposit_mode']=$mode;
        $policy['deposit_value']=$mode==='NONE'?0:decimalValue($data['deposit_value']??0,$mode==='PERCENT'?100:1000000000);
        if($mode==='FIXED')$policy['deposit_currency']=choiceValue($data['deposit_currency']??$org['default_currency'],['YER-OLD','YER-NEW','SAR','USD']);
        else unset($policy['deposit_currency']);
    } elseif (array_key_exists('deposit_percent', $data)) {
        $percent=boundedInt($data['deposit_percent'],0,100);
        // Legacy clients receive a matching compatibility alias; canonical writes remove it.
        $policy['deposit_percent']=$percent;
        $policy['deposit_mode']='PERCENT'; $policy['deposit_value']=$percent;
    }
    if (array_key_exists('contract_required', $data)) $policy['confirm_with_contract']=$policy['contract_required']=(bool)$data['contract_required'];
    if (!empty($data['max_days'])) $policy['max_future_days']=$policy['max_days']=boundedInt($data['max_days'],1,1800);
    $flags=moduleFlags($org);
    $next=moduleChoices($data,$flags);
    if ($flags['suppliers'] && !$next['suppliers'] && $ctx->db->one("SELECT id FROM work_orders WHERE org_id=? AND work_kind='SUPPLIER_ORDER' AND state NOT IN ('CLOSED','CANCELLED') LIMIT 1",[bytes($org['id'])])) {
        throw new Fault(409,'أغلق أو ألغِ تكليفات الموردين القائمة قبل تعطيل الوحدة؛ لن تُحذف الالتزامات السابقة.');
    }
    $policy['modules']=$next;
    if(isset($data['default_currency'])&&($policy['deposit_currency']??$org['default_currency'])===$org['default_currency']&&($policy['deposit_mode']??'NONE')!=='FIXED')$policy['deposit_currency']=choiceValue($data['default_currency'],['YER-OLD','YER-NEW','SAR','USD']);
    $contact = unpackJson($org['public_contact']);
    foreach (['address'=>250,'phone'=>40,'email'=>254,'map_url'=>250] as $field=>$length) {
        if (!array_key_exists($field, $data)) continue;
        $contact[$field] = label($data[$field], $length, false);
        $alias=['phone'=>'display_phone','email'=>'display_email','address'=>'address_text'][$field]??null;
        if($alias!==null)$contact[$alias]=$contact[$field];
        if ($field === 'email' && $contact[$field] !== '' && !filter_var($contact[$field], FILTER_VALIDATE_EMAIL)) throw new Fault(422, 'البريد العام غير صالح.');
        if ($field === 'map_url' && $contact[$field] !== '' && !str_starts_with($contact[$field], 'https://')) throw new Fault(422, 'أدخل رابط موقع يبدأ بـ HTTPS.');
    }
    $updated = $ctx->db->update('org_units', $org, [
        'display_name'=>label($data['display_name'] ?? $org['display_name']),
        'legal_name'=>label($data['legal_name'] ?? $org['legal_name'] ?? $org['display_name']),
        'public_contact'=>$contact, 'booking_policy'=>$policy,
        ...(array_key_exists('finance_closed_through',$data)?['approval_policy'=>$approval]:[]),
        'public_listing'=>(int)($next['customers'] && (array_key_exists('public_listing',$data)?(bool)$data['public_listing']:(array_key_exists('customers',$data)?$next['customers']:(bool)$org['public_listing']))),
        'timezone_name'=>isset($data['timezone_name'])?choiceValue($data['timezone_name'],DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC)):$org['timezone_name'],
        'default_currency'=>isset($data['default_currency'])?choiceValue($data['default_currency'],['YER-OLD','YER-NEW','SAR','USD']):$org['default_currency'],
        'hold_minutes'=>boundedInt($data['hold_minutes'] ?? $org['hold_minutes'], 5, 2880),
    ], $ctx->actor);
    authRevokeDisabledPortalSessions($ctx,$flags,$next);
    return ['id'=>hex($updated['id']), 'row_version'=>(int)$updated['row_version'],
        'organization'=>safeRow('org_units',$updated), 'message'=>'تم حفظ إعدادات المنشأة.'];
}

function saveBranch(Context $ctx, ?string $id, ?int $version, array $data, bool $move): array
{
    $row = $id ? $ctx->record('org_units', $id) : null;
    if ($row && $row['unit_kind'] !== 'BRANCH') throw new Fault(422, 'يُعدّل السجل الأساسي من إعدادات المنشأة.');
    if ($row) {
        $ctx->must('org', $row['id']);
        expectVersion($row, $version);
    }
    $parent = !empty($data['parent_id']) ? $ctx->unit(requireId($data['parent_id'])) : $ctx->unit($row['parent_id'] ?? $ctx->org['id']);
    if (!$row || $parent['id'] !== $row['parent_id']) $ctx->must('org', $parent['id']);
    if ($row && $parent['id'] !== $row['parent_id']) {
        for ($cursor = $parent; $cursor; $cursor = $cursor['parent_id'] ? $ctx->unit($cursor['parent_id']) : null) {
            if ($cursor['id'] === $row['id']) throw new Fault(422, 'نقل الفرع إلى أحد فروعه ينشئ حلقة في الهيكل.');
        }
        if (!$move) throw new Fault(422, 'استخدم إجراء نقل الفرع لتغيير وحدته الأم.');
    }
    $contact = unpackJson($row['public_contact'] ?? null);
    foreach (['address'=>250,'phone'=>40,'email'=>254] as $key=>$max) if (isset($data[$key])) $contact[$key] = label($data[$key], $max, false);
    $fields = [
        'display_name'=>label($data['display_name'] ?? $row['display_name'] ?? ''),
        'parent_id'=>$parent['id'], 'public_contact'=>$contact,
        'public_listing'=>array_key_exists('public_listing', $data) ? (int) (bool) $data['public_listing'] : (int) ($row['public_listing'] ?? 0),
        'state'=>choiceValue($data['state'] ?? $row['state'] ?? 'ACTIVE', ['ACTIVE','RESTRICTED','ARCHIVED']),
    ];
    if ($fields['state'] === 'ARCHIVED' && $row) {
        if ($ctx->db->one("SELECT id FROM bookings WHERE org_id=? AND unit_id=? AND state IN ('ON_HOLD','CONFIRMED','IN_PROGRESS') LIMIT 1", [bytes($row['org_id']),bytes($row['id'])])) {
            throw new Fault(409, 'يوجد حجز نشط في الفرع.');
        }
        if ($ctx->db->one("SELECT id FROM org_units WHERE parent_id=? AND state<>'ARCHIVED' LIMIT 1", [bytes($row['id'])])) throw new Fault(409, 'حدّد مصير الفروع التابعة أولًا.');
        $fields['public_listing'] = 0;
    }
    $saved = $row ? $ctx->db->update('org_units', $row, $fields, $ctx->actor) : $ctx->db->insert('org_units', [
        'org_id'=>$ctx->org['id'], 'unit_kind'=>'BRANCH', 'unit_code'=>resourceCode($data['unit_code'] ?? '', 'BR'),
    ] + $fields, $ctx->actor);
    return ['id'=>hex($saved['id']), 'message'=>'تم حفظ الفرع.'];
}

function saveCatalog(Context $ctx, ?string $id, ?int $version, array $data): array
{
    $old = $id ? $ctx->record('catalog_items', $id) : null;
    if ($old) {
        $ctx->must('catalog', $old['unit_id']);
        expectVersion($old, $version);
    }
    $unit = $ctx->unit(!empty($data['unit_id']) ? requireId($data['unit_id']) : ($old['unit_id'] ?? $ctx->org['id']));
    $ctx->must('catalog', $unit['id']);
    if ($old && $old['unit_id'] !== $unit['id']) throw new Fault(422, 'أنشئ موردًا مستقلًا عند الانتقال إلى فرع مختلف.');
    $kind = choiceValue($data['item_kind'] ?? $old['item_kind'] ?? 'HALL', ['HALL','HALL_SECTION','EXCLUSIVE_ASSET','SERVICE','AMENITY']);
    $parent = array_key_exists('parent_id', $data) ? (!empty($data['parent_id']) ? requireId($data['parent_id']) : null) : ($old['parent_id'] ?? null);
    if ($kind === 'HALL_SECTION' && !$parent) throw new Fault(422, 'اختر القاعة الأم لهذا الجناح.');
    if ($parent) {
        $parentRow = $ctx->record('catalog_items', hex($parent));
        if ($parentRow['unit_id'] !== $unit['id']) throw new Fault(422, 'يجب أن تكون القاعة والجناح في الفرع نفسه.');
        if ($kind !== 'HALL_SECTION' || $parentRow['item_kind'] !== 'HALL' || ($data['state']??$old['state']??'ACTIVE')==='ACTIVE' && $parentRow['state']!=='ACTIVE') throw new Fault(422, 'اختر قاعة أم لجناح فقط.');
    }
    $fallbackCurrency = $unit['default_currency'] ?? $ctx->org['default_currency'];
    $oldPrices = unpackJson($old['price_rules'] ?? null);
    $options = is_array($data['price_rules'] ?? null) ? $data['price_rules'] : [];
    $options = array_intersect_key($options, array_fill_keys(['seasonal','included','availability','rules'], true));
    $prices = array_replace($oldPrices, $options);
    if (isset($data['photo'])) $prices['photo'] = choiceValue(basename((string) $data['photo'], '.webp'), ['hall','banquet','royal','romance','reception','garden','ceremony','table']);
    if (isset($data['category'])) $prices['category'] = label($data['category'], 100, false);
    if (isset($data['offering'])) {
        $offering = choiceValue($data['offering'], ['','PACKAGE','OFFER','SERVICE','ADDON']);
        if (in_array($offering, ['PACKAGE','OFFER'], true) && $kind !== 'SERVICE') throw new Fault(422, 'العروض والباقات من نوع خدمة فقط.');
        $prices['offering'] = $offering;
    }
    if (isset($data['attributes'])) {
        if (!is_array($data['attributes'])) throw new Fault(422,'خصائص المورد غير صالحة.');
        $a=$data['attributes'];
        $prices['attributes']=modularCatalogAttributes($ctx,$unit,$kind,$offering??($prices['offering']??''),$a,$old,$data);

    }
    $price = $data['base_price'] ?? $old['base_price'] ?? 0;
    $currency = $data['currency_code'] ?? $old['currency_code'] ?? $fallbackCurrency;
    if (!is_string($currency) || !in_array($currency,MRASIM_CURRENCIES,true)) throw new Fault(422, 'رمز العملة غير صالح.');
    if (array_key_exists('rules', $options) && $options['rules'] !== ($oldPrices['rules'] ?? null)) {
        if (!is_array($options['rules']) || !array_is_list($options['rules']) || count($options['rules']) > 60) {
            throw new Fault(422, 'قائمة الأسعار الموسمية غير صالحة.');
        }
        $validateBoundary = static function (mixed $value): string {
            if (!is_string($value) || !preg_match('/^(\d{4})-(\d\d)-(\d\d)(?:T([01]\d|2[0-3]):([0-5]\d))?$/D', $value, $parts)
                || !checkdate((int)$parts[2], (int)$parts[3], (int)$parts[1])) {
                throw new Fault(422, 'أدخل تاريخًا صحيحًا في قواعد التسعير.');
            }
            return strlen($value) === 10 ? $value.'T00:00' : $value;
        };
        $rules = [];
        foreach ($options['rules'] as $rule) {
            if (!is_array($rule) || !is_array($rule['effective_window'] ?? null)) throw new Fault(422, 'حدد بداية ونهاية كل قاعدة.');
            $from = $validateBoundary($rule['effective_window']['from'] ?? null);
            $to = $validateBoundary($rule['effective_window']['to'] ?? null);
            if ($from >= $to) throw new Fault(422, 'نهاية قاعدة التسعير يجب أن تكون بعد بدايتها.');
            $rules[] = [
                'effective_window'=>['from'=>$from,'to'=>$to],
                'unit_price'=>decimalValue($rule['unit_price'] ?? null),
                'priority'=>boundedInt($rule['priority'] ?? 0,0,10000),
                'currency'=>$currency,
                'name'=>label($rule['name']??$rule['label']??'',100,false),
            ];
        }
        $prices['rules'] = $rules;
    }
    $state = choiceValue($data['state'] ?? $old['state'] ?? 'ACTIVE', ['DRAFT','ACTIVE','INACTIVE','ARCHIVED']);
    if ($old && $state !== 'ACTIVE' && $ctx->db->one("SELECT id FROM calendar_blocks WHERE resource_id=? AND state='ACTIVE' AND block_kind IN ('CONFIRMED','HOLD') AND busy_to>? LIMIT 1", [bytes($old['id']), utc()])) {
        throw new Fault(409, 'للمورد تخصيص نشط. راجع التقويم قبل إيقافه.');
    }
    if ($old && $state!=='ACTIVE' && $old['item_kind']==='HALL' && $ctx->db->one("SELECT id FROM catalog_items WHERE parent_id=? AND state='ACTIVE' LIMIT 1",[bytes($old['id'])])) throw new Fault(409,'توجد أجنحة نشطة تابعة لهذه القاعة.');
    $fields = [
        'item_kind'=>$kind, 'parent_id'=>$parent, 'name'=>label($data['name'] ?? $old['name'] ?? ''),
        'description'=>label($data['description'] ?? $old['description'] ?? '', 3000, false),
        'location_label'=>label($data['location_label'] ?? $old['location_label'] ?? '', 255, false),
        'state'=>$state,
        'is_public'=>$state === 'ACTIVE' ? (int) (bool) ($data['is_public'] ?? $old['is_public'] ?? false) : 0,
        'published_at'=>$state === 'ACTIVE' && !empty($data['is_public']) ? ($old['published_at'] ?? utc()) : ($old['published_at'] ?? null),
        'capacity'=>in_array($kind, ['HALL','HALL_SECTION'], true) ? boundedInt($data['capacity'] ?? $old['capacity'] ?? 100, 1, 50000) : null,
        'setup_minutes'=>boundedInt($data['setup_minutes'] ?? $old['setup_minutes'] ?? 0, 0, 1440),
        'cleanup_minutes'=>boundedInt($data['cleanup_minutes'] ?? $old['cleanup_minutes'] ?? 0, 0, 1440),
        'base_price'=>decimalValue($price ?: 0), 'currency_code'=>$currency, 'price_unit'=>choiceValue($data['price_unit'] ?? $old['price_unit'] ?? 'FIXED', ['FIXED','HOUR','ITEM']),
        'price_rules'=>$prices,
    ];
    $record = $old ? $ctx->db->update('catalog_items', $old, $fields, $ctx->actor) : $ctx->db->insert('catalog_items', [
        'org_id'=>$ctx->org['id'], 'unit_id'=>$unit['id'], 'item_code'=>resourceCode($data['item_code'] ?? '', 'IT'),
    ] + $fields, $ctx->actor);
    return ['id'=>hex($record['id']), 'message'=>'تم حفظ عنصر الكتالوج.'];
}

function saveSupplier(Context $ctx, ?string $id, ?int $version, array $data): array
{
    requireModule($ctx,'suppliers');
    $old = $id ? $ctx->record('suppliers', $id) : null;
    if ($old) {
        $ctx->must('suppliers', $old['managing_unit_id']);
        expectVersion($old, $version);
    }
    $unit = $ctx->unit(!empty($data['managing_unit_id']) ? requireId($data['managing_unit_id']) : ($old['managing_unit_id'] ?? $ctx->org['id']));
    $ctx->must('suppliers', $unit['id']);
    $tags = $data['service_tags'] ?? unpackJson($old['service_tags'] ?? null);
    if (is_string($tags)) $tags = preg_split('/[,،]+/u', $tags);
    if (!is_array($tags) || count($tags) > 30) throw new Fault(422, 'قائمة الخدمات غير صالحة.');
    $contact = unpackJson($old['business_contact'] ?? null);
    foreach (['phone'=>40,'email'=>254,'city'=>120,'contact_person'=>160,'category_id'=>80] as $k=>$n) if (isset($data[$k])) $contact[$k] = label($data[$k], $n, false);
    if(isset($data['currency_code']))$contact['currency_code']=choiceValue($data['currency_code'],['YER-OLD','YER-NEW','SAR','USD']);
    if(isset($data['payment_terms_days']))$contact['payment_terms_days']=boundedInt($data['payment_terms_days'],0,365);
    if($old && $unit['id']!==$old['managing_unit_id'] && $ctx->db->one('SELECT id FROM work_orders WHERE org_id=? AND supplier_id=? LIMIT 1',[bytes($ctx->org['id']),bytes($old['id'])]))
        throw new Fault(409,'لا يمكن نقل مورد له أوامر عمل مرتبطة.');
    $fields = ['supplier_name'=>label($data['supplier_name'] ?? $old['supplier_name'] ?? ''),
        'managing_unit_id'=>$unit['id'], 'service_tags'=>array_values(array_filter(array_map(fn ($tag)=>label($tag,70,false),$tags))),
        'business_contact'=>$contact, 'terms_summary'=>label($data['terms_summary'] ?? $old['terms_summary'] ?? '',1000,false),
        'state'=>choiceValue($data['state'] ?? $old['state'] ?? 'ACTIVE', ['DRAFT','ACTIVE','SUSPENDED','ARCHIVED']),
    ];
    $record = $old ? $ctx->db->update('suppliers',$old,$fields,$ctx->actor) : $ctx->db->insert(
        'suppliers',['org_id'=>$ctx->org['id'],'supplier_code'=>resourceCode($data['supplier_code'] ?? '', 'SP')]+$fields,$ctx->actor
    );
    return ['id'=>hex($record['id']), 'message'=>'تم حفظ ملف المورد.'];
}

function beneficiaryRequest(Context $ctx, string $id, ?int $version, array $data): array
{
    $record = $ctx->record('suppliers', $id);
    $ctx->must('suppliers', $record['managing_unit_id']);
    expectVersion($record, $version);
    $mask = label($data['beneficiary_mask'] ?? '',80);
    $reference = label($data['beneficiary_ref'] ?? '',120);
    $body = ['beneficiary_mask'=>$mask,'beneficiary_reference_ciphertext'=>base64_encode(encryptLocal($ctx->db->config, $reference))];
    $decision = $ctx->db->insert('approvals', [
        'org_id'=>$record['org_id'],'unit_id'=>$record['managing_unit_id'],'target_supplier_id'=>$record['id'],
        'decision_kind'=>'BENEFICIARY_CHANGE','chain_id'=>newId(),'step_no'=>1,'attempt_no'=>1,'is_final_step'=>1,
        'target_version'=>$record['row_version'],'subject_digest'=>hash('sha256',packJson($body),true),'policy_snapshot'=>['independent'=>true],
        'request_summary'=>$body,'requested_by_user_id'=>$ctx->signedIn()['id'],'state'=>'PENDING'
    ],$ctx->actor);
    return ['id'=>hex($decision['id']), 'message'=>'أُرسل طلب تعديل المستفيد إلى معتمد آخر.'];
}

function beneficiaryDecision(Context $ctx, array $row, ?int $version, array $data): array
{
    $ctx->must('approve', $row['unit_id']);
    expectVersion($row, $version);
    $reviewer = $ctx->signedIn()['id'];
    if ($row['requested_by_user_id'] === $reviewer) throw new Fault(403, 'يتطلب تغيير المستفيد موافقة مستخدم آخر.');
    if ($row['state'] !== 'PENDING') throw new Fault(409, 'هذا القرار حُسم سابقًا.');
    $approve = in_array(strtoupper((string)($data['decision'] ?? $data['state'] ?? '')), ['APPROVE','APPROVED','ACCEPT'],true);
    if ($row['target_grant_id'] !== null) {
        $body=unpackJson($row['request_summary']);
        if(($body['purpose']??null)!=='STAFF_BENEFICIARY')throw new Fault(422,'طلب مستفيد غير معروف.');
        if(hex($reviewer)===($body['staff_user_id']??null))throw new Fault(403,'لا يعتمد المستفيد حسابه بنفسه.');
        if($approve){
            $grant=finStaffGrant($ctx,$row['unit_id'],$body['staff_user_id']);
            if($grant['id']!==$row['target_grant_id']||(int)$grant['row_version']!==(int)$row['target_version']||!hash_equals($row['subject_digest'],finStaffBeneficiaryDigest($body)))throw new Fault(409,'تغيرت بيانات طلب المستفيد.');
        }
        $next=$approve?'APPROVED':'REJECTED';
        $ctx->db->update('approvals',$row,['state'=>$next,'decided_by_user_id'=>$reviewer,'decided_at'=>utc(),'reason'=>label($data['reason']??'',700,false)],$ctx->actor);
        return ['id'=>hex($row['id']),'state'=>$next,'message'=>'تم تسجيل قرار المستفيد.'];
    }
    if ($approve) {
        $supplier = $ctx->record('suppliers', hex($row['target_supplier_id']));
        expectVersion($supplier, (int) $row['target_version']);
        $body=unpackJson($row['request_summary']);
        $secret = base64_decode((string)($body['beneficiary_reference_ciphertext'] ?? ''), true);
        if ($secret === false || !hash_equals($row['subject_digest'],hash('sha256',packJson($body),true))) throw new Fault(409, 'تغيرت بيانات طلب المستفيد.');
        $text = decryptLocal($ctx->db->config,$secret);
        $ctx->db->update('suppliers',$supplier,['beneficiary_mask'=>$body['beneficiary_mask'],
            'beneficiary_ref'=>hash('sha256',$text),'beneficiary_version'=>(int)$supplier['beneficiary_version']+1,'beneficiary_verified_at'=>utc()
        ],$ctx->actor);
    }
    $next=$approve?'APPROVED':'REJECTED';
    $ctx->db->update('approvals',$row,['state'=>$next,'decided_by_user_id'=>$reviewer,'decided_at'=>utc(),'reason'=>label($data['reason'] ?? '',700,false)],$ctx->actor);
    return ['id'=>hex($row['id']),'state'=>$next,'message'=>'تم تسجيل القرار.'];
}

function saveRole(Context $ctx, ?string $id, ?int $version, array $data): array
{
    $ctx->must('roles',$ctx->org['id']);
    $old = $id ? $ctx->record('roles',$id) : null;
    if ($old) {
        expectVersion($old,$version);
        if ($old['is_protected']) throw new Fault(403,'دور مالك المنشأة محمي.');
    }
    $requested = $data['permissions'] ?? null;
    if (is_string($requested)) $requested = array_values(array_filter(preg_split('/[\s,]+/', $requested)));
    $codes = ['org','users','roles','catalog','bookings','confirm','documents','operations','inspect','suppliers','finance','approve','pay','reports','audit','settings','portal'];
    if ($requested !== null && (!is_array($requested) || array_diff($requested,$codes))) throw new Fault(422,'الأذونات المحددة غير صالحة.');
    $requested = $requested === null ? null : array_values(array_unique($requested));
    foreach ($requested ?? [] as $p) if ($p !== 'portal') $ctx->must($p,$ctx->org['id']);
    $fields = ['label'=>label($data['label'] ?? $old['label'] ?? '',120),
        'description'=>label($data['description'] ?? $old['description'] ?? '',500,false),
        'scope_allowed'=>choiceValue($data['scope_allowed'] ?? $old['scope_allowed'] ?? 'WITH_SUBTREE',['UNIT_ONLY','WITH_SUBTREE']),
        'unit_kind_allowed'=>choiceValue($data['unit_kind_allowed'] ?? $old['unit_kind_allowed'] ?? 'BOTH',['ORG','BRANCH','BOTH']),
        'seat_limit'=>!empty($data['seat_limit']) ? boundedInt($data['seat_limit'],1,1000) : null,
        'state'=>choiceValue($data['state'] ?? $old['state'] ?? 'ACTIVE',['ACTIVE','DISABLED','ARCHIVED']),
    ];
    if (!$old && ($data['audience']??'STAFF')==='SUPPLIER') requireModule($ctx,'suppliers');
    $role=$old ? $ctx->db->update('roles',$old,$fields,$ctx->actor) : $ctx->db->insert('roles',[
        'org_id'=>$ctx->org['id'],'role_code'=>resourceCode($data['role_code'] ?? '', 'ROLE'),
        'audience'=>choiceValue($data['audience'] ?? 'STAFF',['STAFF','SUPPLIER']),
    ]+$fields,$ctx->actor);
    if ($requested !== null) {
        if ($role['audience'] === 'SUPPLIER' && array_diff($requested,['portal'])) throw new Fault(422,'إذن المورد مقصور على حسابه.');
        $seen = [];
        foreach (tenantRows($ctx,'role_permissions','AND role_id=?',[bytes($role['id'])]) as $r) {
            $p=$r['permission_code'];
            $state=in_array($p,$requested,true)?'ENABLED':'REVOKED';
            if ($state!==$r['state']) $ctx->db->update('role_permissions',$r,['state'=>$state],$ctx->actor);
            $seen[]=$p;
        }
        foreach (array_diff($requested,$seen) as $p) $ctx->db->insert('role_permissions',['org_id'=>$ctx->org['id'],'role_id'=>$role['id'],'permission_code'=>$p,'state'=>'ENABLED'],$ctx->actor);
    }
    return ['id'=>hex($role['id']),'message'=>'تم حفظ الدور.'];
}

function grantSave(Context $ctx, ?string $id, ?int $version, array $data, bool $revoke): array
{
    $old = $id ? $ctx->record('role_grants', $id) : null;
    if ($old) {
        $ctx->must('roles',$old['unit_id']);
        expectVersion($old,$version);
        $oldRole=$ctx->record('roles',hex($old['role_id']));
        if ($oldRole['is_protected']) throw new Fault(403,'إسناد المالك محمي.');
        if ($revoke) {
            $ctx->db->update('role_grants',$old,['state'=>'REVOKED'], $ctx->actor);
            return ['id'=>$id,'message'=>'تم إلغاء الإسناد.'];
        }
    }
    if ($revoke) throw new Fault(422,'اختر إسنادًا.');
    $unit=$ctx->unit(requireId($data['unit_id'] ?? ''));
    $ctx->must('roles',$unit['id']);
    $user=$ctx->db->get('users',requireId($data['user_id'] ?? ''));
    if (!$user || !in_array($user['state'],['ACTIVE','INVITED'],true)) throw new Fault(422,'الحساب غير متاح للإسناد.');
    $role=$ctx->record('roles',$data['role_id'] ?? '');
    if ($role['state']!=='ACTIVE' || $role['is_protected'] || ($role['unit_kind_allowed']!=='BOTH' && $role['unit_kind_allowed']!==$unit['unit_kind'])) {
        throw new Fault(422,'الدور غير متاح لهذه الوحدة.');
    }
    $supplier=null;
    if ($role['audience']==='SUPPLIER') {
        requireModule($ctx,'suppliers');
        $supplier=$ctx->record('suppliers',$data['supplier_id'] ?? '')['id'];
        $ctx->must('suppliers',$unit['id']);
    }
    $mode=choiceValue($data['scope_mode'] ?? 'UNIT',['UNIT','SUBTREE']);
    if ($mode==='SUBTREE' && $role['scope_allowed']!=='WITH_SUBTREE') throw new Fault(422,'الدور يجيز نطاق الوحدة فقط.');
    $permissions=tenantRows($ctx,'role_permissions',"AND role_id=? AND state='ENABLED'",[bytes($role['id'])]);
    foreach ($permissions as $p) {
        if ($p['permission_code']==='portal') continue;
        $ctx->must($p['permission_code'],$unit['id']);
        if ($mode === 'SUBTREE') {
            foreach ($ctx->units as $descendant) {
                $cursor = $descendant;
                while ($cursor && $cursor['id'] !== $unit['id']) $cursor = $cursor['parent_id'] ? ($ctx->units[hex($cursor['parent_id'])] ?? null) : null;
                if ($cursor) $ctx->must($p['permission_code'],$descendant['id']);
            }
        }
    }
    $until = null;
    if (!empty($data['valid_to'])) {
        $text = (string)$data['valid_to'];
        $date = DateTimeImmutable::createFromFormat('!Y-m-d\\TH:i', $text, new DateTimeZone($ctx->org['timezone_name']));
        if (!$date || $date->format('Y-m-d\\TH:i') !== $text) throw new Fault(422,'تاريخ انتهاء الإسناد غير صالح.');
        $until = utc($date->getTimestamp());
    }
    if ($until && $until <= utc()) throw new Fault(422,'انتهاء التفويض يجب أن يكون في المستقبل.');
    $seats = array_values(array_filter(tenantRows($ctx,'role_grants',"AND role_id=? AND unit_id=? AND state='ACTIVE' AND (valid_to>? OR valid_to IS NULL)",[bytes($role['id']),bytes($unit['id']),utc()]),fn ($value) => !$old || $value['id']!==$old['id']));
    foreach ($seats as $active) if ($active['user_id']===$user['id'] && $active['supplier_id']===$supplier) throw new Fault(409,'لدى الحساب إسناد فعال بهذا الدور والنطاق.');
    if ($role['seat_limit'] && count($seats)>=(int)$role['seat_limit']) throw new Fault(409,'تم بلوغ عدد المقاعد المحدد.');
    $seat=null;
    if ($role['seat_limit']) {
        $used=array_map('intval',array_column($seats,'seat_no'));
        for ($seat=1;in_array($seat,$used,true);$seat++) {}
    }
    $fields=['user_id'=>$user['id'],'unit_id'=>$unit['id'],'role_id'=>$role['id'],'audience'=>$role['audience'],'supplier_id'=>$supplier,
        'valid_from'=>utc(),'valid_to'=>$until,'scope_mode'=>$mode,'state'=>'ACTIVE','seat_no'=>$seat,'reason'=>label($data['reason'] ?? '',500,false)];
    $record=$old?$ctx->db->update('role_grants',$old,$fields,$ctx->actor):$ctx->db->insert('role_grants',['org_id'=>$ctx->org['id']]+$fields,$ctx->actor);
    return ['id'=>hex($record['id']),'message'=>'تم حفظ الإسناد.'];
}

function userStatus(Context $ctx, string $id, ?int $version,array $data): array
{
    $target=$ctx->db->get('users',requireId($id)) ?? throw new Fault(404,'الحساب غير متاح.');
    expectVersion($target,$version);
    if ($target['id']===$ctx->signedIn()['id']) throw new Fault(422,'راجع حالة حسابك من إعدادات الحساب.');
    $grants=$ctx->db->all("SELECT g.*,r.is_protected FROM role_grants g JOIN roles r ON r.id=g.role_id WHERE g.user_id=? AND g.state='ACTIVE'",[bytes($target['id'])]);
    if (!$grants) throw new Fault(403,'لا يمكن تعديل الحالة العامة لحساب خارج فريق المنشأة.');
    foreach ($grants as $grant) {
        if ($grant['org_id']!==$ctx->org['id'] || $grant['is_protected']) throw new Fault(403,'الحساب يمتلك إسنادًا إداريًا محميًا أو خارجيًا.');
        $ctx->must('users',$grant['unit_id']);
    }
    $state=choiceValue($data['state'] ?? '', ['ACTIVE','SUSPENDED','ARCHIVED']);
    $ctx->db->update('users',$target,['state'=>$state,'auth_epoch'=>(int)$target['auth_epoch']+1],$ctx->actor);
    return ['id'=>$id,'state'=>$state,'message'=>'تم تعديل حالة الحساب.'];
}

function allowAttachment(Context $ctx, string $table, array $row): array
{
    if ($table === 'work_order_lines') {
        $order=$ctx->record('work_orders',hex($row['work_order_id']));
        return allowAttachment($ctx,'work_orders',$order);
    }
    $unit=$row['unit_id'] ?? $ctx->org['id'];
    return match($table) {
        'bookings' => $ctx->owns($row) || $ctx->can('bookings',$unit) ? [$unit,'CUSTOMER_VISIBLE',['CUSTOMER_DOCUMENT','COMPLAINT_PROOF','HANDOVER_PROOF','DAMAGE_PROOF']] : throw new Fault(403,'صلاحية المرفق غير متاحة.'),
        'catalog_items' => $ctx->can('catalog',$unit) ? [$unit,'PUBLIC_ASSET',['HALL_MEDIA']] : throw new Fault(403,'صلاحية نشر الوسائط غير متاحة.'),
        'financial_operations' => $ctx->can('finance',$unit) || ($row['booking_id'] && $ctx->owns($ctx->record('bookings',hex($row['booking_id']))) && in_array($row['op_kind'],['CUSTOMER_PAY','DEPOSIT_IN'],true))
            ? [$unit,'CUSTOMER_VISIBLE',['PAYMENT_PROOF','SETTLEMENT_PROOF']] : throw new Fault(403,'صلاحية إرفاق إثبات الدفع غير متاحة.'),
        'documents' => $ctx->can('documents',$unit) || ($row['booking_id'] && $row['state'] === 'ISSUED' && $ctx->owns($ctx->record('bookings',hex($row['booking_id']))))
            ? [$unit,'CUSTOMER_VISIBLE',['SIGNED_CONTRACT','CUSTOMER_DOCUMENT']] : throw new Fault(403,'صلاحية إرفاق الوثيقة غير متاحة.'),
        'work_orders' => $ctx->can('operations',$unit) || $ctx->can('inspect',$unit) || ($row['supplier_id'] && $ctx->can('portal',$unit,$row['supplier_id']))
            ? [$unit,'SUPPLIER_VISIBLE',['DELIVERY_PROOF','HANDOVER_PROOF','DAMAGE_PROOF']] : throw new Fault(403,'صلاحية إرفاق الإثبات غير متاحة.'),
        'approvals' => $ctx->can('approve',$unit) ? [$unit,'STAFF_ONLY',['SETTLEMENT_PROOF','HANDOVER_PROOF','DAMAGE_PROOF','DELIVERY_PROOF']] : throw new Fault(403,'صلاحية إرفاق مستند الاعتماد غير متاحة.'),
        default => throw new Fault(422,'نوع المرفق غير صالح.'),
    };
}

function uploadAttachment(Context $ctx,array $data): array
{
    $ctx->signedIn();
    [$table,$field]=attachmentTarget(label($data['target_type'] ?? '',24));
    $target=$ctx->record($table,$data['target_id'] ?? '');
    [$unit,$access,$allowed] = allowAttachment($ctx,$table,$target);
    $kind=choiceValue($data['file_purpose'] ?? '',$allowed);
    $name=label(str_replace(["\r","\n","\\","/"],'-',(string)($data['name'] ?? '')),230);
    if (!is_string($data['content'] ?? null) || strlen($data['content']) > 11_000_000) throw new Fault(413,'حجم المرفق يتجاوز 8 ميغابايت.');
    $file=base64_decode($data['content'],true);
    if ($file===false || strlen($file)===0 || strlen($file)>8_000_000) throw new Fault(422,'تعذر قراءة المرفق.');
    $mime=(new finfo(FILEINFO_MIME_TYPE))->buffer($file);
    if (!in_array($mime,['application/pdf','image/jpeg','image/png','image/webp'],true)) throw new Fault(422,'يدعم النظام PDF وصور JPEG وPNG وWebP.');
    if ($kind==='HALL_MEDIA' && !str_starts_with($mime,'image/')) throw new Fault(422,'اختر صورة للقاعة.');
    if (str_starts_with($mime,'image/')) {
        $size=@getimagesizefromstring($file);
        if (!$size || $size[0]>12000 || $size[1]>12000) throw new Fault(422,'ملف الصورة غير صالح.');
    }
    $storage=rtrim($ctx->db->config['storage'],'/\\').'/files';
    if (!is_dir($storage) && !mkdir($storage,0700,true) && !is_dir($storage)) throw new Fault(503,'مخزن الملفات غير متاح.');
    $key=bin2hex(random_bytes(24));
    $filename=$storage.'/'.$key;
    if (file_put_contents($filename,$file,LOCK_EX)!==strlen($file)) {
        if (is_file($filename)) unlink($filename);
        throw new Fault(503,'تعذر حفظ الملف.');
    }
    chmod($filename,0600);
    $GLOBALS['pendingMrasimFiles'][]=$filename;
    $receipt=$ctx->db->insert('attachments', [
        'org_id'=>$ctx->org['id'],'unit_id'=>$unit,$field=>$target['id'],'storage_key'=>$key,'file_purpose'=>$kind,
        'access_class'=>$access,'original_name'=>$name,'verified_mime'=>$mime,'size_bytes'=>strlen($file),
        'sha256_digest'=>hash('sha256',$file,true),'state'=>'CLEAN','scan_at'=>utc(),'state_reason'=>'TYPE_AND_SIZE_VALIDATED'
    ],$ctx->actor);
    return ['id'=>hex($receipt['id']),'message'=>'تم حفظ المرفق.'];
}

function systemChannels(Context $ctx,array $data): array
{
    $ctx->must('settings',$ctx->org['id']);
    $policy=unpackJson($ctx->org['approval_policy']);
    $policy['notification_preferences']=['in_app'=>true,'email'=>!empty($data['email']),'push'=>!empty($data['push']),
        'email_sender'=>label($data['email_sender'] ?? '',254,false)];
    if ($policy['notification_preferences']['email'] && empty($ctx->db->config['mail_enabled'])) throw new Fault(422,'تتطلب قناة البريد إعداد خدمة الإرسال على الخادم.');
    $ctx->db->update('org_units',$ctx->org,['approval_policy'=>$policy],$ctx->actor);
    return ['id'=>hex($ctx->org['id']),'message'=>'تم حفظ إعدادات قنوات الإشعار.'];
}

function manageAction(Context $ctx,string $name,?string $id,?int $version,array $data): array
{
    return match ($name) {
        'org.update','settings.setup' => orgSave($ctx,$data,$version),
        'branch.save','branch.move' => saveBranch($ctx,$id,$version,$data,$name==='branch.move'),
        'catalog.save' => saveCatalog($ctx,$id,$version,$data),
        'supplier.save' => saveSupplier($ctx,$id,$version,$data),
        'supplier.beneficiary' => beneficiaryRequest($ctx,$id ?? (string)($data['supplier_id'] ?? ''),$version,$data),
        'role.save' => saveRole($ctx,$id,$version,$data),
        'grant.save','grant.revoke' => grantSave($ctx,$id,$version,$data,$name==='grant.revoke'),
        'user.state' => userStatus($ctx,$id ?? '',$version,$data),
        'notification.read' => markNotice($ctx,$id),
        'settings.channels' => systemChannels($ctx,$data),
        'attachment.upload' => uploadAttachment($ctx,$data),
        default => throw new Fault(404,'الإجراء المطلوب غير متاح.'),
    };
}

function markNotice(Context $ctx,?string $id): array
{
    $me = $ctx->signedIn();
    $params = [bytes($me['id'])];
    $suffix = 'AND recipient_user_id=? AND read_at IS NULL';
    if ($id !== null) {
        $suffix .= ' AND id=?';
        $params[] = bytes(requireId($id));
    }
    foreach (tenantRows($ctx,'notifications',$suffix,$params) as $notice) {
        $ctx->db->update('notifications',$notice,['read_at'=>utc()],$ctx->actor);
    }
    return ['id'=>$id,'message'=>'تم تحديث الإشعارات.'];
}

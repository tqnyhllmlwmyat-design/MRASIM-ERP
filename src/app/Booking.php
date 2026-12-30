<?php
declare(strict_types=1);

function bookingMeta(array $row, string $key = 'policy_snapshot'): array
{
    $value = $row[$key] ?? null;
    return is_array($value) ? $value : unpackJson($value);
}

function bookingVersion(array $row, ?int $version): void
{
    if ($version === null || $version !== (int) $row['row_version']) {
        throw new Fault(409, 'تغيّر السجل. حدّث الصفحة ثم أعد المحاولة.');
    }
}

function bookingResult(array $row, array $extra = []): array
{
    return $extra + [
        'id' => hex($row['id']),
        'state' => $row['state'],
        'row_version' => (int) $row['row_version'],
    ];
}

function bookingState(array $booking, string ...$allowed): void
{
    if (!in_array($booking['state'], $allowed, true)) {
        throw new Fault(409, 'حالة الحجز الحالية لا تسمح بهذا الإجراء.');
    }
}

function bookingUnits(Context $ctx, array $unit): array
{
    $path = [];
    while ($unit) {
        if (isset($path[hex($unit['id'])])) {
            throw new Fault(409, 'تعذّر تحديد مسار الفرع.');
        }
        $path[hex($unit['id'])] = $unit;
        $unit = $unit['parent_id'] ? $ctx->unit($unit['parent_id']) : null;
    }
    return array_values(array_reverse($path));
}

function bookingPolicy(Context $ctx, array $unit): array
{
    $policy = [
        'version' => '1', 'timezone' => 'Asia/Aden', 'currency' => 'YER-OLD',
        'hold_minutes' => 60, 'alternative_minutes' => 1440, 'min_notice_minutes' => 0,
        'max_future_days' => 730, 'allow_hold_renewal' => true,
        'deposit_mode' => 'NONE', 'deposit_value' => 0, 'confirm_with_contract' => false,
    ];
    foreach (bookingUnits($ctx, $unit) as $ancestor) {
        $configured = bookingMeta($ancestor, 'booking_policy');
        if (!array_key_exists('deposit_mode', $configured) && array_key_exists('deposit_percent', $configured)) {
            $configured['deposit_mode'] = 'PERCENT';
            $configured['deposit_value'] = $configured['deposit_percent'];
        }
        if (array_key_exists('contract_required', $configured)) {
            $configured['confirm_with_contract'] = $configured['contract_required'];
        }
        if (array_key_exists('max_days', $configured)) {
            $configured['max_future_days'] = $configured['max_days'];
        }
        if ($configured) {
            $configured['policy_unit_id'] = hex($ancestor['id']);
        }
        $policy = array_replace($policy, $configured);
        foreach (['hold_minutes' => 'hold_minutes', 'default_currency' => 'currency', 'timezone_name' => 'timezone'] as $field => $setting) {
            if ($ancestor[$field] !== null) {
                $policy[$setting] = $ancestor[$field];
            }
        }
    }
    return $policy;
}

function bookingOpenUnit(Context $ctx, array $unit, bool $public): void
{
    if ($public) requireModule($ctx,'customers');
    foreach (bookingUnits($ctx, $unit) as $ancestor) {
        if ($ancestor['state'] !== 'ACTIVE' || ($public && !(bool) $ancestor['public_listing'])) {
            throw new Fault(404, 'المورد غير متاح.');
        }
    }
}

function bookingLocalTime(mixed $value, string $timezone): int
{
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?$/D', $value)) {
        throw new Fault(422, 'اختر تاريخًا ووقتًا صالحين.');
    }
    $value = str_replace(' ', 'T', $value);
    $explicitOffset = preg_match('/(?:Z|[+-]\d{2}:\d{2})$/D', $value) === 1;
    if ($explicitOffset) {
        $value = preg_replace('/Z$/D', '+00:00', $value);
    }
    $seconds = strlen($value) - ($explicitOffset ? 6 : 0) === 19;
    $format = 'Y-m-d\TH:i' . ($seconds ? ':s' : '') . ($explicitOffset ? 'P' : '');
    $zone = new DateTimeZone($timezone);
    $date = DateTimeImmutable::createFromFormat('!' . $format, $value, $zone);
    if (!$date || $date->format($format) !== $value) {
        throw new Fault(422, 'الوقت المحدد غير صالح في المنطقة الزمنية للفرع.');
    }
    $time = $date->getTimestamp();
    if (!$explicitOffset) {
        $offsets = array_unique(array_column($zone->getTransitions($time - 172800, $time + 172800) ?: [], 'offset'));
        $wall = $time + $date->getOffset();
        $matches = 0;
        foreach ($offsets as $offset) {
            if ((new DateTimeImmutable('@' . ($wall - $offset)))->setTimezone($zone)->format($format) === $value) {
                $matches++;
            }
        }
        if ($matches > 1) {
            throw new Fault(422, 'يتكرر هذا الوقت بسبب تبديل التوقيت. اختر ساعة أخرى أو أدخل الإزاحة الزمنية.');
        }
    }
    return $time;
}

function bookingInterval(array $data, string $timezone): array
{
    $from = bookingLocalTime($data['start'] ?? $data['start_at'] ?? null, $timezone);
    $to = bookingLocalTime($data['end'] ?? $data['end_at'] ?? null, $timezone);
    if ($to <= $from) {
        throw new Fault(422, 'يجب أن تكون نهاية الفترة بعد بدايتها.');
    }
    return [utc($from), utc($to)];
}

function bookingCheckHorizon(string $from, string $to, array $policy, int $now): void
{
    $minimum = max(0, (int) $policy['min_notice_minutes']);
    $maximum = (int) $policy['max_future_days'];
    if (strtotime($from) < $now + $minimum * 60) {
        throw new Fault(422, $minimum ? 'الموعد أقرب من مهلة الحجز المسموحة للفرع.' : 'اختر موعدًا مستقبليًا.');
    }
    if ($maximum > 0 && strtotime($to) > $now + $maximum * 86400) {
        throw new Fault(422, 'الموعد يتجاوز مدة الحجز المسبق للفرع.');
    }
}

function bookingGuestCount(mixed $value): ?int
{
    if ($value === null || $value === '') {
        return null;
    }
    $count = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 1000000]]);
    if ($count === false) {
        throw new Fault(422, 'أدخل عدد حضور صحيحًا.');
    }
    return $count;
}

function bookingItem(Context $ctx, mixed $id, string $permission, bool $requireStaff = false, bool $availability = false): array
{
    $item = $ctx->record('catalog_items', $id);
    if ($item['state'] !== 'ACTIVE' || !in_array($item['item_kind'], ['HALL', 'HALL_SECTION', 'EXCLUSIVE_ASSET'], true)) {
        throw new Fault(404, 'المورد غير متاح.');
    }
    $internal = $ctx->can($permission, $item['unit_id']) || ($availability && (
        $ctx->can('confirm', $item['unit_id']) || $ctx->can('operations', $item['unit_id']) || $ctx->can('catalog', $item['unit_id'])
    ));
    if ($requireStaff && !$internal) {
        $ctx->must($permission, $item['unit_id']);
    }
    if (!$internal && (!(bool) $item['is_public'] || !$item['published_at'])) {
        throw new Fault(404, 'المورد غير متاح.');
    }
    bookingOpenUnit($ctx, $ctx->unit($item['unit_id']), !$internal);
    return $item;
}

function bookingResourceIds(array $data, array $fallback = []): array
{
    $primary = $data['resource_id'] ?? $data['item_id'] ?? null;
    $extras = $data['resource_ids'] ?? null;
    if ($extras !== null && !is_array($extras)) {
        throw new Fault(422, 'قائمة الموارد غير صالحة.');
    }
    if (!$primary && $extras === null) {
        return $fallback;
    }
    $ids = array_values(array_unique(array_map(
        static fn($id) => hex(requireId($id)),
        array_merge($primary ? [$primary] : [], $extras ?? [])
    )));
    if (count($ids) > 16) {
        throw new Fault(422, 'اختر 16 موردًا على الأكثر.');
    }
    return $ids;
}

function bookingServiceHours(array $item, string $from, string $to, string $timezone): bool
{
    $config = bookingMeta($item, 'service_hours');
    $weekly = $config['weekly'] ?? $config['days'] ?? [];
    if (!$weekly) {
        return true;
    }
    $zone = new DateTimeZone($timezone);
    $start = new DateTimeImmutable($from, new DateTimeZone('UTC'));
    $end = new DateTimeImmutable($to, new DateTimeZone('UTC'));
    $day = $start->setTimezone($zone)->setTime(0, 0);
    $windows = [];
    // Include the preceding day so a window crossing midnight can cover the start.
    for ($cursor = $day->modify('-1 day'); $cursor <= $end && count($windows) < 512; $cursor = $cursor->modify('+1 day')) {
        $ranges = $weekly[strtolower($cursor->format('l'))] ?? $weekly[strtolower($cursor->format('D'))] ?? $weekly[$cursor->format('N')] ?? [];
        if (is_array($ranges) && (isset($ranges['from']) || isset($ranges['start']))) {
            $ranges = [$ranges];
        }
        foreach ((array) $ranges as $range) {
            $open = $range['from'] ?? $range['start'] ?? $range[0] ?? null;
            $close = $range['to'] ?? $range['end'] ?? $range[1] ?? null;
            if (!is_string($open) || !is_string($close)
                || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $open)
                || !preg_match('/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/D', $close)) {
                continue;
            }
            $anchor = $cursor->format('Y-m-d') . ' ';
            $left = new DateTimeImmutable($anchor . $open, $zone);
            $right = new DateTimeImmutable($anchor . $close, $zone);
            if ($right <= $left) {
                $right = $right->modify('+1 day');
            }
            $windows[] = [$left->getTimestamp(), $right->getTimestamp()];
        }
        if ($cursor > $day->modify('+60 days')) {
            break;
        }
    }
    sort($windows);
    $covered = $start->getTimestamp();
    foreach ($windows as [$left, $right]) {
        if ($left <= $covered && $right > $covered) {
            $covered = $right;
            if ($covered >= $end->getTimestamp()) {
                return true;
            }
        }
    }
    return false;
}

function bookingAssertSingleBranch(array $items): void
{
    if (!$items) return;
    $unit=$items[0]['unit_id'];
    foreach($items as $item) if($item['unit_id']!==$unit) throw new Fault(422,'يجب أن تتبع الموارد المخصصة للحجز فرعاً واحداً. أرسل طلباً مستقلاً للفرع الآخر.');
}

function bookingSlots(Context $ctx, array $items, string $from, string $to, ?int $guests, bool $blackout = false, array $stored = []): array
{
    bookingAssertSingleBranch($items);
    $slots = [];
    foreach ($items as $item) {
        $count = in_array($item['item_kind'], ['HALL', 'HALL_SECTION'], true) ? $guests : null;
        if ($count !== null && $item['capacity'] !== null && $count > (int) $item['capacity']) {
            throw new Fault(422, 'عدد الحضور يتجاوز السعة المتاحة للمورد.');
        }
        $policy = bookingPolicy($ctx, $ctx->unit($item['unit_id']));
        if (!$blackout && !bookingServiceHours($item, $from, $to, $policy['timezone'])) {
            throw new Fault(422, 'الفترة خارج ساعات تشغيل المورد.');
        }
        $snapshot = $stored[hex($item['id'])] ?? null;
        $slots[] = [
            'unit_id' => $item['unit_id'], 'resource_id' => $item['id'],
            'use_from' => $from, 'use_to' => $to,
            'busy_from' => $snapshot['busy_from'] ?? utc(strtotime($from) - ($blackout ? 0 : (int) $item['setup_minutes'] * 60)),
            'busy_to' => $snapshot['busy_to'] ?? utc(strtotime($to) + ($blackout ? 0 : (int) $item['cleanup_minutes'] * 60)),
            'capacity_used' => $count,
        ];
    }
    return $slots;
}

function bookingCheckOverlap(Context $ctx, array $slots, string $now, ?string $excludedGroup = null): void
{
    $catalog = $ctx->db->all('SELECT id, parent_id FROM catalog_items WHERE org_id = ?', [bytes($ctx->org['id'])]);
    $parents = [];
    $children = [];
    foreach ($catalog as $row) {
        if ($row['parent_id']) {
            $id = hex($row['id']);
            $parent = hex($row['parent_id']);
            $parents[$id] = $parent;
            $children[$parent][] = $id;
        }
    }
    foreach ($slots as $slot) {
        $id = hex($slot['resource_id']);
        $related = [$id => true];
        $stack = $children[$id] ?? [];
        while ($stack) {
            $child = array_pop($stack);
            if (!isset($related[$child])) {
                $related[$child] = true;
                array_push($stack, ...($children[$child] ?? []));
            }
        }
        for ($parent = $parents[$id] ?? null; $parent && !isset($related[$parent]); $parent = $parents[$parent] ?? null) {
            $related[$parent] = true;
        }
        // Check the real resource and its ancestors/descendants. Separate sections can run concurrently.
        $ids = array_keys($related);
        foreach (array_chunk($ids, 250) as $chunk) {
            $markers = implode(',', array_fill(0, count($chunk), '?'));
            $params = [bytes($ctx->org['id']), $slot['busy_to'], $slot['busy_from'], $now];
            foreach ($chunk as $resource) {
                $params[] = bytes(requireId($resource));
            }
            $query = "SELECT id FROM calendar_blocks WHERE org_id=? AND state='ACTIVE'
                AND busy_from < ? AND busy_to > ?
                AND (block_kind IN ('CONFIRMED','BLACKOUT') OR (block_kind='HOLD' AND expires_at > ?))
                AND resource_id IN ($markers)";
            if ($excludedGroup !== null) {
                $query .= ' AND allocation_group_id <> ?';
                $params[] = bytes($excludedGroup);
            }
            if ($ctx->db->one($query . ' LIMIT 1', $params)) {
                throw new Fault(409, 'الفترة تتعارض مع إشغال قائم أو مهلة تجهيز وتنظيف.');
            }
        }
    }
}

function bookingAvailability(Context $ctx, array $data): array
{
    $ids = bookingResourceIds($data);
    if (!$ids) {
        throw new Fault(422, 'اختر موردًا للاستعلام عن الإتاحة.');
    }
    $items = array_map(static fn($id) => bookingItem($ctx, $id, 'bookings', false, true), $ids);
    $policy = bookingPolicy($ctx, $ctx->unit($items[0]['unit_id']));
    [$from, $to] = bookingInterval($data, $policy['timezone']);
    $guests = bookingGuestCount($data['expected_guests'] ?? null);
    $now = time();
    $answer = ['timezone' => $policy['timezone'], 'start' => $from, 'end' => $to, 'capacity' => $items[0]['capacity']];
    try {
        bookingCheckHorizon($from, $to, $policy, $now);
        bookingAssertSingleBranch($items);
        foreach ($items as $item) {
            // A center replica may lag an independent branch even when the
            // last synchronization succeeded. Never advertise stale free slots.
            if (!$ctx->db->locallyAuthoritativeCatalog($item)) {
                return [
                    'available' => false,
                    'authority_status' => 'REMOTE_UNVERIFIED',
                    'reason' => 'يتطلب تأكيد الإتاحة الاتصال بفرع الحجز المختص؛ الإتاحة غير مؤكدة.',
                ] + $answer;
            }
        }
        bookingCheckOverlap($ctx, bookingSlots($ctx, $items, $from, $to, $guests), utc($now));
    } catch (Fault $fault) {
        if (!in_array($fault->status, [409, 422], true)) {
            throw $fault;
        }
        return ['available' => false, 'reason' => $fault->getMessage()] + $answer;
    }
    return ['available' => true, 'reason' => null] + $answer;
}

function bookingBlocks(Context $ctx, array $booking, array $kinds = []): array
{
    $rows = $ctx->db->all("SELECT * FROM calendar_blocks WHERE org_id=? AND booking_id=? AND state='ACTIVE' ORDER BY created_at DESC, id",
        [bytes($ctx->org['id']), bytes($booking['id'])]);
    return $kinds ? array_values(array_filter($rows, static fn($row) => in_array($row['block_kind'], $kinds, true))) : $rows;
}

function bookingGroup(array $rows): array
{
    if (!$rows) {
        return [];
    }
    return array_values(array_filter($rows, static fn($row) => $row['allocation_group_id'] === $rows[0]['allocation_group_id']));
}

function bookingOrderedGroup(array $rows, ?string $primary): array
{
    if (!$primary) {
        return $rows;
    }
    usort($rows, static fn($a, $b) => (int) (hex($b['resource_id']) === $primary) <=> (int) (hex($a['resource_id']) === $primary));
    return $rows;
}

function bookingAddBlocks(Context $ctx, ?array $booking, array $slots, string $kind, ?string $expiry = null, ?string $code = null): array
{
    $group = newId();
    $rows = [];
    foreach ($slots as $slot) {
        $rows[] = $ctx->db->insert('calendar_blocks', $slot + [
            'org_id' => $ctx->org['id'], 'booking_id' => $booking['id'] ?? null, 'allocation_group_id' => $group,
            'block_kind' => $kind, 'state' => 'ACTIVE', 'expires_at' => $expiry, 'reason_code' => $code,
        ], $ctx->actor);
    }
    return $rows;
}

function bookingReleaseBlocks(Context $ctx, array $rows, string $state, string $code, string $now): void
{
    foreach ($rows as $row) {
        $ctx->db->update('calendar_blocks', $row, [
            'state' => $state, 'released_at' => $now, 'reason_code' => $code,
        ], $ctx->actor);
    }
}

function bookingNotify(Context $ctx, array $booking, array $event, string $key, string $title, array $details = []): void
{
    $recipients = [];
    if ($booking['owner_user_id'] && $booking['owner_user_id'] !== $booking['customer_user_id']) {
        $recipients['STAFF'] = $booking['owner_user_id'];
    }
    if (moduleFlags($ctx->org)['customers'] && $booking['customer_user_id']) {
        $recipients['CUSTOMER'] = $booking['customer_user_id'];
    }
    $payload = $details + [
        'title' => $title, 'message' => $title . ' · ' . $booking['booking_ref'],
        'booking_id' => hex($booking['id']), 'reference' => $booking['booking_ref'], 'state' => $booking['state'],
    ];
    $now = utc();
    foreach ($recipients as $audience => $recipient) {
        $ctx->db->insert('notifications', [
            'org_id' => $ctx->org['id'], 'unit_id' => $booking['unit_id'], 'origin_event_id' => $event['id'],
            'recipient_user_id' => $recipient, 'audience' => $audience, 'channel' => 'APP',
            'template_key' => $key, 'template_version' => '1', 'template_data' => $payload,
            'dedupe_key' => hash('sha256', $event['id'] . $recipient . 'APP' . $key, true), 'state' => 'DELIVERED',
            'attempt_count' => 1, 'max_attempts' => 1, 'sent_at' => $now, 'delivered_at' => $now,
        ], $ctx->actor);
    }
}

function bookingEvent(Context $ctx, array $booking, string $action, array $details = [], ?string $title = null): void
{
    $event = audit($ctx->db, 'DOMAIN_ACTION', $ctx->org['id'], $booking['unit_id'], $ctx->actor,
        ['action' => $action, 'booking_ref' => $booking['booking_ref'], 'state' => $booking['state']] + $details,
        ['entity_code' => 'T09', 'entity_id' => $booking['id']]);
    if ($title) {
        bookingNotify($ctx, $booking, $event, strtoupper(str_replace('.', '_', $action)), $title, $details);
    }
}

function bookingContact(Context $ctx, array $data, ?array $user, ?string $previous = null): ?string
{
    $current = $previous ? unpackJson(decryptLocal($ctx->db->config, $previous)) : [];
    $contact = [
        'name' => label($data['customer_name'] ?? $current['name'] ?? $user['display_name'] ?? '', 160, false),
        'phone' => label($data['phone'] ?? $current['phone'] ?? $user['phone_e164'] ?? '', 48, false),
        'email' => label($data['email'] ?? $current['email'] ?? $user['email_normalized'] ?? '', 254, false),
    ];
    if ($contact['email'] !== '' && $contact['email'] !== null && !filter_var($contact['email'], FILTER_VALIDATE_EMAIL)) {
        throw new Fault(422, 'البريد الإلكتروني غير صالح.');
    }
    if (!array_filter($contact)) {
        return null;
    }
    return encryptLocal($ctx->db->config, packJson($contact));
}

function bookingRequireContact(Context $ctx, array $booking): void
{
    if ($booking['customer_user_id']) {
        return;
    }
    $contact = $booking['guest_contact_encrypted'] ? unpackJson(decryptLocal($ctx->db->config, $booking['guest_contact_encrypted'])) : [];
    if (empty($contact['name']) || (empty($contact['phone']) && empty($contact['email']))) {
        throw new Fault(422, 'أدخل اسم العميل ووسيلة اتصال قبل إرسال الطلب.');
    }
}

function bookingCatalogSelection(Context $ctx, array $unit, mixed $rawId, mixed $quantity, bool $staff, array $kinds, bool $legacySelection=false): array
{
    $item = $ctx->record('catalog_items', $rawId);
    if (($item['unit_id'] !== $unit['id'] && $item['unit_id'] !== $ctx->org['id'])
        || $item['state'] !== 'ACTIVE' || !in_array($item['item_kind'], $kinds, true)
        || (!$staff && (!(bool) $item['is_public'] || !$item['published_at']))) {
        throw new Fault(422, 'أحد عناصر الباقة أو الإضافات غير متاح لهذا الحجز.');
    }
    $offering=strtoupper(trim((string)(bookingMeta($item,'price_rules')['offering']??'')));
    $package=in_array($offering,['OFFER','PACKAGE'],true);
    $service=in_array($offering,['','EXTRA','SERVICE','ADDON'],true);
    $expectsPackage=$kinds===['SERVICE'];
    if (!$legacySelection && ($expectsPackage ? !$package : !$service)) {
        throw new Fault(422,'نوع عنصر الباقة أو الخدمة غير متوافق مع الطلب.');
    }
    return [
        'id' => hex($item['id']), 'name' => $item['name'], 'quantity' => finFormat(finQuantity($quantity), 3),
        'unit_price' => $item['base_price'], 'currency_code' => $item['currency_code'],
    ];
}

function bookingSelections(Context $ctx, array $unit, array $data, array $meta, bool $staff): array
{
    if (array_key_exists('package_id', $data)) {
        $meta['selected_package'] = $data['package_id']
            ? bookingCatalogSelection($ctx, $unit, $data['package_id'], 1, $staff, ['SERVICE'],
                ($meta['selected_package']['id']??null)===hex(requireId($data['package_id']))) : null;
    }
    if (array_key_exists('extras', $data)) {
        if (!is_array($data['extras']) || count($data['extras']) > 30) {
            throw new Fault(422, 'قائمة الإضافات غير صالحة.');
        }
        $extras = [];
        foreach ($data['extras'] as $extra) {
            $id = is_array($extra) ? ($extra['item_id'] ?? $extra['id'] ?? null) : $extra;
            $quantity = is_array($extra) ? ($extra['quantity'] ?? 1) : 1;
            $legacy=false;
            foreach(($meta['selected_extras']??[]) as $previous){
                if(($previous['id']??null)===hex(requireId($id))
                    && finFormat(finQuantity($previous['quantity']??0),3)===finFormat(finQuantity($quantity),3)){
                    $legacy=true;break;
                }
            }
            $item = bookingCatalogSelection($ctx, $unit, $id, $quantity, $staff, ['SERVICE', 'AMENITY'],$legacy);
            if (isset($extras[$item['id']])) {
                throw new Fault(422, 'الإضافة نفسها مكررة في الطلب.');
            }
            $extras[$item['id']] = $item;
        }
        $meta['selected_extras'] = array_values($extras);
    }
    if (array_key_exists('requirements',$data)) {
        $meta['requirements']=label($data['requirements'],3000,false);
        foreach (preg_split('/\\R/u',$meta['requirements']) as $line) label($line,500,false);
        if (count(preg_split('/\\R/u',$meta['requirements']))>80) throw new Fault(422,'اكتب حتى 80 مطلبًا خاصًا.');
    }
    return $meta;
}

function bookingDraft(Context $ctx, array $data, ?array $previous = null): array
{
    $user = $ctx->signedIn();
    $meta = $previous ? bookingMeta($previous) : [];
    $oldBlocks = $previous ? bookingBlocks($ctx, $previous, ['REQUEST']) : [];
    $oldIds = $oldBlocks ? array_map(static fn($row) => hex($row['resource_id']), bookingOrderedGroup(bookingGroup($oldBlocks), $meta['primary_resource_id'] ?? null))
        : ($meta['resource_ids'] ?? []);
    $ids = bookingResourceIds($data, $oldIds);
    $items = array_map(static fn($id) => bookingItem($ctx, $id, 'bookings'), $ids);
    bookingAssertSingleBranch($items);
    $unitId = $items[0]['unit_id'] ?? $previous['unit_id'] ?? requireId($data['unit_id'] ?? null);
    $unit = $ctx->unit($unitId);
    $isStaff = $ctx->can('bookings', $unitId);
    if (!$isStaff) {
        requireModule($ctx,'customers');
        bookingOpenUnit($ctx, $unit, true);
    }
    if ($items && !in_array($items[0]['item_kind'], ['HALL', 'HALL_SECTION'], true)) {
        throw new Fault(422, 'اختر قاعة أو جناحًا للمناسبة أولًا.');
    }
    if ($previous && $previous['unit_id'] !== $unitId && !$isStaff && !$ctx->owns($previous)) {
        throw new Fault(403, 'لا تملك صلاحية نقل المسودة إلى هذا الفرع.');
    }
    $meta['primary_resource_id'] = $ids[0] ?? null;
    $meta['resource_ids'] = $ids;
    if ($previous && $previous['unit_id'] !== $unitId) {
        unset($meta['selected_package'], $meta['selected_extras']);
    }
    $meta = bookingSelections($ctx, $unit, $data, $meta, $isStaff);
    if (isset($data['event_title'])) $meta['event_title']=label($data['event_title'],180,false);
    $policy = bookingPolicy($ctx, $unit);
    $hasTime = isset($data['start']) || isset($data['end']) || isset($data['start_at']) || isset($data['end_at']);
    [$from, $to] = $hasTime ? bookingInterval($data, $policy['timezone'])
        : [$previous['event_start_at'] ?? null, $previous['event_end_at'] ?? null];
    $guests = bookingGuestCount($data['expected_guests'] ?? $previous['expected_guests'] ?? null);
    $eventType = strtoupper(str_replace(['-', ' '], '_', (string) ($data['event_type'] ?? $previous['event_type'] ?? 'OTHER')));
    if (!preg_match('/^[A-Z0-9_]{1,40}$/D', $eventType)) {
        throw new Fault(422, 'نوع المناسبة غير صالح.');
    }
    $source = $previous['source_channel'] ?? strtoupper((string) ($data['source_channel'] ?? ($isStaff ? 'DESK' : 'WEB')));
    if (in_array($source, ['DESK', 'PHONE'], true) && !$isStaff && !$previous) {
        $source = 'WEB';
    }
    $draft = filter_var($data['draft'] ?? ($previous !== null), FILTER_VALIDATE_BOOL);
    if (!in_array($source, ['WEB', 'DESK', 'PHONE', 'LOCAL_SYNC'], true) || ($source === 'LOCAL_SYNC' && !$draft && !$previous)) {
        throw new Fault(422, 'احفظ الطلب المحلي كمسودة قبل إرساله.');
    }
    $origin = $previous['source_origin'] ?? ($source === 'LOCAL_SYNC' ? ($isStaff ? 'DESK' : 'WEB') : null);
    $customer = $previous['customer_user_id'] ?? (!$isStaff ? $user['id'] : null);
    if ($isStaff && !$previous && !empty($data['customer_user_id'])) {
        requireModule($ctx,'customers');
        $linked = $ctx->db->get('users', requireId($data['customer_user_id']));
        if (!$linked || $linked['state'] !== 'ACTIVE') {
            throw new Fault(422, 'حساب العميل المختار غير متاح.');
        }
        $crm=unpackJson($linked['notification_preferences']??null)['crm']??[];
        $linkedScope=($crm['org_id']??null)===hex($ctx->org['id'])&&is_string($crm['unit_id']??null)&&refId($crm['unit_id'])&&$ctx->can('bookings',requireId($crm['unit_id']));
        $known=false;
        foreach($ctx->db->all('SELECT unit_id FROM bookings WHERE org_id=? AND customer_user_id=?',[bytes($ctx->org['id']),bytes($linked['id'])]) as $existingLink){
            if($ctx->can('bookings',$existingLink['unit_id'])){$known=true;break;}
        }
        if(!$linkedScope&&!$known)throw new Fault(403,'ملف العميل خارج نطاق الفرع أو المنشأة.');
        $customer = $linked['id'];
    }
    $customerUser = $customer ? $ctx->db->get('users', $customer) : null;
    $values = [
        'unit_id' => $unitId, 'customer_user_id' => $customer, 'source_channel' => $source, 'source_origin' => $origin,
        'guest_contact_encrypted' => bookingContact($ctx, $data, $customerUser, $previous['guest_contact_encrypted'] ?? null),
        'event_type' => $eventType, 'expected_guests' => $guests, 'event_start_at' => $from, 'event_end_at' => $to,
        'display_timezone' => $policy['timezone'], 'state' => $draft ? 'DRAFT' : 'UNDER_REVIEW',
        'note' => label($data['note'] ?? $previous['note'] ?? '', 4000, false), 'policy_snapshot' => $meta,
    ];
    if (!$draft) {
        bookingRequireContact($ctx, $values);
        if (!$items || !$from || !$to) {
            throw new Fault(422, 'اختر القاعة ووقت البداية والنهاية قبل إرسال الطلب.');
        }
        bookingCheckHorizon($from, $to, $policy, time());
        $values['submitted_at'] = utc();
    }
    $slots = $items && $from && $to ? bookingSlots($ctx, $items, $from, $to, $guests) : [];
    if ($previous) {
        $booking = $ctx->db->update('bookings', $previous, $values, $ctx->actor);
        bookingReleaseBlocks($ctx, $oldBlocks, 'REPLACED', 'DRAFT_UPDATED', utc());
    } else {
        $booking = $ctx->db->insert('bookings', $values + [
            'org_id' => $ctx->org['id'], 'booking_ref' => 'MR-' . strtoupper(substr(bin2hex(random_bytes(8)), 0, 12)),
            'owner_user_id' => $isStaff ? $user['id'] : null,
        ], $ctx->actor);
    }
    if ($slots) {
        bookingAddBlocks($ctx, $booking, $slots, 'REQUEST');
    }
    bookingEvent($ctx, $booking, $draft ? 'booking.draft' : 'booking.submit', [],
        $draft ? null : 'استلمنا طلب الحجز');
    return bookingResult($booking, ['reference' => $booking['booking_ref']]);
}

function bookingActivePolicy(Context $ctx, array $booking): array
{
    $policy = bookingPolicy($ctx, $ctx->unit($booking['unit_id']));
    return $booking['policy_version'] ? array_replace($policy, bookingMeta($booking)) : $policy;
}

function bookingSlotSet(Context $ctx, array $booking, array $group, array $data, string $permission, bool $staff, bool $fixed = false): array
{
    $meta = bookingMeta($booking);
    $group = bookingOrderedGroup($group, $meta['primary_resource_id'] ?? null);
    $oldIds = $group ? array_map(static fn($row) => hex($row['resource_id']), $group) : ($meta['resource_ids'] ?? []);
    if (!$oldIds && !empty($meta['primary_resource_id'])) {
        $oldIds = [$meta['primary_resource_id']];
    }
    $ids = bookingResourceIds($data, $oldIds);
    if (!$ids) {
        throw new Fault(422, 'حدد القاعة والموارد قبل متابعة الحجز.');
    }
    $items = array_map(static fn($id) => bookingItem($ctx, $id, $permission, $staff), $ids);
    if (!in_array($items[0]['item_kind'], ['HALL', 'HALL_SECTION'], true)) {
        throw new Fault(422, 'اختر قاعة أو جناحًا للمناسبة أولًا.');
    }
    $timezone = bookingPolicy($ctx, $ctx->unit($items[0]['unit_id']))['timezone'];
    [$from, $to] = $data ? bookingInterval($data, $timezone)
        : [$group[0]['use_from'] ?? $booking['event_start_at'], $group[0]['use_to'] ?? $booking['event_end_at']];
    if (!$from || !$to) {
        throw new Fault(422, 'حدد بداية المناسبة ونهايتها.');
    }
    $byResource = [];
    if ($fixed) {
        foreach ($group as $row) {
            $byResource[hex($row['resource_id'])] = $row;
        }
    }
    return [
        'slots' => bookingSlots($ctx, $items, $from, $to, bookingGuestCount($booking['expected_guests']), false, $byResource),
        'items' => $items, 'ids' => $ids, 'from' => $from, 'to' => $to, 'timezone' => $timezone,
    ];
}

function bookingSubmit(Context $ctx, array $booking, bool $staff): array
{
    bookingState($booking, 'DRAFT');
    bookingRequireContact($ctx, $booking);
    $requests = bookingGroup(bookingBlocks($ctx, $booking, ['REQUEST']));
    $plan = bookingSlotSet($ctx, $booking, $requests, [], 'bookings', $staff);
    bookingCheckHorizon($plan['from'], $plan['to'], bookingActivePolicy($ctx, $booking), time());
    $booking = $ctx->db->update('bookings', $booking, [
        'state' => 'UNDER_REVIEW', 'submitted_at' => utc(),
    ], $ctx->actor);
    if (!$requests) {
        bookingAddBlocks($ctx, $booking, $plan['slots'], 'REQUEST');
    }
    bookingEvent($ctx, $booking, 'booking.submit', [], 'استلمنا طلب الحجز');
    return bookingResult($booking);
}

function bookingDocument(Context $ctx, array $booking, string $kind): ?array
{
    return $ctx->db->one("SELECT * FROM documents WHERE org_id=? AND booking_id=? AND doc_kind=? AND state='ISSUED'
        ORDER BY issued_at DESC, revision_no DESC, id DESC LIMIT 1", [bytes($ctx->org['id']), bytes($booking['id']), $kind]);
}

function bookingAcceptance(Context $ctx, array $doc): ?array
{
    if (!$doc['content_digest'] || !in_array($doc['doc_kind'], ['QUOTE', 'CONTRACT'], true)) {
        return null;
    }
    return $ctx->db->one("SELECT * FROM approvals WHERE org_id=? AND target_document_id=? AND decision_kind=?
        AND subject_digest=? AND state='APPROVED' AND is_final_step=1
        ORDER BY decided_at DESC LIMIT 1", [
        bytes($ctx->org['id']), bytes($doc['id']), $doc['doc_kind'] === 'QUOTE' ? 'QUOTE_ACCEPT' : 'DOCUMENT_APPROVAL',
        bytes($doc['content_digest']),
    ]);
}

function bookingRoundCurrency(Context $ctx, int $amount, string $currency): int
{
    $settings = bookingMeta($ctx->org, 'currency_policy');
    $rule = $settings['currencies'][$currency] ?? $settings['map'][$currency] ?? $settings[$currency] ?? [];
    $precision = max(0, min(4, (int) ($rule['precision'] ?? 2)));
    $step = 10 ** (4 - $precision);
    $whole = intdiv($amount, $step);
    $remainder = $amount % $step;
    $halfUp = 2 * $remainder >= $step;
    $increase = match (strtoupper((string) ($rule['rounding_mode'] ?? 'HALF_UP'))) {
        'DOWN', 'TRUNCATE' => false,
        'UP' => $remainder > 0,
        'HALF_EVEN' => 2 * $remainder > $step || (2 * $remainder === $step && $whole % 2 === 1),
        default => $halfUp,
    };
    return ($whole + (int) $increase) * $step;
}

function bookingPrice(array $item, string $from, string $timezone): array
{
    $config = bookingMeta($item, 'price_rules');
    $rules = $config['rules'] ?? $config['windows'] ?? [];
    $local = clockAt($from, $timezone);
    $winning = null;
    foreach ((array) $rules as $rule) {
        if (!is_array($rule) || !isset($rule['unit_price'])) {
            continue;
        }
        $window = $rule['effective_window'] ?? $rule;
        $starts = isset($window['from']) ? str_replace(' ', 'T', (string) $window['from']) : null;
        $ends = isset($window['to']) ? str_replace(' ', 'T', (string) $window['to']) : null;
        if (($starts && strcmp($local, $starts) < 0) || ($ends && strcmp($local, $ends) >= 0)) {
            continue;
        }
        if ($winning === null || (int) ($rule['priority'] ?? 0) > (int) ($winning['priority'] ?? 0)) {
            $winning = $rule;
        }
    }
    return [$winning['unit_price'] ?? $item['base_price'], $winning['currency'] ?? $item['currency_code']];
}

function bookingSuggestedLines(Context $ctx, array $booking, string $currency, array $items = []): array
{
    $meta = bookingMeta($booking);
    if (!$items) {
        $blocks = bookingGroup(bookingBlocks($ctx, $booking, ['CONFIRMED', 'HOLD', 'REQUEST']));
        foreach ($blocks as $row) {
            $resource = $ctx->db->get('catalog_items', $row['resource_id']);
            if ($resource) {
                $items[] = $resource;
            }
        }
    }
    $lines = [];
    foreach ($items as $item) {
        [$price, $itemCurrency] = bookingPrice($item, $booking['event_start_at'], $booking['display_timezone']);
        if ($price === null) {
            continue;
        }
        if ($itemCurrency !== $currency) {
            throw new Fault(422, 'أدخل بنودًا بعملة الوثيقة عند وجود أسعار كتالوج بعملة أخرى.');
        }
        $duration = strtotime($booking['event_end_at']) - strtotime($booking['event_start_at']);
        $hourly = $item['price_unit'] === 'HOUR';
        $lines[] = [
            'item_id' => hex($item['id']), 'description' => $item['name'], 'unit_code' => $hourly ? 'HOUR' : 'ITEM',
            'unit_price' => $price, 'quantity' => $hourly ? finFormat(max(1, (int) round($duration / 3600 * 1000)), 3) : 1,
            'line_kind' => in_array($item['item_kind'], ['HALL', 'HALL_SECTION'], true) ? 'HALL_RENT' : 'SERVICE',
        ];
    }
    $extras = $meta['selected_extras'] ?? [];
    if (!empty($meta['selected_package'])) {
        array_unshift($extras, $meta['selected_package']);
    }
    foreach ($extras as $extra) {
        if ($extra['unit_price'] === null) {
            continue;
        }
        if ($extra['currency_code'] !== $currency) {
            throw new Fault(422, 'أدخل بنودًا بعملة الوثيقة عند وجود أسعار كتالوج بعملة أخرى.');
        }
        $lines[] = [
            'item_id' => $extra['id'], 'description' => $extra['name'], 'quantity' => $extra['quantity'],
            'unit_price' => $extra['unit_price'], 'line_kind' => 'SERVICE',
        ];
    }
    return $lines;
}

function bookingDeposit(Context $ctx, array $booking, array $policy, ?array $approvedDoc = null, array $items = []): array
{
    $mode = strtoupper((string) ($policy['deposit_mode'] ?? 'NONE'));
    $currency = $policy['deposit_currency'] ?? $policy['currency'];
    $amount = 0;
    if ($mode === 'FIXED') {
        $amount = finMoney($policy['deposit_value'] ?? 0, true);
    } elseif (in_array($mode, ['PERCENT', 'PERCENTAGE'], true)) {
        if (!$approvedDoc) {
            foreach (['CONTRACT', 'QUOTE'] as $kind) {
                $doc = bookingDocument($ctx, $booking, $kind);
                if ($doc && bookingAcceptance($ctx, $doc)) {
                    $approvedDoc = $doc;
                    break;
                }
            }
        }
        $basis = 0;
        if (finMoney($policy['deposit_value']??0,true)===0) return [finFormat(0),$currency];
        if ($approvedDoc) {
            $currency = $approvedDoc['currency_code'];
            $basis = finMoney($approvedDoc['total_amount'], true);
        } else {
            // A percentage follows the priced resources' single currency.
            // Mixed-currency requests need an approved commercial document.
            $priced=$items;
            if(!$priced)foreach(bookingGroup(bookingBlocks($ctx,$booking,['CONFIRMED','HOLD','REQUEST'])) as $block){
                if($resource=$ctx->db->get('catalog_items',$block['resource_id']))$priced[]=$resource;
            }
            $currencies=[];
            foreach($priced as $item){
                [$price,$code]=bookingPrice($item,$booking['event_start_at'],$booking['display_timezone']);
                if($price!==null)$currencies[$code]=true;
            }
            $meta=bookingMeta($booking);$extras=$meta['selected_extras']??[];
            if(!empty($meta['selected_package']))$extras[]=$meta['selected_package'];
            foreach($extras as $extra)if($extra['unit_price']!==null)$currencies[$extra['currency_code']]=true;
            if(count($currencies)>1)throw new Fault(422,'يتطلب العربون النسبي عرضًا معتمدًا بعملة واحدة للموارد متعددة العملات.');
            if($currencies)$currency=array_key_first($currencies);
            foreach (bookingSuggestedLines($ctx, $booking, $currency, $items) as $line) {
                $basis += bookingRoundCurrency($ctx, finProduct(finQuantity($line['quantity']), finMoney($line['unit_price'], true)), $currency);
            }
        }
        $rate = min(1000000, finMoney($policy['deposit_value'] ?? 0, true));
        $amount = intdiv($basis, 1000000) * $rate + intdiv(($basis % 1000000) * $rate + 500000, 1000000);
    }
    return [finFormat(bookingRoundCurrency($ctx, $amount, $currency)), $currency];
}

/** Read-only staff preview for the same resource/selection snapshot as bookingDraft/bookingHold. */
function bookingDepositPreview(Context $ctx,array $data):array
{
    $ids=bookingResourceIds($data);
    if(!$ids)throw new Fault(422,'اختر القاعة أولاً.');
    $items=array_map(static fn($id)=>bookingItem($ctx,$id,'bookings',true),$ids);
    bookingAssertSingleBranch($items);
    $unit=$ctx->unit($items[0]['unit_id']);
    $ctx->must('bookings',$unit['id']);
    $policy=bookingPolicy($ctx,$unit);
    [$from,$to]=bookingInterval($data,$policy['timezone']);
    bookingCheckHorizon($from,$to,$policy,time());
    $meta=bookingSelections($ctx,$unit,$data,['primary_resource_id'=>$ids[0],'resource_ids'=>$ids],true);
    $booking=['id'=>newId(),'org_id'=>$ctx->org['id'],'unit_id'=>$unit['id'],'event_start_at'=>$from,
        'event_end_at'=>$to,'display_timezone'=>$policy['timezone'],'policy_snapshot'=>$meta];
    [$amount,$currency]=bookingDeposit($ctx,$booking,$policy,null,$items);
    return ['deposit_required'=>$amount,'deposit_currency'=>$currency,'hold_minutes'=>$policy['hold_minutes'],
        'allow_hold_renewal'=>(bool)$policy['allow_hold_renewal'],'basis'=>'CURRENT_CATALOG_POLICY'];
}

function bookingRestoreRequest(Context $ctx, array $booking, array $source): void
{
    if (!$source || bookingBlocks($ctx, $booking, ['REQUEST'])) {
        return;
    }
    $slots = array_map(static fn($row) => array_intersect_key($row, array_flip([
        'unit_id', 'resource_id', 'use_from', 'use_to', 'busy_from', 'busy_to', 'capacity_used',
    ])), $source);
    bookingAddBlocks($ctx, $booking, $slots, 'REQUEST');
}

function bookingReview(Context $ctx, array $booking, string $name, array $data): array
{
    $now = utc();
    $hold = bookingGroup(bookingBlocks($ctx, $booking, ['HOLD']));
    $holdExpired = $booking['state'] === 'ON_HOLD' && $hold && $hold[0]['expires_at'] <= $now;
    if (!$holdExpired) {
        bookingState($booking, 'UNDER_REVIEW', 'AWAITING_ALTERNATIVE');
    }
    $reason = label($data['reason'] ?? $data['note'] ?? '', 700, $name === 'booking.unavailable');
    $meta = bookingMeta($booking);
    unset($meta['alternative']);
    if ($holdExpired) {
        bookingReleaseBlocks($ctx, $hold, 'EXPIRED', 'HOLD_EXPIRED', $now);
        bookingRestoreRequest($ctx, $booking, $hold);
    }
    bookingReleaseBlocks($ctx, bookingBlocks($ctx, $booking, ['ALTERNATIVE']), 'RELEASED', 'REVIEW_RESTARTED', $now);
    $state = $name === 'booking.unavailable' ? 'UNAVAILABLE' : 'UNDER_REVIEW';
    $values = [
        'state' => $state, 'owner_user_id' => $booking['owner_user_id'] ?? $ctx->signedIn()['id'],
        'first_reviewed_at' => $booking['first_reviewed_at'] ?? $now,
        'qualified_at' => $booking['qualified_at'] ?? $now, 'policy_snapshot' => $meta,
        'outcome_code' => $state === 'UNAVAILABLE' ? 'UNAVAILABLE' : null,
    ];
    if ($state === 'UNAVAILABLE') {
        bookingReleaseBlocks($ctx, bookingBlocks($ctx, $booking, ['REQUEST']), 'RELEASED', 'UNAVAILABLE', $now);
    }
    $booking = $ctx->db->update('bookings', $booking, $values, $ctx->actor);
    bookingEvent($ctx, $booking, $name, ['reason' => $reason],
        $state === 'UNAVAILABLE' ? 'تعذّر توفير موعد مناسب' : null);
    return bookingResult($booking);
}

function bookingOffer(Context $ctx, array $booking, array $data, bool $customerRequest): array
{
    if ($customerRequest) {
        bookingState($booking, 'CONFIRMED');
    } else {
        bookingState($booking, 'UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD', 'CONFIRMED');
    }
    $moving = $booking['state'] === 'CONFIRMED';
    $kind = $moving ? 'MOVE_OFFER' : 'ALTERNATIVE';
    $metaKey = $moving ? 'move_request' : 'alternative';
    $fromRows = bookingGroup(bookingBlocks($ctx, $booking, $moving ? ['CONFIRMED'] : ['HOLD', 'REQUEST']));
    $plan = bookingSlotSet($ctx, $booking, $fromRows, $data, 'bookings', !$customerRequest);
    $now = time();
    $stamp = utc($now);
    $policy = bookingActivePolicy($ctx, $booking);
    bookingCheckHorizon($plan['from'], $plan['to'], $policy, $now);
    $excludedGroup = in_array($fromRows[0]['block_kind'] ?? '', ['HOLD', 'CONFIRMED'], true) ? $fromRows[0]['allocation_group_id'] : null;
    bookingCheckOverlap($ctx, $plan['slots'], $stamp, $excludedGroup);
    $reason = label($data['reason'] ?? $data['note'] ?? '', 700, $customerRequest);
    if (!$moving && ($fromRows[0]['block_kind'] ?? '') === 'HOLD') {
        bookingRestoreRequest($ctx, $booking, $fromRows);
        bookingReleaseBlocks($ctx, $fromRows, 'RELEASED', 'ALTERNATIVE_OFFERED', $stamp);
    }
    bookingReleaseBlocks($ctx, bookingBlocks($ctx, $booking, [$kind]), 'REPLACED', 'NEW_OFFER', $stamp);
    $expiry = utc(min(strtotime($plan['from']), $now + max(1, min(10080, (int) $policy['alternative_minutes'])) * 60));
    $rows = bookingAddBlocks($ctx, $booking, $plan['slots'], $kind, $expiry);
    $meta = bookingMeta($booking);
    $meta[$metaKey] = [
        'group_id' => hex($rows[0]['allocation_group_id']), 'primary_resource_id' => $plan['ids'][0],
        'from' => $plan['from'], 'to' => $plan['to'], 'resource_ids' => $plan['ids'], 'expires_at' => $expiry,
        'status' => $customerRequest ? 'ACCEPTED' : 'PENDING',
        'requested_by' => $customerRequest ? 'CUSTOMER' : 'STAFF', 'reason' => $reason,
    ];
    $booking = $ctx->db->update('bookings', $booking, [
        'state' => $moving ? 'CONFIRMED' : 'AWAITING_ALTERNATIVE', 'policy_snapshot' => $meta,
        'owner_user_id' => $booking['owner_user_id'] ?? ($customerRequest ? null : $ctx->signedIn()['id']),
        'first_reviewed_at' => $booking['first_reviewed_at'] ?? $stamp,
        'qualified_at' => $booking['qualified_at'] ?? $stamp,
    ], $ctx->actor);
    $action = $customerRequest ? 'booking.changeRequest' : 'booking.alternative';
    bookingEvent($ctx, $booking, $action, ['start' => $plan['from'], 'end' => $plan['to'], 'expires_at' => $expiry],
        $customerRequest ? 'سُجّل طلب تغيير الموعد' : 'أرسلنا موعدًا بديلًا للمراجعة');
    return bookingResult($booking, ['alternative_id' => hex($rows[0]['id']), 'expires_at' => $expiry]);
}

function bookingRespond(Context $ctx, array $booking, array $data, bool $staff): array
{
    bookingState($booking, 'AWAITING_ALTERNATIVE', 'CONFIRMED');
    $moving = $booking['state'] === 'CONFIRMED';
    $key = $moving ? 'move_request' : 'alternative';
    $rows = bookingGroup(bookingBlocks($ctx, $booking, [$moving ? 'MOVE_OFFER' : 'ALTERNATIVE']));
    $meta = bookingMeta($booking);
    $proposal = $meta[$key] ?? null;
    $now = utc();
    if (!$rows || !$proposal || $proposal['status'] !== 'PENDING' || ($rows[0]['expires_at'] ?? '') <= $now
        || $proposal['group_id'] !== hex($rows[0]['allocation_group_id'])) {
        throw new Fault(409, 'انتهت مهلة البديل أو سبق تسجيل الرد.');
    }
    if (!empty($data['alternative_id'])) {
        $selected = requireId($data['alternative_id']);
        if (!in_array($selected, array_column($rows, 'id'), true)) {
            throw new Fault(409, 'تغيّر الموعد البديل المعروض.');
        }
    }
    $answer = strtoupper((string) ($data['response'] ?? $data['decision'] ?? (!empty($data['accept']) ? 'ACCEPT' : '')));
    if (!in_array($answer, ['ACCEPT', 'REJECT', 'DECLINE'], true)) {
        throw new Fault(422, 'اختر قبول الموعد البديل أو رفضه.');
    }
    $accepted = $answer === 'ACCEPT';
    $proposal['status'] = $accepted ? 'ACCEPTED' : 'REJECTED';
    $proposal['responded_at'] = $now;
    $proposal['response_via'] = $staff && !$ctx->owns($booking) ? 'STAFF' : 'CUSTOMER';
    $meta[$key] = $proposal;
    $state = $booking['state'];
    if (!$accepted) {
        bookingReleaseBlocks($ctx, $rows, 'RELEASED', 'ALTERNATIVE_DECLINED', $now);
        if (!$moving) {
            $state = 'UNDER_REVIEW';
        }
    }
    $booking = $ctx->db->update('bookings', $booking, ['policy_snapshot' => $meta, 'state' => $state], $ctx->actor);
    bookingEvent($ctx, $booking, 'booking.respond', [
        'accepted' => $accepted, 'reason' => label($data['reason'] ?? $data['note'] ?? '', 700, false), 'group_id' => $proposal['group_id'],
    ], $accepted ? 'قُبل الموعد البديل' : 'رُفض الموعد البديل');
    return bookingResult($booking);
}

function bookingHold(Context $ctx, array $booking): array
{
    bookingState($booking, 'UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD');
    $now = time();
    $stamp = utc($now);
    $policy = bookingActivePolicy($ctx, $booking);
    $meta = bookingMeta($booking);
    $rows = bookingBlocks($ctx, $booking);
    $sourceKind = match ($booking['state']) {
        'AWAITING_ALTERNATIVE' => 'ALTERNATIVE',
        'ON_HOLD' => 'HOLD',
        default => 'REQUEST',
    };
    $source = bookingGroup(array_values(array_filter($rows, static fn($row) => $row['block_kind'] === $sourceKind)));
    if ($sourceKind === 'ALTERNATIVE') {
        $alternative = $meta['alternative'] ?? [];
        if (!$source || ($alternative['status'] ?? '') !== 'ACCEPTED' || ($source[0]['expires_at'] ?? '') <= $stamp
            || ($alternative['group_id'] ?? null) !== hex($source[0]['allocation_group_id'])) {
            throw new Fault(409, 'يجب قبول الموعد البديل الساري قبل الاحتفاظ به.');
        }
        $meta['primary_resource_id'] = $alternative['primary_resource_id'];
    }
    if ($sourceKind === 'HOLD' && (!$source || empty($policy['allow_hold_renewal']))) {
        throw new Fault(409, 'انتهت صلاحية الاحتفاظ. أعد الطلب للمراجعة أولًا.');
    }
    $plan = bookingSlotSet($ctx, array_replace($booking, ['policy_snapshot' => $meta]), $source, [], 'bookings', true, $sourceKind === 'HOLD');
    bookingCheckHorizon($plan['from'], $plan['to'], $policy, $now);
    bookingCheckOverlap($ctx, $plan['slots'], $stamp, $sourceKind === 'HOLD' ? $source[0]['allocation_group_id'] : null);
    $expires = utc(min(strtotime($plan['from']), $now + max(1, min(10080, (int) $policy['hold_minutes'])) * 60));
    if ($expires <= $stamp) {
        throw new Fault(422, 'اختر موعدًا يبدأ بعد وقت الاحتفاظ.');
    }
    foreach ($rows as $row) {
        $expired = $row['expires_at'] !== null && $row['expires_at'] <= $stamp;
        bookingReleaseBlocks($ctx, [$row], $expired ? 'EXPIRED' : 'REPLACED', $expired ? 'TIME_ELAPSED' : 'HOLD_ALLOCATED', $stamp);
    }
    unset($meta['alternative']);
    $meta = array_replace($meta, $policy, [
        'primary_resource_id' => $plan['ids'][0], 'resource_ids' => $plan['ids'],
        'held_by_user_id' => hex($ctx->signedIn()['id']),
    ]);
    unset($meta['alternative']);
    $bookedTimes = ['event_start_at' => $plan['from'], 'event_end_at' => $plan['to'], 'display_timezone' => $plan['timezone']];
    [$deposit, $currency] = bookingDeposit($ctx, array_replace($booking, $bookedTimes, ['policy_snapshot' => $meta]), $policy, null, $plan['items']);
    $booking = $ctx->db->update('bookings', $booking, $bookedTimes + [
        'state' => 'ON_HOLD', 'policy_snapshot' => $meta, 'policy_version' => (string) $policy['version'],
        'deposit_required' => $deposit, 'deposit_currency' => $currency,
        'first_reviewed_at' => $booking['first_reviewed_at'] ?? $stamp,
        'qualified_at' => $booking['qualified_at'] ?? $stamp,
        'owner_user_id' => $booking['owner_user_id'] ?? $ctx->signedIn()['id'],
    ], $ctx->actor);
    bookingAddBlocks($ctx, $booking, $plan['slots'], 'HOLD', $expires);
    bookingEvent($ctx, $booking, 'booking.hold', ['expires_at' => $expires], 'حُفظ موعد المناسبة مؤقتًا');
    return bookingResult($booking, ['expires_at' => $expires]);
}

function bookingDecisionDigest(array $booking, string $stage, ?string $group): string
{
    return hash('sha256', packJson([
        $stage, hex($booking['id']), (int) $booking['row_version'], $booking['state'],
        $booking['event_start_at'], $booking['event_end_at'], $group, $booking['deposit_required'], $booking['deposit_currency'],
    ]), true);
}

function bookingDecision(Context $ctx, array $booking, string $stage, ?string $group): ?array
{
    return $ctx->db->one("SELECT * FROM approvals WHERE org_id=? AND target_booking_id=? AND decision_kind=?
        AND subject_digest=? AND state='APPROVED' AND is_final_step=1 LIMIT 1", [
        bytes($ctx->org['id']), bytes($booking['id']), $stage === 'CONFIRM' ? 'BOOKING_DECISION' : 'CHECK_EXCEPTION',
        bytes(bookingDecisionDigest($booking, $stage, $group)),
    ]);
}

function bookingApprove(Context $ctx, array $booking, array $data): array
{
    $reviewer = $ctx->signedIn();
    $stage = strtoupper((string) ($data['stage'] ?? 'CONFIRM'));
    $expected = match ($stage) {
        'CONFIRM' => 'ON_HOLD', 'START' => 'CONFIRMED', 'CLOSE' => 'IN_PROGRESS',
        default => throw new Fault(422, 'مرحلة القرار غير صالحة.'),
    };
    bookingState($booking, $expected);
    $group = $stage === 'CONFIRM' ? bookingGroup(bookingBlocks($ctx, $booking, ['HOLD'])) : [];
    if ($stage === 'CONFIRM' && (!$group || ($group[0]['expires_at'] ?? '') <= utc())) {
        throw new Fault(409, 'لا يوجد احتفاظ سارٍ للموافقة عليه.');
    }
    $groupId = $group ? hex($group[0]['allocation_group_id']) : null;
    $meta = bookingMeta($booking);
    $maker = $stage === 'CONFIRM' ? refId($meta['held_by_user_id'] ?? '') : $booking['owner_user_id'];
    if ($maker === $reviewer['id']) {
        throw new Fault(403, 'يلزم مراجع مستقل عن المسؤول عن الحجز.');
    }
    if ($existing = bookingDecision($ctx, $booking, $stage, $groupId)) {
        return bookingResult($existing, ['booking_id' => hex($booking['id'])]);
    }
    $approval = $ctx->db->insert('approvals', [
        'org_id' => $ctx->org['id'], 'unit_id' => $booking['unit_id'], 'target_booking_id' => $booking['id'],
        'decision_kind' => $stage === 'CONFIRM' ? 'BOOKING_DECISION' : 'CHECK_EXCEPTION',
        'chain_id' => newId(), 'step_no' => 1, 'attempt_no' => 1, 'is_final_step' => 1,
        'target_version' => $booking['row_version'], 'subject_digest' => bookingDecisionDigest($booking, $stage, $groupId),
        'policy_snapshot' => ['version' => $booking['policy_version'] ?? '1', 'separate_maker' => true],
        'request_summary' => ['stage' => $stage, 'booking_ref' => $booking['booking_ref'], 'group_id' => $groupId],
        'requested_by_user_id' => $maker, 'decided_by_user_id' => $reviewer['id'],
        'state' => 'APPROVED', 'decided_at' => utc(), 'reason' => label($data['reason'] ?? '', 700, $stage !== 'CONFIRM'),
    ], $ctx->actor);
    bookingEvent($ctx, $booking, 'booking.approve', ['stage' => $stage, 'approval_id' => hex($approval['id'])]);
    return bookingResult($approval, ['booking_id' => hex($booking['id'])]);
}

function bookingConfirm(Context $ctx, array $booking): array
{
    bookingState($booking, 'ON_HOLD');
    $holds = bookingGroup(bookingBlocks($ctx, $booking, ['HOLD']));
    $now = utc();
    if (!$holds) {
        throw new Fault(409, 'أنشئ احتفاظًا ساريًا قبل التأكيد.');
    }
    foreach ($holds as $row) {
        if (!$row['expires_at'] || $row['expires_at'] <= $now) {
            throw new Fault(409, 'انتهت مهلة الاحتفاظ. أعد فحص الإتاحة وجدد الاحتفاظ.');
        }
    }
    $policy = bookingActivePolicy($ctx, $booking);
    $plan = bookingSlotSet($ctx, $booking, $holds, [], 'confirm', true, true);
    bookingCheckOverlap($ctx, $plan['slots'], $now, $holds[0]['allocation_group_id']);
    $contract = bookingDocument($ctx, $booking, 'CONTRACT');
    $acceptedContract = $contract && bookingAcceptance($ctx, $contract);
    if (!empty($policy['confirm_with_contract']) && !$acceptedContract) {
        throw new Fault(409, 'يلزم إصدار العقد الحالي وتسجيل قبوله قبل التأكيد.');
    }
    $quote = bookingDocument($ctx, $booking, 'QUOTE');
    $acceptedQuote = $quote && (!$quote['due_at'] || $quote['due_at'] > $now) && bookingAcceptance($ctx, $quote);
    if (!$acceptedContract && $quote && !$acceptedQuote) {
        throw new Fault(409, 'يلزم قبول إصدار عرض السعر الساري قبل التأكيد.');
    }
    [$deposit, $currency] = bookingDeposit($ctx, $booking, $policy, $acceptedContract ? $contract : ($acceptedQuote ? $quote : null), $plan['items']);
    $depositMinor = finMoney($deposit, true);
    if ($depositMinor > 0 && finMoney(financeAppliedAmount($ctx, $booking, $currency), true) < $depositMinor) {
        throw new Fault(409, 'لم يُرحّل كامل العربون المطلوب إلى فاتورة الحجز.');
    }
    if ((!empty($policy['confirm_requires_approval']) || !empty($policy['require_confirmation_approval']))
        && !bookingDecision($ctx, $booking, 'CONFIRM', hex($holds[0]['allocation_group_id']))) {
        throw new Fault(409, 'يلزم تسجيل اعتماد مستقل للاحتفاظ الحالي قبل التأكيد.');
    }
    foreach ($holds as $row) {
        $ctx->db->update('calendar_blocks', $row, ['block_kind' => 'CONFIRMED', 'expires_at' => null], $ctx->actor);
    }
    $booking = $ctx->db->update('bookings', $booking, [
        'state' => 'CONFIRMED', 'confirmed_at' => $booking['confirmed_at'] ?? $now,
        'deposit_required' => $deposit, 'deposit_currency' => $currency,
    ], $ctx->actor);
    require_once __DIR__.'/Operations.php';
    if (workAutoInternal($ctx,$booking)) workRequirements($ctx,$booking);
    bookingEvent($ctx, $booking, 'booking.confirm', ['start' => $booking['event_start_at'], 'end' => $booking['event_end_at']], 'تأكد حجز المناسبة');
    return bookingResult($booking);
}

function bookingRelease(Context $ctx, array $booking): array
{
    bookingState($booking, 'ON_HOLD');
    $holds = bookingGroup(bookingBlocks($ctx, $booking, ['HOLD']));
    $now = utc();
    bookingRestoreRequest($ctx, $booking, $holds);
    bookingReleaseBlocks($ctx, $holds, 'RELEASED', 'HOLD_RELEASED', $now);
    $booking = $ctx->db->update('bookings', $booking, ['state' => 'UNDER_REVIEW'], $ctx->actor);
    bookingEvent($ctx, $booking, 'booking.release', [], 'عاد الطلب إلى المراجعة');
    return bookingResult($booking);
}

function bookingMovesMatch(array $plan, array $proposal): bool
{
    $expected = $proposal['resource_ids'] ?? [];
    $actual = $plan['ids'];
    sort($expected);
    sort($actual);
    return ($proposal['primary_resource_id'] ?? null) === $plan['ids'][0]
        && $expected === $actual && $proposal['from'] === $plan['from'] && $proposal['to'] === $plan['to'];
}

function bookingMove(Context $ctx, array $booking, array $data): array
{
    bookingState($booking, 'ON_HOLD', 'CONFIRMED');
    $held = $booking['state'] === 'ON_HOLD';
    $kind = $held ? 'HOLD' : 'CONFIRMED';
    $old = bookingGroup(bookingBlocks($ctx, $booking, [$kind]));
    $meta = bookingMeta($booking);
    $proposal = $meta['move_request'] ?? [];
    $now = time();
    $stamp = utc($now);
    if (!$old || ($held && $old[0]['expires_at'] <= $stamp)) {
        throw new Fault(409, 'أعد تثبيت احتفاظ سارٍ قبل تغيير الموعد.');
    }
    $reason = label($data['reason'] ?? '', 700, true);
    $hasTime = isset($data['start']) || isset($data['start_at']) || isset($data['end']) || isset($data['end_at']);
    if (!$hasTime && !empty($proposal['group_id']) && !$held) {
        $offers = bookingGroup(bookingBlocks($ctx, $booking, ['MOVE_OFFER']));
        if (!$offers || hex($offers[0]['allocation_group_id']) !== $proposal['group_id']) {
            throw new Fault(409, 'لم يعد طلب النقل ساريًا.');
        }
        $plan = bookingSlotSet($ctx, array_replace($booking, ['policy_snapshot' => ['primary_resource_id' => $proposal['primary_resource_id']]]), $offers, [], 'confirm', true);
    } else {
        $plan = bookingSlotSet($ctx, $booking, $old, $data, 'confirm', true);
    }
    if (!$held) {
        $consented = ($proposal['status'] ?? '') === 'ACCEPTED' && ($proposal['expires_at'] ?? '') > $stamp && bookingMovesMatch($plan, $proposal);
        $verifiedGuest = (!$booking['customer_user_id'] || !moduleFlags($ctx->org)['customers']) && filter_var($data['customer_consent'] ?? false, FILTER_VALIDATE_BOOL);
        if (!$consented && !$verifiedGuest) {
            throw new Fault(409, 'اعرض الموعد الجديد وسجّل موافقة العميل قبل نقل الحجز المؤكد.');
        }
    }
    bookingCheckHorizon($plan['from'], $plan['to'], bookingActivePolicy($ctx, $booking), $now);
    bookingCheckOverlap($ctx, $plan['slots'], $stamp, $old[0]['allocation_group_id']);
    $expiry = $held ? min($old[0]['expires_at'], $plan['from']) : null;
    if ($held && $expiry <= $stamp) {
        throw new Fault(409, 'تنتهي المهلة قبل الموعد الجديد.');
    }
    bookingAddBlocks($ctx, $booking, $plan['slots'], $kind, $expiry, 'BOOKING_MOVED');
    bookingReleaseBlocks($ctx, [...$old, ...bookingBlocks($ctx, $booking, ['MOVE_OFFER'])], 'REPLACED', 'BOOKING_MOVED', $stamp);
    unset($meta['move_request'], $meta['cancellation_request']);
    $meta['primary_resource_id'] = $plan['ids'][0];
    $meta['resource_ids'] = $plan['ids'];
    $oldEnd=$booking['event_end_at'];
    $booking = $ctx->db->update('bookings', $booking, [
        'event_start_at' => $plan['from'], 'event_end_at' => $plan['to'], 'display_timezone' => $plan['timezone'],
        'policy_snapshot' => $meta,
    ], $ctx->actor);
    $checklist=$ctx->db->one("SELECT * FROM work_orders WHERE org_id=? AND order_no=? AND state NOT IN ('CLOSED','CANCELLED','DELIVERED')",[bytes($ctx->org['id']),'REQ-'.strtoupper(hex($booking['id']))]);
    if ($checklist && $checklist['due_at']===$oldEnd) $ctx->db->update('work_orders',$checklist,['due_at'=>$plan['to']],$ctx->actor);
    bookingEvent($ctx, $booking, 'booking.move', [
        'reason' => $reason, 'start' => $plan['from'], 'end' => $plan['to'],
    ], 'تغيّر موعد المناسبة');
    return bookingResult($booking, ['expires_at' => $expiry]);
}

function bookingCancellationRequest(Context $ctx, array $booking, array $data): array
{
    bookingState($booking, 'CONFIRMED');
    $reason = label($data['reason'] ?? '', 700, true);
    $meta = bookingMeta($booking);
    if (!empty($meta['cancellation_request'])) {
        throw new Fault(409, 'يوجد طلب إلغاء قيد المراجعة.');
    }
    $meta['cancellation_request'] = ['status' => 'PENDING', 'reason' => $reason, 'requested_at' => utc()];
    $booking = $ctx->db->update('bookings', $booking, ['policy_snapshot' => $meta], $ctx->actor);
    bookingEvent($ctx, $booking, 'booking.changeRequest', ['kind' => 'CANCEL'], 'سُجّل طلب إلغاء الحجز');
    return bookingResult($booking);
}

function bookingCancel(Context $ctx, array $booking, array $data): array
{
    bookingState($booking, 'DRAFT', 'UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD', 'CONFIRMED');
    if ($booking['state'] === 'CONFIRMED') {
        $ctx->must('confirm', $booking['unit_id']);
    }
    $reason = label($data['reason'] ?? '', 700, $booking['state'] === 'CONFIRMED');
    $now = utc();
    bookingReleaseBlocks($ctx, bookingBlocks($ctx, $booking), 'RELEASED', 'BOOKING_CANCELLED', $now);
    $settlement = $ctx->db->one("SELECT id FROM financial_operations WHERE org_id=? AND booking_id=? AND state='POSTED' LIMIT 1",
        [bytes($ctx->org['id']), bytes($booking['id'])]) !== null;
    $meta = bookingMeta($booking);
    unset($meta['alternative'], $meta['move_request']);
    if (!empty($meta['cancellation_request'])) {
        $meta['cancellation_request']['status'] = 'ACCEPTED';
    }
    $booking = $ctx->db->update('bookings', $booking, [
        'state' => 'CANCELLED', 'outcome_code' => $settlement ? 'CANCELLED_SETTLEMENT_REQUIRED' : 'CANCELLED',
        'cancelled_at' => $now, 'policy_snapshot' => $meta,
    ], $ctx->actor);
    $checklist=$ctx->db->one("SELECT * FROM work_orders WHERE org_id=? AND order_no=? AND state NOT IN ('CLOSED','CANCELLED','DELIVERED')",[bytes($ctx->org['id']),'REQ-'.strtoupper(hex($booking['id']))]);
    if ($checklist) {
        require_once __DIR__.'/Operations.php';
        $checklist=$ctx->db->update('work_orders',$checklist,['state'=>'CANCELLED','closed_at'=>$now],$ctx->actor);
        workAudit($ctx,$checklist,'work.cancelled.withBooking',['reason'=>$reason]);
    }
    bookingEvent($ctx, $booking, 'booking.cancel', ['reason' => $reason, 'financial_review' => $settlement], 'أُلغي الحجز');
    return bookingResult($booking);
}

function bookingRunEvent(Context $ctx, array $booking, bool $closing): array
{
    bookingState($booking, $closing ? 'IN_PROGRESS' : 'CONFIRMED');
    $stage = $closing ? 'CLOSE' : 'START';
    $kind = $closing ? 'HANDOVER_CHECK' : 'READINESS_CHECK';
    $kinds = $closing ? "'HANDOVER_CHECK','SUPPLIER_ORDER','INTERNAL_TASK'" : "'READINESS_CHECK'";
    $rows = $ctx->db->all("SELECT w.work_kind, w.state AS work_state, l.state AS line_state, l.is_required, l.check_result
        FROM work_orders w LEFT JOIN work_order_lines l ON l.work_order_id=w.id AND l.org_id=w.org_id
        WHERE w.org_id=? AND w.booking_id=? AND w.work_kind IN ($kinds) AND w.state<>'CANCELLED'",
        [bytes($ctx->org['id']), bytes($booking['id'])]);
    $hasCheck = false;
    $unresolved = false;
    foreach ($rows as $row) {
        if ($row['work_kind'] === $kind) {
            $hasCheck = $hasCheck || $row['line_state'] !== null;
        }
        if ((bool) $row['is_required'] && (!in_array($row['line_state'], ['ACCEPTED', 'CLOSED'], true)
            || ($row['work_kind'] === $kind && !in_array($row['check_result'], ['PASS', 'NA'], true)))) {
            $unresolved = true;
        }
    }
    $policy = bookingActivePolicy($ctx, $booking);
    $requireCheck = !empty($policy[$closing ? 'require_handover_check' : 'require_readiness_check']);
    if (($unresolved || ($requireCheck && !$hasCheck)) && !bookingDecision($ctx, $booking, $stage, null)) {
        throw new Fault(409, $closing ? 'أكمل أعمال المناسبة وفحص التسليم أو سجّل اعتماد استثناء.' : 'أكمل فحص الجاهزية المطلوب قبل بدء المناسبة.');
    }
    $booking = $ctx->db->update('bookings', $booking, [
        'state' => $closing ? 'CLOSED' : 'IN_PROGRESS', ($closing ? 'closed_at' : 'started_at') => utc(),
    ], $ctx->actor);
    if ($closing) {
        financeRecognizeBooking($ctx, $booking);
    }
    bookingEvent($ctx, $booking, $closing ? 'booking.close' : 'booking.start', [],
        $closing ? 'أُقفلت المناسبة' : 'بدأ تنفيذ المناسبة');
    return bookingResult($booking);
}

function bookingLinkClient(Context $ctx, array $booking, array $data): array
{
    requireModule($ctx,'customers');
    bookingState($booking, 'DRAFT', 'UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD', 'CONFIRMED');
    if ($booking['customer_user_id']) {
        throw new Fault(409, 'الحجز مرتبط بحساب عميل بالفعل.');
    }
    $customer = $ctx->db->get('users', requireId($data['customer_user_id'] ?? null));
    if (!$customer || $customer['state'] !== 'ACTIVE') {
        throw new Fault(422, 'حساب العميل المختار غير متاح.');
    }
    $booking = $ctx->db->update('bookings', $booking, ['customer_user_id' => $customer['id']], $ctx->actor);
    bookingEvent($ctx, $booking, 'booking.linkClient', [], 'أُضيف الحجز إلى حسابك');
    return bookingResult($booking);
}

function bookingCalendarAction(Context $ctx, string $name, ?string $id, ?int $version, array $data): array
{
    $ctx->signedIn();
    $now = utc();
    if ($name === 'calendar.block') {
        $ids = bookingResourceIds($data);
        if (!$ids) {
            throw new Fault(422, 'اختر موردًا لحظر الفترة.');
        }
        $items = array_map(static fn($id) => bookingItem($ctx, $id, 'operations', true), $ids);
        $policy = bookingPolicy($ctx, $ctx->unit($items[0]['unit_id']));
        [$from, $to] = bookingInterval($data, $policy['timezone']);
        $reason = label($data['reason'] ?? '', 700, true);
        $slots = bookingSlots($ctx, $items, $from, $to, null, true);
        bookingCheckOverlap($ctx, $slots, $now);
        $rows = bookingAddBlocks($ctx, null, $slots, 'BLACKOUT', null, 'OPERATIONS');
        audit($ctx->db, 'DOMAIN_ACTION', $ctx->org['id'], $items[0]['unit_id'], $ctx->actor,
            ['action' => $name, 'reason' => $reason], ['entity_code' => 'T10', 'entity_id' => $rows[0]['id']]);
        return bookingResult($rows[0]);
    }
    if ($name !== 'calendar.release') {
        throw new Fault(404, 'الإجراء غير موجود.');
    }
    $row = $ctx->record('calendar_blocks', $id);
    $ctx->must('operations', $row['unit_id']);
    bookingVersion($row, $version);
    if ($row['block_kind'] !== 'BLACKOUT' || $row['state'] !== 'ACTIVE') {
        throw new Fault(409, 'اختر حظرًا تشغيليًا ساريًا.');
    }
    $rows = $ctx->db->all("SELECT * FROM calendar_blocks WHERE org_id=? AND allocation_group_id=? AND block_kind='BLACKOUT' AND state='ACTIVE'",
        [bytes($ctx->org['id']), bytes($row['allocation_group_id'])]);
    foreach ($rows as $member) {
        $ctx->must('operations', $member['unit_id']);
    }
    bookingReleaseBlocks($ctx, $rows, 'RELEASED', 'OPERATIONS_RELEASED', $now);
    audit($ctx->db, 'DOMAIN_ACTION', $ctx->org['id'], $row['unit_id'], $ctx->actor,
        ['action' => $name, 'reason' => label($data['reason'] ?? '', 700, false)], ['entity_code' => 'T10', 'entity_id' => $row['id']]);
    return bookingResult($ctx->record('calendar_blocks', $id));
}

function bookingRefreshExpired(Context $ctx): int
{
    $predicate = "org_id=? AND state='ACTIVE' AND block_kind IN ('HOLD','ALTERNATIVE','MOVE_OFFER') AND expires_at<=?";
    if (!$ctx->db->one("SELECT id FROM calendar_blocks WHERE $predicate LIMIT 1", [bytes($ctx->org['id']), utc()])) {
        return 0;
    }
    return $ctx->db->tx($ctx->org['id'], static function () use ($ctx, $predicate) {
        $now = utc();
        $expired = $ctx->db->all("SELECT DISTINCT booking_id, allocation_group_id, block_kind FROM calendar_blocks WHERE $predicate",
            [bytes($ctx->org['id']), $now]);
        foreach ($expired as $group) {
            $booking = $ctx->db->get('bookings', $group['booking_id']);
            if (!$booking || $booking['org_id'] !== $ctx->org['id']) {
                continue;
            }
            $rows = array_values(array_filter(bookingBlocks($ctx, $booking), static fn($row) => $row['allocation_group_id'] === $group['allocation_group_id']));
            bookingReleaseBlocks($ctx, $rows, 'EXPIRED', 'TIME_ELAPSED', $now);
            if (($group['block_kind'] === 'HOLD' && $booking['state'] === 'ON_HOLD')
                || ($group['block_kind'] === 'ALTERNATIVE' && $booking['state'] === 'AWAITING_ALTERNATIVE')) {
                if ($group['block_kind'] === 'HOLD') {
                    bookingRestoreRequest($ctx, $booking, $rows);
                }
                $meta = bookingMeta($booking);
                unset($meta['alternative']);
                $booking = $ctx->db->update('bookings', $booking, ['state' => 'UNDER_REVIEW', 'policy_snapshot' => $meta], $ctx->actor);
                bookingEvent($ctx, $booking, 'booking.expired', ['block_kind' => $group['block_kind']],
                    $group['block_kind'] === 'HOLD' ? 'انتهت مهلة الاحتفاظ' : 'انتهت مهلة الموعد البديل');
            } elseif ($group['block_kind'] === 'MOVE_OFFER') {
                $meta = bookingMeta($booking);
                if (($meta['move_request']['group_id'] ?? null) === hex($group['allocation_group_id'])) {
                    $meta['move_request']['status'] = 'EXPIRED';
                    $ctx->db->update('bookings', $booking, ['policy_snapshot' => $meta], $ctx->actor);
                }
            }
        }
        return count($expired);
    });
}

function bookingDocLines(Context $ctx, array $doc): array
{
    return $ctx->db->all('SELECT * FROM document_lines WHERE org_id=? AND document_id=? ORDER BY line_no',
        [bytes($ctx->org['id']), bytes($doc['id'])]);
}

function bookingDocSource(Context $ctx, array $booking, string $kind, mixed $explicit = null): ?array
{
    if (in_array($kind, ['QUOTE', 'BOOKING_ACK'], true)) {
        if ($explicit) {
            throw new Fault(422, 'نوع الوثيقة لا يدعم ربط وثيقة مصدر.');
        }
        return null;
    }
    $source = null;
    if ($kind === 'INVOICE') {
        $contract = bookingDocument($ctx, $booking, 'CONTRACT');
        if ($contract || !empty(bookingActivePolicy($ctx, $booking)['confirm_with_contract'])) {
            if (!$contract || !bookingAcceptance($ctx, $contract)) {
                throw new Fault(409, 'أصدر العقد وسجّل قبوله قبل إصدار فاتورة الحجز.');
            }
            $source = $contract;
        }
    }
    if (!$source) {
        $quote = bookingDocument($ctx, $booking, 'QUOTE');
        if ($quote && !bookingAcceptance($ctx, $quote)) {
            throw new Fault(409, 'يجب قبول عرض السعر الحالي أولًا.');
        }
        $source = $quote;
    }
    if ($explicit && (!$source || requireId($explicit) !== $source['id'])) {
        throw new Fault(409, 'وثيقة المصدر ليست الإصدار المقبول الجاري لهذا الحجز.');
    }
    return $source;
}

function bookingDocSourceKey(Context $ctx, array $line): string
{
    $first = $line['id'];
    $seen = [$first => true];
    while ($line['source_line_id'] && !isset($seen[$line['source_line_id']])) {
        $parent = $ctx->db->get('document_lines', $line['source_line_id']);
        if (!$parent || $parent['org_id'] !== $ctx->org['id']) {
            break;
        }
        $line = $parent;
        $seen[$line['id']] = true;
    }
    return $line['id'];
}

function bookingDocAlreadyInvoiced(Context $ctx, array $booking): array
{
    $rows = $ctx->db->all("SELECT l.* FROM document_lines l JOIN documents d ON d.org_id=l.org_id AND d.id=l.document_id
        WHERE d.org_id=? AND d.booking_id=? AND d.doc_kind='INVOICE' AND d.state='ISSUED' AND l.source_line_id IS NOT NULL",
        [bytes($ctx->org['id']), bytes($booking['id'])]);
    $billed = [];
    foreach ($rows as $line) {
        $key = bookingDocSourceKey($ctx, $line);
        $billed[$key]['quantity'] = ($billed[$key]['quantity'] ?? 0) + finQuantity($line['quantity']);
        $billed[$key]['amount'] = ($billed[$key]['amount'] ?? 0) + finMoney($line['net_amount'], true);
    }
    return $billed;
}

function bookingDocLineInput(array $line): array
{
    return [
        'source_line_id' => hex($line['source_line_id']), 'item_id' => hex($line['item_id']),
        'description' => $line['description_snapshot'], 'unit_code' => $line['unit_code'], 'line_kind' => $line['line_kind'],
        'quantity' => $line['quantity'], 'unit_price' => $line['unit_price'],
        'discount_amount' => $line['discount_amount'], 'additional_amount' => $line['additional_amount'],
    ];
}

function bookingDocPrepareLines(Context $ctx, array $booking, string $kind, string $currency, ?array $source, ?array $input): array
{
    $sourceLines = $source ? bookingDocLines($ctx, $source) : [];
    $sourceById = array_column($sourceLines, null, 'id');
    $already = $source && $kind === 'INVOICE' ? bookingDocAlreadyInvoiced($ctx, $booking) : [];
    if (!$input && $source) {
        $input = [];
        foreach ($sourceLines as $line) {
            $fields = bookingDocLineInput($line);
            $fields['source_line_id'] = hex($line['id']);
            if ($kind === 'INVOICE') {
                $prior = $already[bookingDocSourceKey($ctx, $line)] ?? ['quantity' => 0, 'amount' => 0];
                $quantity = finQuantity($line['quantity']) - $prior['quantity'];
                if ($quantity <= 0) {
                    continue;
                }
                $remaining = finMoney($line['net_amount'], true) - $prior['amount'];
                $gross = finProduct($quantity, finMoney($line['unit_price'], true));
                $fields['quantity'] = finFormat($quantity, 3);
                $fields['discount_amount'] = finFormat(max(0, $gross - $remaining));
                $fields['additional_amount'] = finFormat(max(0, $remaining - $gross));
            }
            $input[] = $fields;
        }
    } elseif (!$input && $kind !== 'BOOKING_ACK') {
        $input = bookingSuggestedLines($ctx, $booking, $currency);
    }
    $input = array_values($input ?? []);
    if ((count($input) < 1 && $kind !== 'BOOKING_ACK') || count($input) > 120) {
        throw new Fault(422, 'أضف بنودًا صالحة ضمن الرصيد المتاح للوثيقة.');
    }
    $total = 0;
    $bySource = [];
    $lines = [];
    foreach ($input as $index => $fields) {
        if (!is_array($fields)) {
            throw new Fault(422, 'بنود الوثيقة غير صالحة.');
        }
        $from = null;
        if (!empty($fields['source_line_id'])) {
            $from = $sourceById[requireId($fields['source_line_id'])] ?? null;
            if (!$from) {
                throw new Fault(422, 'بند المصدر ليس ضمن الوثيقة المقبولة.');
            }
        } elseif ($source) {
            $desc = trim((string) ($fields['description'] ?? $fields['description_snapshot'] ?? ''));
            $matches = array_values(array_filter($sourceLines, static fn($row) => $row['description_snapshot'] === $desc));
            $from = count($matches) === 1 ? $matches[0] : null;
            if (!$from) {
                throw new Fault(422, 'اختر بنود وثيقة المصدر المقبولة أو اترك البنود لنسخها تلقائيًا.');
            }
        }
        $item = null;
        if (!empty($fields['item_id'])) {
            $item = $ctx->record('catalog_items', $fields['item_id']);
            if ($item['unit_id'] !== $booking['unit_id'] && $item['unit_id'] !== $ctx->org['id']
                && !$ctx->can('documents', $item['unit_id'])) {
                throw new Fault(403, 'بند الكتالوج خارج نطاق إصدار الوثيقة.');
            }
        }
        $amount = finMoney($fields['unit_price'] ?? $from['unit_price'] ?? 0, true);
        $quantity = finQuantity($fields['quantity'] ?? $from['quantity'] ?? 1);
        $gross = finProduct($quantity, $amount);
        $discount = finMoney($fields['discount_amount'] ?? $from['discount_amount'] ?? 0, true);
        $additional = finMoney($fields['additional_amount'] ?? $from['additional_amount'] ?? 0, true);
        if ($discount > $gross) {
            throw new Fault(422, 'خصم البند يتجاوز قيمته.');
        }
        $net = bookingRoundCurrency($ctx, $gross - $discount + $additional, $currency);
        $description = label($fields['description'] ?? $fields['description_snapshot'] ?? $from['description_snapshot'] ?? '', 500);
        $lineKind = strtoupper((string) ($fields['line_kind'] ?? $from['line_kind'] ?? 'HALL_RENT'));
        $unitCode = strtoupper((string) ($fields['unit_code'] ?? $from['unit_code'] ?? 'ITEM'));
        if (!in_array($lineKind, ['HALL_RENT', 'SERVICE', 'DAMAGE', 'FEE', 'OTHER_ALLOWED'], true)
            || !preg_match('/^[A-Z0-9_-]{1,24}$/D', $unitCode)) {
            throw new Fault(422, 'نوع بند الوثيقة أو وحدة الكمية غير صالحين.');
        }
        if ($from) {
            $key = bookingDocSourceKey($ctx, $from);
            $sourceQty = finQuantity($from['quantity']);
            $sourceNet = finMoney($from['net_amount'], true);
            if ($amount !== finMoney($from['unit_price'], true) || $description !== $from['description_snapshot']
                || $lineKind !== $from['line_kind'] || $unitCode !== $from['unit_code']
                || ($item && $item['id'] !== $from['item_id'])) {
                throw new Fault(422, 'سعر ووصف ووحدة البند يجب أن تطابق وثيقة المصدر المقبولة.');
            }
            $bySource[$key]['quantity'] = ($bySource[$key]['quantity'] ?? 0) + $quantity;
            $bySource[$key]['amount'] = ($bySource[$key]['amount'] ?? 0) + $net;
            if ($bySource[$key]['quantity'] + ($already[$key]['quantity'] ?? 0) > $sourceQty
                || $bySource[$key]['amount'] + ($already[$key]['amount'] ?? 0) > $sourceNet) {
                throw new Fault(422, 'بنود الوثيقة تتجاوز المبلغ أو الكمية المتبقية من المصدر.');
            }
            if ($kind === 'CONTRACT' && ($quantity !== $sourceQty || $net !== $sourceNet
                || $discount !== finMoney($from['discount_amount'], true) || $additional !== finMoney($from['additional_amount'], true))) {
                throw new Fault(422, 'العقد الصادر من عرض مقبول يثبت كميات العرض وقيمه.');
            }
        }
        $total += $net;
        if ($total > FIN_MONEY_MAX) {
            throw new Fault(422, 'إجمالي الوثيقة يتجاوز الحد المدعوم.');
        }
        $lines[] = [
            'source_line_id' => $from['id'] ?? null, 'item_id' => $from['item_id'] ?? $item['id'] ?? null,
            'line_no' => $index + 1, 'line_kind' => $lineKind, 'description_snapshot' => $description,
            'unit_code' => $unitCode, 'quantity' => finFormat($quantity, 3), 'unit_price' => finFormat($amount),
            'discount_amount' => finFormat($discount), 'additional_amount' => finFormat($additional), 'net_amount' => finFormat($net),
        ];
    }
    if ($source && $kind === 'CONTRACT' && count($bySource) !== count($sourceLines)) {
        throw new Fault(422, 'أدرج جميع بنود عرض السعر المقبول في العقد.');
    }
    if ($kind === 'INVOICE' && $total <= 0) {
        throw new Fault(422, 'إجمالي الفاتورة يجب أن يكون أكبر من صفر.');
    }
    return [$lines, finFormat($total)];
}

function bookingDocTerms(Context $ctx, array $booking, array $data, ?array $doc): array
{
    $previous = $doc ? bookingMeta($doc, 'terms_snapshot') : [];
    $policy = bookingActivePolicy($ctx, $booking);
    $input = $data['terms'] ?? $data['terms_snapshot'] ?? $previous['terms'] ?? '';
    if (is_array($input)) {
        $input = $input['terms'] ?? $input['text'] ?? '';
    }
    return array_replace($previous, [
        'version' => (string) $policy['version'], 'terms' => label($input, 5000, false),
        'deposit_mode' => $policy['deposit_mode'], 'deposit_value' => $policy['deposit_value'],
        'deposit_required' => $booking['deposit_required'], 'deposit_currency' => $booking['deposit_currency'],
        'confirm_with_contract' => (bool) $policy['confirm_with_contract'],
        'cancellation_terms' => $policy['cancellation_terms'] ?? null,
    ]);
}

function bookingDocParty(Context $ctx, array $booking): array
{
    $customer = $booking['customer_user_id'] ? $ctx->db->get('users', $booking['customer_user_id']) : null;
    $contact = $booking['guest_contact_encrypted'] ? unpackJson(decryptLocal($ctx->db->config, $booking['guest_contact_encrypted'])) : [];
    $primary = bookingMeta($booking)['primary_resource_id'] ?? null;
    $blocks = bookingOrderedGroup(bookingGroup(bookingBlocks($ctx, $booking, ['CONFIRMED', 'HOLD', 'REQUEST'])), $primary);
    $hall = $blocks ? $ctx->db->get('catalog_items', $blocks[0]['resource_id']) : null;
    $branch = $ctx->unit($booking['unit_id']);
    return [
        'version' => '1', 'customer_name' => $contact['name'] ?? $customer['display_name'] ?? '',
        'phone' => $contact['phone'] ?? $customer['phone_e164'] ?? '', 'email' => $contact['email'] ?? $customer['email_normalized'] ?? '',
        'legal_name' => $ctx->org['legal_name'] ?: $ctx->org['display_name'],
        'branch_name' => $branch['display_name'], 'issuer_contact' => bookingMeta($branch, 'public_contact'),
        'hall_name' => $hall['name'] ?? '', 'booking_ref' => $booking['booking_ref'], 'event_type' => $booking['event_type'],
        'event_start_at' => $booking['event_start_at'], 'event_end_at' => $booking['event_end_at'], 'timezone' => $booking['display_timezone'],
    ];
}

function bookingDocValidateBooking(array $booking, string $kind): void
{
    $states = ['UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD', 'CONFIRMED', 'IN_PROGRESS'];
    if ($kind === 'INVOICE') {
        $states[] = 'CLOSED';
    }
    bookingState($booking, ...$states);
}

function bookingDocStore(Context $ctx, array $booking, string $kind, array $data, ?array $draft = null, ?array $previous = null): array
{
    bookingDocValidateBooking($booking, $kind);
    if (array_key_exists('lines', $data) && !is_array($data['lines'])) {
        throw new Fault(422, 'بنود الوثيقة يجب أن تكون قائمة.');
    }
    $source = bookingDocSource($ctx, $booking, $kind, $data['related_doc_id'] ?? $data['source_doc_id'] ?? null);
    $policy = bookingActivePolicy($ctx, $booking);
    $currency = strtoupper((string) ($data['currency_code'] ?? $data['currency'] ?? $source['currency_code'] ?? $draft['currency_code'] ?? $previous['currency_code'] ?? $policy['currency']));
    if (!in_array($currency,MRASIM_CURRENCIES,true) || ($source && $currency !== $source['currency_code'])) {
        throw new Fault(422, 'عملة الوثيقة يجب أن تكون صالحة وتطابق وثيقة المصدر.');
    }
    $input = $data['lines'] ?? null;
    $template = $draft ?? $previous;
    if ($input === null && $template) {
        $input = array_map('bookingDocLineInput', bookingDocLines($ctx, $template));
    }
    [$lines, $amount] = bookingDocPrepareLines($ctx, $booking, $kind, $currency, $source, $input);
    if (array_key_exists('due_at', $data)) {
        $due = $data['due_at'] ? utc(bookingLocalTime($data['due_at'], $booking['display_timezone'])) : null;
    } else {
        $due = $template['due_at'] ?? null;
        if ($previous && $due && $due <= utc()) {
            $due = null;
        }
    }
    if (!$due && $kind === 'QUOTE') {
        $due = utc(time() + 7 * 86400);
    }
    if ($kind === 'QUOTE' && $due <= utc()) {
        throw new Fault(422, 'موعد انتهاء العرض يجب أن يكون في المستقبل.');
    }
    $values = [
        'related_doc_id' => $source['id'] ?? null, 'currency_code' => $currency,
        'total_amount' => $amount, 'due_at' => $due, 'template_version' => '1',
        'party_snapshot' => bookingDocParty($ctx, $booking),
        'terms_snapshot' => bookingDocTerms($ctx, $booking, $data, $template),
    ];
    if ($previous) {
        $values['terms_snapshot']['revision_reason'] = label($data['reason'] ?? '', 700, false);
    }
    if ($draft) {
        $doc = $ctx->db->update('documents', $draft, $values, $ctx->actor);
        $ctx->db->deleteEditableLines('document_lines',$ctx->org['id'],$doc['id'],$ctx->actor);
    } else {
        $doc = $ctx->db->insert('documents', $values + [
            'org_id' => $ctx->org['id'], 'unit_id' => $booking['unit_id'], 'booking_id' => $booking['id'],
            'doc_kind' => $kind, 'state' => 'DRAFT', 'series_id' => $previous['series_id'] ?? newId(),
            'revision_no' => $previous ? (int) $previous['revision_no'] + 1 : 1,
            'previous_doc_id' => $previous['id'] ?? null,
        ], $ctx->actor);
    }
    foreach ($lines as $line) {
        $ctx->db->insert('document_lines', $line + ['org_id' => $ctx->org['id'], 'document_id' => $doc['id']], $ctx->actor);
    }
    audit($ctx->db, 'DOMAIN_ACTION', $ctx->org['id'], $doc['unit_id'], $ctx->actor,
        ['action' => $previous ? 'document.revise' : ($draft ? 'document.edit' : 'document.create'), 'doc_kind' => $kind],
        ['entity_code' => 'T11', 'entity_id' => $doc['id']]);
    return bookingResult($doc);
}

function bookingDocCheckDependents(Context $ctx, array $doc): void
{
    if ($ctx->db->one("SELECT id FROM documents WHERE org_id=? AND related_doc_id=? AND state='ISSUED' LIMIT 1",
        [bytes($ctx->org['id']), bytes($doc['id'])])) {
        throw new Fault(409, 'ترتبط الوثيقة بمعاملة صادرة. عالج المعاملة التابعة قبل تغييرها.');
    }
}

function bookingDocIssuedLineData(array $line): array
{
    return [
        'source_line_id' => hex($line['source_line_id']), 'item_id' => hex($line['item_id']),
        'line_no' => (int) $line['line_no'], 'line_kind' => $line['line_kind'], 'description' => $line['description_snapshot'],
        'unit_code' => $line['unit_code'], 'quantity' => finFormat(finQuantity($line['quantity']), 3),
        'unit_price' => finFormat(finMoney($line['unit_price'], true)), 'discount' => finFormat(finMoney($line['discount_amount'], true)),
        'additional' => finFormat(finMoney($line['additional_amount'], true)), 'net' => finFormat(finMoney($line['net_amount'], true)),
    ];
}

/**
 * Canonicalize JSON objects recursively, preserving list order. MySQL JSON
 * can reorder object members between writes and reads; neither ordering nor
 * storage encoding must alter the integrity fingerprint of an issued document.
 */
function bookingDocCanonicalContent(mixed $value): mixed
{
    if (!is_array($value)) return $value;
    if (!array_is_list($value)) ksort($value, SORT_STRING);
    foreach ($value as $key => $child) $value[$key] = bookingDocCanonicalContent($child);
    return $value;
}

function bookingDocContentDigest(array $doc, array $lines): string
{
    $terms = bookingMeta($doc, 'terms_snapshot');
    $payload = [
        'number' => $doc['document_no'], 'issued_at' => $doc['issued_at'],
        'kind' => $doc['doc_kind'], 'revision' => (int) $doc['revision_no'],
        'due_at' => $doc['due_at'], 'currency' => $doc['currency_code'],
        'total_amount' => finFormat(finMoney($doc['total_amount'], true)),
        'party' => bookingMeta($doc, 'party_snapshot'), 'terms' => $terms,
        'lines' => array_map('bookingDocIssuedLineData', $lines),
    ];
    $version = $terms['content_digest_version'] ?? '1';
    if ($version === '2') {
        $payload = bookingDocCanonicalContent($payload);
    } elseif ($version !== '1') {
        throw new Fault(409, 'إصدار بصمة الوثيقة غير مدعوم.');
    }
    // Version 1 retains the original serialization for existing issued records.
    return hash('sha256', packJson($payload), true);
}

function bookingDocIssue(Context $ctx, array $booking, array $doc): array
{
    if ($doc['state'] !== 'DRAFT') {
        throw new Fault(409, 'الوثيقة الصادرة محفوظة بإصدارها. اختر مسودة للإصدار.');
    }
    bookingDocValidateBooking($booking, $doc['doc_kind']);
    $source = bookingDocSource($ctx, $booking, $doc['doc_kind'], hex($doc['related_doc_id']));
    if (($source['id'] ?? null) !== $doc['related_doc_id']) {
        throw new Fault(409, 'تغيّر مصدر الوثيقة. افتح المسودة وحدّث بنودها.');
    }
    $now = utc();
    if ($doc['doc_kind'] === 'QUOTE' && (!$doc['due_at'] || $doc['due_at'] <= $now)) {
        throw new Fault(422, 'حدّث تاريخ انتهاء عرض السعر قبل الإصدار.');
    }
    $actual = bookingDocLines($ctx, $doc);
    [$checked, $amount] = bookingDocPrepareLines($ctx, $booking, $doc['doc_kind'], $doc['currency_code'], $source, array_map('bookingDocLineInput', $actual));
    if (count($checked) !== count($actual)) {
        throw new Fault(409, 'بنود المسودة تغيّرت. أعد حفظ الوثيقة قبل الإصدار.');
    }
    for ($i = 0; $i < count($checked); $i++) {
        if (bookingDocIssuedLineData($actual[$i]) !== bookingDocIssuedLineData($checked[$i])) {
            throw new Fault(409, 'بنود المسودة أو سياسة التقريب تغيّرت. أعد حفظها قبل الإصدار.');
        }
    }
    $previous = $doc['previous_doc_id'] ? $ctx->db->get('documents', $doc['previous_doc_id']) : null;
    if ($previous) {
        if ($previous['state'] !== 'ISSUED' || $previous['series_id'] !== $doc['series_id']) {
            throw new Fault(409, 'الإصدار السابق تغيّر أثناء المراجعة.');
        }
        bookingDocCheckDependents($ctx, $previous);
    }
    $unit = $ctx->unit($doc['unit_id']);
    $timezone = bookingPolicy($ctx, $unit)['timezone'];
    $year = (int) substr(clockAt($now, $timezone), 0, 4);
    $sequence = 1 + (int) ($ctx->db->one('SELECT MAX(number_seq) AS n FROM documents WHERE org_id=? AND unit_id=? AND doc_kind=? AND issuer_year=?',
        [bytes($ctx->org['id']), bytes($doc['unit_id']), $doc['doc_kind'], $year])['n'] ?? 0);
    $prefix = ['BOOKING_ACK' => 'ACK', 'QUOTE' => 'QT', 'CONTRACT' => 'CT', 'INVOICE' => 'INV'][$doc['doc_kind']];
    $number = sprintf('%s-%s-%d-%06d', $prefix, $unit['unit_code'], $year, $sequence);
    $party = bookingDocParty($ctx, $booking);
    $terms = bookingDocTerms($ctx, $booking, [], $doc);
    $terms['currency_code'] = $doc['currency_code'];
    $terms['content_digest_version'] = '2';
    $digest = bookingDocContentDigest(array_replace($doc, [
        'document_no' => $number, 'issued_at' => $now, 'party_snapshot' => $party,
        'terms_snapshot' => $terms, 'total_amount' => $amount,
    ]), $actual);
    $doc = $ctx->db->update('documents', $doc, [
        'state' => 'ISSUED', 'issuer_year' => $year, 'number_seq' => $sequence, 'document_no' => $number,
        'issued_at' => $now, 'party_snapshot' => $party, 'terms_snapshot' => $terms,
        'total_amount' => $amount, 'content_digest' => $digest,
    ], $ctx->actor);
    if ($previous) {
        $ctx->db->update('documents', $previous, ['state' => 'SUPERSEDED'], $ctx->actor);
    }
    if ($doc['doc_kind'] === 'INVOICE') {
        invoicePosting($ctx, $doc);
        if ($booking['state'] === 'CLOSED') {
            finRecognizeInvoice($ctx, $booking, $doc);
        }
    }
    $title = ['BOOKING_ACK' => 'صدر إشعار طلب الحجز', 'QUOTE' => 'صدر عرض السعر', 'CONTRACT' => 'صدر عقد المناسبة', 'INVOICE' => 'صدرت فاتورة الحجز'][$doc['doc_kind']];
    $event = audit($ctx->db, 'DOMAIN_ACTION', $ctx->org['id'], $doc['unit_id'], $ctx->actor,
        ['action' => 'document.issue', 'document_no' => $number, 'doc_kind' => $doc['doc_kind']],
        ['entity_code' => 'T11', 'entity_id' => $doc['id']]);
    bookingNotify($ctx, $booking, $event, 'DOCUMENT_ISSUED', $title, ['document_id' => hex($doc['id']), 'document_no' => $number]);
    return bookingResult($doc, ['document_no' => $number]);
}

function bookingDocAccept(Context $ctx, array $booking, array $doc, array $data): array
{
    bookingDocValidateBooking($booking, $doc['doc_kind']);
    if ($doc['state'] !== 'ISSUED' || !$doc['content_digest'] || !in_array($doc['doc_kind'], ['QUOTE', 'CONTRACT'], true)) {
        throw new Fault(409, 'اختر إصدار العرض أو العقد الجاري لقبوله.');
    }
    if ((bookingMeta($doc, 'terms_snapshot')['content_digest_version'] ?? '1') === '2' &&
        !hash_equals($doc['content_digest'], bookingDocContentDigest($doc, bookingDocLines($ctx, $doc)))) {
        throw new Fault(409, 'بصمة محتوى الوثيقة غير مطابقة؛ لا يمكن اعتماد الإصدار.');
    }
    if ($existing = bookingAcceptance($ctx, $doc)) {
        return bookingResult($doc, ['accepted_at' => $existing['decided_at']]);
    }
    $now = utc();
    if ($doc['due_at'] && $doc['due_at'] <= $now) {
        throw new Fault(409, 'انتهت مدة قبول هذا الإصدار.');
    }
    $actor = $ctx->signedIn();
    $maker = str_starts_with($doc['created_actor'], 'user:') ? refId(substr($doc['created_actor'], 5)) : null;
    $reason = label($data['reason'] ?? $data['note'] ?? '', 700, false);
    $evidence = null;
    if (!empty($data['attachment_id'])) {
        $file = $ctx->record('attachments', $data['attachment_id']);
        if ($file['target_document_id'] !== $doc['id'] || $file['state'] !== 'CLEAN') {
            throw new Fault(422, 'لا يوجد إثبات صالح مربوط بإصدار الوثيقة.');
        }
        $evidence = hex($file['id']);
    }
    $ctx->db->insert('approvals', [
        'org_id' => $ctx->org['id'], 'unit_id' => $doc['unit_id'], 'target_document_id' => $doc['id'],
        'decision_kind' => $doc['doc_kind'] === 'QUOTE' ? 'QUOTE_ACCEPT' : 'DOCUMENT_APPROVAL',
        'chain_id' => newId(), 'step_no' => 1, 'attempt_no' => 1, 'is_final_step' => 1,
        'target_version' => $doc['row_version'], 'subject_digest' => $doc['content_digest'],
        'policy_snapshot' => ['version' => '1', 'acceptance' => $ctx->owns($booking) ? 'CUSTOMER' : 'STAFF_RECORD'],
        'request_summary' => ['document_no' => $doc['document_no'], 'document_kind' => $doc['doc_kind'], 'evidence_id' => $evidence],
        'requested_by_user_id' => $maker, 'decided_by_user_id' => $actor['id'], 'state' => 'APPROVED',
        'authorized_amount' => $doc['total_amount'], 'currency_code' => $doc['currency_code'],
        'decided_at' => $now, 'reason' => $reason ?: null,
    ], $ctx->actor);
    if ($booking['state'] === 'ON_HOLD' && ($doc['doc_kind'] === 'CONTRACT' || !bookingDocument($ctx, $booking, 'CONTRACT'))) {
        [$amount, $currency] = bookingDeposit($ctx, $booking, bookingActivePolicy($ctx, $booking), $doc);
        if ($amount !== finFormat(finMoney($booking['deposit_required'] ?? 0, true)) || $currency !== $booking['deposit_currency']) {
            $booking = $ctx->db->update('bookings', $booking, ['deposit_required' => $amount, 'deposit_currency' => $currency], $ctx->actor);
        }
    }
    $event = audit($ctx->db, 'DOMAIN_ACTION', $ctx->org['id'], $doc['unit_id'], $ctx->actor,
        ['action' => 'document.accept', 'document_no' => $doc['document_no']],
        ['entity_code' => 'T11', 'entity_id' => $doc['id']]);
    bookingNotify($ctx, $booking, $event, 'DOCUMENT_ACCEPTED', 'سُجّل قبول الوثيقة', ['document_id' => hex($doc['id']), 'document_no' => $doc['document_no']]);
    return bookingResult($doc, ['accepted_at' => $now]);
}

function bookingDocAction(Context $ctx, string $name, ?string $id, ?int $version, array $data): array
{
    $ctx->signedIn();
    if ($name === 'document.create') {
        $booking = $ctx->record('bookings', $data['booking_id'] ?? null);
        $ctx->must('documents', $booking['unit_id']);
        $kind = strtoupper((string) ($data['doc_kind'] ?? ''));
        if (!in_array($kind, ['BOOKING_ACK', 'QUOTE', 'CONTRACT', 'INVOICE'], true)) {
            throw new Fault(422, 'نوع وثيقة الحجز غير صالح.');
        }
        if ($kind !== 'INVOICE' && $ctx->db->one("SELECT id FROM documents WHERE org_id=? AND booking_id=? AND doc_kind=? AND state IN ('DRAFT','ISSUED') LIMIT 1",
            [bytes($ctx->org['id']), bytes($booking['id']), $kind])) {
            throw new Fault(409, 'توجد وثيقة جارية من هذا النوع. افتحها للتحرير أو إنشاء مراجعة.');
        }
        return bookingDocStore($ctx, $booking, $kind, $data);
    }
    $doc = $ctx->record('documents', $id);
    if (!$doc['booking_id']) {
        throw new Fault(404, 'وثيقة الحجز غير متاحة.');
    }
    $booking = $ctx->record('bookings', hex($doc['booking_id']));
    if ($name !== 'document.accept' || !$ctx->owns($booking)) {
        $ctx->must('documents', $doc['unit_id']);
    }
    bookingVersion($doc, $version);
    $kind = $doc['doc_kind'];
    if (!in_array($kind, ['BOOKING_ACK', 'QUOTE', 'CONTRACT', 'INVOICE'], true)) {
        throw new Fault(409, 'تدار الوثيقة من سجلها المالي المثبّت.');
    }
    if ($name === 'document.edit') {
        if ($doc['state'] !== 'DRAFT') {
            throw new Fault(409, 'تحرير الوثيقة متاح أثناء المسودة.');
        }
        return bookingDocStore($ctx, $booking, $kind, $data, $doc);
    }
    if ($name === 'document.issue') {
        return bookingDocIssue($ctx, $booking, $doc);
    }
    if ($name === 'document.accept') {
        return bookingDocAccept($ctx, $booking, $doc, $data);
    }
    if ($name === 'document.revise') {
        if ($doc['state'] === 'DRAFT') {
            return bookingDocStore($ctx, $booking, $kind, $data, $doc);
        }
        if ($doc['state'] !== 'ISSUED' || $kind === 'INVOICE') {
            throw new Fault(409, 'اختر عرضًا أو عقدًا صادرًا للمراجعة. تصحح الفاتورة الصادرة بإشعار دائن من المالية.');
        }
        bookingDocCheckDependents($ctx, $doc);
        $latest = $ctx->db->one('SELECT MAX(revision_no) AS n FROM documents WHERE org_id=? AND series_id=?',
            [bytes($ctx->org['id']), bytes($doc['series_id'])]);
        if ((int) ($latest['n'] ?? 0) !== (int) $doc['revision_no']) {
            throw new Fault(409, 'توجد مراجعة أحدث من هذا الإصدار.');
        }
        return bookingDocStore($ctx, $booking, $kind, $data, null, $doc);
    }
    if ($name === 'document.void') {
        if (!in_array($doc['state'], ['DRAFT', 'ISSUED'], true) || ($kind === 'INVOICE' && $doc['state'] === 'ISSUED')) {
            throw new Fault(409, 'الوثيقة المثبتة تعالج وفق مسار التصحيح المالي.');
        }
        bookingDocCheckDependents($ctx, $doc);
        $reason = label($data['reason'] ?? '', 700, true);
        $doc = $ctx->db->update('documents', $doc, ['state' => 'VOIDED'], $ctx->actor);
        audit($ctx->db, 'DOMAIN_ACTION', $ctx->org['id'], $doc['unit_id'], $ctx->actor,
            ['action' => 'document.void', 'reason' => $reason], ['entity_code' => 'T11', 'entity_id' => $doc['id']]);
        return bookingResult($doc);
    }
    throw new Fault(404, 'الإجراء غير موجود.');
}

function bookingAction(Context $ctx, string $name, ?string $idHex, ?int $version, array $data): array
{
    $ctx->signedIn();
    if (str_starts_with($name, 'calendar.')) {
        return bookingCalendarAction($ctx, $name, $idHex, $version, $data);
    }
    if (str_starts_with($name, 'document.')) {
        return bookingDocAction($ctx, $name, $idHex, $version, $data);
    }
    if ($name === 'booking.create') {
        $session = $ctx->sessionInfo();
        if ($session['supplier'] && !$session['staff']) {
            throw new Fault(403, 'حساب المورد مخصص لتنفيذ التكليفات.');
        }
        return bookingDraft($ctx, $data);
    }
    $booking = $ctx->record('bookings', $idHex);
    $permission = match ($name) {
        'booking.confirm', 'booking.move' => 'confirm',
        'booking.start', 'booking.close' => 'operations',
        'booking.approve' => 'approve',
        default => 'bookings',
    };
    $staff = $ctx->can($permission, $booking['unit_id']);
    $owns = $ctx->owns($booking);
    if ($name === 'booking.changeRequest') {
        if (!$owns) {
            throw new Fault(403, 'طلب التغيير متاح لصاحب الحجز.');
        }
    } elseif (!$staff && !($owns && in_array($name, ['booking.edit', 'booking.submit', 'booking.respond', 'booking.cancel'], true))) {
        $ctx->must($permission, $booking['unit_id']);
    }
    bookingVersion($booking, $version);
    if ($name === 'booking.edit') {
        bookingState($booking, 'DRAFT');
        return bookingDraft($ctx, $data, $booking);
    }
    return match ($name) {
        'booking.submit' => bookingSubmit($ctx, $booking, $staff),
        'booking.review', 'booking.unavailable' => bookingReview($ctx, $booking, $name, $data),
        'booking.alternative' => bookingOffer($ctx, $booking, $data, false),
        'booking.respond' => bookingRespond($ctx, $booking, $data, $staff),
        'booking.changeRequest' => strtoupper((string) ($data['kind'] ?? 'MOVE')) === 'CANCEL'
            ? bookingCancellationRequest($ctx, $booking, $data) : bookingOffer($ctx, $booking, $data, true),
        'booking.hold' => bookingHold($ctx, $booking),
        'booking.release' => bookingRelease($ctx, $booking),
        'booking.approve' => bookingApprove($ctx, $booking, $data),
        'booking.confirm' => bookingConfirm($ctx, $booking),
        'booking.move' => bookingMove($ctx, $booking, $data),
        'booking.cancel' => bookingCancel($ctx, $booking, $data),
        'booking.start', 'booking.close' => bookingRunEvent($ctx, $booking, $name === 'booking.close'),
        'booking.linkClient' => bookingLinkClient($ctx, $booking, $data),
        default => throw new Fault(404, 'الإجراء غير موجود.'),
    };
}

<?php
declare(strict_types=1);

require_once __DIR__ . '/Auth.php';
require_once __DIR__ . '/Finance.php';

const MRASIM_DEMO_PASSWORD = 'Mrasim-demo-2026!';

function initializeMrasim(Database $db, array $owner, string $orgName, bool $demo, array $setup = []): array
{
    $actor = $demo ? 'setup:demo' : 'setup:install';
    $zone = (string) $db->config['timezone'];
    new DateTimeZone($zone);
    $currency = (string) $db->config['currency'];
    $slug = (string) $db->config['public_slug'];
    if (!in_array($currency,MRASIM_CURRENCIES,true) || preg_match('/\A[a-z0-9][a-z0-9-]{0,79}\z/', $slug) !== 1) {
        throw new RuntimeException('Set a valid currency code and public slug.');
    }
    $id = newId();
    return $db->tx(null, function () use ($db, $owner, $orgName, $demo, $actor, $zone, $currency, $slug, $id, $setup): array {
        $existing = $db->one("SELECT * FROM org_units WHERE unit_kind = 'ORG' AND public_slug = ?", [$slug]);
        if ($existing !== null) {
            if ((bool) (unpackJson($existing['booking_policy'])['is_demo'] ?? false) !== $demo) {
                throw new RuntimeException('The selected organization belongs to a different installation mode.');
            }
            return ['id' => hex($existing['id']), 'created' => false];
        }
        $policy = [
            'version' => '1', 'hold_minutes' => 120, 'min_notice_minutes' => 0, 'max_future_days' => 730,
            'deposit_mode' => $demo ? 'PERCENT' : 'NONE', 'deposit_value' => $demo ? 25 : 0,
            'deposit_currency' => $currency, 'confirm_with_contract' => $demo, 'is_demo' => $demo,
        ];
        if ($demo || isset($setup['modules'])) {
            $policy['modules'] = $demo ? ['customers'=>true,'suppliers'=>true] : $setup['modules'];
        }
        $contact = $demo ? [
            'display_phone' => '+967700000001', 'display_email' => 'hello@mrasim.test', 'address_text' => 'تعز، اليمن',
            'tagline' => 'لقاءات جميلة وذكريات لا تُنسى',
        ] : [];
        if (!empty($setup['logo'])) $contact['logo'] = $setup['logo'];
        if (!empty($setup['mode'])) $policy['deployment_mode'] = $setup['mode'];
        $org = $db->insert('org_units', [
            'id' => $id, 'org_id' => $id, 'unit_kind' => 'ORG', 'unit_code' => 'LULUAH',
            'display_name' => $orgName, 'legal_name' => $orgName, 'public_slug' => $slug,
            'public_listing' => (int)($policy['modules']['customers'] ?? $demo), 'state' => 'ACTIVE', 'timezone_name' => $zone, 'default_currency' => $currency,
            'hold_minutes' => 120, 'public_contact' => $contact, 'booking_policy' => $policy,
            'approval_policy' => ['version' => 1, 'separate_maker_reviewer_executor' => true],
            'currency_policy' => ['version' => 1, 'currencies' => [
                $currency => ['precision' => 2, 'rounding_mode' => 'HALF_UP'],
                'YER-NEW' => ['precision' => 2, 'rounding_mode' => 'HALF_UP'],
                'USD' => ['precision' => 2, 'rounding_mode' => 'HALF_UP'],
                'SAR' => ['precision' => 2, 'rounding_mode' => 'HALF_UP'],
            ]],
        ], $actor);
        $keys=recovery48Keys(new Context($db,$slug));
        $org=$db->update('org_units',$org,['runtime_policy'=>['recovery_public'=>[
            'org'=>hex($id),'org_box'=>recovery48Encode($keys['box_public']),'org_sign'=>recovery48Encode($keys['sign_public'])
        ]]],$actor);
        $user = mrasimSeedUser($db, $owner['email'], $owner['name'], $owner['password'], $demo, $actor);
        $ownerRole = mrasimSeedRole($db, $id, 'OWNER', 'مدير المنشأة', 'STAFF', ['*'], $actor, true);
        mrasimSeedGrant($db, $id, $id, $user['id'], $ownerRole, $actor);
        if (!$demo && $setup) {
            $db->insert('org_units',['org_id'=>$id,'parent_id'=>$id,'unit_kind'=>'BRANCH','unit_code'=>$setup['branch_code']??'BR-001','display_name'=>$setup['branch'],'state'=>'ACTIVE','public_listing'=>(int)($policy['modules']['customers'] ?? $demo),'public_contact'=>['address_text'=>$setup['city']??'']],$actor);
            if (!empty($setup['force_password'])) {
                $credential=authCredential($db,$user['id'],'PASSWORD');
                $db->update('auth_records',$credential,['public_metadata'=>['must_change_password'=>true]],$actor);
            }
        }
        if ($demo) {
            (new MrasimDemo($db, $org, $user))->populate($policy);
        }
        audit($db, 'MIGRATION_EVENT', $id, $id, $actor, ['action' => $demo ? 'demo.install' : 'schema.install', 'table_count' => count(MRASIM_ENTITIES)]);
        return ['id' => hex($id), 'created' => true];
    });
}

function mrasimSeedUser(Database $db, string $email, string $name, string $password, bool $verified, string $actor): array
{
    $existing = $db->one('SELECT * FROM users WHERE email_normalized = ?', [$email]);
    if ($existing !== null) {
        throw new RuntimeException('The account email is already in use.');
    }
    $user = $db->insert('users', [
        'display_name' => $name, 'email_normalized' => $email, 'email_verified_at' => $verified ? utc() : null,
        'state' => 'ACTIVE', 'notification_preferences' => ['version' => 1, 'app' => true, 'email' => false],
    ], $actor);
    authSetPassword($db, $user['id'], $password, $actor);
    return $user;
}

function mrasimSeedRole(Database $db, string $org, string $code, string $name, string $audience, array $permissions,
    string $actor, bool $protected = false): array
{
    $role = $db->insert('roles', [
        'org_id' => $org, 'role_code' => $code, 'label' => $name, 'audience' => $audience,
        'scope_allowed' => 'WITH_SUBTREE', 'unit_kind_allowed' => 'BOTH',
        'state' => 'ACTIVE', 'is_protected' => (int) $protected,
    ], $actor);
    foreach ($permissions as $permission) {
        $db->insert('role_permissions', [
            'org_id' => $org, 'role_id' => $role['id'], 'permission_code' => $permission, 'state' => 'ENABLED',
        ], $actor);
    }
    return $role;
}

function mrasimSeedGrant(Database $db, string $org, string $unit, string $user, array $role, string $actor, ?string $supplier = null): void
{
    $db->insert('role_grants', [
        'org_id' => $org, 'unit_id' => $unit, 'user_id' => $user, 'role_id' => $role['id'], 'audience' => $role['audience'],
        'supplier_id' => $supplier, 'scope_mode' => 'SUBTREE', 'valid_from' => utc(), 'state' => 'ACTIVE',
    ], $actor);
}

final class MrasimDemo
{
    private string $orgId;
    private string $currency;
    private string $zone;
    private DateTimeImmutable $today;
    private array $branches = [];
    private array $halls = [];
    private array $customers = [];
    private array $suppliers = [];
    private array $users = [];
    private array $bookings = [];
    private array $docCounters = [];
    private const ACTOR = 'setup:demo';

    public function __construct(private Database $db, private array $org, private array $owner)
    {
        $this->orgId = $org['id'];
        $this->currency = $org['default_currency'];
        $this->zone = $org['timezone_name'];
        $this->today = new DateTimeImmutable('today', new DateTimeZone($this->zone));
    }

    public function populate(array $policy): void
    {
        $this->branchesAndCatalog();
        $this->identities();

        $cases = [
            [2, 0, 'CONFIRMED', 0, 'WEDDING'], [3, 2, 'UNDER_REVIEW', 0, 'WEDDING'],
            [5, 4, 'UNDER_REVIEW', null, 'FAMILY'], [8, 1, 'ON_HOLD', 0, 'ENGAGEMENT'],
            [10, 3, 'AWAITING_ALTERNATIVE', 0, 'WEDDING'], [12, 5, 'DRAFT', 0, 'FAMILY'],
            [16, 2, 'CONFIRMED', null, 'GRADUATION'], [19, 3, 'ON_HOLD', null, 'WEDDING'],
            [23, 5, 'UNDER_REVIEW', null, 'GRADUATION'], [24, 0, 'CONFIRMED', null, 'WEDDING'],
            [29, 2, 'UNDER_REVIEW', null, 'WEDDING'], [32, 1, 'CONFIRMED', null, 'FAMILY'],
            [0, 3, 'CONFIRMED', null, 'FAMILY'], [1, 4, 'UNDER_REVIEW', null, 'ENGAGEMENT'],
            [-1, 0, 'CLOSED', null, 'WEDDING'], [-3, 2, 'CLOSED', null, 'WEDDING'],
            [-4, 4, 'CLOSED', null, 'GRADUATION'], [-5, 5, 'CANCELLED', null, 'FAMILY'],
            [-7, 0, 'CLOSED', 0, 'ENGAGEMENT'], [-8, 1, 'CLOSED', null, 'FAMILY'],
            [-9, 3, 'CLOSED', null, 'WEDDING'], [-10, 2, 'UNAVAILABLE', null, 'WEDDING'],
            [-12, 4, 'CLOSED', null, 'GRADUATION'], [-14, 2, 'CLOSED', null, 'WEDDING'],
            [-16, 1, 'CLOSED', null, 'ENGAGEMENT'], [-17, 3, 'CLOSED', null, 'WEDDING'],
            [-20, 5, 'CLOSED', null, 'FAMILY'], [-23, 0, 'CLOSED', null, 'WEDDING'],
            [-24, 4, 'CANCELLED', null, 'FAMILY'], [-26, 2, 'CLOSED', null, 'GRADUATION'],
            [-29, 3, 'CLOSED', null, 'WEDDING'], [-30, 5, 'CLOSED', null, 'FAMILY'],
            [-32, 1, 'CLOSED', null, 'ENGAGEMENT'], [-35, 0, 'CLOSED', null, 'WEDDING'],
            [-38, 4, 'CLOSED', null, 'FAMILY'], [-42, 2, 'CLOSED', null, 'WEDDING'],
        ];
        foreach ($cases as $number => [$day, $hall, $state, $customer, $type]) {
            $this->bookings[] = $this->booking($policy, $number + 1, $day, $hall, $state, $customer, $type);
        }
        $this->blackout();
        $this->work();
        $this->pendingFinance();
        $this->notices();
    }

    private function row(string $table, array $data): array
    {
        return $this->db->insert($table, ['org_id' => $this->orgId] + $data, self::ACTOR);
    }

    private function at(int $day, int $hour = 14, int $minute = 0): string
    {
        return utc($this->today->modify("$day days")->setTime($hour, $minute)->getTimestamp());
    }

    private function branchesAndCatalog(): void
    {
        $branches = [
            ['HAWBAN', 'فرع الحوبان', 'الشارع الرئيسي، الحوبان', 'hall'],
            ['RIFAI', 'فرع الرفاعي', 'منطقة الرفاعي، تعز', 'royal'],
            ['KHASHABA', 'فرع الخشبة', 'الطريق الرئيسي، الخشبة', 'garden'],
        ];
        foreach ($branches as $number => [$code, $name, $address, $photo]) {
            $this->branches[] = $this->row('org_units', [
                'parent_id' => $this->orgId, 'unit_kind' => 'BRANCH', 'unit_code' => $code,
                'display_name' => $name, 'public_listing' => 1, 'state' => 'ACTIVE', 'created_at' => $this->at(-90 + $number),
                'public_contact' => [
                    'address_text' => $address, 'display_phone' => '+96770000000' . ($number + 2),
                    'area' => 'تعز', 'photo' => $photo,
                ],
            ]);
        }

        $halls = [
            ['القاعة ١', 'ROYAL', 420, 280000, 'hall', 'قاعة بلمسات كلاسيكية وثريات دافئة، مع منصة رئيسية ومساحة مستقلة للاستقبال.'],
            ['القاعة ٢', 'FAMILY', 180, 155000, 'royal', 'تصميم حميم للمناسبات العائلية، مع ممر واسع نحو الكوشة وإضاءة قابلة للتنسيق.'],
            ['القاعة ١', 'GRAND', 650, 315000, 'banquet', 'مساحة واسعة بترتيبات جلوس مرنة للمناسبات الكبيرة ومناطق مخصصة للبوفيه والدخول.'],
            ['القاعة ٢', 'ROYAL', 310, 240000, 'table', 'قاعة بطابع هادئ وطاولات مرنة تناسب استقبال الضيوف والعشاء.'],
            ['القاعة ١', 'GARDEN', 250, 210000, 'garden', 'جلسات مفتوحة وتنسيق طاولات في الهواء الطلق بحسب احتياجات المناسبة.'],
            ['القاعة ٢', 'FAMILY', 130, 125000, 'reception', 'مساحة دافئة للمناسبات الصغيرة مع ضيافة خفيفة وتنسيق مداخل وطاولات.'],
        ];
        foreach ($halls as $number => [$name, $category, $capacity, $price, $photo, $description]) {
            $branch = $this->branches[intdiv($number, 2)];
            $this->halls[] = $this->row('catalog_items', [
                'unit_id' => $branch['id'], 'name' => $name, 'item_kind' => 'HALL',
                'item_code' => sprintf('HALL-%02d', $number + 1), 'state' => 'ACTIVE', 'is_public' => 1,
                'published_at' => $this->at(-80), 'created_at' => $this->at(-80),
                'capacity' => $capacity, 'description' => $description, 'base_price' => $price,
                'location_label' => 'تعز · ' . $branch['display_name'], 'setup_minutes' => 45, 'cleanup_minutes' => 30,
                'currency_code' => $this->currency, 'price_unit' => 'FIXED',
                'price_rules' => ['version' => 1, 'photo' => $photo, 'category' => $category],
            ]);
        }
        $this->row('catalog_items', [
            'unit_id' => $this->branches[0]['id'], 'parent_id' => $this->halls[0]['id'], 'name' => 'جناح الاستقبال',
            'item_kind' => 'HALL_SECTION', 'item_code' => 'SEC-01', 'state' => 'ACTIVE', 'capacity' => 60,
            'setup_minutes' => 20, 'cleanup_minutes' => 20, 'description' => 'جناح مستقل في القاعة الأولى للاستقبال.',
        ]);
        $services = [
            ['الضيافة العربية', 'FOOD', 'EXTRA', 25000, 1, 'table', 'قهوة عربية وتمر مع تقديم للضيوف.'],
            ['بوفيه مفتوح', 'FOOD', 'EXTRA', 2200, 650, 'banquet', 'بوفيه مع طاقم خدمة، ويُحتسب حسب عدد الضيوف.'],
            ['تصوير نسائي', 'PHOTO', 'EXTRA', 65000, 1, 'romance', 'تغطية فوتوغرافية لمدة أربع ساعات.'],
            ['ساعة تصوير إضافية', 'PHOTO', 'EXTRA', 15000, 4, 'ceremony', 'تمديد تغطية التصوير حسب الوقت المطلوب.'],
            ['كوشة كلاسيكية', 'DECOR', 'EXTRA', 48000, 1, 'reception', 'تنسيق لمنصة المناسبة بألوان متناسقة.'],
            ['تنسيق ورد طبيعي للطاولات', 'DECOR', 'EXTRA', 7500, 50, 'garden', 'تنسيق ورد طبيعي حسب عدد الطاولات.'],
            ['الصوت والإضاءة', 'LIGHTING', 'EXTRA', 55000, 1, 'royal', 'صوت وإضاءة للقاعة خلال الفترة المحددة.'],
            ['ليلة ورد', 'PACKAGE', 'PACKAGE', 59000, 1, 'garden', 'تنسيق ناعم للمناسبات العائلية مع ضيافة عربية وكوشة كلاسيكية.'],
            ['فرحة العمر', 'PACKAGE', 'PACKAGE', 110000, 1, 'reception', 'ضيافة وتصوير نسائي وكوشة كلاسيكية.'],
            ['الليلة الملكية', 'OFFER', 'OFFER', 150000, 1, 'royal', 'تجهيزات متكاملة: الضيافة والتصوير والكوشة والصوت والإضاءة.'],
        ];
        foreach ($this->branches as $branch) {
            foreach ($services as $number => [$name, $category, $offering, $price, $maximum, $photo, $description]) {
                $this->row('catalog_items', [
                    'unit_id' => $branch['id'], 'name' => $name, 'item_kind' => 'SERVICE',
                    'item_code' => sprintf('SRV-%02d', $number + 1), 'state' => 'ACTIVE', 'is_public' => 1,
                    'published_at' => $this->at(-60), 'created_at' => $this->at(-60),
                    'description' => $description, 'base_price' => $price, 'currency_code' => $this->currency, 'price_unit' => 'ITEM',
                    'price_rules' => compact('category', 'photo', 'offering', 'maximum') + ['version' => 1],
                ]);
            }
        }
    }

    private function identities(): void
    {
        foreach ([
            'finance' => 'المحاسب التجريبي', 'reviewer' => 'المراجع التجريبي',
            'supplier' => 'مندوب الضيافة التجريبي', 'client' => 'سارة أحمد',
        ] as $key => $name) {
            $this->users[$key] = mrasimSeedUser($this->db, "$key@mrasim.test", $name, MRASIM_DEMO_PASSWORD, true, self::ACTOR);
        }
        $this->customers = [$this->users['client']];
        foreach (['أحمد الحكيمي', 'مريم السقاف', 'منى القباطي', 'سالم الصبري', 'نجلاء عبد الله', 'حسام المقطري'] as $index => $name) {
            $this->customers[] = $this->db->insert('users', [
                'display_name' => $name, 'email_normalized' => 'sample-' . ($index + 1) . '@mrasim.test',
                'phone_e164' => '+96770000100' . ($index + 1), 'state' => 'ACTIVE',
            ], self::ACTOR);
        }
        $suppliers = [
            ['فريق الضيافة الأول', ['FOOD'], $this->orgId, 'توريد البوفيه والضيافة العربية.'],
            ['فريق التوثيق النسائي', ['PHOTOGRAPHY'], $this->orgId, 'تغطية وتصوير المناسبات.'],
            ['مشغل تنسيق المناسبات', ['EVENT_CONTRACTOR'], $this->branches[0]['id'], 'تنسيق المنصة والطاولات.'],
            ['فريق التجهيز السمعي والبصري', ['EQUIPMENT'], $this->orgId, 'توريد الصوت والإضاءة وتركيبها.'],
        ];
        foreach ($suppliers as $index => [$name, $tags, $unit, $description]) {
            $this->suppliers[] = $this->row('suppliers', [
                'managing_unit_id' => $unit, 'supplier_code' => sprintf('SUP-%02d', $index + 1), 'supplier_name' => $name,
                'service_tags' => $tags, 'state' => 'ACTIVE', 'business_contact' => [
                    'phone' => '+96770000200' . ($index + 1), 'email' => 'partner-' . ($index + 1) . '@mrasim.test',
                ],
                'terms_summary' => $description, 'beneficiary_ref' => 'DEMO-ONLY-' . ($index + 1),
                'beneficiary_mask' => 'حساب تجريبي •••• 00' . ($index + 1),
                'beneficiary_version' => 1, 'beneficiary_verified_at' => $this->at(-48),
            ]);
        }

        $roleDefinitions = [
            ['finance', 'FINANCE', 'المحاسبة', 'STAFF', ['finance', 'pay', 'documents', 'bookings', 'reports'], null],
            ['reviewer', 'REVIEWER', 'المراجعة والاعتماد', 'STAFF', ['approve', 'inspect', 'bookings', 'reports', 'audit'], null],
            ['supplier', 'SUPPLIER', 'مندوب المورد', 'SUPPLIER', ['portal'], $this->suppliers[0]['id']],
        ];
        foreach ($roleDefinitions as [$user, $code, $name, $audience, $permissions, $supplier]) {
            $role = mrasimSeedRole($this->db, $this->orgId, $code, $name, $audience, $permissions, self::ACTOR);
            mrasimSeedGrant($this->db, $this->orgId, $this->orgId, $this->users[$user]['id'], $role, self::ACTOR, $supplier);
        }
        mrasimSeedRole($this->db, $this->orgId, 'BOOKINGS', 'موظف الحجوزات', 'STAFF', ['bookings', 'documents'], self::ACTOR);
        mrasimSeedRole($this->db, $this->orgId, 'OPERATIONS', 'مشرف التشغيل', 'STAFF', ['operations', 'inspect', 'bookings'], self::ACTOR);
    }

    private function booking(array $policy, int $number, int $day, int $hallIndex, string $state, ?int $customer, string $type): array
    {
        $hall = $this->halls[$hallIndex];
        $selected = $this->customers[$customer ?? (($number % 6) + 1)];
        $hour = $day === 0 ? 19 : [19, 15, 9][$number % 3];
        $start = $this->at($day, $hour);
        $end = $this->at($day, $hour + ($hour === 15 ? 3 : 4));
        $received = $this->at(min(-1, $day - 5 - $number % 8), 10);
        $reviewed = utc(strtotime($received) + (20 + $number % 50) * 60);
        $confirmed = in_array($state, ['CONFIRMED', 'CLOSED'], true);
        $qualified = $state !== 'DRAFT';
        $customerId = $customer !== null || $number % 5 !== 0 ? $selected['id'] : null;
        $source = $customer === 0 ? 'WEB' : ['DESK', 'WEB', 'PHONE'][$number % 3];
        $localCurrency = $this->currency;
        $amount = (int) $hall['base_price'];
        $busy = $confirmed || $state === 'ON_HOLD';
        $guests = min((int) $hall['capacity'] - 15, 80 + ($number * 17) % 280);
        $meta = $policy + [
            'primary_resource_id' => hex($hall['id']), 'resource_ids' => [hex($hall['id'])],
            'timezone' => $this->zone, 'currency' => $localCurrency,
            'policy_unit_id' => hex($this->orgId), 'customer_name' => $selected['display_name'],
        ];
        $row = $this->row('bookings', [
            'unit_id' => $hall['unit_id'], 'booking_ref' => sprintf('MR-DEMO%02d', $number),
            'state' => $state, 'customer_user_id' => $customerId, 'owner_user_id' => $this->owner['id'],
            'source_channel' => $source, 'event_type' => $type, 'event_start_at' => $start, 'event_end_at' => $end,
            'expected_guests' => $guests, 'display_timezone' => $this->zone, 'policy_snapshot' => $meta,
            'guest_contact_encrypted' => $customerId === null ? encryptLocal($this->db->config, packJson([
                'name' => $selected['display_name'], 'phone' => $selected['phone_e164'], 'email' => $selected['email_normalized'],
            ])) : null,
            'policy_version' => $busy ? '1' : null, 'deposit_required' => $busy ? $amount / 4 : null,
            'deposit_currency' => $busy ? $localCurrency : null, 'submitted_at' => $qualified ? $received : null,
            'first_reviewed_at' => $number % 4 !== 0 && $qualified ? $reviewed : null,
            'qualified_at' => $qualified ? $reviewed : null,
            'confirmed_at' => $confirmed ? utc(strtotime($reviewed) + (2 + $number % 22) * 3600) : null,
            'started_at' => $state === 'CLOSED' ? $start : null,
            'closed_at' => $state === 'CLOSED' ? utc(strtotime($end) + 2700) : null,
            'cancelled_at' => $state === 'CANCELLED' ? $reviewed : null,
            'outcome_code' => match ($state) { 'CANCELLED' => 'CUSTOMER_CANCELLED', 'UNAVAILABLE' => 'RESOURCE_UNAVAILABLE', default => null },
            'note' => $customer === 0 ? 'تنسيق الدخول وتقديم الضيافة بعد استقبال الضيوف.' : null,
            'created_at' => $received, 'updated_at' => $reviewed,
        ]);
        $blockKind = $confirmed ? 'CONFIRMED' : ($state === 'ON_HOLD' ? 'HOLD' : 'REQUEST');
        $this->row('calendar_blocks', [
            'unit_id' => $hall['unit_id'], 'resource_id' => $hall['id'], 'booking_id' => $row['id'],
            'allocation_group_id' => newId(), 'block_kind' => $blockKind,
            'state' => in_array($state, ['CANCELLED', 'UNAVAILABLE'], true) ? 'RELEASED' : 'ACTIVE',
            'use_from' => $start, 'use_to' => $end,
            'busy_from' => utc(strtotime($start) - 45 * 60), 'busy_to' => utc(strtotime($end) + 30 * 60),
            'expires_at' => $blockKind === 'HOLD' ? utc(time() + 7200) : null,
            'capacity_used' => $guests, 'created_at' => $received,
        ]);
        if ($confirmed || $number === 2 || $number === 4) {
            $this->bookingFinancials($row, $hall, $selected, $number, $amount, $confirmed);
        }
        return $row;
    }

    private function bookingFinancials(array $booking, array $hall, array $customer, int $index, int $amount, bool $confirmed): void
    {
        $when = utc(strtotime($booking['created_at']) + 7200);
        $line = ['description' => 'حجز ' . $hall['name'] . ' · ' . $booking['booking_ref'], 'amount' => $amount, 'item' => $hall['id']];
        $party = ['customer_name' => $customer['display_name'], 'issuer_name' => $this->org['display_name'], 'version' => 1];
        $quote = $this->document($booking, 'QUOTE', $amount, $when, $line, ['party_snapshot' => $party]);
        if (!$confirmed) {
            return;
        }
        $contract = $this->document($booking, 'CONTRACT', $amount, $when, $line, ['party_snapshot' => $party, 'related_doc_id' => $quote['id']]);
        $invoice = $this->document($booking, 'INVOICE', $amount, $when, $line, ['party_snapshot' => $party, 'related_doc_id' => $contract['id']]);
        foreach ([$quote, $contract] as $doc) {
            $this->approval($booking['unit_id'], $doc['doc_kind'] === 'QUOTE' ? 'QUOTE_ACCEPT' : 'DOCUMENT_APPROVAL', [
                'target_document_id' => $doc['id'], 'target_version' => $doc['row_version'],
                'requested_by_user_id' => $this->owner['id'],
                'decided_by_user_id' => $booking['customer_user_id'],
                'state' => 'APPROVED', 'decided_at' => $when,
                'request_summary' => ['kind' => 'CUSTOMER_ACCEPTANCE', 'document_no' => $doc['document_no']],
            ]);
        }
        $this->movement($booking, 'INVOICE_ISSUE', $amount, $when, 'RECEIVABLE', 'PREPAID_REVENUE', [
            'invoice_id' => $invoice['id'], 'operation_key' => 'INVOICE:' . hex($invoice['id']), 'effect_bucket' => 'RECEIVABLE',
        ]);
        $paid = $booking['state'] === 'CLOSED' ? $amount - ($index % 5 === 0 ? (int) ceil($amount * .18) : 0) : (int) ($amount / 4);
        $channel = $index % 3 === 0 ? 'BANK' : 'CASH';
        $fund = ensureAccount($this->db, $this->orgId, $booking['unit_id'], $channel, $this->currency, self::ACTOR);
        $received = $this->movement($booking, 'CUSTOMER_PAY', $paid, utc(strtotime($when) + 10800), $channel, 'RECEIVABLE', [
            'invoice_id' => $invoice['id'], 'channel' => $channel, 'channel_account_id' => $fund['id'], 'fund_account_id' => $fund['id'],
            'external_reference' => 'DEMO-PAY-' . $index, 'reference_namespace' => $channel,
            'effect_bucket' => 'RECEIVABLE', 'payment_purpose' => 'INSTALLMENT',
        ]);
        $this->document($booking, 'PAYMENT_RECEIPT', $paid, $received['posted_at'],
            ['description' => 'دفعة إيجار · ' . $booking['booking_ref'], 'amount' => $paid],
            ['party_snapshot' => $party, 'operation_id' => $received['id'], 'related_doc_id' => $invoice['id']]);
        if ($booking['state'] === 'CLOSED') {
            $this->movement($booking, 'REVENUE_RECOGNIZE', $amount, $booking['closed_at'], 'PREPAID_REVENUE', 'REVENUE', [
                'invoice_id' => $invoice['id'], 'operation_key' => 'RECOGNIZE:' . hex($invoice['id']),
            ]);
        }
    }

    private function document(array $booking, string $kind, int $amount, string $when, array $line, array $more): array
    {
        $unit = $this->db->get('org_units', $booking['unit_id']);
        $year = (int) substr(clockAt($when, $this->zone), 0, 4);
        $key = $unit['unit_code'] . ':' . $kind . ':' . $year;
        $number = ($this->docCounters[$key] ?? 0) + 1;
        $this->docCounters[$key] = $number;
        $document = $this->row('documents', $more + [
            'unit_id' => $booking['unit_id'], 'booking_id' => $booking['id'], 'doc_kind' => $kind,
            'series_id' => newId(), 'revision_no' => 1, 'state' => 'ISSUED', 'issued_at' => $when,
            'issuer_year' => $year, 'number_seq' => $number,
            'document_no' => sprintf('%s-%s-%d-%04d', $unit['unit_code'], $kind, $year, $number),
            'currency_code' => $this->currency, 'total_amount' => $amount, 'template_version' => 'MRASIM_DEMO_1',
            'content_digest' => hash('sha256', packJson([$key, $number, $line['description'], $amount]), true),
            'terms_snapshot' => [
                'version' => 1, 'terms' => 'معاملة تجريبية ضمن بيانات المعاينة.',
                'deposit_mode' => 'PERCENT', 'deposit_value' => 25, 'confirm_with_contract' => true,
            ],
            'created_at' => $when, 'due_at' => $kind === 'QUOTE' && $booking['event_start_at'] > utc()
                ? min($booking['event_start_at'], utc(time() + 86400 * 7)) : null,
        ]);
        $this->row('document_lines', [
            'document_id' => $document['id'], 'item_id' => $line['item'] ?? null, 'line_no' => 1,
            'line_kind' => isset($line['item']) ? 'HALL_RENT' : 'OTHER_ALLOWED',
            'description_snapshot' => $line['description'], 'unit_code' => 'ITEM', 'quantity' => 1,
            'unit_price' => $line['amount'], 'net_amount' => $line['amount'], 'created_at' => $when,
        ]);
        return $document;
    }

    private function movement(array $booking, string $kind, int $amount, string $when, string $debit, string $credit, array $more = []): array
    {
        $unit = $booking['unit_id'];
        $chosen = [
            ensureAccount($this->db, $this->orgId, $unit, $debit, $this->currency, self::ACTOR),
            ensureAccount($this->db, $this->orgId, $unit, $credit, $this->currency, self::ACTOR),
        ];
        $operation = $this->row('financial_operations', $more + [
            'unit_id' => $unit, 'booking_id' => $booking['id'], 'op_kind' => $kind,
            'operation_key' => $kind . ':' . hex(newId()), 'state' => 'POSTED', 'channel' => 'INTERNAL',
            'source_amount' => $amount, 'settlement_amount' => $amount, 'source_currency' => $this->currency,
            'settlement_currency' => $this->currency, 'rounding_version' => 'DECIMAL4_HALF_UP_V1',
            'posted_at' => $when, 'verified_at' => $when, 'executed_at' => $when,
            'executed_by_user_id' => $this->users['finance']['id'], 'created_at' => $when,
        ]);
        foreach (['DEBIT', 'CREDIT'] as $index => $direction) {
            $this->row('ledger_entries', [
                'operation_id' => $operation['id'], 'account_id' => $chosen[$index]['id'],
                'line_no' => $index + 1, 'direction' => $direction, 'currency_code' => $this->currency,
                'amount' => $amount, 'description' => $booking['booking_ref'], 'created_at' => $when,
            ]);
        }
        return $operation;
    }

    private function approval(string $unit, string $kind, array $data): array
    {
        return $this->row('approvals', $data + [
            'unit_id' => $unit, 'decision_kind' => $kind, 'chain_id' => newId(),
            'step_no' => 1, 'attempt_no' => 1, 'is_final_step' => 1, 'target_version' => 1,
            'subject_digest' => hash('sha256', $kind . $unit, true),
            'policy_snapshot' => ['version' => '1', 'separate_maker_reviewer_executor' => true],
            'state' => 'PENDING', 'created_at' => $data['decided_at'] ?? utc(),
        ]);
    }

    private function blackout(): void
    {
        $hall = $this->halls[5];
        $from = $this->at(5, 9);
        $to = $this->at(5, 14);
        $this->row('calendar_blocks', [
            'unit_id' => $hall['unit_id'], 'resource_id' => $hall['id'], 'allocation_group_id' => newId(),
            'block_kind' => 'BLACKOUT', 'state' => 'ACTIVE', 'use_from' => $from, 'use_to' => $to,
            'busy_from' => $from, 'busy_to' => $to, 'reason_code' => 'MAINTENANCE',
        ]);
    }

    private function work(): void
    {
        $examples = [
            [0, 'SUPPLIER_ORDER', 0, 'بوفيه وضيافة مناسبة الحوبان', 'تجهيز بوفيه لـ١٢٠ ضيفًا قبل موعد الاستقبال.', 'ISSUED', 'OPEN', 120, 1700],
            [1, 'SUPPLIER_ORDER', 0, 'تجهيز الضيافة العربية', 'توريد مستلزمات الضيافة وترتيب طاولة استقبال الضيوف.', 'IN_PROGRESS', 'IN_PROGRESS', 1, 22000],
            [6, 'SUPPLIER_ORDER', 1, 'تغطية التصوير النسائي', 'حضور مصورة قبل افتتاح المناسبة بنصف ساعة.', 'ACCEPTED', 'OPEN', 1, 58000],
            [0, 'READINESS_CHECK', null, 'فحص جاهزية القاعة', 'تجربة الصوت والتأكد من مسار استقبال الضيوف.', 'ISSUED', 'OPEN', 1, null],
            [6, 'INTERNAL_TASK', null, 'ترتيب غرفة استقبال الأسرة', 'تسليم ترتيب المقاعد والضيافة قبل الموعد.', 'IN_PROGRESS', 'IN_PROGRESS', 1, null],
            [18, 'SUPPLIER_ORDER', 0, 'توريد وجبات مناسبة عائلية', 'تجهيز الوجبات وفق قائمة الحجز وتسليمها لطاقم الخدمة.', 'DELIVERED', 'ACCEPTED', 60, 1500],
            [18, 'HANDOVER_CHECK', null, 'فحص التسليم بعد المناسبة', 'إثبات استلام العهدة ونظافة القاعة بعد الإقفال.', 'CLOSED', 'CLOSED', 1, null],
            [18, 'COMPLAINT', null, 'متابعة ملاحظة الضيافة', 'طلب العميل توضيح توقيت فتح البوفيه في المناسبة.', 'ISSUED', 'OPEN', 1, null],
        ];
        foreach ($examples as $index => [$bookingIndex, $kind, $supplierIndex, $title, $description, $state, $lineState, $quantity, $cost]) {
            $booking = $this->bookings[$bookingIndex];
            $supplier = $supplierIndex === null ? null : $this->suppliers[$supplierIndex];
            $completed = in_array($state, ['CLOSED', 'DELIVERED'], true);
            $due = in_array($kind, ['HANDOVER_CHECK', 'COMPLAINT'], true)
                ? utc(strtotime($booking['event_end_at']) + 3600)
                : utc(strtotime($booking['event_start_at']) - 3600);
            $issued = min(utc(), utc(strtotime($due) - 172800));
            $order = $this->row('work_orders', [
                'unit_id' => $booking['unit_id'], 'booking_id' => $booking['id'], 'supplier_id' => $supplier['id'] ?? null,
                'assignee_user_id' => $this->owner['id'], 'order_no' => sprintf('WO-DEMO%02d', $index + 1),
                'work_kind' => $kind, 'title' => $title, 'specification' => $description, 'state' => $state,
                'currency_code' => $supplier === null ? null : $this->currency,
                'advance_limit' => $supplier === null ? null : ($quantity * $cost) / 4,
                'advance_condition' => $supplier === null ? null : 'بعد اعتماد مشرف التشغيل.',
                'issued_at' => $issued, 'due_at' => $due, 'created_at' => $issued,
                'response_due_at' => $supplier === null ? null : utc(strtotime($due) - 86400),
                'response_code' => $supplier !== null && $state !== 'ISSUED' ? 'ACCEPT' : null,
                'response_at' => $supplier !== null && $state !== 'ISSUED' ? utc(strtotime($issued) + 3600) : null,
                'completed_at' => $completed ? $due : null, 'closed_at' => $state === 'CLOSED' ? $due : null,
            ]);
            $line = $this->row('work_order_lines', [
                'work_order_id' => $order['id'], 'line_no' => 1,
                'line_kind' => $supplier !== null ? 'SERVICE' : (str_ends_with($kind, '_CHECK') ? 'CHECK_ITEM' : 'TASK'),
                'description' => $description, 'unit_code' => $quantity > 1 ? 'ITEM' : 'SERVICE',
                'quantity_ordered' => $quantity, 'agreed_unit_cost' => $cost, 'state' => $lineState,
                'check_result' => $state === 'CLOSED' ? 'PASS' : null,
                'checked_at' => $state === 'CLOSED' ? $due : null, 'created_at' => $issued,
            ]);

            if ($state === 'DELIVERED') {
                $amount = $quantity * $cost;
                $approval = $this->approval($booking['unit_id'], 'DELIVERY_ACCEPT', [
                    'target_line_id' => $line['id'], 'target_version' => $line['row_version'], 'state' => 'APPROVED',
                    'submitted_quantity' => $quantity, 'accepted_quantity' => $quantity, 'authorized_amount' => $amount,
                    'currency_code' => $this->currency, 'decided_at' => $due, 'evidence_delivered_at' => $due,
                    'requested_by_user_id' => $this->users['supplier']['id'], 'decided_by_user_id' => $this->users['reviewer']['id'],
                    'request_summary' => ['description' => $description, 'order_no' => $order['order_no']],
                ]);
                $this->movement($booking, 'SUPPLIER_ACCRUAL', $amount, $due, 'SUPPLIER_COST', 'SUPPLIER_PAYABLE', [
                    'supplier_id' => $supplier['id'], 'work_line_id' => $line['id'], 'evidence_approval_id' => $approval['id'],
                ]);
                $this->deliveryProof($booking, $order, $due);
            }
        }
    }

    private function deliveryProof(array $booking, array $order, string $when): void
    {
        $file = dirname(__DIR__) . '/public/assets/table.webp';
        if (!is_file($file)) {
            return;
        }
        $target = $this->db->config['storage'] . '/files';
        if (!is_dir($target) && !mkdir($target, 0700, true) && !is_dir($target)) {
            throw new RuntimeException('Unable to create private file storage.');
        }
        $storage = bin2hex(random_bytes(24));
        if (!copy($file, $target . '/' . $storage)) {
            throw new RuntimeException('Unable to store the demo attachment.');
        }
        chmod($target . '/' . $storage, 0600);
        $this->row('attachments', [
            'unit_id' => $booking['unit_id'], 'target_work_order_id' => $order['id'],
            'file_purpose' => 'DELIVERY_PROOF', 'access_class' => 'SUPPLIER_VISIBLE',
            'storage_key' => $storage, 'original_name' => 'صورة ضيافة تجريبية.webp', 'verified_mime' => 'image/webp',
            'size_bytes' => filesize($file), 'sha256_digest' => hash_file('sha256', $file, true),
            'state' => 'CLEAN', 'scan_at' => $when, 'state_reason' => 'TYPE_AND_SIZE_VALIDATED', 'created_at' => $when,
        ]);
    }

    private function pendingFinance(): void
    {
        $booking = $this->bookings[0];
        $fund = ensureAccount($this->db, $this->orgId, $booking['unit_id'], 'CASH', $this->currency, self::ACTOR);
        $finance = $this->users['finance'];
        $actor = 'user:' . hex($finance['id']);
        $amount = 18500;
        $pending = $this->db->insert('financial_operations', [
            'org_id' => $this->orgId, 'unit_id' => $booking['unit_id'], 'booking_id' => $booking['id'],
            'op_kind' => 'DIRECT_EXPENSE', 'operation_key' => 'DEMO:EXPENSE:1', 'state' => 'AWAITING_APPROVAL',
            'channel' => 'CASH', 'channel_account_id' => $fund['id'], 'fund_account_id' => $fund['id'],
            'effect_bucket' => 'EXPENSE', 'source_amount' => $amount, 'settlement_amount' => $amount,
            'source_currency' => $this->currency, 'settlement_currency' => $this->currency, 'rounding_version' => 'DECIMAL4_HALF_UP_V1',
        ], $actor);
        $summary = ['note' => 'طلب اعتماد مستلزمات وترتيبات استقبال الضيوف.'];
        $this->approval($booking['unit_id'], 'FINANCIAL_APPROVAL', [
            'target_operation_id' => $pending['id'], 'target_version' => $pending['row_version'],
            'subject_digest' => finApprovalDigest($pending, $summary), 'authorized_amount' => $amount,
            'currency_code' => $this->currency, 'request_summary' => $summary, 'requested_by_user_id' => $finance['id'],
        ]);

        $deposit = $this->bookings[18];
        $bank = ensureAccount($this->db, $this->orgId, $deposit['unit_id'], 'BANK', $this->currency, self::ACTOR);
        $proof = $this->movement($deposit, 'DEPOSIT_IN', 35000, $deposit['confirmed_at'], 'BANK', 'DEPOSIT_LIABILITY', [
            'channel' => 'BANK', 'channel_account_id' => $bank['id'], 'fund_account_id' => $bank['id'],
            'payment_purpose' => 'SECURITY', 'effect_bucket' => 'DEPOSIT',
            'external_reference' => 'DEMO-SEC-01', 'reference_namespace' => 'BANK',
        ]);
        $this->document($deposit, 'DEPOSIT_RECEIPT', 35000, $proof['posted_at'],
            ['description' => 'تأمين القاعة · ' . $deposit['booking_ref'], 'amount' => 35000], ['operation_id' => $proof['id']]);
        $this->movement($this->bookings[14], 'DIRECT_EXPENSE', 21400, $this->bookings[14]['closed_at'], 'OPERATING_EXPENSE', 'CASH', [
            'channel' => 'CASH', 'channel_account_id' => $fund['id'], 'fund_account_id' => $fund['id'],
            'effect_bucket' => 'EXPENSE', 'external_reference' => 'DEMO-EXP-01', 'reference_namespace' => 'CASH',
        ]);
    }

    private function notices(): void
    {
        $set = [
            [$this->owner['id'], 2, 'STAFF', 'طلب حجز بانتظار المراجعة', 'BOOKING_REVIEW'],
            [$this->users['reviewer']['id'], 0, 'STAFF', 'طلب صرف بانتظار الاعتماد', 'FINANCIAL_APPROVAL'],
            [$this->users['client']['id'], 0, 'CUSTOMER', 'تم تأكيد موعد مناسبتك', 'BOOKING_CONFIRMED'],
            [$this->users['client']['id'], 1, 'CUSTOMER', 'عرض القاعة جاهز للمراجعة', 'QUOTE_ISSUED'],
            [$this->users['supplier']['id'], 0, 'SUPPLIER', 'أمر توريد جديد من فرع الحوبان', 'WORK_ORDER_ISSUED'],
        ];
        foreach ($set as [$recipient, $index, $audience, $title, $template]) {
            $booking = $this->bookings[$index];
            $details = [
                'title' => $title, 'message' => $title . ' · ' . $booking['booking_ref'],
                'booking_id' => hex($booking['id']), 'reference' => $booking['booking_ref'], 'state' => $booking['state'],
            ];
            $event = audit($this->db, 'DOMAIN_ACTION', $this->orgId, $booking['unit_id'], self::ACTOR,
                ['action' => $template, 'booking_ref' => $booking['booking_ref']], [
                    'entity_code' => 'T09', 'entity_id' => $booking['id'], 'occurred_at' => $this->at(-1, 17),
                ]);
            $this->row('notifications', [
                'unit_id' => $booking['unit_id'], 'origin_event_id' => $event['id'], 'recipient_user_id' => $recipient,
                'audience' => $audience, 'channel' => 'APP', 'template_key' => $template,
                'template_version' => '1', 'template_data' => $details,
                'dedupe_key' => hash('sha256', $event['id'] . $recipient . $template, true),
                'state' => 'DELIVERED', 'attempt_count' => 1, 'max_attempts' => 1,
                'sent_at' => $event['occurred_at'], 'delivered_at' => $event['occurred_at'],
            ]);
        }
    }
}

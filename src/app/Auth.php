<?php
declare(strict_types=1);

require_once __DIR__ . '/Core.php';
require_once __DIR__ . '/Modules.php';
require_once __DIR__ . '/Recovery.php';

function startAppSession(array $config): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $secure = (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off')
        || (!empty($config['trust_proxy']) && strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https')
        || str_starts_with((string) ($config['base_url'] ?? ''), 'https://');
    $storage = $config['storage'] ?? null;
    if (is_string($storage) && is_dir($storage)) {
        $sessionPath = $storage . '/sessions';
        if (!is_dir($sessionPath)) {
            @mkdir($sessionPath, 0700, true);
        }
        if (is_dir($sessionPath) && is_writable($sessionPath)) {
            session_save_path($sessionPath);
        }
    }
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    // The durable auth record enforces the shorter ordinary-session expiry. Keep PHP files for remembered sessions.
    ini_set('session.gc_maxlifetime', '2592000');
    session_name('mrasim_session');
    session_set_cookie_params([
        'lifetime' => 0, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax',
    ]);
    session_start();
}

final class Context
{
    public ?array $user = null;
    public ?array $sessionRecord = null;
    public array $org;
    public array $units = [];
    public array $grants = [];
    public string $actor = 'guest';

    public function __construct(public readonly Database $db, ?string $slug = null)
    {
        $_SESSION ??= [];
        $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
        // A freshly imported independent branch has no public listing slug.
        // Only the already verified bound runtime may supply its signed org ID;
        // an explicitly requested slug must still match the persisted value.
        $runtime = $slug === null && class_exists('BranchRuntimeBootstrap', false)
            ? BranchRuntimeBootstrap::verifiedFor($db) : null;
        $branchOrg = $runtime?->mode() === 'BRANCH_ACTIVE'
            ? requireId($runtime->identity()->organization()) : null;
        if ($branchOrg === null) $slug ??= $db->config['public_slug'] ?? null;
        if ($slug !== null && preg_match('/\A[a-z0-9][a-z0-9-]{0,79}\z/', $slug) !== 1) {
            throw new Fault(404, 'لم يُعثر على صفحة المنشأة.');
        }
        $count=$db->one("SELECT COUNT(*) AS n FROM org_units WHERE unit_kind='ORG' AND state<>'ARCHIVED'");
        if ((int)($count['n']??0)>1) throw new Fault(409,'تتطلب هذه النسخة مؤسسة واحدة فقط لكل تثبيت؛ افصل بيانات المنشآت أولًا.');
        $org = $branchOrg !== null
            ? $db->one("SELECT * FROM org_units WHERE id=? AND org_id=id AND unit_kind='ORG' AND state='ACTIVE'",[bytes($branchOrg)])
            : ($slug === null
            ? $db->one("SELECT * FROM org_units WHERE unit_kind = 'ORG' AND state <> 'ARCHIVED' ORDER BY created_at LIMIT 1")
            : $db->one("SELECT * FROM org_units WHERE unit_kind = 'ORG' AND state <> 'ARCHIVED' AND public_slug = ?", [$slug]));
        if ($org === null) {
            $count = $db->one("SELECT id FROM org_units WHERE unit_kind = 'ORG' LIMIT 1");
            throw $count === null
                ? new Fault(503, 'ثبّت قاعدة بيانات مراسيم أولاً.')
                : new Fault(404, 'لم يُعثر على صفحة المنشأة.');
        }
        $this->org = $org;
        foreach ($db->all('SELECT * FROM org_units WHERE org_id = ? ORDER BY created_at, display_name, id', [bytes($org['id'])]) as $unit) {
            $this->units[hex($unit['id'])] = $unit;
        }
        $this->loadSession();
    }

    private function loadSession(): void
    {
        $sessionId = $_SESSION['mrasim_session_id'] ?? null;
        $token = $_SESSION['mrasim_session_token'] ?? null;
        if (!is_string($sessionId) || !is_string($token) || refId($sessionId) === null) {
            return;
        }
        $row = $this->db->get('auth_records', requireId($sessionId));
        if ($row === null || $row['credential_kind'] !== 'SESSION' || $row['state'] !== 'ACTIVE'
            || $row['expires_at'] <= utc() || !hash_equals($row['selector_digest'] ?? '', authDigest($this->db->config, 'session', $token))) {
            authClearSession();
            return;
        }
        $user = $this->db->get('users', $row['user_id']);
        if ($user === null || $user['state'] !== 'ACTIVE' || (int) $row['auth_epoch_at_issue'] !== (int) $user['auth_epoch']) {
            authClearSession();
            return;
        }
        if(class_exists('BranchExternalAccess')&&!BranchExternalAccess::permitted($this->db,$user)){authClearSession();return;}
        $this->user = $user;
        $this->sessionRecord = $row;
        $this->actor = 'user:' . hex($user['id']);
        $this->grants = authActiveGrants($this->db, $this->org['id'], $user['id']);
        $permissions = [];
        foreach ($this->db->all("SELECT role_id, permission_code FROM role_permissions WHERE org_id = ? AND state = 'ENABLED'",
            [bytes($this->org['id'])]) as $permission) {
            $permissions[hex($permission['role_id'])][] = $permission['permission_code'];
        }
        foreach ($this->grants as &$grant) {
            $grant['permissions'] = $permissions[hex($grant['role_id'])] ?? [];
        }
        unset($grant);
        $flags=moduleFlags($this->org);
        [$staff,$supplier,$historicalSupplier]=authPortalAudience($this->db,$this->org['id'],$user['id'],$this->grants);
        if (!moduleAudienceAllowed($flags,$staff,$supplier,$historicalSupplier)) {
            authClearSession(); $this->user=null; $this->sessionRecord=null; $this->grants=[]; $this->actor='guest'; return;
        }
        if (!$flags['suppliers']) $this->grants=array_values(array_filter($this->grants,fn($g)=>$g['audience']!=='SUPPLIER'));
    }

    public function signedIn(bool $allowPasswordChange = false): array
    {
        if ($this->user === null) {
            throw new Fault(401, 'سجّل الدخول للمتابعة.');
        }
        if (!$allowPasswordChange && $this->mustChangePassword()) throw new Fault(403, 'غيّر كلمة المرور المؤقتة أولًا.');
        return $this->user;
    }

    public function mustChangePassword(): bool
    {
        if (!$this->user) return false;
        $credential = authCredential($this->db, $this->user['id'], 'PASSWORD');
        return !empty(unpackJson($credential['public_metadata'] ?? null)['must_change_password']);
    }

    private function grantCovers(array $grant, string $unit): bool
    {
        $seen = [];
        for ($cursor = $unit; $cursor !== null; $cursor = $this->units[hex($cursor)]['parent_id'] ?? null) {
            if ($cursor === $grant['unit_id']) {
                return true;
            }
            if ($grant['scope_mode'] !== 'SUBTREE' || isset($seen[hex($cursor)])) {
                return false;
            }
            $seen[hex($cursor)] = true;
        }
        return false;
    }

    public function can(string $permission, ?string $rawUnit = null, ?string $rawSupplier = null): bool
    {
        if ($this->user === null || ($rawUnit !== null && !isset($this->units[hex($rawUnit)]))) {
            return false;
        }
        foreach ($this->grants as $grant) {
            if ($rawSupplier !== null) {
                if ($grant['audience'] !== 'SUPPLIER' || $grant['supplier_id'] !== $rawSupplier || $permission !== 'portal') {
                    continue;
                }
            } elseif ($grant['audience'] !== 'STAFF' && $permission !== 'portal') {
                continue;
            }
            if (!in_array('*', $grant['permissions'], true) && !in_array($permission, $grant['permissions'], true)) {
                continue;
            }
            if ($rawUnit === null || $this->grantCovers($grant, $rawUnit)) {
                return true;
            }
        }
        return false;
    }

    public function must(string $permission, ?string $rawUnit = null, ?string $rawSupplier = null): void
    {
        $this->signedIn();
        if (!$this->can($permission, $rawUnit, $rawSupplier)) {
            throw new Fault(403, 'لا تملك الصلاحية المطلوبة ضمن هذا النطاق.');
        }
    }

    public function owns(array|string $rawBooking): bool
    {
        if ($this->user === null || !moduleFlags($this->org)['customers']) {
            return false;
        }
        if (is_array($rawBooking)) {
            return ($rawBooking['org_id'] ?? null) === $this->org['id']
                && ($rawBooking['customer_user_id'] ?? null) === $this->user['id'];
        }
        return $this->db->one('SELECT id FROM bookings WHERE id = ? AND org_id = ? AND customer_user_id = ?',
            [bytes($rawBooking), bytes($this->org['id']), bytes($this->user['id'])]) !== null;
    }

    public function unit(string $rawId): array
    {
        return $this->units[hex($rawId)] ?? throw new Fault(404, 'لم يُعثر على الفرع المحدد.');
    }

    public function record(string $table, mixed $hex): array
    {
        $row = $this->db->get($table, requireId($hex));
        if ($row !== null) {
            if (($row['org_id'] ?? null) === $this->org['id']) {
                return $row;
            }
            if ($table === 'users' && ($row['id'] === ($this->user['id'] ?? null) || $this->db->one(
                'SELECT id FROM role_grants WHERE org_id = ? AND user_id = ? LIMIT 1',
                [bytes($this->org['id']), bytes($row['id'])]
            ) !== null)) {
                return $row;
            }
            if ($table === 'auth_records' && $this->user !== null && $row['user_id'] === $this->user['id']) {
                return $row;
            }
        }
        throw new Fault(404, 'لم يُعثر على السجل المطلوب.');
    }

    public function safeUnit(array $row): array
    {
        $unit = safeRow('org_units', $row);
        if (!$this->can('org', $row['id']) && !$this->can('settings', $row['id'])) {
            unset($unit['approval_policy'], $unit['currency_policy']);
        }
        return $unit;
    }

    public function isDemo(): bool
    {
        return !empty($this->db->config['demo']) && !empty(unpackJson($this->org['booking_policy'])['is_demo']);
    }

    public function sessionInfo(): array
    {
        $units = [];
        $roles = [];
        $permissions = [];
        $supplierIds = [];
        $staff = false;
        $supplier = false;
        foreach ($this->grants as $grant) {
            $staff = $staff || $grant['audience'] === 'STAFF';
            $supplier = $supplier || $grant['audience'] === 'SUPPLIER';
            if ($grant['audience'] === 'SUPPLIER' && $grant['supplier_id'] !== null) {
                $supplierIds[hex($grant['supplier_id'])] = true;
            }
            $roles[$grant['role_code']] = $grant['role_label'];
            foreach ($grant['permissions'] as $permission) {
                $permissions[$permission] = true;
            }
            foreach ($this->units as $key => $unit) {
                if ($this->grantCovers($grant, $unit['id'])) {
                    $units[$key] = true;
                }
            }
        }
        $user = $this->user === null ? null : safeRow('users', $this->user);
        $externalBranches=class_exists('BranchExternalAccess')?BranchExternalAccess::issuerBranches($this):[];
        $totp = $this->user === null ? null : authCredential($this->db, $this->user['id'], 'TOTP');
        return [
            'user' => $user, 'org' => $this->safeUnit($this->org), 'staff' => $staff, 'supplier' => $supplier,
            'modules'=>moduleFlags($this->org),
            'branchExternalEnrollment'=>class_exists('BranchRuntimeBootstrap')&&BranchRuntimeBootstrap::verifiedFor($this->db)?->mode()==='BRANCH_ACTIVE',
            'branchExternalLocal'=>$this->user!==null&&class_exists('BranchExternalAccess')&&$this->user['created_actor']===BranchExternalAccess::ACTOR,
            'branchExternalIssuer'=>$externalBranches!==[], 'branchExternalBranches'=>$externalBranches,
            'branchExternalRecovery'=>class_exists('BranchExternalAccess')&&BranchExternalAccess::canPrepareRecovery($this),
            'roles' => array_keys($roles), 'roleLabels' => array_values($roles), 'supplierIds' => array_keys($supplierIds),
            'permissions' => array_keys($permissions), 'units' => array_keys($units), 'csrf' => $_SESSION['csrf'],
            'sessionId' => hex($this->sessionRecord['id'] ?? null), 'totpEnabled' => $totp !== null,
            'mustChangePassword' => $this->mustChangePassword(), 'demo' => $this->isDemo(), 'mailEnabled' => !empty($this->db->config['mail_enabled']),
        ];
    }

    public function publicInfo(): array
    {
        if (!moduleFlags($this->org)['customers'] || $this->org['state'] !== 'ACTIVE' || (int) $this->org['public_listing'] !== 1) {
            return ['org' => null, 'branches' => [], 'items' => []];
        }
        $org = safeRow('org_units', $this->org);
        $org = array_intersect_key($org, array_flip([
            'id', 'display_name', 'public_slug', 'legal_name', 'timezone_name',
            'default_currency', 'public_contact', 'public_listing', 'state',
        ]));
        $branches = [];
        foreach ($this->units as $branch) {
            if ($branch['unit_kind'] === 'BRANCH' && $this->publicBranch($branch)) {
                $branches[hex($branch['id'])] = array_intersect_key(safeRow('org_units', $branch), array_flip([
                    'id', 'org_id', 'parent_id', 'unit_code', 'display_name', 'legal_name',
                    'public_contact', 'timezone_name', 'default_currency', 'state', 'public_listing', 'unit_kind',
                ]));
            }
        }
        $items = $this->db->all("SELECT i.* FROM catalog_items i JOIN org_units u ON u.org_id = i.org_id AND u.id = i.unit_id
            WHERE i.org_id = ? AND i.state = 'ACTIVE' AND i.is_public = 1 AND i.published_at IS NOT NULL
                AND u.unit_kind = 'BRANCH' AND u.state = 'ACTIVE' AND u.public_listing = 1
            ORDER BY CASE i.item_kind WHEN 'HALL' THEN 0 WHEN 'HALL_SECTION' THEN 1 ELSE 2 END, i.item_code",
            [bytes($this->org['id'])]);
        $items = array_values(array_filter($items, static fn(array $row): bool => isset($branches[hex($row['unit_id'])])));
        $items = array_map(static function (array $row): array {
            $safe = safeRow('catalog_items', $row);
            unset($safe['created_actor'], $safe['updated_actor']);
            $safe['photo'] = $safe['price_rules']['photo'] ?? null;
            $safe['category'] = $safe['price_rules']['category'] ?? null;
            return $safe;
        }, $items);
        return ['org' => $org, 'branches' => array_values($branches), 'items' => $items];
    }

    private function publicBranch(array $branch): bool
    {
        $seen = [];
        while (true) {
            $id = hex($branch['id']);
            if ($branch['state'] !== 'ACTIVE' || (int) $branch['public_listing'] !== 1 || isset($seen[$id])) {
                return false;
            }
            if ($branch['id'] === $this->org['id']) {
                return true;
            }
            $seen[$id] = true;
            $branch = $this->units[hex($branch['parent_id'])] ?? null;
            if ($branch === null) {
                return false;
            }
        }
    }
}

function authDigest(array $config, string $type, string $value): string
{
    return hash_hmac('sha256', $value, localKey($config, 'auth:' . $type), true);
}

// Resolve the same active/historical audience for session loading and issuance.
function authActiveGrants(Database $db, string $orgId, string $userId): array
{
    $now=utc();
    return $db->all("SELECT g.*, r.role_code, r.label AS role_label
        FROM role_grants g
        JOIN roles r ON r.org_id = g.org_id AND r.id = g.role_id AND r.audience = g.audience
        LEFT JOIN suppliers s ON s.org_id = g.org_id AND s.id = g.supplier_id
        WHERE g.org_id = ? AND g.user_id = ? AND g.state = 'ACTIVE' AND r.state = 'ACTIVE'
            AND g.valid_from <= ? AND (g.valid_to IS NULL OR g.valid_to > ?)
            AND (g.audience = 'STAFF' OR s.state = 'ACTIVE')",
        [bytes($orgId),bytes($userId),$now,$now]);
}

function authPortalAudience(Database $db, string $orgId, string $userId, ?array $grants=null): array
{
    $grants ??= authActiveGrants($db,$orgId,$userId);
    $staff=(bool)array_filter($grants,fn($g)=>$g['audience']==='STAFF');
    $supplier=(bool)array_filter($grants,fn($g)=>$g['audience']==='SUPPLIER');
    $historicalSupplier=$supplier || (bool)$db->one(
        "SELECT id FROM role_grants WHERE org_id=? AND user_id=? AND audience='SUPPLIER' LIMIT 1",
        [bytes($orgId),bytes($userId)]);
    return [$staff,$supplier,$historicalSupplier];
}

/** Revoke the affected portal sessions durably inside org.update's write transaction.
 * Updating only a contacting browser's PHP session would let disconnected browsers
 * keep active SESSION records and silently reauthenticate after the portal reopens.
 */
function authRevokeDisabledPortalSessions(Context $ctx, array $before, array $after): void
{
    authRevokeDisabledPortalSessionsFor($ctx->db,$ctx->org['id'],$before,$after,$ctx->actor);
}

function authRevokeDisabledPortalSessionsFor(Database $db,string $orgId,array $before,array $after,string $actor): void
{
    $disableCustomer=$before['customers'] && !$after['customers'];
    $disableSupplier=$before['suppliers'] && !$after['suppliers'];
    if(!$disableCustomer && !$disableSupplier)return;
    // Context permits exactly one active organization per installation. Session
    // records identify users, not a separate portal or organization.
    $sessions=$db->all("SELECT * FROM auth_records WHERE credential_kind='SESSION' AND state='ACTIVE' ORDER BY user_id,id");
    $affected=[];
    $now=utc();
    foreach($sessions as $row){
        $user=$row['user_id'];
        $key=hex($user);
        if(!array_key_exists($key,$affected)){
            [$staff, , $historicalSupplier]=authPortalAudience($db,$orgId,$user);
            $affected[$key]=!$staff && ($historicalSupplier ? $disableSupplier : $disableCustomer);
        }
        if($affected[$key]){
            $db->update('auth_records',$row,['state'=>'REVOKED','revoked_at'=>$now],$actor);
        }
    }
}

function authCredential(Database $db, string $user, string $kind): ?array
{
    return $db->one("SELECT * FROM auth_records WHERE user_id = ? AND credential_kind = ?
        AND state = 'ACTIVE' ORDER BY created_at DESC, id DESC LIMIT 1", [bytes($user), $kind]);
}

function authClearSession(): void
{
    unset($_SESSION['mrasim_session_id'], $_SESSION['mrasim_session_token'], $_SESSION['mrasim_2fa'], $_SESSION['mrasim_enrollment']);
}

function authNormalizedEmail(mixed $input): string
{
    $email = strtolower(label($input, 254));
    if (preg_match('/\A[a-z0-9][a-z0-9_.-]{2,63}\z/', $email)) $email .= '@local.mrasim.invalid';
    if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        throw new Fault(422, 'أدخل عنوان بريد إلكتروني صالحاً.');
    }
    return $email;
}

function authPhone(mixed $input): ?string
{
    $phone = label($input, 32, false);
    if ($phone === '') {
        return null;
    }
    $phone = preg_replace('/[ ()-]/', '', $phone);
    if (preg_match('/\A7\d{8}\z/', $phone) === 1) {
        $phone = '+967' . $phone;
    }
    if (preg_match('/\A\+[1-9]\d{7,14}\z/', $phone) !== 1) {
        throw new Fault(422, 'أدخل رقم هاتف صالحاً مع رمز الدولة.');
    }
    return $phone;
}

function authNewPassword(mixed $password): string
{
    if (!is_string($password) || strlen($password) < 12 || strlen($password) > 72 || str_contains($password, "\0")) {
        throw new Fault(422, 'استخدم كلمة مرور بين 12 و72 بايت.');
    }
    return $password;
}

function authSetPassword(Database $db, string $user, string $password, string $actor): array
{
    if (!defined('PASSWORD_ARGON2ID')) throw new Fault(503,'Argon2id is unavailable.');
    $digest = password_hash($password, PASSWORD_ARGON2ID);
    $current = authCredential($db, $user, 'PASSWORD');
    if ($current !== null) {
        return $db->update('auth_records', $current, ['secret_digest' => $digest, 'used_at' => utc(), 'public_metadata' => array_diff_key(unpackJson($current['public_metadata']), ['must_change_password'=>true])], $actor);
    }
    return $db->insert('auth_records', [
        'user_id' => $user, 'credential_kind' => 'PASSWORD', 'issuer_key' => 'LOCAL',
        'secret_digest' => $digest, 'state' => 'ACTIVE',
    ], $actor);
}

function authCreateSession(Database $db, array $user, bool $remember): array
{
    $token = bin2hex(random_bytes(32));
    $agent = (string) ($_SERVER['HTTP_USER_AGENT'] ?? 'متصفح');
    $agent = preg_match('//u', $agent) === 1 ? trim($agent) : 'متصفح';
    $agent = function_exists('mb_substr') ? mb_substr($agent, 0, 220, 'UTF-8') : substr($agent, 0, 220);
    if (preg_match('//u', $agent) !== 1) {
        $agent = 'متصفح';
    }
    $actor = 'user:' . hex($user['id']);
    $expiry=time()+($remember?2592000:43200);
    if(class_exists('BranchExternalAccess'))$expiry=BranchExternalAccess::sessionExpiry($db,$user,$expiry);
    $row = $db->insert('auth_records', [
        'user_id' => $user['id'], 'credential_kind' => 'SESSION', 'issuer_key' => 'LOCAL',
        'selector_digest' => authDigest($db->config, 'session', $token),
        'auth_epoch_at_issue' => $user['auth_epoch'], 'state' => 'ACTIVE', 'used_at' => utc(),
        'expires_at' => utc($expiry),
        'public_metadata' => ['device_name' => $agent, 'user_agent' => $agent],
    ], $actor);
    return ['id' => hex($row['id']), 'token' => $token, 'remember' => $remember];
}

function authActivateSession(array $session): void
{
    authClearSession();
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_regenerate_id(true);
    }
    $_SESSION['mrasim_session_id'] = $session['id'];
    $_SESSION['mrasim_session_token'] = $session['token'];
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    if (!empty($session['remember']) && session_status() === PHP_SESSION_ACTIVE) {
        $cookie = session_get_cookie_params();
        setcookie(session_name(), session_id(), [
            'expires' => time() + 2592000, 'path' => $cookie['path'], 'secure' => $cookie['secure'],
            'httponly' => true, 'samesite' => 'Lax',
        ]);
    }
}

function authView(Context $ctx): array
{
    return ['session' => (new Context($ctx->db, $ctx->org['public_slug']))->sessionInfo()];
}

/** Only a configured, direct trusted proxy may supply a single client address.
 * The proxy must replace (not append) the incoming X-Forwarded-For value.
 */
function authClientAddress(array $config,array $server):string
{
    $direct=(string)($server['REMOTE_ADDR']??'');
    if(!filter_var($direct,FILTER_VALIDATE_IP))return 'local';
    $trusted=$config['trusted_proxy_addresses']??[];
    if(empty($config['trust_proxy'])||!is_array($trusted)||!in_array($direct,$trusted,true))return $direct;
    $forwarded=trim((string)($server['HTTP_X_FORWARDED_FOR']??''));
    return filter_var($forwarded,FILTER_VALIDATE_IP)?$forwarded:$direct;
}

function authAttemptKey(Context $ctx, string $kind, string $identity = ''): string
{
    $ip = authClientAddress($ctx->db->config,$_SERVER);
    return strtolower($kind) . ':' . hex(authDigest($ctx->db->config, 'rate-limit', $ip . "\0" . $identity));
}

function authCheckRate(Context $ctx, string $action, string $identity, int $limit, int $seconds): void
{
    $count = $ctx->db->one("SELECT COUNT(*) AS hits FROM audit_events WHERE org_id = ? AND event_kind = 'AUTH_RESULT'
        AND request_id = ? AND occurred_at >= ?", [bytes($ctx->org['id']), authAttemptKey($ctx, $action, $identity), utc(time() - $seconds)]);
    if ((int) ($count['hits'] ?? 0) >= $limit) {
        throw new Fault(429, 'تجاوزت عدد المحاولات. حاول مجدداً بعد قليل.');
    }
}

function authLogAttempt(Context $ctx, string $action, string $identity, string $result, ?string $actor = null): void
{
    audit($ctx->db, 'AUTH_RESULT', $ctx->org['id'], $ctx->org['id'], $actor ?? $ctx->actor,
        ['action' => $action], ['request_id' => authAttemptKey($ctx, $action, $identity), 'result_code' => $result]);
}

function authPasswordMatches(Database $db, ?array $user, mixed $password): bool
{
    $record = $user === null ? null : authCredential($db, $user['id'], 'PASSWORD');
    $validInput = is_string($password) && strlen($password) <= 72 && !str_contains($password, "\0");
    $digest = $record['secret_digest'] ?? '$2y$12$HFMtnLRyPq./Fu4McCf7Ne/ezgPJMZ0JjD9GUyXTh13uhIbAV8wHW';
    $valid = password_verify($validInput ? $password : '', $digest);
    return $validInput && $record !== null && $valid;
}

function authLogin(Context $ctx, array $data): array
{
    $code = $data['code'] ?? $data['otp'] ?? $data['totp'] ?? '';
    $pending = $_SESSION['mrasim_2fa'] ?? null;
    if (!isset($data['password']) && is_array($pending)) {
        if ($pending['expires'] < time()) {
            unset($_SESSION['mrasim_2fa']);
            throw new Fault(401, 'انتهت مهلة التحقق. سجّل الدخول مجدداً.');
        }
        $user = $ctx->db->get('users', requireId($pending['user']));
        $remember = (bool) $pending['remember'];
        if ($user === null || (int) $user['auth_epoch'] !== $pending['epoch']) {
            unset($_SESSION['mrasim_2fa']);
            throw new Fault(401, 'سجّل الدخول مجدداً.');
        }
    } else {
        $email = authNormalizedEmail($data['email'] ?? $data['email_normalized'] ?? null);
        $remember = filter_var($data['remember'] ?? false, FILTER_VALIDATE_BOOL);
        authCheckRate($ctx, 'LOGIN_EMAIL', $email, 10, 900);
        authCheckRate($ctx, 'LOGIN_IP', '', 40, 900);
        $user = $ctx->db->one('SELECT * FROM users WHERE email_normalized = ?', [$email]);
        if (!authPasswordMatches($ctx->db, $user, $data['password'] ?? null) || $user['state'] !== 'ACTIVE') {
            $ctx->db->tx($ctx->org['id'], function () use ($ctx, $email): void {
                authLogAttempt($ctx, 'LOGIN_EMAIL', $email, 'LOGIN_FAILURE');
                authLogAttempt($ctx, 'LOGIN_IP', '', 'LOGIN_FAILURE');
            });
            throw new Fault(401, 'اسم المستخدم أو كلمة المرور غير صحيحة.');
        }
    }

    $result = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $user, $code, $remember): array|Fault {
        $fresh = $ctx->db->get('users', $user['id']);
        if ($fresh === null || $fresh['state'] !== 'ACTIVE' || $fresh['auth_epoch'] !== $user['auth_epoch']) {
            return new Fault(401, 'تغيرت حالة الحساب. سجّل الدخول مجدداً.');
        }
        if(class_exists('BranchExternalAccess')&&!BranchExternalAccess::permitted($ctx->db,$fresh))return new Fault(403,'تفويض الحساب المحلي منتهي أو غير متاح.');
        // Re-evaluate the persisted policy while holding the same organization
        // transaction lock as org.update; reject before creating an active session.
        $org=$ctx->db->get('org_units',$ctx->org['id']);
        [$staff,$supplier,$historicalSupplier]=authPortalAudience($ctx->db,$ctx->org['id'],$fresh['id']);
        if(!$org || !moduleAudienceAllowed(moduleFlags($org),$staff,$supplier,$historicalSupplier)){
            authLogAttempt($ctx,'LOGIN',(string)$fresh['email_normalized'],'LOGIN_MODULE_DISABLED','user:'.hex($fresh['id']));
            return new Fault(403,'هذا الحساب لا يملك مساحة عمل مفعلة. تواصل مع الإدارة.');
        }
        $factor = authCredential($ctx->db, $user['id'], 'TOTP');
        if ($factor !== null) {
            if (!is_string($code) || trim($code) === '') {
                return ['totpRequired' => true];
            }
            authCheckRate($ctx, 'TOTP', hex($user['id']), 8, 900);
            if (!authCheckFactor($ctx, $factor, $code, true)) {
                authLogAttempt($ctx, 'TOTP', hex($user['id']), 'INVALID_FACTOR');
                return new Fault(401, 'رمز التحقق غير صالح أو سبق استخدامه.');
            }
        }
        authLogAttempt($ctx, 'LOGIN', (string) $user['email_normalized'], 'LOGIN_SUCCESS', 'user:' . hex($user['id']));
        return authCreateSession($ctx->db, $user, $remember);
    });
    if ($result instanceof Fault) {
        throw $result;
    }
    if (!empty($result['totpRequired'])) {
        $_SESSION['mrasim_2fa'] = [
            'user' => hex($user['id']), 'epoch' => (int) $user['auth_epoch'], 'remember' => $remember, 'expires' => time() + 300,
        ];
        return ['totpRequired' => true, 'requiresTotp' => true];
    }
    authActivateSession($result);
    $view=authView($ctx);
    if (!$view['session']['user']) throw new Fault(403,'هذا الحساب لا يملك مساحة عمل مفعلة. تواصل مع الإدارة.');
    recovery48RememberLogin($ctx,$user,$remember);
    return $view;
}

function authSignup(Context $ctx, array $data): array
{
    if(class_exists('BranchRuntimeBootstrap')&&BranchRuntimeBootstrap::verifiedFor($ctx->db)?->mode()==='BRANCH_ACTIVE')throw new Fault(403,'يلزم تفويض حساب محلي موقّع من الإدارة المركزية.');
    requireModule($ctx,'customers');
    if ($ctx->user !== null) {
        throw new Fault(409, 'سجّل الخروج أولاً لإنشاء حساب عميل جديد.');
    }
    $email = authNormalizedEmail($data['email'] ?? $data['email_normalized'] ?? null);
    $password = authNewPassword($data['password'] ?? null);
    $name = label($data['display_name'] ?? $data['name'] ?? null, 160);
    $phone = authPhone($data['phone'] ?? $data['phone_e164'] ?? null);
    $result = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $email, $password, $name, $phone): array {
        requireModule(new Context($ctx->db,$ctx->org['public_slug']),'customers');
        authCheckRate($ctx, 'SIGNUP', '', 8, 3600);
        if ($ctx->db->one('SELECT id FROM users WHERE email_normalized = ? OR phone_e164 = ?', [$email, $phone]) !== null) {
            throw new Fault(409, 'يوجد حساب يستخدم البريد أو رقم الهاتف المدخل.');
        }
        $id = newId();
        $actor = 'user:' . hex($id);
        $user = $ctx->db->insert('users', [
            'id' => $id, 'display_name' => $name, 'email_normalized' => $email, 'phone_e164' => $phone,
            'state' => 'ACTIVE', 'locale' => 'ar', 'notification_preferences' => ['app' => true, 'email' => false, 'version' => 1],
        ], $actor);
        authSetPassword($ctx->db, $id, $password, $actor);
        authLogAttempt($ctx, 'SIGNUP', '', 'ACCOUNT_CREATED', $actor);
        return authCreateSession($ctx->db, $user, false);
    });
    authActivateSession($result);
    return authView($ctx);
}

function authLogout(Context $ctx): array
{
    if ($ctx->sessionRecord !== null) {
        $ctx->db->tx($ctx->org['id'], function () use ($ctx): void {
            $row = $ctx->db->get('auth_records', $ctx->sessionRecord['id']);
            if ($row !== null && $row['state'] === 'ACTIVE') {
                $ctx->db->update('auth_records', $row, ['state' => 'REVOKED', 'revoked_at' => utc()], $ctx->actor);
            }
        });
    }
    authClearSession();
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_regenerate_id(true);
    }
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    return authView($ctx);
}

function authBumpEpoch(Context $ctx, array $user, bool $keepCurrent = false): array
{
    $updated = $ctx->db->update('users', $user, ['auth_epoch' => (int) $user['auth_epoch'] + 1], $ctx->actor);
    $sessions = $ctx->db->all("SELECT * FROM auth_records WHERE user_id = ? AND credential_kind = 'SESSION' AND state = 'ACTIVE'",
        [bytes($user['id'])]);
    foreach ($sessions as $record) {
        $changes = $keepCurrent && $record['id'] === ($ctx->sessionRecord['id'] ?? null)
            ? ['auth_epoch_at_issue' => $updated['auth_epoch']]
            : ['state' => 'REVOKED', 'revoked_at' => utc()];
        $ctx->db->update('auth_records', $record, $changes, $ctx->actor);
    }
    return $updated;
}

function authPasswordChange(Context $ctx, array $data): array
{
    $user = $ctx->signedIn(true);
    $password = authNewPassword($data['password'] ?? $data['new_password'] ?? null);
    if (!authPasswordMatches($ctx->db, $user, $data['current_password'] ?? null)) {
        throw new Fault(403, 'كلمة المرور الحالية غير صحيحة.');
    }
    if (hash_equals((string)$data['current_password'], $password)) throw new Fault(422, 'اختر كلمة مرور جديدة مختلفة عن الحالية.');
    $ctx->db->tx($ctx->org['id'], function () use ($ctx, $user, $password): void {
        $fresh = $ctx->db->get('users', $user['id']);
        if ($fresh === null || $fresh['auth_epoch'] !== $user['auth_epoch']) {
            throw new Fault(409, 'تغيّر الحساب، أعد تسجيل الدخول.');
        }
        authSetPassword($ctx->db, $user['id'], $password, $ctx->actor);
        authBumpEpoch($ctx, $fresh, true);
    });
    return authView($ctx);
}

function authProfile(Context $ctx, array $data): array
{
    $user = $ctx->signedIn();
    $changes = [];
    if (array_key_exists('display_name', $data) || array_key_exists('name', $data)) {
        $changes['display_name'] = label($data['display_name'] ?? $data['name'], 160);
    }
    if (array_key_exists('email', $data) || array_key_exists('email_normalized', $data)) {
        $email = authNormalizedEmail($data['email'] ?? $data['email_normalized']);
        if ($email !== $user['email_normalized']) {
            if (!authPasswordMatches($ctx->db, $user, $data['current_password'] ?? null)) {
                throw new Fault(403, 'أدخل كلمة المرور الحالية لتغيير البريد الإلكتروني.');
            }
            $changes += ['email_normalized' => $email, 'email_verified_at' => null];
        }
    }
    if (array_key_exists('phone', $data) || array_key_exists('phone_e164', $data)) {
        $phone = authPhone($data['phone'] ?? $data['phone_e164'] ?? null);
        if ($phone !== $user['phone_e164']) {
            if (!authPasswordMatches($ctx->db,$user,$data['current_password']??null)) throw new Fault(403,'أدخل كلمة المرور الحالية لتغيير رقم الهاتف.');
            $changes += ['phone_e164' => $phone, 'phone_verified_at' => null];
        }
    }
    if (isset($data['notification_preferences']) && is_array($data['notification_preferences'])) {
        $prefs = unpackJson($user['notification_preferences']);
        foreach (['app', 'email', 'sms', 'whatsapp', 'push', 'booking', 'payments', 'reminders', 'marketing', 'operations', 'optional'] as $channel) {
            if (array_key_exists($channel, $data['notification_preferences'])) {
                $setting = $data['notification_preferences'][$channel];
                if (is_array($setting) && in_array($channel, ['optional', 'reminders', 'marketing'], true)) {
                    $prefs[$channel] = [];
                    foreach (array_intersect_key($setting, array_flip(['app', 'email', 'sms', 'whatsapp', 'push'])) as $key => $value) {
                        $prefs[$channel][$key] = filter_var($value, FILTER_VALIDATE_BOOL);
                    }
                } else {
                    $prefs[$channel] = filter_var($setting, FILTER_VALIDATE_BOOL);
                }
            }
        }
        $prefs['version'] = 1;
        $prefs['updated_at'] = utc();
        $changes['notification_preferences'] = $prefs;
    }
    if ($changes !== []) {
        $ctx->db->tx($ctx->org['id'], function () use ($ctx, $user, $changes): void {
            $email = $changes['email_normalized'] ?? null;
            $phone = $changes['phone_e164'] ?? null;
            if ($ctx->db->one('SELECT id FROM users WHERE id <> ? AND (email_normalized = ? OR phone_e164 = ?)',
                [bytes($user['id']), $email, $phone]) !== null) {
                throw new Fault(409, 'يستخدم حساب آخر البريد أو الهاتف المدخل.');
            }
            $new = $ctx->db->update('users', $user, $changes, $ctx->actor);
            if ($email !== null) {
                authBumpEpoch($ctx, $new, true);
            }
        });
    }
    return authView($ctx);
}

function authSessionRevoke(Context $ctx, array $data): array
{
    $user = $ctx->signedIn();
    $id = requireId($data['session_id'] ?? $data['id'] ?? null);
    $ctx->db->tx($ctx->org['id'], function () use ($ctx, $user, $id): void {
        $session = $ctx->db->get('auth_records', $id);
        if ($session === null || $session['user_id'] !== $user['id'] || $session['credential_kind'] !== 'SESSION') {
            throw new Fault(404, 'لم يُعثر على الجلسة.');
        }
        if ($session['state'] === 'ACTIVE') {
            $ctx->db->update('auth_records', $session, ['state' => 'REVOKED', 'revoked_at' => utc()], $ctx->actor);
        }
    });
    if (($ctx->sessionRecord['id'] ?? null) === $id) {
        return authLogout($ctx);
    }
    return authView($ctx);
}

function authIssueToken(Context $ctx, array $user, string $kind, string $issuer, int $lifetime): array
{
    $db = $ctx->db;
    $older = $db->all("SELECT * FROM auth_records WHERE user_id = ? AND credential_kind = ? AND issuer_key = ? AND state = 'ACTIVE'",
        [bytes($user['id']), $kind, $issuer]);
    foreach ($older as $row) {
        $db->update('auth_records', $row, ['state' => 'REVOKED', 'revoked_at' => utc()], $ctx->actor);
    }
    $selector = bin2hex(random_bytes(16));
    $verifier = bin2hex(random_bytes(32));
    $row = $db->insert('auth_records', [
        'user_id' => $user['id'], 'credential_kind' => $kind, 'issuer_key' => $issuer,
        'selector_digest' => authDigest($db->config, 'token-selector', $selector),
        'secret_digest' => authDigest($db->config, 'token-verifier', $verifier),
        'auth_epoch_at_issue' => $user['auth_epoch'], 'state' => 'ACTIVE', 'expires_at' => utc(time() + $lifetime),
        'public_metadata' => ['org' => hex($ctx->org['id'])],
    ], $ctx->actor);
    return ['token' => $selector . '.' . $verifier, 'expires_at' => $row['expires_at']];
}

function authFindToken(Context $ctx, mixed $token, string $kind, string $issuer): ?array
{
    if (!is_string($token) || preg_match('/\A([a-f0-9]{32})\.([a-f0-9]{64})\z/D', $token, $parts) !== 1) {
        return null;
    }
    $db = $ctx->db;
    $row = $db->one("SELECT * FROM auth_records WHERE credential_kind = ? AND issuer_key = ? AND selector_digest = ?
        AND state = 'ACTIVE' AND expires_at > ?", [
        $kind, $issuer, bytes(authDigest($db->config, 'token-selector', $parts[1])), utc(),
    ]);
    if ($row === null || !hash_equals($row['secret_digest'] ?? '', authDigest($db->config, 'token-verifier', $parts[2]))
        || (unpackJson($row['public_metadata'])['org'] ?? null) !== hex($ctx->org['id'])) {
        return null;
    }
    $user = $db->get('users', $row['user_id']);
    if ($user === null || (int) $row['auth_epoch_at_issue'] !== (int) $user['auth_epoch']) {
        return null;
    }
    return ['record' => $row, 'user' => $user];
}

function authPreviewMail(Context $ctx, string $email): bool
{
    return $ctx->isDemo() && str_ends_with($email, '.test');
}

function authDeliverToken(Context $ctx, string $email, string $purpose, array $token): array
{
    if (authPreviewMail($ctx, $email)) {
        return $token + ['demoToken' => $token['token'], 'sent' => true];
    }
    $config = $ctx->db->config;
    $base = (string) ($config['base_url'] ?? '');
    $from = (string) ($config['mail_from'] ?? '');
    if (empty($config['mail_enabled']) || !preg_match('~^https?://[^\s]+$~', $base)
        || filter_var($from, FILTER_VALIDATE_EMAIL) === false) {
        return ['sent' => false];
    }
    [$route, $title] = match ($purpose) {
        'invite' => ['invite', 'دعوة الانضمام إلى مراسيم'],
        'verify' => ['verify', 'التحقق من البريد الإلكتروني في مراسيم'],
        default => ['reset', 'إعادة تعيين كلمة مرور مراسيم'],
    };
    $link = $base . '/?org=' . rawurlencode($ctx->org['public_slug']) . '#' . $route . '?token=' . rawurlencode($token['token']);
    $message = "استخدم الرابط التالي لإتمام الطلب.\n\n$link\n\nمراسيم";
    $subject = '=?UTF-8?B?' . base64_encode($title) . '?=';
    $sent = @mail($email, $subject, $message, [
        'From' => $from, 'Content-Type' => 'text/plain; charset=UTF-8', 'MIME-Version' => '1.0',
    ]);
    return ['sent' => $sent];
}

function authForgot(Context $ctx, array $data): array
{
    $email = authNormalizedEmail($data['email'] ?? $data['email_normalized'] ?? null);
    $token = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $email): ?array {
        authCheckRate($ctx, 'RESET_REQUEST', '', 12, 3600);
        authCheckRate($ctx, 'RESET_EMAIL', $email, 4, 3600);
        authLogAttempt($ctx, 'RESET_REQUEST', '', 'REQUESTED');
        authLogAttempt($ctx, 'RESET_EMAIL', $email, 'REQUESTED');
        $user = $ctx->db->one("SELECT * FROM users WHERE email_normalized = ? AND state = 'ACTIVE'", [$email]);
        if ($user === null || (!authPreviewMail($ctx, $email)
            && ($user['email_verified_at'] === null || empty($ctx->db->config['mail_enabled'])))) {
            return null;
        }
        return authIssueToken($ctx, $user, 'PASSWORD_RESET', 'LOCAL', 1800);
    });
    $delivery = $token === null ? [] : authDeliverToken($ctx, $email, 'reset', $token);
    return ['accepted' => true] + (authPreviewMail($ctx, $email) ? $delivery : []);
}

function authReset(Context $ctx, array $data): array
{
    $password = authNewPassword($data['password'] ?? $data['new_password'] ?? null);
    $found = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $data, $password): bool {
        authCheckRate($ctx, 'RESET_COMPLETE', '', 12, 900);
        $item = authFindToken($ctx, $data['token'] ?? null, 'PASSWORD_RESET', 'LOCAL');
        authLogAttempt($ctx, 'RESET_COMPLETE', '', $item === null ? 'INVALID_TOKEN' : 'TOKEN_ACCEPTED');
        if ($item === null || $item['user']['state'] !== 'ACTIVE') {
            return false;
        }
        $user = $item['user'];
        $ctx->db->update('auth_records', $item['record'], ['state' => 'CONSUMED', 'used_at' => utc()], $ctx->actor);
        authSetPassword($ctx->db, $user['id'], $password, $ctx->actor);
        authBumpEpoch($ctx, $user);
        return true;
    });
    if (!$found) {
        throw new Fault(410, 'رابط إعادة التعيين غير صالح أو انتهت مدته.');
    }
    return ['reset' => true] + authView($ctx);
}

function authEmailVerify(Context $ctx, array $data): array
{
    if (!empty($data['token'])) {
        $found = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $data): bool {
            authCheckRate($ctx, 'VERIFY_COMPLETE', '', 12, 900);
            $item = authFindToken($ctx, $data['token'], 'EMAIL_VERIFY', 'LOCAL');
            authLogAttempt($ctx, 'VERIFY_COMPLETE', '', $item === null ? 'INVALID_TOKEN' : 'TOKEN_ACCEPTED');
            if ($item === null || $item['user']['state'] !== 'ACTIVE') {
                return false;
            }
            $ctx->db->update('auth_records', $item['record'], ['state' => 'CONSUMED', 'used_at' => utc()], $ctx->actor);
            $ctx->db->update('users', $item['user'], ['email_verified_at' => utc()], $ctx->actor);
            return true;
        });
        if (!$found) {
            throw new Fault(410, 'رابط التحقق غير صالح أو انتهت مدته.');
        }
        return ['verified' => true] + authView($ctx);
    }
    $user = $ctx->signedIn();
    if ($user['email_verified_at'] !== null) {
        return ['verified' => true] + authView($ctx);
    }
    if (!authPreviewMail($ctx, $user['email_normalized']) && empty($ctx->db->config['mail_enabled'])) {
        throw new Fault(503, 'قناة البريد الإلكتروني غير مهيأة.');
    }
    $token = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $user): array {
        authCheckRate($ctx, 'VERIFY_REQUEST', hex($user['id']), 4, 3600);
        authLogAttempt($ctx, 'VERIFY_REQUEST', hex($user['id']), 'REQUESTED');
        return authIssueToken($ctx, $user, 'EMAIL_VERIFY', 'LOCAL', 3600);
    });
    return authDeliverToken($ctx, $user['email_normalized'], 'verify', $token);
}

function authInvite(Context $ctx, array $data): array
{
    if (!empty($data['token'])) {
        $password = authNewPassword($data['password'] ?? null);
        $result = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $data, $password): ?array {
            authCheckRate($ctx, 'INVITE_COMPLETE', '', 12, 900);
            $item = authFindToken($ctx, $data['token'], 'PASSWORD_RESET', 'INVITE');
            authLogAttempt($ctx, 'INVITE_COMPLETE', '', $item === null ? 'INVALID_TOKEN' : 'TOKEN_ACCEPTED');
            if ($item === null || $item['user']['state'] !== 'INVITED') {
                return null;
            }
            $user = $item['user'];
            $fresh=new Context($ctx->db,$ctx->org['public_slug']);
            $flags=moduleFlags($fresh->org);
            $pending=$ctx->db->all("SELECT audience FROM role_grants WHERE org_id=? AND user_id=? AND state IN ('PENDING','ACTIVE')",[bytes($ctx->org['id']),bytes($user['id'])]);
            $audiences=array_column($pending,'audience');
            if (!moduleAudienceAllowed($flags,in_array('STAFF',$audiences,true),in_array('SUPPLIER',$audiences,true),in_array('SUPPLIER',$audiences,true))) throw new Fault(403,'مساحة عمل الدعوة غير مفعلة.');
            $actor = 'user:' . hex($user['id']);
            $changes = ['state' => 'ACTIVE', 'email_verified_at' => utc()];
            if (!empty($data['display_name'])) {
                $changes['display_name'] = label($data['display_name'], 160);
            }
            $user = $ctx->db->update('users', $user, $changes, $actor);
            authSetPassword($ctx->db, $user['id'], $password, $actor);
            $ctx->db->update('auth_records', $item['record'], ['state' => 'CONSUMED', 'used_at' => utc()], $actor);
            $grants = $ctx->db->all("SELECT * FROM role_grants WHERE org_id = ? AND user_id = ? AND state = 'PENDING'",
                [bytes($ctx->org['id']), bytes($user['id'])]);
            foreach ($grants as $grant) {
                $ctx->db->update('role_grants', $grant, ['state' => 'ACTIVE'], $actor);
            }
            return authCreateSession($ctx->db, $user, false);
        });
        if ($result === null) {
            throw new Fault(410, 'رابط الدعوة غير صالح أو انتهت مدته.');
        }
        authActivateSession($result);
        return ['accepted' => true] + authView($ctx);
    }

    $unit = empty($data['unit_id']) ? $ctx->org : $ctx->unit(requireId($data['unit_id']));
    $ctx->must('users', $unit['id']);
    $email = authNormalizedEmail($data['email'] ?? $data['email_normalized'] ?? null);
    
    $name = label($data['display_name'] ?? $data['name'] ?? null, 160);
    $token = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $data, $unit, $email, $name): array {
        $user = $ctx->db->one('SELECT * FROM users WHERE email_normalized = ?', [$email]);
        if ($user !== null && $user['state'] !== 'INVITED') {
            throw new Fault(409, 'الحساب مسجل؛ استخدم إسناد الدور من إدارة المستخدمين.');
        }
        $user ??= $ctx->db->insert('users', ['display_name' => $name, 'email_normalized' => $email, 'state' => 'INVITED'], $ctx->actor);
        if (empty($data['role_id'])) requireModule(new Context($ctx->db,$ctx->org['public_slug']),'customers');
        if (!empty($data['role_id'])) {
            authInviteGrant($ctx, $unit, $user['id'], $data);
        }
        return authIssueToken($ctx, $user, 'PASSWORD_RESET', 'INVITE', 172800) + ['id' => hex($user['id'])];
    });
    return ['id' => $token['id'], 'token' => $token['token'], 'expires_at' => $token['expires_at'], 'sent' => false];
}

function authInviteGrant(Context $ctx, array $unit, string $user, array $data): void
{
    $ctx->must('roles', $unit['id']);
    $role = $ctx->record('roles', $data['role_id']);
    $scope = strtoupper((string) ($data['scope_mode'] ?? 'UNIT'));
    if ($role['state'] !== 'ACTIVE' || !in_array($role['unit_kind_allowed'], ['BOTH', $unit['unit_kind']], true)
        || !in_array($scope, ['UNIT', 'SUBTREE'], true) || ($scope === 'SUBTREE' && $role['scope_allowed'] !== 'WITH_SUBTREE')) {
        throw new Fault(422, 'الدور غير متاح لنطاق هذا الفرع.');
    }
    if (!$ctx->can('*', $unit['id'])) {
        $permissions = $ctx->db->all("SELECT permission_code FROM role_permissions WHERE org_id = ? AND role_id = ? AND state = 'ENABLED'",
            [bytes($ctx->org['id']), bytes($role['id'])]);
        foreach ($permissions as $permission) {
            if (!$ctx->can($permission['permission_code'], $unit['id']) || $scope === 'SUBTREE') {
                throw new Fault(403, 'لا تملك صلاحية منح هذا الدور.');
            }
        }
    }
    $supplier = null;
    if ($role['audience'] === 'SUPPLIER') {
        requireModule(new Context($ctx->db,$ctx->org['public_slug']),'suppliers');
        $row = $ctx->record('suppliers', $data['supplier_id'] ?? null);
        $ctx->must('suppliers', $row['managing_unit_id']);
        if ($row['state'] !== 'ACTIVE') {
            throw new Fault(422, 'المورد غير نشط.');
        }
        $supplier = $row['id'];
    }
    $grants = $ctx->db->all("SELECT * FROM role_grants WHERE org_id = ? AND role_id = ? AND state IN ('ACTIVE','PENDING')
        AND (valid_to IS NULL OR valid_to > ?)", [bytes($ctx->org['id']), bytes($role['id']), utc()]);
    $seats = [];
    foreach ($grants as $grant) {
        if ($grant['supplier_id'] === $supplier && $grant['unit_id'] === $unit['id']) {
            if ($grant['user_id'] === $user) {
                return;
            }
            $seats[(int) $grant['seat_no']] = true;
        }
    }
    $seat = null;
    if ($role['seat_limit'] !== null) {
        for ($number = 1; $number <= (int) $role['seat_limit']; $number++) {
            if (!isset($seats[$number])) {
                $seat = $number;
                break;
            }
        }
        if ($seat === null) {
            throw new Fault(409, 'جميع مقاعد الدور مشغولة.');
        }
    }
    $ctx->db->insert('role_grants', [
        'org_id' => $ctx->org['id'], 'unit_id' => $unit['id'], 'user_id' => $user, 'role_id' => $role['id'],
        'audience' => $role['audience'], 'supplier_id' => $supplier, 'scope_mode' => $scope,
        'seat_no' => $seat, 'valid_from' => utc(), 'state' => 'PENDING',
    ], $ctx->actor);
}

function authBase32(string $bytes): string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $result = '';
    $buffer = 0;
    $bits = 0;
    foreach (str_split($bytes) as $byte) {
        $buffer = ($buffer << 8) | ord($byte);
        $bits += 8;
        while ($bits >= 5) {
            $bits -= 5;
            $result .= $alphabet[($buffer >> $bits) & 31];
        }
        $buffer &= (1 << $bits) - 1;
    }
    return $bits === 0 ? $result : $result . $alphabet[($buffer << (5 - $bits)) & 31];
}

function authTotpCounter(string $secret, string $code): ?int
{
    if (preg_match('/\A\d{6}\z/D', $code) !== 1) {
        return null;
    }
    $window = intdiv(time(), 30);
    foreach ([$window, $window - 1, $window + 1] as $counter) {
        $digest = hash_hmac('sha1', pack('N2', intdiv($counter, 4294967296), $counter % 4294967296), $secret, true);
        $offset = ord($digest[19]) & 15;
        $binary = (ord($digest[$offset]) & 127) << 24
            | ord($digest[$offset + 1]) << 16 | ord($digest[$offset + 2]) << 8 | ord($digest[$offset + 3]);
        if (hash_equals(str_pad((string) ($binary % 1000000), 6, '0', STR_PAD_LEFT), $code)) {
            return $counter;
        }
    }
    return null;
}

function authCheckFactor(Context $ctx, array $factor, string $code, bool $allowRecovery): bool
{
    $code = strtoupper(trim($code));
    $db = $ctx->db;
    $metadata = unpackJson($factor['public_metadata']);
    $secret = decryptLocal($db->config, $factor['secret_ciphertext']);
    $counter = authTotpCounter($secret, $code);
    $actor = 'user:' . hex($factor['user_id']);
    if ($counter !== null && $counter > (int) ($metadata['last_counter'] ?? -1)) {
        $metadata['last_counter'] = $counter;
        $db->update('auth_records', $factor, ['used_at' => utc(), 'public_metadata' => $metadata], $actor);
        return true;
    }
    if (!$allowRecovery || preg_match('/\A[A-F0-9]{4}-?[A-F0-9]{4}-?[A-F0-9]{4}\z/D', $code) !== 1) {
        return false;
    }
    $recovery = $db->one("SELECT * FROM auth_records WHERE user_id = ? AND parent_id = ?
        AND credential_kind = 'RECOVERY_CODE' AND state = 'ACTIVE' AND selector_digest = ?", [
        bytes($factor['user_id']), bytes($factor['id']),
        bytes(authDigest($db->config, 'recovery', str_replace('-', '', $code))),
    ]);
    if ($recovery === null) {
        return false;
    }
    $db->update('auth_records', $recovery, ['state' => 'CONSUMED', 'used_at' => utc()], $actor);
    return true;
}

function authTotpBegin(Context $ctx, array $data): array
{
    $user = $ctx->signedIn();
    if (authCredential($ctx->db, $user['id'], 'TOTP') !== null) {
        throw new Fault(409, 'التحقق بخطوتين مفعّل بالفعل.');
    }
    authCheckRate($ctx, 'TOTP_SETUP', hex($user['id']), 8, 900);
    $valid = authPasswordMatches($ctx->db, $user, $data['password'] ?? $data['current_password'] ?? null);
    $ctx->db->tx($ctx->org['id'], fn() => authLogAttempt($ctx, 'TOTP_SETUP', hex($user['id']), $valid ? 'SETUP' : 'INVALID_PASSWORD'));
    if (!$valid) {
        throw new Fault(403, 'كلمة المرور الحالية غير صحيحة.');
    }
    $secret = random_bytes(20);
    $_SESSION['mrasim_enrollment'] = [
        'user' => hex($user['id']), 'secret' => bin2hex($secret), 'expires' => time() + 300,
    ];
    $base32 = authBase32($secret);
    $issuer = 'MRASIM';
    $account = $user['email_normalized'] ?? $user['display_name'];
    $uri = 'otpauth://totp/' . rawurlencode($issuer . ':' . $account)
        . '?secret=' . $base32 . '&issuer=' . $issuer . '&algorithm=SHA1&digits=6&period=30';
    return ['secret' => $base32, 'uri' => $uri];
}

function authTotpEnable(Context $ctx, array $data): array
{
    $user = $ctx->signedIn();
    $enrollment = $_SESSION['mrasim_enrollment'] ?? null;
    if (!is_array($enrollment) || $enrollment['user'] !== hex($user['id']) || $enrollment['expires'] < time()) {
        throw new Fault(410, 'انتهت مهلة التسجيل. ابدأ الإعداد مجدداً.');
    }
    $code = label($data['code'] ?? $data['otp'] ?? null, 6);
    $secret = hex2bin($enrollment['secret']);
    $counter = authTotpCounter($secret, $code);
    $codes = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $user, $secret, $counter): ?array {
        authCheckRate($ctx, 'TOTP_ENABLE', hex($user['id']), 8, 900);
        authLogAttempt($ctx, 'TOTP_ENABLE', hex($user['id']), $counter === null ? 'INVALID_FACTOR' : 'TOTP_ENABLED');
        if ($counter === null) {
            return null;
        }
        if (authCredential($ctx->db, $user['id'], 'TOTP') !== null) {
            throw new Fault(409, 'التحقق بخطوتين مفعّل بالفعل.');
        }
        $factor = $ctx->db->insert('auth_records', [
            'user_id' => $user['id'], 'credential_kind' => 'TOTP', 'issuer_key' => 'LOCAL',
            'secret_ciphertext' => encryptLocal($ctx->db->config, $secret), 'secret_key_version' => '1',
            'state' => 'ACTIVE', 'used_at' => utc(), 'public_metadata' => ['last_counter' => $counter],
        ], $ctx->actor);
        $codes = [];
        for ($index = 0; $index < 8; $index++) {
            $code = strtoupper(bin2hex(random_bytes(6)));
            $ctx->db->insert('auth_records', [
                'user_id' => $user['id'], 'parent_id' => $factor['id'], 'credential_kind' => 'RECOVERY_CODE',
                'issuer_key' => 'LOCAL', 'selector_digest' => authDigest($ctx->db->config, 'recovery', $code),
                'state' => 'ACTIVE',
            ], $ctx->actor);
            $codes[] = implode('-', str_split($code, 4));
        }
        authBumpEpoch($ctx, $user, true);
        return $codes;
    });
    if ($codes === null) {
        throw new Fault(401, 'رمز التحقق غير صالح أو انتهت مدته.');
    }
    unset($_SESSION['mrasim_enrollment']);
    return ['recoveryCodes' => $codes] + authView($ctx);
}

function authTotpDisable(Context $ctx, array $data): array
{
    $user = $ctx->signedIn();
    $code = label($data['code'] ?? $data['otp'] ?? null, 16);
    authCheckRate($ctx, 'TOTP_DISABLE', hex($user['id']), 8, 900);
    $passwordOk = authPasswordMatches($ctx->db, $user, $data['password'] ?? $data['current_password'] ?? null);
    $success = $ctx->db->tx($ctx->org['id'], function () use ($ctx, $user, $code, $passwordOk): bool {
        $factor = authCredential($ctx->db, $user['id'], 'TOTP');
        if ($factor === null) {
            throw new Fault(409, 'التحقق بخطوتين غير مفعّل.');
        }
        if (!$passwordOk || !authCheckFactor($ctx, $factor, $code, true)) {
            authLogAttempt($ctx, 'TOTP_DISABLE', hex($user['id']), 'INVALID_CREDENTIAL');
            return false;
        }
        $fresh = $ctx->db->get('auth_records', $factor['id']);
        $ctx->db->update('auth_records', $fresh, ['state' => 'REVOKED', 'revoked_at' => utc()], $ctx->actor);
        foreach ($ctx->db->all("SELECT * FROM auth_records WHERE user_id = ? AND parent_id = ? AND state = 'ACTIVE'",
            [bytes($user['id']), bytes($factor['id'])]) as $row) {
            $ctx->db->update('auth_records', $row, ['state' => 'REVOKED', 'revoked_at' => utc()], $ctx->actor);
        }
        authBumpEpoch($ctx, $user, true);
        authLogAttempt($ctx, 'TOTP_DISABLE', hex($user['id']), 'TOTP_DISABLED');
        return true;
    });
    if (!$success) {
        throw new Fault(403, 'كلمة المرور أو رمز التحقق غير صحيح.');
    }
    return authView($ctx);
}

function authAction(Context $ctx, string $name, array $data): array
{
    $name = str_starts_with($name, 'auth.') ? substr($name, 5) : $name;
    if ($ctx->mustChangePassword() && !in_array($name, ['password', 'logout'], true)) throw new Fault(403, 'غيّر كلمة المرور المؤقتة أولًا.');
    return match ($name) {
        'login', 'totpVerify' => authLogin($ctx, $data),
        'signup' => authSignup($ctx, $data),
        'branchExternalRedeem' => BranchExternalAccess::redeem($ctx,$data),
        'branchExternalRecoveryProof' => BranchExternalAccess::recoveryProof($ctx,$data),
        'logout' => authLogout($ctx),
        'invite' => authInvite($ctx, $data),
        'password' => authPasswordChange($ctx, $data),
        'recoveryRequest' => recovery48Request($ctx,$data),
        'recoveryInspect' => recovery48Approve($ctx,$data,true),
        'recoveryApprove' => recovery48Approve($ctx,$data),
        'recoveryVerify' => recovery48Complete($ctx,$data,false),
        'recoveryComplete' => recovery48Complete($ctx,$data,true),
        'recoveryKeys' => recovery48PublicKeys($ctx),
        'forgot', 'reset', 'emailVerify' => throw new Fault(403, 'استعادة الحساب عن طريق الإدارة المحلية فقط.'),
        'sessionRevoke' => authSessionRevoke($ctx, $data),
        'profile' => authProfile($ctx, $data),
        'totpBegin' => authTotpBegin($ctx, $data),
        'totpEnable' => authTotpEnable($ctx, $data),
        'totpDisable' => authTotpDisable($ctx, $data),
        default => throw new Fault(404, 'لم يُعثر على إجراء الحساب المطلوب.'),
    };
}

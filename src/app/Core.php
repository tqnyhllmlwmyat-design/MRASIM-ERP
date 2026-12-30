<?php
declare(strict_types=1);

final class Fault extends RuntimeException
{
    public function __construct(public readonly int $status, string $message)
    {
        parent::__construct($message);
    }
}

final class BinaryParameter
{
    public function __construct(public readonly string $value) {}
}

function bytes(?string $value): ?BinaryParameter
{
    return $value === null ? null : new BinaryParameter($value);
}

function newId(): string
{
    $binary = random_bytes(16);
    $binary[6] = chr((ord($binary[6]) & 0x0f) | 0x40);
    $binary[8] = chr((ord($binary[8]) & 0x3f) | 0x80);
    return $binary;
}

function refId(string $hex): ?string
{
    return preg_match('/\A[0-9a-f]{32}\z/iD', $hex) === 1 ? hex2bin($hex) : null;
}

function requireId(mixed $value): string
{
    $id = is_string($value) ? refId($value) : null;
    if ($id === null) {
        throw new Fault(422, 'المعرّف غير صالح.');
    }
    return $id;
}

function hex(?string $binary): ?string
{
    return $binary === null ? null : bin2hex($binary);
}

function utc(?int $seconds = null): string
{
    if ($seconds !== null) {
        return gmdate('Y-m-d H:i:s', $seconds) . '.000000';
    }
    return (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');
}

function clockAt(string $dateTime, string $timezone): string
{
    return (new DateTimeImmutable($dateTime, new DateTimeZone('UTC')))
        ->setTimezone(new DateTimeZone($timezone))
        ->format('Y-m-d\TH:i');
}

function packJson(mixed $value): string
{
    return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

function unpackJson(?string $value): array
{
    if ($value === null || $value === '') {
        return [];
    }
    $decoded = json_decode($value, true);
    return is_array($decoded) ? $decoded : [];
}

function label(mixed $value, int $max = 180, bool $required = true): string
{
    if ($value === null && !$required) {
        return '';
    }
    if (!is_string($value) || preg_match('//u', $value) !== 1) {
        throw new Fault(422, 'النص المدخل غير صالح.');
    }
    $value = trim(str_replace(["\r\n", "\r"], "\n", $value));
    $count = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : preg_match_all('/./us', $value);
    if (($required && $value === '') || $count > $max || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/', $value)) {
        throw new Fault(422, "أدخل نصاً صالحاً لا يتجاوز {$max} حرفاً.");
    }
    return $value;
}

/** Fixed nullable additive migration. Call only within an authorized maintenance path. */
function receiptSchemaCurrent(Database $db):bool
{
    if($db->mysql){
        $col=$db->one("SELECT DATA_TYPE AS kind,IS_NULLABLE AS nullable FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='financial_operations' AND column_name='receipt_metadata'");
        if(!$col)return false;
        if($col['kind']!=='json'||$col['nullable']!=='YES')throw new RuntimeException('Invalid receipt metadata schema.');
        return true;
    }
    foreach($db->all('PRAGMA table_info(financial_operations)') as $col)if($col['name']==='receipt_metadata'){
        if(strtoupper($col['type'])!=='TEXT'||(int)$col['notnull']!==0)throw new RuntimeException('Invalid receipt metadata schema.');
        return true;
    }
    return false;
}
function ensureReceiptSchema(Database $db):void
{
    if(receiptSchemaCurrent($db))return;
    if($db->mysql){
        if($db->inManagedTransaction()||$db->pdo->inTransaction())throw new RuntimeException('Receipt schema needs independent maintenance.');
        $db->pdo->exec('ALTER TABLE financial_operations ADD COLUMN receipt_metadata JSON NULL');
    }else $db->pdo->exec("ALTER TABLE financial_operations ADD COLUMN receipt_metadata TEXT CHECK (receipt_metadata IS NULL OR (typeof(receipt_metadata)='text' AND json_valid(receipt_metadata)))");
    if(!receiptSchemaCurrent($db))throw new RuntimeException('Receipt schema upgrade incomplete.');
}

/** Internal receipt annotations are not evidence or authorization. */
function receiptMetadata(mixed $input): ?array
{
    if($input===null)return null;
    if(is_string($input))$input=json_decode($input,true,16,JSON_THROW_ON_ERROR);
    if(!is_array($input)||array_is_list($input))throw new Fault(422,'بيانات سند القبض غير صالحة.');
    if(array_diff(array_keys($input),['transaction_date','proof_reference','notes','match_note']))throw new Fault(422,'حقول سند القبض غير صالحة.');
    $date=$input['transaction_date']??null;
    if($date!==null&&(!is_string($date)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date)||!checkdate((int)substr($date,5,2),(int)substr($date,8,2),(int)substr($date,0,4))))
        throw new Fault(422,'تاريخ المعاملة غير صالح.');
    return ['transaction_date'=>$date,'proof_reference'=>label($input['proof_reference']??'',160,false),
        'notes'=>label($input['notes']??'',700,false),'match_note'=>label($input['match_note']??'',700,false)];
}

const MRASIM_ENTITIES = [
    'org_units' => 'T01', 'users' => 'T02', 'auth_records' => 'T03',
    'roles' => 'T04', 'role_permissions' => 'T05', 'role_grants' => 'T06',
    'suppliers' => 'T07', 'catalog_items' => 'T08', 'bookings' => 'T09',
    'calendar_blocks' => 'T10', 'documents' => 'T11', 'document_lines' => 'T12',
    'work_orders' => 'T13', 'work_order_lines' => 'T14', 'approvals' => 'T15',
    'financial_accounts' => 'T16', 'financial_operations' => 'T17', 'ledger_entries' => 'T18',
    'attachments' => 'T19', 'notifications' => 'T20', 'audit_events' => 'T21',
    'complaints' => 'T22', 'sync_conflicts' => 'T23',
];

const MRASIM_PERMISSIONS = [
    'org', 'users', 'roles', 'catalog', 'bookings', 'confirm', 'documents', 'operations',
    'inspect', 'suppliers', 'finance', 'approve', 'pay', 'reports', 'audit', 'settings', 'portal',
];

const MRASIM_JSON_FIELDS = [
    'runtime_policy', 'public_contact', 'booking_policy', 'approval_policy', 'currency_policy', 'notification_preferences',
    'public_metadata', 'service_tags', 'business_contact', 'service_hours', 'price_rules', 'policy_snapshot',
    'party_snapshot', 'terms_snapshot', 'receipt_metadata', 'request_summary', 'template_data', 'before_state',
    'after_state', 'changed_fields', 'effective_context', 'event_details',
];

const MRASIM_PRIVATE_FIELDS = [
    'guest_contact_encrypted', 'secret_ciphertext', 'selector_digest', 'secret_digest',
    'secret_key_version', 'beneficiary_ref', 'beneficiary_snapshot_ref', 'bank_fingerprint',
    'provider_account_ref', 'credentials_ref', 'storage_key', 'encryption_key_ref',
    'recipient_contact_ref', 'provider_message_id', 'lease_key', 'dedupe_key', 'command_digest',
];

function binaryField(string $field): bool
{
    return uuidField($field) || str_ends_with($field, '_digest') || in_array($field, [
        'guest_contact_encrypted', 'secret_ciphertext', 'dedupe_key', 'bank_fingerprint',
    ], true);
}

function uuidField(string $field): bool
{
    return in_array($field, ['id', 'lease_key', 'reversal_of_unique'], true)
        || (str_ends_with($field, '_id') && !in_array($field, ['request_id', 'provider_message_id'], true));
}

function safeRow(string $table, array $row): array
{
    foreach ($row as $field => $value) {
        if (in_array($field, MRASIM_PRIVATE_FIELDS, true)) {
            unset($row[$field]);
        } elseif (in_array($field, MRASIM_JSON_FIELDS, true)) {
            $row[$field] = is_array($value) ? $value : unpackJson($value);
        } elseif (is_string($value) && binaryField($field) && strlen($value) === (uuidField($field) ? 16 : 32)) {
            $row[$field] = hex($value);
        }
    }
    if ($table === 'financial_operations') unset($row['receipt_metadata']);
    if ($table === 'users') {
        unset($row['auth_epoch'],$row['notification_preferences']['crm']['identifier_ciphertext']);
    }
    if ($table === 'approvals') {
        unset($row['request_summary']['beneficiary_reference_ciphertext']);
    }
    if ($table === 'audit_events' && ($row['result_code'] ?? '') === 'BRANCH_BATCH_OUT_PENDING_V1') {
        // Synchronization packets are a private durable queue, never an audit UI
        // payload. This also hides old unsealed wire values if present in a copy.
        $details=$row['event_details'] ?? [];
        $visible=[];
        if(is_int($details['seq']??null)&&$details['seq']>0&&$details['seq']<=2147483647)$visible['seq']=$details['seq'];
        if(is_string($details['batch_id']??null)&&preg_match('/\A[a-f0-9]{32}\z/D',$details['batch_id']))$visible['batch_id']=$details['batch_id'];
        foreach(['wire_sha256','change_sha256'] as $field){
            if(is_string($details[$field]??null)&&preg_match('/\A[a-f0-9]{64}\z/D',$details[$field]))$visible[$field]=$details[$field];
        }
        $row['event_details']=$visible;
    }
    if ($table === 'audit_events' && ($row['result_code'] ?? '') === 'BRANCH_GLOBAL_POLICY_APPLIED_V1') {
        $details=$row['event_details']??[];$visible=['state'=>'POLICY_APPLIED'];
        foreach(['root_version','branch_version'] as $field)
            if(is_int($details[$field]??null)&&$details[$field]>0)$visible[$field]=$details[$field];
        if(is_string($details['policy_sha256']??null)&&preg_match('/\A[a-f0-9]{64}\z/D',$details['policy_sha256']))$visible['policy_sha256']=$details['policy_sha256'];
        $row['event_details']=$visible;
        unset($row['before_state'],$row['after_state'],$row['effective_context'],$row['changed_fields']);
    }
    if ($table === 'audit_events' && in_array(($row['result_code'] ?? ''), ['BRANCH_OFFLINE_LEASE_ISSUED_V1','BRANCH_OFFLINE_LEASE_RENEWED_V1'],true)) {
        // The root-signed lease is server-only receiver evidence.
        $details=$row['event_details']??[];$visible=['state'=>'LEASE_ISSUED'];
        if(is_string($details['lease_sha256']??null)&&preg_match('/\A[a-f0-9]{64}\z/D',$details['lease_sha256']))$visible['lease_sha256']=$details['lease_sha256'];
        if(is_int($details['expires_at']??null)&&$details['expires_at']>0)$visible['expires_at']=$details['expires_at'];
        $row['event_details']=$visible;
        unset($row['before_state'],$row['after_state'],$row['effective_context'],$row['changed_fields']);
    }
    if ($table === 'audit_events' && is_string($row['result_code']??null)&&str_starts_with($row['result_code'],'BRANCH_')&&
        !in_array($row['result_code'],['BRANCH_BATCH_OUT_PENDING_V1','BRANCH_OFFLINE_LEASE_ISSUED_V1','BRANCH_OFFLINE_LEASE_RENEWED_V1','BRANCH_GLOBAL_POLICY_APPLIED_V1'],true)) {
        // Other internal signed proofs are not a generic audit UI payload.
        $row['event_details']=['event'=>$row['result_code'],'evidence'=>'LOCAL_JOURNAL'];
        unset($row['before_state'],$row['after_state'],$row['effective_context'],$row['changed_fields']);
    }
    return $row;
}

function safeAuditState(string $table, array $row): array
{
    $safe = safeRow($table, $row);
    foreach (['email_normalized', 'phone_e164', 'business_contact', 'notification_preferences',
        'party_snapshot', 'public_metadata', 'external_reference', 'note', 'crm_notes', 'summary', 'resolution_note', 'local_payload', 'remote_payload'] as $field) {
        unset($safe[$field]);
    }
    return $safe;
}

class Database
{
    public PDO $pdo;
    public bool $mysql;
    private int $depth = 0;
    private ?BranchWriteFence $branchWriteFence = null;
    private int $validatedMutationDepth = 0;
    private ?BranchMutationJournal $branchMutationJournal = null;

    public function inManagedTransaction(): bool { return $this->depth > 0; }

    /** Internal opt-in binding after verified private topology bootstrap.
     * Standalone database connections remain unchanged. */
    public function bindBranchWriteFence(BranchWriteFence $fence): void
    {
        if ($this->branchWriteFence !== null || $this->depth !== 0) {
            throw new Fault(409, 'لا يمكن استبدال مرجعية الكتابة أو تفعيلها داخل معاملة.');
        }
        $fence->assertLeaseCurrent();
        $this->branchWriteFence = $fence;
    }

    /** No distributed fence means a normal local/linked single-store read.
     * Once bound, only that store's current catalog authority may attest availability. */
    public function locallyAuthoritativeCatalog(array $row): bool
    {
        return $this->branchWriteFence === null || $this->branchWriteFence->locallyAuthoritativeCatalog($row);
    }

    /** Receiver guard: exact bound fence, not an equivalent standalone object. */
    public function hasBoundBranchFence(BranchWriteFence $expected): bool
    {
        return $expected->leaseIsCurrent() && $this->mysql && $this->branchWriteFence === $expected && $this->branchMutationJournal === null
            && $this->depth === 0 && !$this->pdo->inTransaction();
    }

    /** Exact source runtime binding; null journal is the one-shot pre-bind gate. */
    public function hasBoundBranchSource(BranchWriteFence $expected, ?BranchMutationJournal $journal): bool
    {
        return $expected->leaseIsCurrent() && $this->mysql && $this->branchWriteFence === $expected && $this->branchMutationJournal === $journal
            && $this->depth === 0 && !$this->pdo->inTransaction();
    }

    public function bindBranchMutationJournal(BranchMutationJournal $journal): void
    {
        if ($this->branchWriteFence === null || $this->branchMutationJournal !== null || $this->depth !== 0) {
            throw new Fault(409, 'يتطلب سجل المزامنة مرجعية كتابة موثقة ولا يمكن استبداله.');
        }
        $this->branchWriteFence->assertLeaseCurrent();
        $this->branchMutationJournal=$journal;
    }

    private function requireGuardedTransaction(string $table): void
    {
        if ($this->branchWriteFence !== null && $this->depth === 0 && $table !== 'audit_events') {
            throw new Fault(409, 'تتطلب الكتابة الموزعة معاملة مؤكدة.');
        }
    }

    private function executeValidatedMutation(string $sql, array $params): PDOStatement
    {
        $this->validatedMutationDepth++;
        try { return $this->execute($sql, $params); }
        finally { $this->validatedMutationDepth--; }
    }


    public function __construct(public readonly array $config)
    {
        $dsn = (string) ($config['db_dsn'] ?? $config['dsn'] ?? 'sqlite::memory:');
        $this->mysql = str_starts_with($dsn, 'mysql:');
        if (!$this->mysql && !str_starts_with($dsn, 'sqlite:')) {
            throw new RuntimeException('Only SQLite and MySQL are supported.');
        }
        $this->pdo = new PDO($dsn, $config['db_user'] ?? $config['user'] ?? null,
            $config['db_password'] ?? $config['password'] ?? null, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_STRINGIFY_FETCHES => false,
            ]);
        if ($this->mysql) {
            $this->pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
            $this->pdo->exec("SET NAMES utf8mb4");
            $this->pdo->exec("SET time_zone = '+00:00'");
            $this->pdo->exec('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED');
        } else {
            $this->pdo->exec('PRAGMA foreign_keys = ON');
            $this->pdo->exec('PRAGMA busy_timeout = 6500');
            if ($dsn !== 'sqlite::memory:') {
                $this->pdo->exec('PRAGMA journal_mode = WAL');
            }
        }
    }

    public function execute(string $sql, array $params = []): PDOStatement
    {
        if ($this->branchWriteFence !== null && $this->validatedMutationDepth === 0
            && (preg_match('/\ASELECT\b/i', ltrim($sql)) !== 1 || preg_match('/\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i', $sql))) {
            throw new Fault(403, 'رفض مسار كتابة غير مصنف ضمن مرجعية الفرع.');
        }
        $statement = $this->pdo->prepare($sql);
        $index = 0;
        foreach ($params as $key => $value) {
            $name = is_int($key) ? ++$index : ':' . ltrim($key, ':');
            $type = match (true) {
                $value === null => PDO::PARAM_NULL,
                $value instanceof BinaryParameter => PDO::PARAM_LOB,
                is_bool($value), is_int($value) => PDO::PARAM_INT,
                default => PDO::PARAM_STR,
            };
            if ($value instanceof BinaryParameter) {
                $value = $value->value;
            } elseif (is_array($value)) {
                $value = packJson($value);
            }
            $statement->bindValue($name, $value, $type);
        }
        $statement->execute();
        return $statement;
    }

    public function all(string $sql, array $params = []): array
    {
        return $this->execute($sql, $params)->fetchAll();
    }

    public function one(string $sql, array $params = []): ?array
    {
        $row = $this->execute($sql, $params)->fetch();
        return $row === false ? null : $row;
    }

    public function get(string $table, string $rawId): ?array
    {
        $this->table($table);
        return $this->one("SELECT * FROM `$table` WHERE id = ?", [bytes($rawId)]);
    }

    public function insert(string $table, array $data, string $actor): array
    {
        $this->table($table);
        mrasimCurrencyFields($data);
        $data['id'] ??= newId();
        $data['created_at'] ??= utc();
        $data['created_actor'] = $actor;
        if (!in_array($table, ['ledger_entries', 'audit_events'], true)) {
            $data['updated_at'] ??= $data['created_at'];
            $data['updated_actor'] = $actor;
            $data['row_version'] = 1;
        }
        $this->requireGuardedTransaction($table);
        if ($this->branchWriteFence !== null) $this->branchWriteFence->assertInsert($table, $data);
        $keys = array_keys($data);
        $fields = implode(', ', array_map($this->identifier(...), $keys));
        $placeholders = implode(', ', array_fill(0, count($keys), '?'));
        $this->executeValidatedMutation("INSERT INTO `$table` ($fields) VALUES ($placeholders)", $this->writeValues($data));
        $row = $this->get($table, $data['id']);
        if ($row === null) {
            throw new RuntimeException('Inserted row could not be read.');
        }
        if ($table !== 'audit_events') {
            $this->changeEvent($table, null, $row, $actor);
            $this->branchMutationJournal?->capture($table, null, $row);
        }
        return $row;
    }

    /** Sole typed import of a signed external identity. Exact current root/node
     * lease and fixed SQL, no arbitrary central writes or journaled passwords. */
    public function importBranchExternalAccess(BranchExternalAccess $access,mixed $password): array
    {
        $runtime=BranchRuntimeBootstrap::verifiedFor($this);
        if (!$this->mysql || $runtime?->mode()!=='BRANCH_ACTIVE' || $this->depth!==0 || $this->pdo->inTransaction() ||
            $this->branchWriteFence===null || $this->branchMutationJournal===null) throw new Fault(403,'مرجعية الفرع غير متاحة.');
        $this->branchWriteFence->assertLeaseCurrent();
        $org=requireId($runtime->identity()->organization());$actor=BranchExternalAccess::ACTOR;
        $result=$this->tx($org,function()use($runtime,$access,$password,$org,$actor){
            $this->branchWriteFence->assertLeaseCurrent();
            $p=$access->plan($this,$runtime,$password);$b=$p['body'];$u=requireId($b['user']);$branch=requireId($b['partition']);
            if ($b['action']==='ENROLL') {
                $this->executeValidatedMutation("INSERT INTO users (id,display_name,email_normalized,state,created_actor,updated_actor) VALUES (?,?,?,'ACTIVE',?,?)",
                    [bytes($u),$b['username'],authNormalizedEmail($b['username']),$actor,$actor]);
                $this->executeValidatedMutation("INSERT INTO auth_records (id,user_id,credential_kind,issuer_key,secret_digest,state,created_actor,updated_actor) VALUES (?,?,'PASSWORD','LOCAL',?,'ACTIVE',?,?)",
                    [bytes(requireId($p['credential'])),bytes($u),$p['digest'],$actor,$actor]);
                if($b['audience']==='SUPPLIER'){
                    $role=requireId($b['role']);$grant=requireId($b['grant']);
                    if(!$p['existing_role']){
                        $this->executeValidatedMutation("INSERT INTO roles (id,org_id,role_code,label,audience,scope_allowed,unit_kind_allowed,state,is_protected,created_actor,updated_actor) VALUES (?,?,?,?,'SUPPLIER','UNIT_ONLY','BRANCH','ACTIVE',0,?,?)",
                            [bytes($role),bytes($org),$b['role_code'],'بوابة المورد المحلي',$actor,$actor]);
                        $this->executeValidatedMutation("INSERT INTO role_permissions (id,org_id,role_id,permission_code,state,created_actor,updated_actor) VALUES (?,?,?,'portal','ENABLED',?,?)",
                            [bytes(requireId($b['permission'])),bytes($org),bytes($role),$actor,$actor]);
                    }
                    $this->executeValidatedMutation("INSERT INTO role_grants (id,org_id,unit_id,user_id,role_id,audience,supplier_id,scope_mode,valid_from,valid_to,state,created_actor,updated_actor) VALUES (?,?,?,?,?,'SUPPLIER',?,'UNIT',?,?,'ACTIVE',?,?)",
                        [bytes($grant),bytes($org),bytes($branch),bytes($u),bytes($role),bytes(requireId($b['supplier'])),utc(),utc($b['expires_at']),$actor,$actor]);
                }
            } else {
                if($b['action']==='REVOKE'){
                    if($this->executeValidatedMutation("UPDATE users SET state='SUSPENDED',auth_epoch=auth_epoch+1,updated_at=?,updated_actor=?,row_version=row_version+1 WHERE id=? AND created_actor=? AND state='ACTIVE'",
                        [utc(),$actor,bytes($u),$actor])->rowCount()!==1)throw new Fault(409,'تغير الحساب المحلي.');
                }
                if($b['audience']==='SUPPLIER'){
                    $state=$b['action']==='REVOKE'?'REVOKED':'ACTIVE';
                    if($this->executeValidatedMutation("UPDATE role_grants SET state=?,valid_to=?,updated_at=?,updated_actor=?,row_version=row_version+1 WHERE id=? AND user_id=? AND created_actor=? AND state='ACTIVE'",
                        [$state,utc($b['expires_at']),utc(),$actor,bytes(requireId($b['grant'])),bytes($u),$actor])->rowCount()!==1)throw new Fault(409,'تغير تفويض المورد.');
                }
            }
            $this->branchWriteFence->assertLeaseCurrent();
            return $access->record($this,$runtime,$p);
        });
        // DB commit precedes private anchor publication. A missing/partial
        // anchor quarantines normal runtime until explicit exact repair.
        $access->publishAfterCommit($this,$runtime);
        return $result;
    }

    /** Exact node-authorized central global policy import. No generic local
     * bypass: only a verified signed snapshot bound to this source fence,
     * fixed organization fields and its own direct branch listing. Imported
     * state is audited locally but is never re-journaled as branch business.
     */
    public function importBranchGlobalPolicy(BranchGlobalPolicySnapshot $snapshot): array
    {
        if (!$this->mysql || $this->depth !== 0 || $this->pdo->inTransaction() || $this->branchWriteFence === null || $this->branchMutationJournal === null) {
            throw new Fault(403, 'Verified active branch source runtime required for global policy.');
        }
        $snapshot->assertFence($this->branchWriteFence);
        $o=$snapshot->rawOrg();$b=$snapshot->rawBranch();$actor=BranchGlobalPolicySnapshot::ACTOR;
        return $this->tx($o,function()use($snapshot,$o,$b,$actor){
            $snapshot->assertFence($this->branchWriteFence);
            [$root,$branch]=BranchGlobalPolicy::rows($this,hex($o),hex($b));
            $current=BranchGlobalPolicy::project($root,$branch,$snapshot->version());$next=$snapshot->policy();$prior=$snapshot->latest($this);
            $rootPart=static function(array $p):array{unset($p['branch_public_listing']);return $p;};
            if($prior!==null){
                if($snapshot->rootVersion()<$prior['root_version']||$snapshot->branchVersion()<$prior['branch_version'])
                    throw new Fault(409,'Older global policy version refused.');
                if($snapshot->version()<$prior['v'])throw new Fault(409,'Global policy schema downgrade refused.');
                if(BranchGlobalPolicy::project($root,$branch,$prior['v'])!==$prior['policy'])throw new Fault(409,'Local global policy no longer matches verified marker.');
                $comparable=$next;if($prior['v']===1)unset($comparable['organization']);
                if(($snapshot->rootVersion()===$prior['root_version']&&$rootPart($comparable)!==$rootPart($prior['policy']))||
                   ($snapshot->branchVersion()===$prior['branch_version']&&$next['branch_public_listing']!==$prior['policy']['branch_public_listing']))
                    throw new Fault(409,'Conflicting policy at unchanged central row version.');
                if($snapshot->version()===$prior['v']&&$snapshot->rootVersion()===$prior['root_version']&&$snapshot->branchVersion()===$prior['branch_version']){
                    if(!hash_equals($prior['policy_sha256'],$snapshot->policyHash()))throw new Fault(409,'Conflicting global policy digest.');
                    return ['status'=>'UNCHANGED','root_version'=>$snapshot->rootVersion(),'branch_version'=>$snapshot->branchVersion()];
                }
            }
            $before=moduleFlags($root);
            if($rootPart($current)!==$rootPart($next)){
                $v=BranchGlobalPolicy::values($next,$root);$old=(int)$root['row_version'];
                if($old>=4294967295)throw new Fault(409,'Local organization version exhausted.');
                $extra=$snapshot->version()===2?",display_name=?,legal_name=?,timezone_name=?,default_currency=?,public_contact=?":"";
                $identity=$snapshot->version()===2?[$v['display_name'],$v['legal_name'],$v['timezone_name'],$v['default_currency'],$v['public_contact']]:[];
                $n=$this->executeValidatedMutation("UPDATE org_units SET booking_policy=?,approval_policy=?,hold_minutes=?,public_listing=?".$extra.",updated_at=?,updated_actor=?,row_version=? WHERE id=? AND org_id=? AND unit_kind='ORG' AND parent_id IS NULL AND state='ACTIVE' AND row_version=?",
                    [$v['booking_policy'],$v['approval_policy'],$v['hold_minutes'],$v['public_listing'],...$identity,utc(),$actor,$old+1,bytes($o),bytes($o),$old])->rowCount();
                if($n!==1||!($updated=$this->get('org_units',$o)))throw new Fault(409,'Organization changed while importing global policy.');
                $this->changeEvent('org_units',$root,$updated,$actor);
            }else{$updated=$root;}
            if($current['branch_public_listing']!==$next['branch_public_listing']){
                $old=(int)$branch['row_version'];
                if($old>=4294967295)throw new Fault(409,'Local branch version exhausted.');
                $n=$this->executeValidatedMutation("UPDATE org_units SET public_listing=?,updated_at=?,updated_actor=?,row_version=? WHERE id=? AND org_id=? AND parent_id=? AND unit_kind='BRANCH' AND state='ACTIVE' AND row_version=?",
                    [$next['branch_public_listing'],utc(),$actor,$old+1,bytes($b),bytes($o),bytes($o),$old])->rowCount();
                if($n!==1||!($branchUpdated=$this->get('org_units',$b)))throw new Fault(409,'Branch changed while importing global policy.');
                $this->changeEvent('org_units',$branch,$branchUpdated,$actor);
            }else{$branchUpdated=$branch;}
            if(BranchGlobalPolicy::project($updated,$branchUpdated,$snapshot->version())!==$next)throw new Fault(409,'Applied global policy projection mismatch.');
            // Existing session revocation semantics, same atomic transaction;
            // no credential, role or user provisioning occurs here.
            authRevokeDisabledPortalSessionsFor($this,$o,$before,moduleFlags($updated),$actor);
            $snapshot->assertFence($this->branchWriteFence);$snapshot->record($this);
            return ['status'=>'APPLIED','root_version'=>$snapshot->rootVersion(),'branch_version'=>$snapshot->branchVersion()];
        });
    }

    public function update(string $table, array $old, array $values, string $actor): array
    {
        $this->table($table);
        if (in_array($table, ['ledger_entries', 'audit_events'], true)) {
            throw new Fault(409, 'السجل المثبّت لا يقبل التعديل.');
        }
        foreach (['id', 'org_id', 'created_at', 'created_actor', 'reversal_of_unique'] as $immutable) {
            unset($values[$immutable]);
        }
        mrasimCurrencyFields($values);
        $oldVersion = (int) $old['row_version'];
        $this->requireGuardedTransaction($table);
        if ($this->branchWriteFence !== null) {
            $actual = $this->get($table, $old['id']);
            if ($actual === null || (int)$actual['row_version'] !== $oldVersion) {
                throw new Fault(409, 'تغيّر السجل أثناء العمل.');
            }
            $this->branchWriteFence->assertUpdate($table, $actual, array_replace($actual, $values));
            $old = $actual;
        }
        $values['updated_at'] = utc();
        $values['updated_actor'] = $actor;
        $values['row_version'] = $oldVersion + 1;
        $assignments = implode(', ', array_map(fn(string $key): string => $this->identifier($key) . ' = ?', array_keys($values)));
        $affected = $this->executeValidatedMutation("UPDATE `$table` SET $assignments WHERE id = ? AND row_version = ?",
            [...$this->writeValues($values), bytes($old['id']), $oldVersion])->rowCount();
        if ($affected !== 1) {
            throw new Fault(409, 'تغيّر السجل أثناء العمل. حدّث الصفحة وحاول مجدداً.');
        }
        $row = $this->get($table, $old['id']);
        if ($row === null) {
            throw new RuntimeException('Updated row could not be read.');
        }
        $this->changeEvent($table, $old, $row, $actor);
        $this->branchMutationJournal?->capture($table, $old, $row);
        return $row;
    }

    /** Replace only mutable draft/detail lines, preserving a durable deletion
     * event in distributed mode. Existing domain validation still applies. */
    public function deleteEditableLines(string $table, string $org, string $parent, string $actor): void
    {
        $definitions = ['document_lines'=>['document_id','documents'], 'work_order_lines'=>['work_order_id','work_orders']];
        if (!isset($definitions[$table])) throw new Fault(403,'نوع البنود غير مسموح.');
        [$field,$parentTable] = $definitions[$table];
        $params = [bytes($org),bytes($parent)];
        if ($this->branchWriteFence === null) {
            $this->execute("DELETE FROM $table WHERE org_id=? AND $field=?", $params);
            return;
        }
        $this->requireGuardedTransaction($table);
        $head = $this->get($parentTable,$parent);
        if ($head === null || $head['org_id'] !== $org || !in_array($head['state'],$table==='document_lines'?['DRAFT']:['DRAFT','ISSUED'],true)) {
            throw new Fault(409,'لا تقبل هذه البنود إعادة التحرير.');
        }
        $this->branchWriteFence->assertUpdate($parentTable,$head,$head);
        $rows = $this->all("SELECT * FROM $table WHERE org_id=? AND $field=?", $params);
        foreach ($rows as $row) {
            if ($table==='work_order_lines' && ($row['state']!=='OPEN' || $row['checked_at']!==null)) {
                throw new Fault(409,'بدأ العمل على أحد البنود.');
            }
            $this->branchWriteFence->assertDelete($table,$row);
        }
        $affected = $this->executeValidatedMutation("DELETE FROM $table WHERE org_id=? AND $field=?", $params)->rowCount();
        if ($affected !== count($rows)) throw new Fault(409,'تغيرت البنود خلال المعاملة.');
        foreach ($rows as $row) {
            audit($this,'PURGE',$org,$head['unit_id'],$actor,['action'=>'editable_line.delete'],[
                'entity_code'=>MRASIM_ENTITIES[$table],'entity_id'=>$row['id'],'record_version'=>(int)$row['row_version']+1,
                'snapshot_schema_version'=>'1','before_state'=>safeAuditState($table,$row),'after_state'=>null,
                'changed_fields'=>['deleted'],
            ]);
            $this->branchMutationJournal?->capture($table,$row,null);
        }
    }

    public function tx(?string $rawOrgId, callable $callable): mixed
    {
        $this->branchWriteFence?->assertLeaseCurrent();
        $level = $this->depth;
        $journalCheckpoint=$this->branchMutationJournal?->checkpoint();
        $savepoint = 'mrasim_' . $level;
        if ($level > 0) {
            $this->pdo->exec("SAVEPOINT $savepoint");
        } elseif ($this->mysql) {
            $this->pdo->beginTransaction();
        } else {
            $this->pdo->exec('BEGIN IMMEDIATE');
        }
        $this->depth++;
        try {
            if ($this->mysql && $rawOrgId !== null) {
                $this->one('SELECT id FROM org_units WHERE id = ? FOR UPDATE', [bytes($rawOrgId)]);
            }
            $result = $callable();
            $this->branchWriteFence?->assertLeaseCurrent();
            // Queue the exact committed changes in the same outer database
            // transaction. Nested calls only extend the ordered buffer.
            if ($level===0) $this->branchMutationJournal?->flush();
            // An operation crossing the offline lease boundary must roll back,
            // including any outbox rows flushed in this same transaction.
            $this->branchWriteFence?->assertLeaseCurrent();
            if ($level > 0) {
                $this->pdo->exec("RELEASE SAVEPOINT $savepoint");
            } elseif ($this->mysql) {
                $this->pdo->commit();
            } else {
                $this->pdo->exec('COMMIT');
            }
            if ($level===0) $this->branchMutationJournal?->committed();
            return $result;
        } catch (Throwable $error) {
            try {
                if ($level > 0) {
                    $this->pdo->exec("ROLLBACK TO SAVEPOINT $savepoint");
                    $this->pdo->exec("RELEASE SAVEPOINT $savepoint");
                } elseif ($this->mysql) {
                    if ($this->pdo->inTransaction()) {
                        $this->pdo->rollBack();
                    }
                } else {
                    $this->pdo->exec('ROLLBACK');
                }
            } catch (Throwable $rollbackError) {
                error_log('MRASIM transaction rollback failed: ' . $rollbackError->getMessage());
            }
            if ($journalCheckpoint!==null) $this->branchMutationJournal?->rollbackTo($journalCheckpoint);
            throw $error;
        } finally {
            $this->depth--;
        }
    }

    public function install(): void
    {
        $existing = $this->mysql
            ? $this->all('SELECT TABLE_NAME AS name FROM information_schema.tables WHERE table_schema = DATABASE()')
            : $this->all("SELECT name FROM sqlite_master WHERE type = 'table'");
        $count = count(array_intersect(array_keys(MRASIM_ENTITIES), array_column($existing, 'name')));
        if ($count === count(MRASIM_ENTITIES)) {
            return;
        }
        if ($count !== 0) {
            throw new RuntimeException('MRASIM schema is incomplete. Restore the backup or install in an empty database.');
        }
        $sql = file_get_contents(__DIR__ . '/../database/' . ($this->mysql ? 'mysql.sql' : 'sqlite.sql'));
        if ($sql === false) {
            throw new RuntimeException('Schema file missing.');
        }
        if (!$this->mysql) {
            $this->tx(null, fn() => $this->pdo->exec($sql));
            return;
        }
        // The archive ships with a fixed database name. Installation uses the DSN schema.
        $sql = preg_replace('/^(?:--.*|CREATE DATABASE .*|USE .*);?$/m', '', $sql);
        foreach (preg_split('/;\s*(?:\r?\n|$)/', $sql) as $statement) {
            if (trim($statement) !== '') {
                $this->pdo->exec($statement);
            }
        }
    }

    private function changeEvent(string $table, ?array $before, array $after, string $actor): void
    {
        $safeBefore = $before === null ? null : safeAuditState($table, $before);
        $safeAfter = safeAuditState($table, $after);
        $changed = [];
        if ($before !== null) {
            foreach ($after as $key => $value) {
                if (($before[$key] ?? null) !== $value) {
                    $changed[] = array_key_exists($key, $safeAfter) ? $key : 'protected_field';
                }
            }
        }
        $unit = $table === 'org_units' ? $after['id'] : ($after['unit_id'] ?? $after['managing_unit_id'] ?? null);
        $version = (int) ($after['row_version'] ?? 1);
        audit($this, $before === null ? 'INSERT' : 'UPDATE', $after['org_id'] ?? null, $unit, $actor, [], [
            'entity_code' => MRASIM_ENTITIES[$table], 'entity_id' => $after['id'], 'record_version' => $version,
            'snapshot_schema_version' => '1', 'before_state' => $safeBefore, 'after_state' => $safeAfter,
            'changed_fields' => array_values(array_unique($changed)),
        ]);
    }

    private function writeValues(array $data): array
    {
        $values = [];
        foreach ($data as $field => $value) {
            $values[] = is_string($value) && binaryField($field) ? bytes($value) : $value;
        }
        return $values;
    }

    private function table(string $table): void
    {
        if (!isset(MRASIM_ENTITIES[$table])) {
            throw new LogicException('Unknown MRASIM table.');
        }
    }

    private function identifier(string $name): string
    {
        if (preg_match('/\A[a-z][a-z0-9_]*\z/', $name) !== 1) {
            throw new LogicException('Invalid database field.');
        }
        return "`$name`";
    }
}

/** Canonical digest input independent of JSON object ordering and SQL driver. */
function canonicalAuditValue(mixed $value): mixed
{
    if (is_object($value)) {
        $fields=get_object_vars($value);ksort($fields,SORT_STRING);
        foreach($fields as &$v)$v=canonicalAuditValue($v);
        unset($v);return (object)$fields;
    }
    if(is_array($value)){
        if(!array_is_list($value))return canonicalAuditValue((object)$value);
        return array_map('canonicalAuditValue',$value);
    }
    return $value;
}

function auditDigestV2(array $row,bool $stored): string
{
    $input=[];
    foreach(['id','org_id','unit_id','event_kind','entity_code','entity_id','record_version',
        'snapshot_schema_version','before_state','after_state','changed_fields','previous_change_digest',
        'effective_context','trace_id','request_id','dedupe_key','command_digest','result_code','reason_code',
        'event_details','occurred_at','created_at','created_actor'] as $field){
        $v=$row[$field]??null;
        if($v!==null&&binaryField($field))$v=bin2hex($v);
        elseif($v!==null&&in_array($field,MRASIM_JSON_FIELDS,true)){
            $v=$stored?json_decode($v,false,512,JSON_THROW_ON_ERROR):json_decode(packJson($v),false,512,JSON_THROW_ON_ERROR);
            $v=canonicalAuditValue($v);
        }elseif($v!==null&&$field==='record_version')$v=(int)$v;
        $input[$field]=$v;
    }
    return hash('sha256',packJson(['MRASIM_AUDIT_V2',canonicalAuditValue((object)$input)]),true);
}

/** Recover historical digest where the stored representation preserves the
 * original inputs. Old SQL JSON normalization/omitted nulls can make an event
 * unverifiable; do not label a non-match as a verified signature or tamper. */
function auditLegacyMatches(array $row): bool
{
    $base=[]; $optional=[];
    $required=['id','org_id','unit_id','event_kind','event_details','trace_id','occurred_at'];
    foreach($row as $key=>$value){
        if(in_array($key,['event_digest','created_at','created_actor'],true))continue;
        if($value===null&&!in_array($key,$required,true)){$optional[]=$key;continue;}
        if($value!==null&&binaryField($key))$value=bin2hex($value);
        elseif($value!==null&&in_array($key,MRASIM_JSON_FIELDS,true))$value=json_decode($value,true,512,JSON_THROW_ON_ERROR);
        elseif($key==='record_version'&&$value!==null)$value=(int)$value;
        $base[$key]=$value;
    }
    $variants=[$base];
    $changes=$base;
    foreach(['before_state','after_state','changed_fields','previous_change_digest','effective_context'] as $field)
        if(in_array($field,$optional,true))$changes[$field]=null;
    $variants[]=$changes;
    if((int)($row['record_version']??0)>1&&in_array('previous_change_digest',$optional,true))$variants[]=$base+['previous_change_digest'=>null];
    foreach($variants as $input){
        ksort($input);
        if(hash_equals($row['event_digest'],hash('sha256',packJson([$row['created_actor'],$input]),true)))return true;
    }
    return false;
}

function audit(Database $db, string $kind, ?string $org, ?string $unit, string $actor, array $details, array $additional = []): array
{
    $validKinds = [
        'INSERT', 'UPDATE', 'ARCHIVE', 'PURGE', 'DOMAIN_ACTION', 'SENSITIVE_READ', 'DOWNLOAD',
        'EXPORT', 'AUTH_RESULT', 'ACCESS_DENIED', 'GATEWAY_EVENT', 'NOTIFICATION_EVENT',
        'COMMAND_INTAKE', 'COMMAND_RESULT', 'MIGRATION_EVENT',
    ];
    if (!in_array($kind, $validKinds, true)) {
        $details = ['action' => $kind] + $details;
        $kind = 'DOMAIN_ACTION';
    }
    $row = [
        'id' => newId(), 'org_id' => $org, 'unit_id' => $unit, 'event_kind' => $kind,
        'event_details' => $details, 'trace_id' => $GLOBALS['mrasimTrace'] ?? newId(), 'occurred_at' => utc(),
    ];
    $row = array_replace($row, $additional);
    if (isset($row['entity_code'], $row['entity_id'], $row['record_version']) && $row['record_version'] > 1) {
        $previous = $db->one(
            'SELECT event_digest FROM audit_events WHERE entity_code = ? AND entity_id = ? AND record_version = ?',
            [$row['entity_code'], bytes($row['entity_id']), $row['record_version'] - 1]
        );
        $row['previous_change_digest'] = $previous['event_digest'] ?? null;
    }
    $digestInput = $row;
    foreach ($digestInput as $field => $value) {
        if (is_string($value) && binaryField($field)) {
            $digestInput[$field] = bin2hex($value);
        }
    }
    ksort($digestInput);
    // Existing signed branch protocol markers retain their established digest format.
    if($kind==='MIGRATION_EVENT'){
        $row['event_digest'] = hash('sha256', packJson([$actor, $digestInput]), true);
    }else{
        $context=$row['effective_context']??[];
        if(is_string($context))$context=unpackJson($context);
        $context['_mrasim_digest_v2']=2;
        $row['effective_context']=$context;
        $row['created_at']??=utc();$row['created_actor']=$actor;
        $row['event_digest']=auditDigestV2($row,false);
    }
    return $db->insert('audit_events', $row, $actor);
}

function localKey(array $config, string $purpose): string
{
    $secret = $config['secret'] ?? '';
    if (!is_string($secret) || strlen($secret) < 32) {
        throw new RuntimeException('The MRASIM application key has not been initialized.');
    }
    return hash_hmac('sha256', 'MRASIM:' . $purpose, $secret, true);
}

function encryptLocal(array $config, string $plaintext): string
{
    $nonce = random_bytes(12);
    $tag = '';
    $cipher = openssl_encrypt($plaintext, 'aes-256-gcm', localKey($config, 'encrypted-data'), OPENSSL_RAW_DATA,
        $nonce, $tag, 'mrasim:v1');
    if ($cipher === false) {
        throw new RuntimeException('Local encryption failed.');
    }
    return 'v1' . $nonce . $tag . $cipher;
}

function decryptLocal(array $config, string $ciphertext): string
{
    if (strlen($ciphertext) < 30 || !str_starts_with($ciphertext, 'v1')) {
        throw new RuntimeException('Encrypted value has an unsupported format.');
    }
    $value = openssl_decrypt(substr($ciphertext, 30), 'aes-256-gcm', localKey($config, 'encrypted-data'),
        OPENSSL_RAW_DATA, substr($ciphertext, 2, 12), substr($ciphertext, 14, 16), 'mrasim:v1');
    if ($value === false) {
        throw new RuntimeException('Encrypted value could not be authenticated.');
    }
    return $value;
}

const MRASIM_CURRENCIES = ['YER-OLD','YER-NEW','SAR','USD'];
function mrasimCurrencyFields(array $data): void {
    foreach (['default_currency','currency_code','deposit_currency','source_currency','settlement_currency'] as $field) {
        if (isset($data[$field]) && !in_array($data[$field],MRASIM_CURRENCIES,true))
            throw new Fault(422,'اختر إحدى العملات الأربع المعتمدة.');
    }
}

function ensureAccount(Database $db, string $org, string $unit, string $kind, string $currency, string $actor): array
{
    $names = [
        'CASH' => 'صندوق النقد', 'BANK' => 'الحساب المصرفي',
        'GATEWAY_CLEARING' => 'مقاصة بوابة الدفع', 'RECEIVABLE' => 'ذمم العملاء',
        'PREPAID_REVENUE' => 'إيراد مقدم', 'REVENUE' => 'إيرادات المناسبات',
        'CUSTOMER_FUNDS_HELD' => 'مقبوضات غير مطبقة', 'DEPOSIT_LIABILITY' => 'أمانات التأمين',
        'DAMAGE_RECOVERY' => 'تعويض أضرار', 'SUPPLIER_PAYABLE' => 'مستحقات الموردين',
        'SUPPLIER_ADVANCE' => 'دفعات الموردين المقدمة', 'SUPPLIER_COST' => 'تكاليف الموردين',
        'STAFF_ADVANCE'=>'عهد وسلف الموظفين','OPENING_EQUITY'=>'الأرصدة الافتتاحية وحقوق الملكية',
        'OPERATING_EXPENSE' => 'مصروفات التشغيل', 'COLLECTION_FEE' => 'رسوم التحصيل', 'FX_BRIDGE' => 'تسوية العملات',
    ];
    if (!isset($names[$kind]) || !in_array($currency,MRASIM_CURRENCIES,true)) {
        throw new Fault(422, 'نوع الحساب أو العملة غير صالح.');
    }
    $params = [bytes($org), bytes($unit), $kind, $currency];
    $account = $db->one("SELECT * FROM financial_accounts WHERE org_id = ? AND unit_id = ? AND account_kind = ?
        AND currency_code = ? AND state = 'ACTIVE' ORDER BY created_at, id LIMIT 1", $params);
    if ($account !== null) {
        return $account;
    }
    $code = "$kind-$currency";
    if ($db->one('SELECT id FROM financial_accounts WHERE org_id = ? AND unit_id = ? AND account_code = ?',
        [bytes($org), bytes($unit), $code]) !== null) {
        throw new Fault(409, 'الحساب المحدد غير نشط.');
    }
    return $db->insert('financial_accounts', [
        'org_id' => $org, 'unit_id' => $unit, 'account_code' => $code, 'account_name' => $names[$kind],
        'account_kind' => $kind, 'currency_code' => $currency, 'state' => 'ACTIVE',
    ], $actor);
}

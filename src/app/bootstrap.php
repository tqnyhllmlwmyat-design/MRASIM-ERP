<?php
declare(strict_types=1);

require_once __DIR__.'/Core.php';
require_once __DIR__.'/Auth.php';
require_once __DIR__.'/Read.php';
require_once __DIR__.'/Manage.php';
require_once __DIR__.'/ModularActions.php';
require_once __DIR__.'/Deployment.php';
require_once __DIR__.'/MigrationControl.php';
require_once __DIR__.'/Enrollment.php';
require_once __DIR__.'/BranchNodeRegistration.php';
require_once __DIR__.'/../sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/BranchIntentApplication.php';

function bootContext(): Context
{
    $config=require __DIR__.'/config.php';
    // A local MySQL backup excludes application writes while capturing the SQL and attachments.
    if (str_starts_with($config['db_dsn'],'mysql:')) {
        $lock=@fopen($config['storage'].'/.maintenance.lock','c+b');
        if (!$lock || !flock($lock,LOCK_SH|LOCK_NB)) {
            if (is_resource($lock)) fclose($lock);
            throw new Fault(503,'تجري صيانة قاعدة البيانات. أعد المحاولة بعد قليل.');
        }
        register_shutdown_function(static function()use($lock){flock($lock,LOCK_UN);fclose($lock);});
        // A staged destination never accepts writes until a separate authority cutover.
        if (file_exists($config['storage'].'/.migration-quarantine')) {
            throw new Fault(503,'هذا الخادم معزول أثناء ترحيل البيانات.');
        }
    }
    startAppSession($config);
    $slug=$_GET['org'] ?? null;
    if ($slug !== null && (!is_string($slug) || !preg_match('/\A[a-z0-9][a-z0-9-]{0,79}\z/', $slug))) {
        throw new Fault(404,'لم يُعثر على صفحة المنشأة.');
    }
    $db=new Database($config);BranchRuntimeBootstrap::open($db);
    return new Context($db,$slug);
}

function webHeaders(string $type): void
{
    header('Content-Type: '.$type.'; charset=UTF-8');
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: same-origin');
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; font-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'; form-action 'self'");
    header('Permissions-Policy: camera=(), geolocation=(), microphone=()');
}

function toUserError(Throwable $e): array
{
    if ($e instanceof Fault) return [$e->status,$e->getMessage()];
    if ($e instanceof JsonException) return [422,'تعذر قراءة محتوى الطلب.'];
    if ($e instanceof PDOException && in_array((string)$e->getCode(),['23000','23505'],true)) {
        return [409,'لم تُحفظ المعاملة لوجود قيمة مكررة أو ارتباط غير متاح.'];
    }
    error_log('[MRASIM] '.get_class($e).': '.$e->getMessage().' in '.$e->getFile().':'.$e->getLine());
    return [500,'تعذر إتمام العملية الآن.'];
}

function outJson(mixed $data, int $status=200): never
{
    http_response_code($status);
    echo packJson($data);
    exit;
}

function ensureMethod(string $method): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET')!==$method) throw new Fault(405,'طريقة الطلب غير متاحة.');
}

function inputJSON(): array
{
    if (!str_starts_with((string)($_SERVER['CONTENT_TYPE'] ?? ''),'application/json')) throw new Fault(415,'نوع المحتوى غير مدعوم.');
    $max = 12_000_000;
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0)>$max) throw new Fault(413,'حجم الطلب يتجاوز الحد المسموح.');
    $input=file_get_contents('php://input', false, null, 0, $max+1);
    if ($input===false || strlen($input)>$max) throw new Fault(413,'حجم الطلب يتجاوز الحد المسموح.');
    $body=json_decode($input,true,40,JSON_THROW_ON_ERROR);
    if (!is_array($body)) throw new Fault(422,'أرسل بيانات الطلب بتنسيق صحيح.');
    return $body;
}

function backupScope(Context $ctx): void
{
    $ctx->signedIn();
    if (!$ctx->can('*',$ctx->org['id'])) throw new Fault(403,'تتوفر النسخ الاحتياطية لمالك المنشأة.');
    $organizations=$ctx->db->one("SELECT COUNT(*) AS n FROM org_units WHERE unit_kind='ORG'");
    if ((int)($organizations['n'] ?? 0)!==1) throw new Fault(403,'نسخ هذا الخادم متاح من إدارة الخادم.');
}

function backupRows(Context $ctx): array
{
    if (!$ctx->can('*',$ctx->org['id'])) return [];
    try { backupScope($ctx); } catch (Fault) { return []; }
    $rows=[];
    foreach (glob($ctx->db->config['storage'].'/backups/*.mrasim.gz') ?: [] as $path) {
        if (is_link($path) || !is_file($path)) continue;
        $name=basename($path);
        if (!preg_match('/^mrasim-\d{8}T\d{6}Z-[a-f\d]+\.mrasim\.gz$/D',$name)) continue;
        $rows[]=['id'=>$name,'name'=>$name,'size'=>filesize($path),'created_at'=>utc(filemtime($path))];
    }
    usort($rows,fn($a,$b)=>strcmp($b['created_at'],$a['created_at']));
    return $rows;
}

function handleBusiness(Context $ctx, string $name, ?string $id, ?int $version, array $data, ?string $requestId=null): array
{
    if (modularOwnCommand($name)) return modularAction($ctx,$name,$id,$version,$data);
    if($name==='branch.remoteBookingMode')return BranchIntentApplication::setMode($ctx,$data);
    if($name==='intent.create')return BranchIntentApplication::create($ctx,$data,$requestId??'');
    if($name==='intent.decide')return BranchIntentApplication::decide($ctx,$id??'',$data);
    if (preg_match('/^(booking|calendar|document)\./D',$name)) {
        require_once __DIR__.'/Booking.php';
        require_once __DIR__.'/Finance.php';
        return bookingAction($ctx,$name,$id,$version,$data);
    }
    if (preg_match('/^(work|approval|finance|operation)\./D',$name)) {
        require_once __DIR__.'/Finance.php';
        require_once __DIR__.'/Operations.php';
        return str_starts_with($name,'work.') || str_starts_with($name,'operation.')
            ? opsAction($ctx,$name,$id,$version,$data)
            : financeAction($ctx,$name,$id,$version,$data);
    }
    if ($name==='settings.branchNode') return BranchNodeRegistration::stage($ctx,$data);
    if ($name==='settings.enrollment') return Enrollment::issue($ctx,$data);
    if ($name==='settings.deployment') return deploymentPlan($ctx,$data);
    return manageAction($ctx,$name,$id,$version,$data);
}

function runAction(Context $ctx,array $request): array
{
    if (!is_string($_SESSION['csrf'] ?? null) || !hash_equals($_SESSION['csrf'], (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''))) {
        throw new Fault(419,'انتهت صلاحية نموذج الطلب. حدّث الصفحة.');
    }
    $name=label($request['action'] ?? '',72);
    if (!preg_match('/^[a-zA-Z]+\.[a-zA-Z][a-zA-Z0-9_-]*$/D',$name)) throw new Fault(422,'الإجراء غير صالح.');
    $data=$request['data'] ?? [];
    if (!is_array($data)) throw new Fault(422,'تعذر قراءة بيانات الإجراء.');
    if (str_starts_with($name,'auth.')) return authAction($ctx,$name,$data);
    $user=$ctx->signedIn();
    // The classic portal and embedded Android WebView use the existing action
    // transport. This is a read-only opaque key scoped to the authenticated
    // actor and org, not an authorization or an operation execution.
    if($name==='retry.key'){
        $target=$data['action']??null;$payload=$data['data']??null;
        if(!is_string($target)||!preg_match('/^(?:booking|calendar|document|work|approval|finance|operation|org|settings|branch|catalog|supplier|role|grant|complaint|customer|attachment|intent|notification)\.[a-zA-Z][a-zA-Z0-9_-]*$/D',$target)||!is_array($payload))
            throw new Fault(422,'إجراء غير صالح.');
        $targetId=isset($data['id'])&&$data['id']!==''?hex(requireId($data['id'])):null;
        $targetVersion=isset($data['version'])?boundedInt($data['version'],1,2147483647):null;
        return ['key'=>hash_hmac('sha256',packJson([hex($ctx->org['id']),$ctx->actor,$target,$targetId,$targetVersion,$payload]),localKey($ctx->db->config,'modular-command-retry-v1'))];
    }
    if (isset($request['scope'])) {
        $scope=$request['scope'];
        if (!is_array($scope) || ($scope['account'] ?? null)!==hex($user['id']) || ($scope['org'] ?? null)!==hex($ctx->org['id'])) {
            throw new Fault(403,'افتح المسودة من حسابها ومنشأتها الأصلية.');
        }
    }
    $id=isset($request['id']) && $request['id']!=='' ? hex(requireId($request['id'])) : null;
    $version=isset($request['version']) ? boundedInt($request['version'],1,2147483647) : null;
    $requestId=label($request['requestId'] ?? '',80);
    if (!preg_match('/^[a-zA-Z0-9-]{16,80}$/D',$requestId)) throw new Fault(422,'مرجع العملية غير صالح.');
    if ($name==='backup.verify') {
        backupScope($ctx);
        $file=$data['name']??null;
        if(!is_string($file)||!in_array($file,array_column(backupRows($ctx),'name'),true))throw new Fault(404,'النسخة غير متاحة.');
        $record=$ctx->db->one("SELECT event_details FROM audit_events WHERE org_id=? AND event_kind='DOMAIN_ACTION' AND JSON_EXTRACT(event_details,'$.action')".($ctx->db->mysql?"=JSON_QUOTE('backup.create')":"='backup.create'")." AND JSON_EXTRACT(event_details,'$.name')".($ctx->db->mysql?"=JSON_QUOTE(?)":"=?")." ORDER BY occurred_at DESC LIMIT 1",[bytes($ctx->org['id']),$file]);
        $expected=$record?unpackJson($record['event_details'])['sha256']??null:null;
        if(!is_string($expected)||!preg_match('/^[a-f0-9]{64}$/D',$expected))throw new Fault(409,'لا توجد بصمة موثقة عند إنشاء هذه النسخة القديمة.');
        $actual=hash_file('sha256',$ctx->db->config['storage'].'/backups/'.$file);
        if(!is_string($actual)||!hash_equals($expected,$actual))throw new Fault(409,'بصمة النسخة غير مطابقة.');
        return ['valid'=>true,'sha256'=>$actual,'name'=>$file];
    }
    if ($name==='backup.create') {
        backupScope($ctx);
        if ($ctx->db->mysql) throw new Fault(422,'استخدم النسخ المتسق لقاعدة MySQL من إدارة الخادم.');
        require_once __DIR__.'/Backup.php';
        $backup=createBackup($ctx->db);
        audit($ctx->db,'DOMAIN_ACTION',$ctx->org['id'],$ctx->org['id'],$ctx->actor,['action'=>'backup.create','name'=>$backup['name'],'sha256'=>$backup['sha256']]);
        return ['id'=>$backup['name']]+$backup+['message'=>'تم إنشاء نسخة احتياطية.'];
    }
    $dedupe=hash('sha256',hex($ctx->org['id']).'|'.$ctx->actor.'|'.$requestId,true);
    $digest=hash('sha256',packJson([$name,$id,$version,$data]),true);
    $GLOBALS['pendingMrasimFiles']=[];
    try {
        $result=$ctx->db->tx($ctx->org['id'],function () use ($ctx,$name,$id,$version,$data,$dedupe,$digest,$requestId) {
            $fresh=new Context($ctx->db,$ctx->org['public_slug']);
            if (!$fresh->user || $fresh->user['id']!==$ctx->user['id']) throw new Fault(403,'انتهى تفويض هذه الجلسة.');
            $previous=$ctx->db->one("SELECT command_digest,event_details FROM audit_events WHERE org_id=? AND event_kind='COMMAND_RESULT' AND dedupe_key=?",
                [bytes($ctx->org['id']),bytes($dedupe)]);
            if ($previous) {
                if (!hash_equals($previous['command_digest'],$digest)) throw new Fault(409,'استُخدم المرجع لعملية مختلفة.');
                return unpackJson($previous['event_details'])['result'] ?? [];
            }
            $result=handleBusiness($fresh,$name,$id,$version,$data,$requestId);
            $category=explode('.',$name,2)[0];
            $resultId=$category==='approval' ? ($result['approval_id'] ?? $result['id'] ?? null) : ($result['id'] ?? null);
            $entity=is_string($resultId) ? refId($resultId) : null;
            $eventUnit=$fresh->org['id'];
            if ($entity) {
                $entityTable=match ($name) {
                    'finance.cashClose','finance.beneficiary','supplier.beneficiary'=>'approvals',
                    'finance.account'=>'financial_accounts','complaint.save'=>'complaints','customer.save'=>'users',
                    default=>match ($category) {
                        'booking'=>'bookings','calendar'=>'calendar_blocks','document'=>'documents','finance'=>'financial_operations',
                        'work','operation'=>'work_orders','approval'=>'approvals','catalog'=>'catalog_items','supplier'=>'suppliers',
                        'attachment'=>'attachments','grant'=>'role_grants','branch'=>'org_units',default=>null,
                    },
                };
                $entityRow=$entityTable ? $fresh->db->get($entityTable,$entity) : null;
                $eventUnit=$entityRow['unit_id'] ?? $entityRow['managing_unit_id'] ?? ($entityTable==='org_units' ? $entity : $fresh->org['id']);
            }
            audit($fresh->db,'COMMAND_RESULT',$fresh->org['id'],$eventUnit,$fresh->actor,
                ['action'=>$name,'target'=>$id,'result'=>$result],['request_id'=>$requestId,'dedupe_key'=>$dedupe,
                    'command_digest'=>$digest,'result_code'=>'SUCCESS','entity_id'=>$entity]);
            return $result;
        });
        $GLOBALS['pendingMrasimFiles']=[];
        return $result;
    } catch (Throwable $e) {
        foreach ($GLOBALS['pendingMrasimFiles'] as $file) if (is_file($file)) unlink($file);
        $GLOBALS['pendingMrasimFiles']=[];
        throw $e;
    }
}

function serveAttachment(Context $ctx,string $id): never
{
    $file=$ctx->record('attachments',$id);
    if (!canReadFile($ctx,$file)) throw new Fault(404,'المرفق غير متاح.');
    $key=$file['storage_key'];
    if (!is_string($key) || !preg_match('/^[a-f0-9]{48}$/D',$key)) throw new Fault(404,'ملف المرفق غير متاح.');
    $path=$ctx->db->config['storage'].'/files/'.$key;
    if (!is_file($path) || is_link($path)) throw new Fault(404,'ملف المرفق غير متاح.');
    $mime=$file['verified_mime'];
    if (!in_array($mime,['application/pdf','image/png','image/jpeg','image/webp'],true)) throw new Fault(404,'صيغة المرفق غير متاحة.');
    $mode=$file['access_class']==='PUBLIC_ASSET' && str_starts_with($mime,'image/') ? 'inline' : 'attachment';
    header('Content-Type: '.$mime);
    header("Content-Disposition: ".$mode."; filename*=UTF-8''".rawurlencode($file['original_name']));
    header('Content-Length: '.filesize($path));
    readfile($path);
    exit;
}

function serveBackup(Context $ctx,string $name): never
{
    backupScope($ctx);
    if (!in_array($name,array_column(backupRows($ctx),'name'),true)) throw new Fault(404,'النسخة غير متاحة.');
    $path=$ctx->db->config['storage'].'/backups/'.$name;
    audit($ctx->db,'DOWNLOAD',$ctx->org['id'],$ctx->org['id'],$ctx->actor,['action'=>'backup.download','name'=>$name]);
    header('Content-Type: application/gzip');
    header('Content-Disposition: attachment; filename="'.$name.'"');
    header('Content-Length: '.filesize($path));
    readfile($path);
    exit;
}

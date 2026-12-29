<?php
declare(strict_types=1);

/* Requests live in auth_records, not an independent credential store. */
const RECOVERY48_ISSUER = 'BUILD48_RECOVERY';
function recovery48Encode(string $bytes): string { return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '='); }
function recovery48Decode(mixed $value): string {
    if (!is_string($value) || !preg_match('/\A[A-Za-z0-9_-]{1,24000}\z/D', $value))
        throw new Fault(422, 'رمز الاستعادة غير صالح.');
    $decoded = base64_decode(strtr($value, '-_', '+/'), true);
    if ($decoded === false || recovery48Encode($decoded) !== $value) throw new Fault(422, 'رمز الاستعادة غير صالح.');
    return $decoded;
}
function recovery48Key(Context $ctx, string $purpose): string {
    if (!extension_loaded('sodium')) throw new Fault(503, 'التشفير الآمن غير متاح.');
    return localKey($ctx->db->config, 'recovery48:' . hex($ctx->org['id']) . ':' . $purpose);
}
function recovery48Keys(Context $ctx): array {
    $box = sodium_crypto_box_seed_keypair(recovery48Key($ctx, 'box'));
    $sign = sodium_crypto_sign_seed_keypair(recovery48Key($ctx, 'sign'));
    return ['box'=>$box,'sign'=>$sign,'box_public'=>sodium_crypto_box_publickey($box),'sign_public'=>sodium_crypto_sign_publickey($sign)];
}
function recovery48Developer(string $type): string {
    $path = __DIR__.'/../config/recovery/developer_'.$type.'_public.key';
    $raw = is_file($path) ? trim((string)file_get_contents($path)) : '';
    if ($raw === '') throw new Fault(503, 'لم يتم تثبيت مفتاح المطور العام المعتمد.');
    $key = recovery48Decode($raw);
    if (strlen($key) !== 32) throw new Fault(503, 'مفتاح المطور العام غير صالح.');
    return $key;
}
function recovery48Pack(string $prefix, array $data, string $sign, string $recipient): string {
    $payload=packJson($data);
    $envelope=packJson(['payload'=>recovery48Encode($payload),'signature'=>recovery48Encode(sodium_crypto_sign_detached($payload,sodium_crypto_sign_secretkey($sign)))]);
    return $prefix.'.'.recovery48Encode(sodium_crypto_box_seal($envelope,$recipient));
}
function recovery48Open(string $prefix, mixed $wire, string $box, string $verify): array {
    if (!is_string($wire) || strlen($wire)>24000 || !str_starts_with($wire,$prefix.'.')) throw new Fault(422,'رمز الاستعادة غير صالح.');
    $envelope=sodium_crypto_box_seal_open(recovery48Decode(substr($wire,strlen($prefix)+1)),$box);
    if ($envelope===false) throw new Fault(403,'تعذر توثيق رمز الاستعادة.');
    $signed=unpackJson($envelope);
    $raw=recovery48Decode($signed['payload']??null); $signature=recovery48Decode($signed['signature']??null);
    if (strlen($signature)!==SODIUM_CRYPTO_SIGN_BYTES || !sodium_crypto_sign_verify_detached($signature,$raw,$verify))
        throw new Fault(403,'تعذر توثيق توقيع رمز الاستعادة.');
    return unpackJson($raw);
}
function recovery48Owner(Context $ctx, string $user): bool {
    return (bool)$ctx->db->one("SELECT g.id FROM role_grants g JOIN roles r ON r.id=g.role_id AND r.org_id=g.org_id WHERE g.org_id=? AND g.user_id=? AND r.role_code='OWNER' AND g.state='ACTIVE' LIMIT 1",[bytes($ctx->org['id']),bytes($user)]);
}
function recovery48Device(): string {
    $_SESSION['recovery48_device'] ??= bin2hex(random_bytes(32));
    return hash('sha256',$_SESSION['recovery48_device']);
}
// A recovery hint is not an authentication credential. Only explicit "remember
// this device" logins establish an opaque, revocable account association.
const RECOVERY48_DEVICE_ISSUER = 'BUILD48_RECOVERY_DEVICE';
const RECOVERY48_DEVICE_COOKIE = 'mrasim_recovery_device';
function recovery48Remembered(Context $ctx): ?array {
    $token=$_COOKIE[RECOVERY48_DEVICE_COOKIE]??null;
    if(!is_string($token)||!preg_match('/\A[a-f0-9]{64}\z/D',$token))return null;
    $row=$ctx->db->one("SELECT * FROM auth_records WHERE credential_kind='DEVICE' AND issuer_key=? AND selector_digest=? AND state='ACTIVE' AND expires_at>?",
        [RECOVERY48_DEVICE_ISSUER,bytes(authDigest($ctx->db->config,'recovery48-device',$token)),utc()]);
    if(!$row)return null;
    $meta=unpackJson($row['public_metadata']);
    return ($meta['org']??null)===hex($ctx->org['id'])?$row:null;
}
function recovery48RememberLogin(Context $ctx,array $user,bool $remember): void {
    // Independent branch credentials remain centrally governed.
    if(class_exists('BranchRuntimeBootstrap',false)&&BranchRuntimeBootstrap::verifiedFor($ctx->db)?->mode()==='BRANCH_ACTIVE')return;
    $token=$remember?bin2hex(random_bytes(32)):null;
    $old=recovery48Remembered($ctx);
    if(!$remember&&!$old)return;
    $ctx->db->tx($ctx->org['id'],function()use($ctx,$old,$user,$token){
        if($old){$current=$ctx->db->get('auth_records',$old['id']);if($current&&$current['state']==='ACTIVE')$ctx->db->update('auth_records',$current,['state'=>'REVOKED','revoked_at'=>utc()],'user:'.hex($user['id']));}
        if($token!==null)$ctx->db->insert('auth_records',['user_id'=>$user['id'],'credential_kind'=>'DEVICE','issuer_key'=>RECOVERY48_DEVICE_ISSUER,
          'selector_digest'=>authDigest($ctx->db->config,'recovery48-device',$token),'state'=>'ACTIVE','expires_at'=>utc(time()+2592000),
          'public_metadata'=>['org'=>hex($ctx->org['id']),'device_name'=>'Recovery hint (requires approval)']],'user:'.hex($user['id']));
    });
    $cookie=session_get_cookie_params();
    setcookie(RECOVERY48_DEVICE_COOKIE,$token??'', ['expires'=>$token===null?time()-3600:time()+2592000,
        'path'=>'/','secure'=>$cookie['secure'],'httponly'=>true,'samesite'=>'Strict']);
}
function recovery48Central(Context $ctx): void {
    if (class_exists('BranchRuntimeBootstrap',false) && BranchRuntimeBootstrap::verifiedFor($ctx->db)?->mode()==='BRANCH_ACTIVE')
        throw new Fault(403,'استعادة الهوية تتم لدى الخادم صاحب السلطة.');
}
function recovery48Request(Context $ctx,array $data): array {
    recovery48Central($ctx);
    if ($ctx->user!==null) throw new Fault(403,'سجّل الخروج أولاً.');
    $identity=label($data['identity']??'',254,false);
    $hint=$identity===''?recovery48Remembered($ctx):null;
    if($identity===''&&!$hint)throw new Fault(422,'لا يوجد حساب مرتبط بهذا الجهاز؛ تواصل مع الإدارة.');
    $isPhone=$identity!==''&&preg_match('/\A[+0-9 ()-]+\z/D',$identity)===1;
    $lookup=$hint?hex($hint['user_id']):($isPhone ? authPhone($identity) : authNormalizedEmail($identity));
    $keys=recovery48Keys($ctx);
    $result=$ctx->db->tx($ctx->org['id'],function()use($ctx,$lookup,$isPhone,$keys,$hint) {
        authCheckRate($ctx,'RECOVERY48_REQUEST','',15,3600);
        authCheckRate($ctx,'RECOVERY48_IDENTITY',(string)$lookup,4,3600);
        authLogAttempt($ctx,'RECOVERY48_REQUEST','','REQUESTED');
        authLogAttempt($ctx,'RECOVERY48_IDENTITY',(string)$lookup,'REQUESTED');
        $column=$isPhone?'phone_e164':'email_normalized';
        if($hint){
            $fresh=recovery48Remembered($ctx);
            $user=$fresh&&$fresh['id']===$hint['id']?$ctx->db->get('users',$fresh['user_id']):null;
        }else{
            $user=$ctx->db->one("SELECT * FROM users WHERE $column=? AND state='ACTIVE'",[$lookup]);
        }
        if($user&&$user['state']!=='ACTIVE')$user=null;
        if (!$user || !authCredential($ctx->db,$user['id'],'PASSWORD')) return null;
        $owner=recovery48Owner($ctx,$user['id']);
        $recipient=$owner?recovery48Developer('encryption'):$keys['box_public'];
        $id=newId(); $expires=time()+1800;
        $payload=['v'=>48,'kind'=>'REQUEST','org'=>hex($ctx->org['id']),'request'=>hex($id),'account'=>hex($user['id']),
            'epoch'=>(int)$user['auth_epoch'],'device'=>recovery48Device(),'expires'=>$expires,'owner'=>$owner,
            'org_box'=>recovery48Encode($keys['box_public']),'org_sign'=>recovery48Encode($keys['sign_public']),
            'account_name'=>$user['display_name'],'username'=>$user['email_normalized'],'phone'=>$user['phone_e164']];
        $wire=recovery48Pack('MRASIM-R48Q',$payload,$keys['sign'],$recipient);
        $ctx->db->insert('auth_records',['id'=>$id,'user_id'=>$user['id'],'credential_kind'=>'PASSWORD_RESET','issuer_key'=>RECOVERY48_ISSUER,
            'selector_digest'=>hash('sha256',$id,true),'secret_digest'=>hash('sha256',$wire,true),'expires_at'=>utc($expires),
            'auth_epoch_at_issue'=>$user['auth_epoch'],'state'=>'ACTIVE','public_metadata'=>['org'=>$payload['org'],'device'=>$payload['device'],'owner'=>$owner]],$ctx->actor);
        return ['request'=>$wire,'expires_at'=>utc($expires),'destination'=>$owner?'developer':'administration'];
    });
    if ($result===null) throw new Fault(404,'تعذر إنشاء طلب الاستعادة. راجع بيانات الحساب مع الإدارة.');
    return $result;
}
function recovery48Record(Context $ctx,array $payload): array {
    if (($payload['v']??null)!==48 || ($payload['org']??null)!==hex($ctx->org['id'])) throw new Fault(403,'الرمز ليس لهذه المنشأة.');
    $row=$ctx->db->get('auth_records',requireId($payload['request']??null));
    if (!$row || $row['credential_kind']!=='PASSWORD_RESET' || $row['issuer_key']!==RECOVERY48_ISSUER) throw new Fault(403,'طلب الاستعادة غير صالح.');
    if ($row['state']==='CONSUMED') throw new Fault(409,'تم استخدام رمز الاستعادة سابقاً.');
    if ($row['state']!=='ACTIVE'||$row['expires_at']<=utc()||!is_int($payload['expires']??null)||$payload['expires']<=time()) throw new Fault(410,'انتهت صلاحية الطلب.');
    $meta=unpackJson($row['public_metadata']); $user=$ctx->db->get('users',$row['user_id']);
    if (!$user||$user['state']!=='ACTIVE'||(int)$user['auth_epoch']!==(int)$row['auth_epoch_at_issue']||
        ($payload['account']??null)!==hex($row['user_id'])||($payload['epoch']??null)!==(int)$row['auth_epoch_at_issue']||
        ($payload['device']??null)!==($meta['device']??null)||($payload['owner']??null)!==recovery48Owner($ctx,$user['id'])||
        ($meta['owner']??null)!==($payload['owner']??null)) throw new Fault(409,'تغيّرت هوية الطلب؛ أنشئ طلباً جديداً.');
    return [$row,$user,$meta];
}
function recovery48Approve(Context $ctx,array $data,bool $inspect=false): array {
    recovery48Central($ctx); $operator=$ctx->signedIn(); $ctx->must('users',$ctx->org['id']);
    if (!$inspect && ($data['confirm_identity']??false)!==true) throw new Fault(422,'أكد هوية مقدم الطلب قبل الاعتماد.');
    $keys=recovery48Keys($ctx);
    $wire=$data['request']??null;
    try { $payload=recovery48Open('MRASIM-R48Q',$wire,$keys['box'],$keys['sign_public']); }
    catch (Fault $e) { throw new Fault(403,'تعذر اعتماد الطلب لدى الإدارة. طلبات المالك تعتمد لدى المطور فقط.'); }
    if (($payload['kind']??null)!=='REQUEST'||($payload['owner']??null)!==false) throw new Fault(403,'لا تملك الإدارة استعادة حساب المالك.');
    return $ctx->db->tx($ctx->org['id'],function()use($ctx,$operator,$keys,$payload,$wire,$inspect) {
        [$row,$user,$meta]=recovery48Record($ctx,$payload);
        if ($operator['id']===$user['id']||recovery48Owner($ctx,$user['id'])||!hash_equals($row['secret_digest'],hash('sha256',$wire,true))) throw new Fault(403,'لا يمكن اعتماد الطلب.');
        foreach(authActiveGrants($ctx->db,$ctx->org['id'],$user['id']) as $grant) {
            if ($grant['audience']!=='STAFF') continue;
            foreach($ctx->db->all("SELECT permission_code FROM role_permissions WHERE org_id=? AND role_id=? AND state='ENABLED'",[bytes($ctx->org['id']),bytes($grant['role_id'])]) as $permission) {
                if (!$ctx->can($permission['permission_code'],$grant['unit_id'])) throw new Fault(403,'صلاحيات الحساب تتجاوز نطاق الاعتماد.');
            }
        }
        if ($inspect) return ['account_name'=>$user['display_name'],'username'=>$user['email_normalized'],'phone'=>$user['phone_e164'],'request'=>hex($row['id'])];
        if (isset($meta['approver'])) throw new Fault(409,'اعتمد هذا الطلب مسبقاً؛ أنشئ طلباً جديداً عند فقد الرمز.');
        $approval=$payload;
        $approval['kind']='APPROVAL'; $approval['request_digest']=hash('sha256',$wire); $approval['approver']=hex($operator['id']);
        $approval['expires']=min($payload['expires'],time()+900);
        $meta['approver']=$approval['approver'];
        $ctx->db->update('auth_records',$row,['public_metadata'=>$meta],$ctx->actor);
        audit($ctx->db,'DOMAIN_ACTION',$ctx->org['id'],$ctx->org['id'],$ctx->actor,['action'=>'recovery48.approved','request'=>hex($row['id'])]);
        return ['approval'=>recovery48Pack('MRASIM-R48A',$approval,$keys['sign'],$keys['box_public']),'account_name'=>$user['display_name']];
    });
}
function recovery48Complete(Context $ctx,array $data,bool $consume): array {
    recovery48Central($ctx);
    if ($ctx->user!==null) throw new Fault(403,'سجّل الخروج أولاً.');
    $ctx->db->tx($ctx->org['id'],function()use($ctx){
        authCheckRate($ctx,'RECOVERY48_REDEEM','',20,900);
        authLogAttempt($ctx,'RECOVERY48_REDEEM','','ATTEMPTED');
    });
    $keys=recovery48Keys($ctx); $wire=$data['approval']??null;
    try { $payload=recovery48Open('MRASIM-R48A',$wire,$keys['box'],$keys['sign_public']); }
    catch (Fault $e) { $payload=recovery48Open('MRASIM-R48A',$wire,$keys['box'],recovery48Developer('signing')); if (($payload['owner']??null)!==true) throw new Fault(403,'توقيع غير مخوّل.'); }
    if (($payload['kind']??null)!=='APPROVAL') throw new Fault(403,'الرمز ليس رمز اعتماد.');
    if (($payload['owner']??null)===true) $payload=recovery48Open('MRASIM-R48A',$wire,$keys['box'],recovery48Developer('signing'));
    $password=$consume?authNewPassword($data['password']??null):null;
    $username=$consume&&!empty($data['username'])?authNormalizedEmail($data['username']):null;
    return $ctx->db->tx($ctx->org['id'],function()use($ctx,$payload,$consume,$password,$username) {
        [$row,$user,$meta]=recovery48Record($ctx,$payload);
        if (!hash_equals($meta['device'],recovery48Device())||!hash_equals(bin2hex($row['secret_digest']), (string)($payload['request_digest']??''))) throw new Fault(403,'الرمز مرتبط بطلب أو جهاز آخر.');
        $approver=$payload['approver']??null;
        if ($payload['owner'] ? $approver!=='DEVELOPER' : $approver!==($meta['approver']??null)||$approver===null) throw new Fault(403,'الجهة المعتمدة غير صالحة.');
        if (!$consume) return ['verified'=>true];
        if ($username!==null && $username!==$user['email_normalized']) {
            if ($ctx->db->one('SELECT id FROM users WHERE email_normalized=? AND id<>?',[$username,bytes($user['id'])])) throw new Fault(409,'اسم المستخدم مستخدم بالفعل.');
            $user=$ctx->db->update('users',$user,['email_normalized'=>$username,'email_verified_at'=>null],$ctx->actor);
        }
        authSetPassword($ctx->db,$user['id'],$password,$ctx->actor);
        authBumpEpoch($ctx,$user);
        $meta['approver']=$approver;
        $ctx->db->update('auth_records',$row,['state'=>'CONSUMED','used_at'=>utc(),'public_metadata'=>$meta],$ctx->actor);
        audit($ctx->db,'DOMAIN_ACTION',$ctx->org['id'],$ctx->org['id'],$ctx->actor,['action'=>'recovery48.consumed','request'=>hex($row['id'])]);
        return ['reset'=>true,'username'=>$user['email_normalized']];
    });
}
function recovery48PublicKeys(Context $ctx): array {
    $ctx->signedIn(); $ctx->must('*',$ctx->org['id']); recovery48Central($ctx);
    $keys=recovery48Keys($ctx);
    return ['org'=>hex($ctx->org['id']),'org_box'=>recovery48Encode($keys['box_public']),'org_sign'=>recovery48Encode($keys['sign_public'])];
}

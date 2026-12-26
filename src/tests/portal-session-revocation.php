<?php
declare(strict_types=1);
require __DIR__.'/../app/bootstrap.php';
require_once __DIR__.'/../app/Seed.php';
$failures=0;
function check(bool $ok,string $label):void{
    global $failures;
    echo ($ok?'PASS ':'FAIL ').$label.PHP_EOL;
    if(!$ok)$failures++;
}
$password='Synthetic-QA-portal-2026!';
$config=[
    'db_dsn'=>getenv('MRASIM_TEST_DSN')?:'sqlite::memory:',
    'db_user'=>getenv('MRASIM_TEST_USER')?:null,
    'db_password'=>getenv('MRASIM_TEST_PASSWORD')?:null,
    'secret'=>bin2hex(random_bytes(32)),
    'public_slug'=>'portal-test','timezone'=>'UTC','currency'=>'USD','demo'=>false,
];
$db=new Database($config);
$db->install();
$orgId=requireId(initializeMrasim($db,['email'=>'owner@qa.invalid','name'=>'QA Owner','password'=>$password],
    'Portal Test',false,['branch'=>'Test Branch','modules'=>['customers'=>true,'suppliers'=>true]])['id']);
$actor='setup:qa';
$users=$db->tx($orgId, function()use($db,$orgId,$password,$actor){
    $supplier=$db->insert('suppliers',[
        'org_id'=>$orgId,'managing_unit_id'=>$orgId,'supplier_code'=>'QA-SUP','supplier_name'=>'Supplier',
        'service_tags'=>['FOOD'],'state'=>'ACTIVE'
    ],$actor);
    $staffRole=mrasimSeedRole($db,$orgId,'QA_STAFF','Staff','STAFF',['bookings'],$actor);
    $supplierRole=mrasimSeedRole($db,$orgId,'QA_SUP','Partner','SUPPLIER',['portal'],$actor);
    $users=[];
    foreach(['customer','supplier','staff','mixed'] as $key){
        $users[$key]=mrasimSeedUser($db,$key.'@qa.invalid',$key,$password,true,$actor);
        if($key==='staff'||$key==='mixed')mrasimSeedGrant($db,$orgId,$orgId,$users[$key]['id'],$staffRole,$actor);
        if($key==='supplier'||$key==='mixed')mrasimSeedGrant($db,$orgId,$orgId,$users[$key]['id'],$supplierRole,$actor,$supplier['id']);
    }
    return $users;
});
function login(string $email):array{
    global $db,$password;
    $_SESSION=[];
    $ctx=new Context($db);
    $result=authLogin($ctx,['email'=>$email.'@qa.invalid','password'=>$password]);
    if(!$result['session']['user'])throw new RuntimeException('Fixture login unexpectedly denied');
    return $_SESSION;
}
function restore(array $snapshot):Context{
    global $db;
    $_SESSION=$snapshot;
    return new Context($db);
}
function setModule(array $owner,string $module,bool $enabled):void{
    $ctx=restore($owner);
    if(!$ctx->user)throw new RuntimeException('Owner session became inaccessible');
    $_SERVER['HTTP_X_CSRF_TOKEN']=$_SESSION['csrf'];
    runAction($ctx,['action'=>'org.update','requestId'=>bin2hex(random_bytes(16)),'data'=>[$module=>$enabled]]);
}
function countSessions(array $user):int{
    global $db;
    return (int)$db->one("SELECT COUNT(*) AS n FROM auth_records WHERE user_id=? AND credential_kind='SESSION' AND state='ACTIVE'",[bytes($user['id'])])['n'];
}
$owner=login('owner');
$staff=login('staff');
$mixed=login('mixed');
foreach(['customer'=>'customers','supplier'=>'suppliers'] as $role=>$module){
    $other=$role==='customer'?'supplier':'customer';
    $contacted=login($role);
    $offline=login($role); // This client makes no request during the disabled interval.
    $unaffected=login($other);
    setModule($owner,$module,false);
    check(restore($contacted)->user===null,"$role existing contacted session denied");
    check(restore($unaffected)->user!==null,"$other independent portal session survives");
    check(restore($staff)->user!==null,"staff session survives $module disabled");
    $mixedCtx=restore($mixed);
    check($mixedCtx->sessionInfo()['staff']===true,"mixed staff session survives $module disabled");
    if($module==='suppliers')check($mixedCtx->sessionInfo()['supplier']===false,'mixed supplier permissions removed while supplier module disabled');
    $counts=countSessions($users[$role]);
    try { login($role); check(false,"$role fresh login denied"); }
    catch(Fault $e){ check($e->status===403,"$role fresh login denied"); }
    check(countSessions($users[$role])===$counts,"$role disabled login creates no active session record");
    setModule($owner,$module,true);
    $stale=restore($offline);
    check($stale->user===null,"$role stale offline session is denied after reenable");
    check($db->get('auth_records',requireId($offline['mrasim_session_id']))['state']==='REVOKED',"$role stale record durably revoked");
    check(restore(login($role))->user!==null,"$role fresh login works after reenable");
    check(authCredential($db,$users[$role]['id'],'PASSWORD')!==null,"$role password preserved");
    check(restore($unaffected)->user!==null,"$other unaffected session remains active after reenable");
    check(restore($owner)->user!==null,'owner session remains active');
}
if($failures)throw new RuntimeException("$failures portal session regression checks failed");
echo "Portal session regression contract passed on ".($db->mysql?'MySQL':'SQLite').PHP_EOL;

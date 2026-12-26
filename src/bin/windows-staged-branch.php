<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows')exit(2);
require_once __DIR__.'/../sync/BranchImportedSeedEvidence.php';
require_once __DIR__.'/../sync/BranchLocalCredential.php';
require_once __DIR__.'/../sync/BranchActivationGrant.php';
require_once __DIR__.'/../sync/BranchLocalActivationProof.php';
require_once __DIR__.'/../sync/BranchIntentSchema.php';

function rejectStage():never{throw new InvalidArgumentException('Staged branch request rejected.');}
function exactStageFields(array $v,array $expected):void{
    $keys=array_keys($v);sort($keys);sort($expected);if($keys!==$expected)rejectStage();
}
function canonicalStage(string $wire,int $max):array{
    if(strlen($wire)>$max)rejectStage();
    $v=json_decode($wire,true,16,JSON_THROW_ON_ERROR);
    if(!is_array($v)||packJson($v)!==$wire)rejectStage();return $v;
}
function stageKey(mixed $v,int $length):string{
    if(!is_string($v)||($raw=base64_decode($v,true))===false||strlen($raw)!==$length||base64_encode($raw)!==$v)rejectStage();
    return $raw;
}
function stagePackage(array $q,int $limit):string{
    $file=$q['packagePath'];
    if(!is_string($file)||!is_file($file)||is_link($file)||filesize($file)>$limit)rejectStage();
    $wire=file_get_contents($file,false,null,0,$limit+1);
    if(!is_string($wire)||strlen($wire)>$limit||!is_string($q['packageSha256'])||!hash_equals(hash('sha256',$wire),$q['packageSha256']))rejectStage();
    return $wire;
}
function checkLocalSuspended(Database $db):void{
    foreach(['users'=>"state<>'SUSPENDED'",'roles'=>"state<>'DISABLED'",'role_grants'=>"state<>'PENDING'"] as $table=>$condition)
        if($db->one("SELECT id FROM $table WHERE $condition LIMIT 1"))rejectStage();
}
function pendingStaff(Database $db,string $org,string $branch):array{
    // Only eligible imported staff; no aliases, contacts, credentials or hashes.
    $sql="SELECT u.id AS user_id,u.display_name,g.id AS grant_id,r.id AS role_id,r.label AS role_label
          FROM role_grants g JOIN users u ON u.id=g.user_id JOIN roles r ON r.id=g.role_id
          WHERE g.org_id=? AND g.unit_id=? AND g.created_actor='system:fresh-seed' AND g.row_version=1
          AND g.state='PENDING' AND g.audience='STAFF' AND g.scope_mode='UNIT' AND g.valid_from<=UTC_TIMESTAMP(6)
          AND (g.valid_to IS NULL OR g.valid_to>UTC_TIMESTAMP(6)) AND u.created_actor='system:fresh-seed'
          AND u.state='SUSPENDED' AND u.row_version=1 AND u.auth_epoch=1 AND u.email_normalized IS NULL AND u.phone_e164 IS NULL
          AND r.org_id=g.org_id AND r.created_actor='system:fresh-seed' AND r.row_version=1 AND r.state='DISABLED'
          AND r.audience='STAFF' AND r.scope_allowed='UNIT_ONLY' AND r.unit_kind_allowed='BRANCH'
          AND NOT EXISTS(SELECT id FROM auth_records a WHERE a.user_id=u.id) ORDER BY u.id,g.id LIMIT 129";
    $rows=$db->all($sql,[bytes(requireId($org)),bytes(requireId($branch))]);
    if(count($rows)>128)rejectStage();$staff=[];
    foreach($rows as $r){$id=hex($r['user_id']);$staff[$id]??=['id'=>$id,'display_name'=>$r['display_name'],'grants'=>[]];
        $staff[$id]['grants'][]=['grant_id'=>hex($r['grant_id']),'role_id'=>hex($r['role_id']),'role_label'=>$r['role_label']];}
    return array_values($staff);
}
$nodeSecret=null;$q=null;$private=null;$code=1;
try{
    if($argc!==2)rejectStage();
    $action=$argv[1];
    $extra=match($action){
        'staged-branch-status','physical-binding-request'=>[],
        'credential-prepare'=>['user','roleIds','grantIds','username'],
        'credential-inspect','binding-stage'=>['packagePath','packageSha256'],
        'credential-stage'=>['packagePath','packageSha256','password'],
        'grant-stage','acceptance-stage'=>['packagePath','packageSha256','centralPublicKey','centralFingerprint'],
        'acceptance-current'=>['centralPublicKey','centralFingerprint'],
        default=>rejectStage()
    };
    $q=json_decode(stream_get_contents(STDIN,65537),true,12,JSON_THROW_ON_ERROR);
    if(!is_array($q))rejectStage();
    exactStageFields($q,array_merge(['rootPublicKey','org','branch','node','nodePublicKey','seedSha256','dataRoot'],$extra));
    foreach($q as $k=>$value)if(!in_array($k,['roleIds','grantIds'],true)&&!is_string($value))rejectStage();
    $root=realpath($q['dataRoot']);$default=realpath(getenv('LOCALAPPDATA').'/MRASIM');
    if(!$root||!$default||strcasecmp($root,$default)!==0||
       file_get_contents($root.'/branch-seed.pending')!=='STAGED'||file_get_contents($root.'/recovery.pending')!=='BRANCH_SEED_STAGED'||
       file_exists($root.'/installation.json')||file_exists($root.'/connected-workstation.json')||file_exists($root.'/storage/app.key'))rejectStage();
    $rootPublic=stageKey($q['rootPublicKey'],32);$nodePublic=stageKey($q['nodePublicKey'],32);
    $identity=getenv('LOCALAPPDATA').'/MRASIM-BranchIdentity/branch-node.json';
    if(!is_file($identity)||is_link($identity)||filesize($identity)>4096)rejectStage();
    $private=json_decode(file_get_contents($identity),true,8,JSON_THROW_ON_ERROR);
    exactStageFields($private,['org','branch','node','public_key','secret','state','write_authority']);
    if($private['state']!=='STAGED'||$private['write_authority']!==false||$private['org']!==$q['org']||$private['branch']!==$q['branch']||
       $private['node']!==$q['node']||$private['public_key']!==$q['nodePublicKey'])rejectStage();
    $nodeSecret=stageKey($private['secret'],64);
    if(!hash_equals($nodePublic,sodium_crypto_sign_publickey_from_secretkey($nodeSecret)))rejectStage();
    unset($private);
    $password=getenv('MRASIM_DB_PASSWORD');
    if(!is_string($password)||!preg_match('/\A[a-f0-9]{64}\z/D',$password))rejectStage();
    $db=new Database(['db_dsn'=>'mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4','db_user'=>'mrasim_app','db_password'=>$password]);
    $actual=$db->one('SELECT @@datadir AS root,@@server_uuid AS server_uuid,DATABASE() AS database_name');
    $dbRoot=realpath($actual['root']);$expectedRoot=realpath($root.'/mysql-data');
    if(!$dbRoot||!$expectedRoot||strcasecmp($dbRoot,$expectedRoot)!==0||$actual['database_name']!=='mrasim')rejectStage();
    // Staged legacy profiles contain the approved 21 business tables; new
    // native provisioning also creates exactly three empty technical tables.
    // Preserve strict physical inventory and reject any activity before activation.
    $schema=BranchIntentSchema::status($db);
    if(!in_array($schema,['LEGACY','CURRENT'],true))rejectStage();
    if($schema==='CURRENT'){
        foreach(BranchIntentStore::tableNames() as $table)
            if($db->one("SELECT org_id FROM `$table` LIMIT 1")!==null)rejectStage();
    }
    $org=$q['org'];$branch=$q['branch'];$node=$q['node'];$seed=$q['seedSha256'];
    // Source of expected seed digest and keys is the immutable actual local imported marker.
    $context=BranchImportedSeedEvidence::verify($db,$org,$node,$rootPublic,$nodePublic,$seed,true);
    if($context['branch']!==$branch)rejectStage();checkLocalSuspended($db);
    $state=new BranchAuthorityState($db,$org,$rootPublic,$node,$nodePublic,$seed);
    $credential=new BranchLocalCredential($db,$org,$branch,$node,$seed,$rootPublic,$nodePublic);
    if($action==='staged-branch-status'){
        $result=['org'=>$org,'branch'=>$branch,'node'=>$node,'seed_sha256'=>$seed,
            'physical'=>['server_uuid'=>$actual['server_uuid'],'database_name'=>$actual['database_name']],
            'node_public_key'=>$q['nodePublicKey'],'root_key_sha256'=>hash('sha256',$rootPublic),
            'staff'=>pendingStaff($db,$org,$branch),'binding'=>$state->current()];
    }elseif($action==='physical-binding-request'){
        $now=time();
        $summary=['v'=>1,'purpose'=>'MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST','org'=>$org,'branch'=>$branch,'node'=>$node,
            'node_public_key'=>$q['nodePublicKey'],'root_key_sha256'=>hash('sha256',$rootPublic),'seed_sha256'=>$seed,
            'server_uuid'=>$actual['server_uuid'],'database_name'=>$actual['database_name'],'issued_at'=>$now,'expires_at'=>$now+900,'request_id'=>hex(newId())];
        $body=packJson($summary);
        $wire=packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$nodeSecret))]);
        $result=['summary'=>$summary,'wire'=>$wire,'sha256'=>hash('sha256',$wire),'filename'=>'MRASIM-branch-physical-'.substr($node,0,8).'.mrasimbindrequest'];
    }elseif($action==='credential-prepare'){
        $request=$credential->prepare($q['user'],$q['roleIds'],$q['grantIds'],$q['username']);
        $body=packJson($request);
        $signed=packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$nodeSecret))]);
        $result=['request'=>$request,'requestWire'=>$signed];
    }elseif($action==='credential-inspect'){
        $result=$credential->inspectAuthorization(stagePackage($q,32768));
    }elseif($action==='credential-stage'){
        $result=$credential->stage(stagePackage($q,32768),$q['password']);sodium_memzero($q['password']);unset($q['password']);
    }elseif($action==='binding-stage'){
        $package=canonicalStage(stagePackage($q,131072),131072);
        exactStageFields($package,['manifestWire','localBindingIssuerWire']);
        if(!is_string($package['manifestWire'])||!is_string($package['localBindingIssuerWire']))rejectStage();
        $manifest=BranchAuthorityManifest::verify($package['manifestWire'],$rootPublic,$org);
        if($manifest->partitionForNode($node)!==$branch)rejectStage();
        $issuer=canonicalStage($package['localBindingIssuerWire'],16384);exactStageFields($issuer,['body','issuer_sig']);
        $body=base64_decode($issuer['body'],true);
        if(!is_string($body)||base64_encode($body)!==$issuer['body']||!sodium_crypto_sign_verify_detached(stageKey($issuer['issuer_sig'],64),$body,$rootPublic))rejectStage();
        $decl=canonicalStage($body,16384);
        // Sign only the exact root-authorized local physical STAGED identity.
        if(($decl['org']??null)!==$org||($decl['node']??null)!==$node||($decl['partition']??null)!==$branch||
           ($decl['node_public_key']??null)!==$q['nodePublicKey']||($decl['server_uuid']??null)!==$actual['server_uuid']||
           ($decl['database_name']??null)!==$actual['database_name']||($decl['state']??null)!=='STAGED'||
           ($decl['write_authority']??null)!==false||($decl['replication_enabled']??null)!==false||
           ($decl['manifest_sha256']??null)!==hash('sha256',$package['manifestWire']))rejectStage();
        $wire=packJson(['body'=>$issuer['body'],'issuer_sig'=>$issuer['issuer_sig'],'node_sig'=>base64_encode(sodium_crypto_sign_detached($body,$nodeSecret))]);
        $summary=$state->stage($package['manifestWire'],$wire);
        $summaryDigest=hash('sha256',packJson($summary));
        $proofWire=packJson(['bindingWire'=>$wire,'summary'=>$summary,'summarySha256'=>$summaryDigest]);
        $result=['summary'=>$summary,'summarySha256'=>$summaryDigest,'bindingWire'=>$wire,
            'proofWire'=>$proofWire,'proofSha256'=>hash('sha256',$proofWire),'proofFilename'=>'MRASIM-branch-binding-'.substr($node,0,8).'.mrasimbindproof'];
    }elseif($action==='acceptance-stage'||$action==='acceptance-current'){
        $centerPublic=stageKey($q['centralPublicKey'],32);
        if(!hash_equals(hash('sha256',$centerPublic),$q['centralFingerprint']))rejectStage();
        $proof=new BranchLocalActivationProof($db,$org,$rootPublic,$node,$nodePublic,$nodeSecret,$centerPublic,$seed);
        $summary=$action==='acceptance-stage'?$proof->accept(stagePackage($q,32768)):$proof->current();
        if($summary===null)$result=['state'=>'NO_ACCEPTANCE'];
        else{
            if($summary['state']!=='ACTIVATION_RECORDED'||$summary['login_enabled']!==false||
               $summary['write_authority']!==false||$summary['replication_enabled']!==false||
               $summary['org']!==$org||$summary['node']!==$node||$summary['partition']!==$branch||$summary['seed_sha256']!==$seed)rejectStage();
            // Read only the exact fully verified, committed public signed receipt.
            $receipt=$proof->receiptWire();
            $result=['summary'=>$summary,'receiptWire'=>$receipt,'receiptSha256'=>hash('sha256',$receipt),
                'receiptFilename'=>'MRASIM-branch-acceptance-'.substr($node,0,8).'.mrasimaccept'];
        }
    }else{
        $package=canonicalStage(stagePackage($q,131072),131072);
        exactStageFields($package,['manifestWire','centralBindingWire','fenceWire','grantWire']);
        foreach($package as $wire)if(!is_string($wire))rejectStage();
        $centerPublic=stageKey($q['centralPublicKey'],32);
        if(!hash_equals(hash('sha256',$centerPublic),$q['centralFingerprint']))rejectStage();
        $grant=new BranchActivationGrant($db,$org,$rootPublic,$node,$nodePublic,$centerPublic,$seed);
        $result=$grant->stage($package['manifestWire'],$package['centralBindingWire'],$package['fenceWire'],$package['grantWire'],$seed);
    }
    checkLocalSuspended($db);
    echo packJson($result).PHP_EOL;$code=0;
}catch(Throwable $e){fwrite(STDERR,"Staged branch request rejected.".PHP_EOL);}
finally{
    if(is_string($nodeSecret))sodium_memzero($nodeSecret);
    if(is_array($q)&&isset($q['password'])&&is_string($q['password']))sodium_memzero($q['password']);
    unset($private,$q,$password);
}
exit($code);

<?php
declare(strict_types=1);
require_once __DIR__.'/../src/sync/BranchLocalCredential.php';
require_once __DIR__.'/../src/sync/BranchRuntimeBarrier.php';
$f=unpackJson(file_get_contents(getenv('QA_SEED_FIXTURE')));$r=unpackJson(file_get_contents(getenv('QA_SEED_RESULT')));
$reg=$f['registration'];$nodeKey=base64_decode($f['recipient_secret'],true);$root=base64_decode($r['root_public_key'],true);
$port=getenv('QA_SEED_TARGET_PORT');
$db=new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('MRASIM_DB_PASSWORD'),'secret'=>getenv('QA_LOCAL_APP_KEY')]);
$helper=new BranchLocalCredential($db,$reg['org'],$reg['branch'],$reg['node'],$r['sha256'],$root,sodium_crypto_sign_publickey_from_secretkey($nodeKey));sodium_memzero($nodeKey);
$wire=file_get_contents(getenv('QA_CREDENTIAL_OUTPUT'));$preview=$helper->inspectAuthorization($wire);
if($preview['state']!=='AUTHORIZATION_READY'||$preview['login_enabled']!==false||$preview['username']!=='local-staff-ui'||$preview['user']!==$f['staff']||$preview['authorization_sha256']!==hash('sha256',$wire))throw new RuntimeException('Credential authorization preview mismatch.');
if((int)$db->one('SELECT COUNT(*) n FROM auth_records')['n']!==0||$db->get('users',requireId($f['staff']))['state']!=='SUSPENDED'||$db->get('org_units',requireId($reg['branch']))['state']!=='RESTRICTED')throw new RuntimeException('Authorization unexpectedly mutated or activated branch.');
echo "PASS actual independent MySQL branch verifies exact downloaded owner authorization; no credential or activation\n";

if(!BranchRuntimeBarrier::durableMarker($db))throw new RuntimeException('Local staged branch barrier was lost.');
$centralConfig=require __DIR__.'/../src/app/config.php';$central=new Database($centralConfig);
if(BranchRuntimeBarrier::durableMarker($central))throw new RuntimeException('Central credential authorization falsely activated local runtime barrier.');
try{
    $central->tx(requireId($reg['org']),function()use($central,$reg,$f){
        audit($central,'DOMAIN_ACTION',requireId($reg['org']),requireId($reg['branch']),'fixture:malformed',['login_enabled'=>true],[
            'entity_id'=>requireId($f['staff']),'result_code'=>'BRANCH_LOCAL_CREDENTIAL_AUTHORIZED_V1','dedupe_key'=>random_bytes(32)]);
        if(!BranchRuntimeBarrier::durableMarker($central))throw new RuntimeException('Malformed central lookalike bypassed barrier.');
        throw new Fault(409,'Synthetic malformed marker rollback.');
    });
}catch(Fault $e){if($e->getMessage()!=='Synthetic malformed marker rollback.')throw $e;}
if(BranchRuntimeBarrier::durableMarker($central))throw new RuntimeException('Barrier fixture rollback failed.');
echo "PASS local staging and malformed markers remain barriers; exact central authorization does not block standalone session.\n";

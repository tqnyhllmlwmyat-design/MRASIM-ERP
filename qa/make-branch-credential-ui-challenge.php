<?php
declare(strict_types=1);
require_once __DIR__.'/../src/sync/BranchLocalCredential.php';
$f=unpackJson(file_get_contents(getenv('QA_SEED_FIXTURE')));$r=unpackJson(file_get_contents(getenv('QA_SEED_RESULT')));
$reg=$f['registration'];$nodeKey=base64_decode($f['recipient_secret'],true);$root=base64_decode($r['root_public_key'],true);
$port=getenv('QA_SEED_TARGET_PORT');if(!ctype_digit($port))throw new RuntimeException('No target port.');
$db=new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('MRASIM_DB_PASSWORD'),'secret'=>getenv('QA_LOCAL_APP_KEY')]);$db->install();
$wire=file_get_contents(getenv('QA_SEED_OUTPUT'));
BranchFreshSeed::import($db,$wire,$r['sha256'],$reg['org'],$reg['branch'],$reg['node'],$nodeKey,$root);
$grant=$db->one('SELECT id,role_id FROM role_grants WHERE user_id=? AND unit_id=?',[bytes(requireId($f['staff'])),bytes(requireId($reg['branch']))]);
if(!$grant)throw new RuntimeException('Fixture grant not imported.');
$helper=new BranchLocalCredential($db,$reg['org'],$reg['branch'],$reg['node'],$r['sha256'],$root,sodium_crypto_sign_publickey_from_secretkey($nodeKey));
$body=$helper->prepare($f['staff'],[hex($grant['role_id'])],[hex($grant['id'])],'local-staff-ui');
$raw=packJson($body);$challenge=packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$nodeKey))]);
sodium_memzero($nodeKey);umask(0077);
file_put_contents(getenv('QA_CREDENTIAL_CHALLENGE'),$challenge);
file_put_contents(getenv('QA_CREDENTIAL_EXPECTED'),packJson(['body'=>$body,'sha256'=>hash('sha256',$challenge)]));
echo "PASS actual fresh branch imported and staged node signed its local challenge\n";

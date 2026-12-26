<?php
declare(strict_types=1);
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/../src/sync/BranchLocalRuntimeActivation.php';
$f=unpackJson(file_get_contents(getenv('QA_LEASE_FIXTURE')));$r=unpackJson(file_get_contents(getenv('QA_LEASE_RESULT')));$wire=file_get_contents(getenv('QA_LEASE_OUTPUT'));$frame=unpackJson($wire);$body=base64_decode($frame['body']);$v=unpackJson($body);
if(!sodium_crypto_sign_verify_detached(base64_decode($frame['sig']),$body,base64_decode($f['root_public_key']))||hash('sha256',$wire)!==$r['sha256']||$v['receipt_sha256']!==$f['receipt_sha256']||$v['partition']!==$f['branch']||$v['node']!==$f['node']||$v['expires_at']!==$r['expires_at'])throw new RuntimeException('Downloaded lease verification failed.');
$c=require __DIR__.'/../src/app/config.php';$db=new Database($c);
if(BranchRuntimeBootstrap::open($db)?->mode()!=='CENTRAL_FENCED')throw new RuntimeException('Center fence no longer verified.');
$c['db_dsn']='mysql:host=127.0.0.1;port='.getenv('QA_LEASE_LOCAL_PORT').';dbname=transport;charset=utf8mb4';$c['storage']=getenv('QA_LEASE_LOCAL_STORAGE');$c['secret']=getenv('QA_LEASE_LOCAL_KEY');$local=new Database($c);
if($local->get('users',hex2bin($f['staff']))['state']==='ACTIVE'||$local->get('org_units',hex2bin($f['branch']))['state']!=='RESTRICTED'||$local->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_ACTIVATION_V1' LIMIT 1"))throw new RuntimeException('Local runtime unexpectedly activated.');
echo "PASS exact root-signed downloaded lease independently validated; local branch remains restricted and no remote runtime activation\n";

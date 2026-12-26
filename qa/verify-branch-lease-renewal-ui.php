<?php
declare(strict_types=1);
require_once __DIR__.'/../src/sync/BranchOfflineLeaseIssuer.php';
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/../src/sync/BranchLocalRuntimeActivation.php';
$f=unpackJson(file_get_contents(getenv('QA_LEASE_FIXTURE')));$r=unpackJson(file_get_contents(getenv('QA_LEASE_RESULT')));
$wire=file_get_contents(getenv('QA_LEASE_OUTPUT'));$oldWire=file_get_contents(getenv('QA_LEASE_PREVIOUS'));$frame=unpackJson($wire);$body=base64_decode($frame['body']);$v=unpackJson($body);$root=base64_decode($f['root_public_key']);
if(!sodium_crypto_sign_verify_detached(base64_decode($frame['sig']),$body,$root)||hash('sha256',$wire)!==$r['sha256']||$v['purpose']!=='MRASIM_BRANCH_OFFLINE_LEASE_RENEWAL'||$v['receipt_sha256']!==$f['receipt_sha256']||$v['partition']!==$f['branch']||$v['node']!==$f['node']||$v['sequence']!==2||$v['previous_lease_sha256']!==hash('sha256',$oldWire)||$v['expires_at']!==$r['expires_at'])throw new RuntimeException('Downloaded lease successor verification failed.');
$c=require __DIR__.'/../src/app/config.php';$db=new Database($c);
if(BranchRuntimeBootstrap::open($db)?->mode()!=='CENTRAL_FENCED')throw new RuntimeException('Center fence no longer verified.');
$chain=BranchOfflineLeaseIssuer::verifiedLeaseChain($db,$f['org'],$f['branch'],$f['node'],$root);
if(count($chain)!==2||$chain[1]['marker']['lease_sha256']!==$r['sha256'])throw new RuntimeException('Renewal replay changed durable sequence.');
$c['db_dsn']='mysql:host=127.0.0.1;port='.getenv('QA_LEASE_LOCAL_PORT').';dbname=transport;charset=utf8mb4';$c['storage']=getenv('QA_LEASE_LOCAL_STORAGE');$c['secret']=getenv('QA_LEASE_LOCAL_KEY');$local=new Database($c);
if($local->get('users',hex2bin($f['staff']))['state']==='ACTIVE'||$local->get('org_units',hex2bin($f['branch']))['state']!=='RESTRICTED'||$local->one("SELECT id FROM audit_events WHERE result_code='BRANCH_LOCAL_RUNTIME_ACTIVE_V1' LIMIT 1"))throw new RuntimeException('Local runtime unexpectedly activated.');
echo "PASS exact root-signed successor and durable two-item chain verified, local branch still restricted\n";

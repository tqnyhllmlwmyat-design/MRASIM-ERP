<?php
declare(strict_types=1);
require_once __DIR__.'/../src/sync/BranchFreshSeed.php';
$c=require __DIR__.'/../src/app/config.php';
$src=new Database($c);
$c['db_dsn']='mysql:host=127.0.0.1;port='.getenv('QA_SEED_TARGET_PORT').';dbname=transport;charset=utf8mb4';$c['secret']=bin2hex(random_bytes(32));$target=new Database($c);$target->install();
$f=unpackJson(file_get_contents(getenv('QA_SEED_FIXTURE')));$r=unpackJson(file_get_contents(getenv('QA_SEED_RESULT')));$n=$f['registration'];
if($src->one('SELECT @@server_uuid AS u')['u']===$target->one('SELECT @@server_uuid AS u')['u'])throw new RuntimeException('Not independent MySQL');
BranchFreshSeed::import($target,file_get_contents(getenv('QA_SEED_OUTPUT')),$r['sha256'],$n['org'],$n['branch'],$n['node'],base64_decode($f['recipient_secret']),base64_decode($r['root_public_key']));
if($target->get('users',hex2bin($f['owner']))!==null||$target->get('users',hex2bin($f['staff']))['state']!=='SUSPENDED'||(int)$target->one('SELECT COUNT(*) AS n FROM auth_records')['n']!==0||$target->get('org_units',hex2bin($f['sibling']))!==null||$target->get('org_units',hex2bin($n['branch']))['state']!=='RESTRICTED')throw new RuntimeException('Seed imported unauthorized material');
echo "PASS downloaded seed verified and imported on independent MySQL; no auth credentials, owner or sibling data, recipient inactive\n";

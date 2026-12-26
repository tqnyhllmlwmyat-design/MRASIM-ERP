<?php
declare(strict_types=1);
// Engineering fixture transport plumbing ONLY, never a hidden business action.
require_once __DIR__.'/fixture_scope.php';
$installed=qaInstalled();$private=qaPrivate();
require_once $installed.'/app/bootstrap.php';
$p=$argv[1]??'';
if(!is_string($p)||qaNorm($p)!==$private.'/intent-manifest.json'||!is_file($p)||is_link($p))throw new RuntimeException('Private exact fixture manifest required.');
$m=unpackJson(file_get_contents($p));$c=$m['branch']??null;
if(!is_array($c)||($c['db_dsn']??'')!=='mysql:host=127.0.0.1;port=44307;dbname=transport;charset=utf8mb4'||!qaUnder((string)($c['storage']??''),$private))throw new RuntimeException('Disposable fixture scope required.');
$db=new Database($c);$rt=BranchRuntimeBootstrap::open($db);
if(!$rt||$rt->mode()!=='BRANCH_ACTIVE')throw new RuntimeException('Synthetic independently verified branch runtime required.');
$_SESSION=[];authClearSession();$r=$rt->sender()->synchronize(16);
echo packJson(['policy_status'=>$r['policy']['status']??null,'intent_status'=>$r['intent']['status']??null,'intent_received'=>$r['intent']['received']??null,'delivered'=>$r['delivered'],'retry'=>$r['retry'],'pending'=>$r['pending']])."\n";

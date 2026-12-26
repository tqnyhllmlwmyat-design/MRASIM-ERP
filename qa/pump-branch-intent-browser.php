<?php
declare(strict_types=1);
// Engineering fixture transport plumbing ONLY. No user-facing acceptance credit.
require_once __DIR__.'/../src/app/bootstrap.php';
$p=$argv[1]??'';
if(!is_string($p)||!str_starts_with($p,sys_get_temp_dir().'/')||!is_file($p)||is_link($p)||(fileperms($p)&0077)!==0)
    throw new RuntimeException('Private fixture manifest required.');
$m=unpackJson(file_get_contents($p));$c=$m['branch']??null;
if(!is_array($c)||!str_contains((string)($c['db_dsn']??''),'mysql:host=127.0.0.1;')||
   !str_starts_with((string)($c['storage']??''),sys_get_temp_dir().'/mrasim-lease-issuer-'))
    throw new RuntimeException('Disposable fixture scope required.');
$db=new Database($c);$rt=BranchRuntimeBootstrap::open($db);
if(!$rt||$rt->mode()!=='BRANCH_ACTIVE')throw new RuntimeException('Synthetic independently verified branch runtime required.');
$_SESSION=[];authClearSession();
$r=$rt->sender()->synchronize(16);
echo packJson(['policy_status'=>$r['policy']['status']??null,'intent_status'=>$r['intent']['status']??null,
 'intent_received'=>$r['intent']['received']??null,'delivered'=>$r['delivered'],'retry'=>$r['retry'],'pending'=>$r['pending']])."\n";

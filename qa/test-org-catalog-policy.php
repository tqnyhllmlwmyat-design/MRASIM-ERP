<?php
declare(strict_types=1);
require __DIR__.'/../src/app/bootstrap.php';
require_once __DIR__.'/../src/app/Booking.php';
require_once __DIR__.'/../src/app/Finance.php';
require_once __DIR__.'/../src/app/Read.php';
$config=require __DIR__.'/../src/app/config.php';$db=new Database($config);
$f=json_decode(file_get_contents(getenv('QA_CATALOG_FIXTURE')),true,512,JSON_THROW_ON_ERROR);
$ctx=new Context($db);$n=0;
function ok(bool $condition,string $label):void{global $n;if(!$condition)throw new RuntimeException($label);echo 'PASS '.(++$n).' '.$label.PHP_EOL;}
function denied(callable $call,string $label,array $statuses=[404,422]):void{try{$call();}catch(Fault $e){ok(in_array($e->status,$statuses,true),$label);return;}throw new RuntimeException('Expected denial: '.$label);}
$p=publicState($ctx);$found=array_column($p['items'],'id');sort($found);$want=$f['all'];sort($want);
ok($found===$want,'only active published same-organization items with active public ancestors');
foreach(array_merge($f['denied'],[$f['foreign']]) as $id)denied(fn()=>bookingItem($ctx,$id,'bookings'),'hidden/unpublished/inactive/foreign direct availability target denied');
$a=$ctx->unit(requireId($f['a']));$b=$ctx->unit(requireId($f['b']));$ids=$f['ids'];
ok(bookingSelections($ctx,$a,['package_id'=>$ids['aoffer']],[],false)['selected_package']['id']===$ids['aoffer'],'valid offer accepted in its branch');
ok(bookingSelections($ctx,$a,['package_id'=>$ids['apackage']],[],false)['selected_package']['id']===$ids['apackage'],'valid package accepted');
denied(fn()=>bookingSelections($ctx,$b,['package_id'=>$ids['aoffer']],[],false),'cross-branch offer rejected');
denied(fn()=>bookingSelections($ctx,$a,['package_id'=>$ids['aservice']],[],false),'service cannot masquerade as package');
denied(fn()=>bookingSelections($ctx,$a,['extras'=>[['id'=>$ids['aoffer'],'quantity'=>1]]],[],false),'offer cannot masquerade as extra');
ok(bookingSelections($ctx,$a,['extras'=>[['id'=>$ids['alegacy'],'quantity'=>1]]],[],false)['selected_extras'][0]['id']===$ids['alegacy'],'legacy blank offering remains usable as service');
ok(bookingSelections($ctx,$a,['package_id'=>$ids['alegacy']],['selected_package'=>['id'=>$ids['alegacy']]],false)['selected_package']['id']===$ids['alegacy'],'exact legacy package on existing booking preserved');
denied(fn()=>bookingSelections($ctx,$a,['package_id'=>$ids['alegacy']],[],false),'legacy blank offering cannot create new package');
// Separate real command transaction checks; no business write is substituted for visible UI.
$_SESSION=[];$auth=new Context($db);
authLogin($auth,['email'=>'customer@catalog.invalid','password'=>'CatalogQaCustomer-2026!']);
$customerSession=$_SESSION;$customer=new Context($db);$_SERVER['HTTP_X_CSRF_TOKEN']=$_SESSION['csrf'];
$counts=fn()=>[(int)$db->one('SELECT COUNT(*) AS n FROM bookings')['n'],(int)$db->one('SELECT COUNT(*) AS n FROM calendar_blocks')['n']];
$before=$counts();$date=gmdate('Y-m-d',time()+3*86400);
$payload=['resource_id'=>$ids['bhall1'],'package_id'=>$ids['aoffer'],'start'=>$date.'T17:00','end'=>$date.'T22:00','draft'=>true,'source_channel'=>'WEB'];
denied(fn()=>runAction($customer,['action'=>'booking.create','requestId'=>bin2hex(random_bytes(16)),'data'=>$payload]),'actual command cross-branch booking rejected');
$payload['resource_id']=$ids['ahall1'];$payload['package_id']=$ids['aservice'];
denied(fn()=>runAction($customer,['action'=>'booking.create','requestId'=>bin2hex(random_bytes(16)),'data'=>$payload]),'actual command service-as-package rejected');
$payload['package_id']='';$payload['resource_id']=$f['foreign'];
denied(fn()=>runAction($customer,['action'=>'booking.create','requestId'=>bin2hex(random_bytes(16)),'data'=>$payload]),'actual command foreign organization booking rejected');
ok($counts()===$before,'negative commands create no booking or calendar block');
$_SESSION=[];authLogin(new Context($db),['email'=>'owner@catalog.invalid','password'=>'CatalogQaOwner-2026!']);$ownerSession=$_SESSION;
$_SERVER['HTTP_X_CSRF_TOKEN']=$_SESSION['csrf'];runAction(new Context($db),['action'=>'org.update','requestId'=>bin2hex(random_bytes(16)),'data'=>['customers'=>false]]);
$_SESSION=[];ok(publicState(new Context($db))['org']===null,'customer portal disabled removes entire public catalog');
$_SESSION=$ownerSession;$_SERVER['HTTP_X_CSRF_TOKEN']=$_SESSION['csrf'];runAction(new Context($db),['action'=>'org.update','requestId'=>bin2hex(random_bytes(16)),'data'=>['customers'=>true]]);
$_SESSION=[];ok(count(publicState(new Context($db))['items'])===count($f['all']),'customer portal reenable restores actual publication scope');
echo "Verified $n catalog policy assertions\n";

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
echo "Verified $n catalog policy assertions\n";

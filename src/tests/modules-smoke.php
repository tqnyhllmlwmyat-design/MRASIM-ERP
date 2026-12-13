<?php
declare(strict_types=1);
require __DIR__.'/../app/bootstrap.php';
require_once __DIR__.'/../app/Operations.php';
$n=0;
function check(bool $ok,string $name):void {global $n;if(!$ok)throw new RuntimeException($name);echo 'PASS '.(++$n).' '.$name.PHP_EOL;}
foreach([false,true] as $c) foreach([false,true] as $s){
 $flags=['customers'=>$c,'suppliers'=>$s];
 check(moduleFlags(['booking_policy'=>json_encode(['modules'=>$flags])])===$flags,'stored module flags '.(int)$c.(int)$s);
 check(moduleAudienceAllowed($flags,true,false,false),'staff always allowed '.(int)$c.(int)$s);
 check(moduleAudienceAllowed($flags,false,false,false)===$c,'customer access '.(int)$c.(int)$s);
 check(moduleAudienceAllowed($flags,false,true,true)===$s,'supplier access '.(int)$c.(int)$s);
}
check(moduleFlags(['public_listing'=>1])===['customers'=>true,'suppliers'=>true],'legacy published organization preserves modules');
check(moduleFlags(['public_listing'=>0])===['customers'=>false,'suppliers'=>true],'legacy private organization preserves suppliers');
check(moduleChoices(['customers'=>true],['customers'=>false,'suppliers'=>false])===['customers'=>true,'suppliers'=>false],'independent settings update');
try {moduleBool('false');throw new RuntimeException('accepted non-boolean');}catch(Fault $e){check($e->status===422,'strict boolean input');}
$lines=workRequirementLines(['selected_package'=>['name'=>'Package A'],'selected_extras'=>[['name'=>'Flowers','quantity'=>3]],'requirements'=>"Sound\nClean up"]);
check(count($lines)===5,'hall, package, extra and two custom tasks');
check($lines[2]['quantity']===3,'service quantity retained');
check(count(array_filter($lines,fn($x)=>$x['line_kind']==='TASK'&&$x['is_required']&&!isset($x['unit_cost'],$x['supplier_id'])))===5,'required internal tasks without supplier or cost');
$lines=workRequirementLines(['requirements'=>'Clean'],[['line_kind'=>'SERVICE','description_snapshot'=>'Approved service','quantity'=>'2.000','unit_code'=>'ITEM','id'=>str_repeat('a',16)],['line_kind'=>'DISCOUNT']]);
check(count($lines)===3&&$lines[1]['description']==='Approved service','approved service lines instead of raw selection; discount excluded');
check($lines[1]['source_document_line_id']===str_repeat('61',16),'document traceability retained');
check(count(workRequirementLines([]))===1,'basic hall task even without extras');
try{workRequirementLines(['requirements'=>implode("\n",array_fill(0,120,'Task'))]);throw new RuntimeException('accepted too many tasks');}catch(Fault $e){check($e->status===422,'task limit enforced');}

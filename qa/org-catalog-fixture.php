<?php
declare(strict_types=1);
require __DIR__.'/../src/app/bootstrap.php';
require __DIR__.'/../src/app/Seed.php';
$config=require __DIR__.'/../src/app/config.php';
$db=new Database($config);$db->install();
$org=requireId(initializeMrasim($db,['email'=>'owner@catalog.invalid','name'=>'Catalog Owner','password'=>'CatalogQaOwner-2026!'],'مؤسسة الكتالوج التجريبية',false,['branch'=>'فرع الكتالوج ألف','modules'=>['customers'=>true,'suppliers'=>true]])['id']);
$a=$db->one("SELECT * FROM org_units WHERE org_id=? AND unit_kind='BRANCH'",[bytes($org)]);
$out=$db->tx($org,function()use($db,$org,$a){
 $actor='setup:catalog-qa';
 $branch=function(string $code,string $name,string $state='ACTIVE',int $public=1,?string $parent=null)use($db,$org,$actor){return $db->insert('org_units',['org_id'=>$org,'parent_id'=>$parent??$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$name,'state'=>$state,'public_listing'=>$public],$actor);};
 $b=$branch('CAT-B','فرع الكتالوج باء');$hidden=$branch('CAT-H','فرع الكتالوج مخفي','ACTIVE',0);$inactive=$branch('CAT-I','فرع الكتالوج معطل','RESTRICTED',1);
 $nested=$branch('CAT-N','فرع الكتالوج ابن المخفي','ACTIVE',1,$hidden['id']);
 $make=function(array $unit,string $code,string $name,string $kind='HALL',string $offering='',int $public=1,?string $published=null,string $state='ACTIVE')use($db,$org,$actor){
  return $db->insert('catalog_items',['org_id'=>$org,'unit_id'=>$unit['id'],'item_code'=>$code,'name'=>$name,'item_kind'=>$kind,'state'=>$state,'is_public'=>$public,'published_at'=>$published,'capacity'=>$kind==='HALL'?150:null,'description'=>'وصف فريد '.$name,'currency_code'=>'USD','base_price'=>'100.00','price_unit'=>$kind==='HALL'?'FIXED':'ITEM','price_rules'=>['version'=>1,'offering'=>$offering]],$actor);
 };
 $all=[];$ids=[];
 foreach(['a'=>$a,'b'=>$b] as $key=>$unit){
  for($i=1;$i<=4;$i++){$r=$make($unit,'H'.$i,'قاعة الكتالوج '.$i,'HALL','',1,utc());$all[]=hex($r['id']);$ids[$key.'hall'.$i]=hex($r['id']);}
  foreach(['offer'=>'OFFER','package'=>'PACKAGE','service'=>'EXTRA','legacy'=>''] as $kind=>$value){$r=$make($unit,strtoupper($kind),['offer'=>'عرض الكتالوج','package'=>'باقة الكتالوج','service'=>'خدمة الكتالوج','legacy'=>'خدمة قديمة'][$kind].($key==='a'?' ألف':' باء'),'SERVICE',$value,1,utc());$all[]=hex($r['id']);$ids[$key.$kind]=hex($r['id']);}
 }
 $denied=[];foreach([['hidden',$hidden,1,utc(),'ACTIVE'],['inactive',$inactive,1,utc(),'ACTIVE'],['nested',$nested,1,utc(),'ACTIVE'],['unpublished',$a,1,null,'ACTIVE'],['private',$a,0,utc(),'ACTIVE'],['inactiveitem',$a,1,utc(),'INACTIVE']] as [$label,$unit,$pub,$date,$state]){$r=$make($unit,'DEN-'.strtoupper($label),'عنصر غير منشور '.$label,'HALL','',$pub,$date,$state);$denied[]=hex($r['id']);}
 $bad=[];foreach([['offer','OFFER','ACTIVE',1,null],['package','PACKAGE','INACTIVE',1,utc()],['service','EXTRA','ACTIVE',0,utc()]] as [$label,$offering,$state,$pub,$date]){$r=$make($a,'DENIED-'.strtoupper($label),'عرض أو خدمة غير متاحة '.$label,'SERVICE',$offering,$pub,$date,$state);$bad[$label]=hex($r['id']);$denied[]=hex($r['id']);}
 $unsupported=[];foreach([['bad-amenity',$b,'AMENITY','OFFER'],['unknown-service',$a,'SERVICE','LEGACY_UNKNOWN']] as [$label,$unit,$kind,$offering]){$r=$make($unit,'LEGACY-'.strtoupper($label),'عنصر تصنيف قديم '.$label,$kind,$offering,1,utc());$unsupported[$label]=hex($r['id']);$all[]=hex($r['id']);}
 $user=mrasimSeedUser($db,'customer@catalog.invalid','Catalog Customer','CatalogQaCustomer-2026!',true,$actor);
 return ['org'=>hex($org),'a'=>hex($a['id']),'b'=>hex($b['id']),'all'=>$all,'denied'=>$denied,'badSelections'=>$bad,'unsupported'=>$unsupported,'ids'=>$ids];
});
// Second archived organization is an engineering-only isolation fixture: installation remains single active tenant.
$otherConfig=$config;$otherConfig['public_slug']='foreign-catalog-qa';$otherDb=new Database($otherConfig);
$foreign=requireId(initializeMrasim($otherDb,['email'=>'foreign@catalog.invalid','name'=>'Foreign Owner','password'=>'CatalogQaForeign-2026!'],'Foreign QA',false,['branch'=>'Foreign Branch','modules'=>['customers'=>true,'suppliers'=>true]])['id']);
$out['foreign']=$otherDb->tx($foreign,function()use($otherDb,$foreign){
 $unit=$otherDb->one("SELECT * FROM org_units WHERE org_id=? AND unit_kind='BRANCH'",[bytes($foreign)]);
 $item=$otherDb->insert('catalog_items',['org_id'=>$foreign,'unit_id'=>$unit['id'],'item_code'=>'FOREIGN','name'=>'قاعة المؤسسة الأخرى','item_kind'=>'HALL','state'=>'ACTIVE','is_public'=>1,'published_at'=>utc(),'capacity'=>100,'price_unit'=>'FIXED'], 'setup:catalog-qa');
 $root=$otherDb->get('org_units',$foreign);$otherDb->update('org_units',$root,['state'=>'ARCHIVED'],'setup:catalog-qa');return hex($item['id']);
});
echo json_encode($out,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE).PHP_EOL;

<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(2);
require_once __DIR__.'/../app/Core.php';
try {
    $c=require __DIR__.'/../app/config.php';
    $db=new Database($c);
    $org=requireId($argv[1]??'');
    $targets=[];
    foreach($db->all("SELECT id,unit_kind,display_name FROM org_units WHERE org_id=? AND state='ACTIVE' ORDER BY display_name",[$org]) as $row) {
        $targets[]=['id'=>hex($row['id']),'kind'=>$row['unit_kind'],'name'=>$row['display_name']];
    }
    foreach($db->all("SELECT id,name,unit_id FROM catalog_items WHERE org_id=? AND item_kind='HALL' AND state='ACTIVE' ORDER BY name",[$org]) as $row) {
        $targets[]=['id'=>hex($row['id']),'kind'=>'HALL','name'=>$row['name'],'unitId'=>hex($row['unit_id'])];
    }
    echo json_encode($targets,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
} catch(Throwable $e) {fwrite(STDERR,"Cannot read active Android export targets: ".$e->getMessage());exit(1);}

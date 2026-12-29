<?php
declare(strict_types=1);
require __DIR__.'/../../../src/app/bootstrap.php';
require_once __DIR__.'/../../../src/app/Seed.php';
$config=require __DIR__.'/../../../src/app/config.php';
$db=new Database($config);
$org=$db->one("SELECT * FROM org_units WHERE unit_kind='ORG'");
$branch=$db->one("SELECT * FROM org_units WHERE unit_kind='BRANCH'");
$db->tx($org['id'],function () use($db,$org,$branch) {
    $actor='qa:extended';
    $pw=authNewPassword(getenv('QA_OWNER_PASSWORD'));
    $supplier=$db->insert('suppliers',['org_id'=>$org['id'],'managing_unit_id'=>$branch['id'],'supplier_code'=>'QASUP48','supplier_name'=>'QA Supplier 48','service_tags'=>['FOOD'],'state'=>'ACTIVE'],$actor);
    foreach([
       ['qaemployee','STAFF',['catalog','bookings'],null],
       ['qasupplier','SUPPLIER',['portal'],$supplier['id']],
       ['qaverifier','STAFF',['approve','finance','pay'],null],
    ] as [$name,$audience,$permissions,$supplierId]) {
       $user=mrasimSeedUser($db,authNormalizedEmail($name),$name,$pw,true,$actor);
       $role=mrasimSeedRole($db,$org['id'],strtoupper($name),$name,$audience,$permissions,$actor);
       mrasimSeedGrant($db,$org['id'],$branch['id'],$user['id'],$role,$actor,$supplierId);
    }
});
echo "PASS isolated role fixtures created\n";

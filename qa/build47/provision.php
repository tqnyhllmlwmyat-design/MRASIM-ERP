<?php
declare(strict_types=1);
require __DIR__.'/../../src/app/bootstrap.php';
require __DIR__.'/../../src/app/Seed.php';
$config=require __DIR__.'/../../src/app/config.php';
if (!is_dir($config['storage'])) mkdir($config['storage'],0700,true);
if ($config['secret']==='') {
    $config['secret']=bin2hex(random_bytes(32));
    file_put_contents($config['storage'].'/app.key',$config['secret'],LOCK_EX);
}
$db=new Database($config);
$db->install();
// The dedicated live-branch intent store is MySQL-only; preserve that boundary.
if ($db->mysql) BranchIntentSchema::ensure($db);
initializeMrasim($db,['email'=>authNormalizedEmail('qaowner'),'name'=>'QA Owner','password'=>authNewPassword(getenv('QA_OWNER_PASSWORD'))],'Build 47 QA',false,['branch'=>'Branch A','branch_code'=>'MAIN','modules'=>['customers'=>true,'suppliers'=>true]]);
// Independent test identities, never installed outside this QA provisioner.
if(getenv('QA_VIEWPORT_GROUP')==='finance'){
    $org=$db->one("SELECT * FROM org_units WHERE unit_kind='ORG'");
    $branch=$db->one("SELECT * FROM org_units WHERE unit_kind='BRANCH'");
    $db->tx($org['id'],function()use($db,$org,$branch){
        foreach(['qareviewer'=>['approve','finance','pay'],'qaexecutor'=>['pay','finance']] as $name=>$permissions){
            $u=mrasimSeedUser($db,authNormalizedEmail($name),$name,authNewPassword(getenv('QA_OWNER_PASSWORD')),true,'qa:fixture');
            $role=mrasimSeedRole($db,$org['id'],strtoupper($name),$name,'STAFF',$permissions,'qa:fixture');
            mrasimSeedGrant($db,$org['id'],$branch['id'],$u['id'],$role,'qa:fixture');
        }
    });
}
$tables=$db->mysql?$db->all("SELECT TABLE_NAME AS name FROM information_schema.tables WHERE table_schema=DATABASE()"):$db->all("SELECT name FROM sqlite_master WHERE type='table'");
$actual=array_column($tables,'name');
if(count(MRASIM_ENTITIES)!==23||array_diff(array_keys(MRASIM_ENTITIES),$actual))throw new RuntimeException('Missing application tables');
echo "23 business tables provisioned\n";

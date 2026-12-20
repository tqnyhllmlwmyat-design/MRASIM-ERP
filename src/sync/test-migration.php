<?php
declare(strict_types=1);
require_once __DIR__.'/test-ports.php';
require __DIR__.'/../app/InitialMigration.php';
require_once __DIR__.'/../app/Seed.php';
function mcheck(bool $ok,string $name):void{if(!$ok)throw new RuntimeException('FAIL '.$name);echo "PASS $name\n";}
function mdb(int $port):Database{return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=".syncQaPort($port).";dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>str_repeat('a',64)]);}
$a=mdb(33306);$b=mdb(33307);
$org=$a->one("SELECT * FROM org_units WHERE unit_kind='ORG'");
$owner=mrasimSeedUser($a,authNormalizedEmail('migration-qa'),'QA Owner','Synthetic-QA-Password-1986',false,'qa:seed');
$role=mrasimSeedRole($a,$org['id'],'OWNER','Owner','STAFF',['*'],'qa:seed',true);
mrasimSeedGrant($a,$org['id'],$org['id'],$owner['id'],$role,'qa:seed');
// Only synthetic CI data: empty the disposable receiver fixture.
$b->pdo->exec('SET FOREIGN_KEY_CHECKS=0');
foreach(array_keys(MRASIM_ENTITIES) as $t)$b->pdo->exec('DELETE FROM '.$t);
$b->pdo->exec('SET FOREIGN_KEY_CHECKS=1');
$r=InitialMigration::copy($a,$b);
mcheck($r['table_count']===21&&$r['data_verified']&&!$r['activated'],'all 21 tables copied and digests verified without activation');
foreach(array_keys(MRASIM_ENTITIES) as $t)mcheck(InitialMigration::digest($a->pdo,$t)===InitialMigration::digest($b->pdo,$t),"content digest ".$t);
mcheck($b->get('users',$owner['id'])!==null,'account identity preserved');
mcheck($a->one("SELECT secret_digest FROM auth_records WHERE user_id=? AND credential_kind='PASSWORD'",[bytes($owner['id'])])===$b->one("SELECT secret_digest FROM auth_records WHERE user_id=? AND credential_kind='PASSWORD'",[bytes($owner['id'])]),'password digest preserved');
try{InitialMigration::copy($a,$b);throw new LogicException('nonempty destination accepted');}catch(RuntimeException $e){mcheck(str_contains($e->getMessage(),'empty'),'nonempty destination rejected');}
try{InitialMigration::copy($a,$a);throw new LogicException('same database accepted');}catch(RuntimeException $e){mcheck(str_contains($e->getMessage(),'Distinct'),'same database rejected');}
echo packJson($r).PHP_EOL;

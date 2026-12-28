<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/InitialMigration.php';
require_once __DIR__.'/../src/app/CloudSetup.php';
require_once __DIR__.'/../src/sync/BranchIntentSchema.php';
function ck(bool $ok,string $name):void{if(!$ok)throw new RuntimeException('FAIL '.$name);echo "PASS $name\n";}
function deny(callable $f,string $name):void{try{$f();}catch(RuntimeException $e){echo "PASS $name\n";return;}throw new LogicException('Unexpected success: '.$name);}
function configFor(string $port):array{
    if(!ctype_digit($port))throw new RuntimeException('QA port missing');
    $storage=sys_get_temp_dir().'/mrasim-placement-qa-'.bin2hex(random_bytes(8));mkdir($storage,0700);
    return ['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),
        'secret'=>bin2hex(random_bytes(32)),'storage'=>$storage,'demo'=>false,'base_url'=>'https://cloud.example.invalid/mrasim/',
        'public_slug'=>'placement-qa','timezone'=>'UTC','currency'=>'USD','mail_enabled'=>false,'trust_proxy'=>false];
}
function heartbeatFixture(Database $db):void{
    $db->pdo->exec("INSERT INTO mrasim_booking_peer_heartbeat_v1(org_id,unit_id,node_id,scope_sha256,request_sha256,pull_wire,reply_wire,issued_at,seen_at) VALUES(REPEAT('1',32),REPEAT('2',32),REPEAT('3',32),REPEAT('4',64),REPEAT('5',64),'synthetic-pull','synthetic-reply',100,101)");
}
function clearHeartbeatFixture(Database $db):void{$db->pdo->exec('DELETE FROM mrasim_booking_peer_heartbeat_v1');}
$ac=configFor((string)getenv('SYNC_QA_PORT_A'));$bc=configFor((string)getenv('SYNC_QA_PORT_B'));
$a=new Database($ac);$b=new Database($bc);$a->install();$b->install();
ck(InitialMigration::identity($a->pdo)!==InitialMigration::identity($b->pdo),'actual distinct MySQL databases');
$mode=getenv('QA_PLACEMENT_MODE');
if($mode==='migration'){
    initializeMrasim($a,['email'=>authNormalizedEmail('placement-owner'),'name'=>'Placement QA','password'=>'Local-placement-password-2026!'],'Placement QA',false,['branch'=>'A','branch_code'=>'MAIN','mode'=>'local']);
    $legacy=InitialMigration::copy($a,$b);
    ck($legacy['table_count']===23&&$legacy['data_verified']&&!$legacy['activated'],'legacy21 exact business migration remains valid');
    $b->pdo->exec('SET FOREIGN_KEY_CHECKS=0');foreach(array_keys(MRASIM_ENTITIES) as $table)$b->pdo->exec("DELETE FROM $table");$b->pdo->exec('SET FOREIGN_KEY_CHECKS=1');
    BranchIntentSchema::ensure($a);
    ck(BranchIntentSchema::status($a)==='CURRENT'&&BranchIntentSchema::status($b)==='LEGACY','source CURRENT24 empty journal and target LEGACY21');
    $r=InitialMigration::copy($a,$b);
    ck($r['table_count']===23&&$r['data_verified']&&!$r['activated'],'CURRENT24 empty technical source copies only exact business to LEGACY21');
    ck(InitialMigration::verify($a,$b)===$r['tables']&&BranchIntentSchema::status($b)==='LEGACY','mixed schemas verified business digests without target transport DDL');
    BranchIntentSchema::ensure($b);
    ck(InitialMigration::verify($a,$b)===$r['tables'],'both CURRENT24 empty technical stores compare exact business schema');
    $before=InitialMigration::digest($b->pdo,'users');
    heartbeatFixture($a);
    deny(fn()=>InitialMigration::copy($a,$b,$r['tables']),'nonempty source transport refused before standby refresh');
    ck(InitialMigration::digest($b->pdo,'users')===$before,'source refusal preserves target business rows');
    clearHeartbeatFixture($a);heartbeatFixture($b);
    deny(fn()=>InitialMigration::copy($a,$b,$r['tables']),'nonempty standby transport refused before replacement');
    ck((int)$b->one('SELECT COUNT(*) n FROM mrasim_booking_peer_heartbeat_v1')['n']===1&&InitialMigration::digest($b->pdo,'users')===$before,'refused migration preserves recipient journal and business rows');
    clearHeartbeatFixture($b);$b->pdo->exec('CREATE TABLE synthetic_unexpected(id INT PRIMARY KEY) ENGINE=InnoDB');
    deny(fn()=>InitialMigration::verify($a,$b),'unexpected physical table not ignored');
    $b->pdo->exec('DROP TABLE synthetic_unexpected');$b->pdo->exec('DROP TABLE mrasim_booking_intent_receipts_v1');
    deny(fn()=>InitialMigration::verify($a,$b),'partial technical schema denied');
    file_put_contents($ac['storage'].'/branch-runtime.json','synthetic marker');deny(fn()=>InitialMigration::copy($a,$b,$r['tables']),'independent runtime marker blocks standalone placement');
    unlink($ac['storage'].'/branch-runtime.json');
}elseif($mode==='cloud'){
    BranchIntentSchema::ensure($a);
    heartbeatFixture($a);
    deny(fn()=>CloudSetup::arm($ac),'cloud arm refuses nonempty technical journal even with empty business');
    ck(!file_exists($ac['storage'].'/.cloud-bootstrap.json'),'nonempty cloud technical state creates no ticket');
    clearHeartbeatFixture($a);
    $ticket=CloudSetup::arm($ac);
    ck($ticket['schema_tables']===23&&BranchIntentSchema::status($a)==='CURRENT','strict empty CURRENT24 cloud arm reports 23 business tables');
    $payload=['key'=>$ticket['key'],'request_id'=>bin2hex(random_bytes(16)),'endpoint'=>$ac['base_url'],'name'=>'Cloud placement QA','branch'=>'Main','owner'=>'QA Owner','username'=>'cloud-placement-owner','password'=>'Cloud-placement-password-2026!'];
    heartbeatFixture($a);
    deny(fn()=>CloudSetup::create($ac,$payload),'cloud create refuses technical rows added after ticket');
    ck($a->one("SELECT id FROM org_units WHERE unit_kind='ORG'")===null,'technical refusal creates no institution');
    clearHeartbeatFixture($a);
    $r=CloudSetup::create($ac,$payload);
    ck($r['mode']==='CLOUD'&&$r['login_required']&&BranchIntentSchema::status($a)==='CURRENT','CURRENT24 cloud owner and first branch created without clearing journals');
    ck(CloudSetup::create($ac,$payload)===$r,'known empty technical cloud setup retry preserves original owner');
    heartbeatFixture($a);deny(fn()=>CloudSetup::create($ac,$payload),'active technical journal cannot resume standalone cloud bootstrap');
    ck((int)$a->one("SELECT COUNT(*) n FROM org_units WHERE unit_kind='ORG'")['n']===1,'technical refusal preserves existing institution');
    $b->pdo->exec('CREATE TABLE synthetic_unexpected(id INT PRIMARY KEY) ENGINE=InnoDB');
    deny(fn()=>CloudSetup::arm($bc),'cloud setup refuses unknown physical table');
    $b->pdo->exec('DROP TABLE synthetic_unexpected');
    $legacy=CloudSetup::arm($bc);ck($legacy['schema_tables']===23&&BranchIntentSchema::status($b)==='LEGACY','legacy21 cloud bootstrap remains valid');
}else throw new RuntimeException('QA mode required');
echo "PLACEMENT TECHNICAL SCHEMA CONTRACT PASSED\n";

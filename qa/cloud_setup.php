<?php
declare(strict_types=1);
require __DIR__.'/../src/app/CloudSetup.php';
function ck(bool $v,string $s):void{if(!$v)throw new RuntimeException('FAIL '.$s);echo "PASS $s\n";}
function denied(callable $f,int $code,string $s):void{try{$f();throw new LogicException('Unexpected success');}catch(Fault $e){ck($e->status===$code,$s);}}
$c=require __DIR__.'/../src/app/config.php';
$ticket=CloudSetup::arm($c);
ck($ticket['schema_tables']===21,'cloud operator prepares exactly 21 tables');
$c=require __DIR__.'/../src/app/config.php';
$payload=['key'=>$ticket['key'],'request_id'=>bin2hex(random_bytes(16)),'endpoint'=>'https://cloud.example.invalid/mrasim/','name'=>'Cloud QA','branch'=>'Branch 1','owner'=>'QA Owner','username'=>'qaowner','password'=>'Synthetic-cloud-2026!'];
$bad=$payload;$bad['key']=str_repeat('0',64);
denied(fn()=>CloudSetup::create($c,$bad),403,'wrong cloud setup key rejected');
$bad=$payload;$bad['endpoint']='https://wrong.invalid/';
denied(fn()=>CloudSetup::create($c,$bad),422,'unapproved cloud endpoint rejected');
$r=CloudSetup::create($c,$payload);
ck($r['mode']==='CLOUD'&&$r['login_required']&&$r['scope']==='CONNECTED_WORKSTATION','cloud owner and first branch seeded');
$db=new Database($c);$org=migrationRoot($db);$plan=migrationPlan($db,$org['id']);
ck($plan['active_mode']==='CLOUD'&&$plan['status']==='ACTIVE','cloud mode recorded in existing audit table');
ck(CloudSetup::create($c,$payload)===$r,'retry after lost response preserves original institution');
$bad=$payload;$bad['request_id']=bin2hex(random_bytes(16));
denied(fn()=>CloudSetup::create($c,$bad),409,'second device cannot reuse cloud setup key');
$bad=$payload;$bad['password']='Synthetic-wrong-2026!';
denied(fn()=>CloudSetup::create($c,$bad),409,'wrong owner password cannot resume');
ck((int)$db->pdo->query("SELECT COUNT(*) FROM org_units WHERE unit_kind='ORG'")->fetchColumn()===1,'exactly one institution remains');
ck((int)$db->pdo->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'")->fetchColumn()===21,'no extra schema tables');
try{CloudSetup::arm($c);throw new LogicException('Rearmed nonempty database');}catch(RuntimeException $e){ck(str_contains($e->getMessage(),'empty database'),'existing institution cannot be rearmed');}

<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchAuthorityManifest.php';
require_once __DIR__.'/BranchOwnership.php';
if(!is_file(__DIR__.'/BranchWriteFence.php'))throw new RuntimeException('RED: branch mutation fence not implemented');
require_once __DIR__.'/BranchWriteFence.php';
function ok(callable $f,string $name):void{$f();echo "PASS $name\n";}
function deny(callable $f,string $name):void{try{$f();}catch(Fault $e){if($e->status!==403 && $e->status!==409)throw $e;echo "PASS $name\n";return;}throw new RuntimeException("Expected fail: $name");}
$org=hex2bin(str_repeat('1',32));$a=hex2bin(str_repeat('2',32));$b=hex2bin(str_repeat('3',32));
$central=str_repeat('4',32);$na=str_repeat('5',32);$nb=str_repeat('6',32);$unknown=str_repeat('7',32);
$secret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$pk=sodium_crypto_sign_publickey_from_secretkey($secret);
$body=packJson(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$central,'branches'=>[['branch'=>hex($a),'node'=>$na,'epoch'=>3],['branch'=>hex($b),'node'=>$nb,'epoch'=>5]]]);
$wire=packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$secret))]);
$m=BranchAuthorityManifest::verify($wire,$pk,hex($org));
$rows=[$org=>['id'=>$org,'org_id'=>$org,'state'=>'ACTIVE','unit_kind'=>'ORG'],$a=>['id'=>$a,'org_id'=>$org,'state'=>'ACTIVE','unit_kind'=>'BRANCH'],$b=>['id'=>$b,'org_id'=>$org,'state'=>'ACTIVE','unit_kind'=>'BRANCH']];
$o=new BranchOwnership($org,fn($table,$id)=>$table==='org_units'?($rows[$id]??null):null);
$f=new BranchWriteFence($m,$o,$org,$na,3,1);
$c=new BranchWriteFence($m,$o,$org,$central,1,1);
$rowA=['org_id'=>$org,'unit_id'=>$a];$rowB=['org_id'=>$org,'unit_id'=>$b];
ok(fn()=>$f->assertInsert('bookings',$rowA),'branch A can create own booking');
deny(fn()=>$f->assertInsert('bookings',$rowB),'branch A cannot create branch B booking');
deny(fn()=>$f->assertUpdate('bookings',$rowA,$rowB),'branch A cannot transfer ownership');
deny(fn()=>$f->assertDelete('bookings',$rowB),'branch A cannot remove branch B record');
deny(fn()=>$f->assertInsert('roles',['org_id'=>$org]),'branch cannot mint role');
deny(fn()=>$c->assertInsert('bookings',$rowA),'central cannot write independent branch despite global authority');
ok(fn()=>$c->assertInsert('roles',['org_id'=>$org]),'central can manage global role');
ok(fn()=>$f->assertInsert('auth_records',['credential_kind'=>'SESSION']),'existing local session service remains local');
deny(fn()=>$f->assertInsert('auth_records',['credential_kind'=>'PASSWORD']),'branch cannot change central password credential');
deny(fn()=>new BranchWriteFence($m,$o,$org,$na,2,1),'stale local authority epoch rejected');
deny(fn()=>new BranchWriteFence($m,$o,$org,$na,3,2),'persisted authority revision mismatch rejected');
deny(fn()=>new BranchWriteFence($m,$o,$org,$unknown,1,1),'unregistered node cannot activate fence');
echo "Branch fence contract passed (not an active topology).\n";

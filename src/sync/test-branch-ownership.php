<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
$file=__DIR__.'/BranchOwnership.php';
if(!is_file($file))throw new RuntimeException('RED: branch ownership resolver not implemented');
require_once $file;
function assertPartition(string $actual,string $expected,string $label):void{
    if($actual!==$expected)throw new RuntimeException($label);
    echo "PASS $label\n";
}
function denied(callable $fn,string $label):void{
    try{$fn();}catch(InvalidArgumentException $e){echo "PASS $label\n";return;}
    throw new RuntimeException("Expected fail-closed: $label");
}
$org=hex2bin(str_repeat('1',32));$a=hex2bin(str_repeat('2',32));$b=hex2bin(str_repeat('3',32));$foreign=hex2bin(str_repeat('4',32));
$doc=hex2bin(str_repeat('5',32));$work=hex2bin(str_repeat('6',32));$op=hex2bin(str_repeat('7',32));$accA=hex2bin(str_repeat('8',32));$accB=hex2bin(str_repeat('9',32));$booking=hex2bin(str_repeat('a',32));$resource=hex2bin(str_repeat('b',32));
$rows=[
 'org_units'=>[$org=>['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','state'=>'ACTIVE'],$a=>['id'=>$a,'org_id'=>$org,'unit_kind'=>'BRANCH','state'=>'ACTIVE'],$b=>['id'=>$b,'org_id'=>$org,'unit_kind'=>'BRANCH','state'=>'ACTIVE'],$foreign=>['id'=>$foreign,'org_id'=>$foreign,'unit_kind'=>'ORG','state'=>'ACTIVE']],
 'documents'=>[$doc=>['id'=>$doc,'org_id'=>$org,'unit_id'=>$a]],
 'work_orders'=>[$work=>['id'=>$work,'org_id'=>$org,'unit_id'=>$a]],
 'financial_operations'=>[$op=>['id'=>$op,'org_id'=>$org,'unit_id'=>$a]],
 'financial_accounts'=>[$accA=>['id'=>$accA,'org_id'=>$org,'unit_id'=>$a],$accB=>['id'=>$accB,'org_id'=>$org,'unit_id'=>$b]],
 'bookings'=>[$booking=>['id'=>$booking,'org_id'=>$org,'unit_id'=>$b]],
 'catalog_items'=>[$resource=>['id'=>$resource,'org_id'=>$org,'unit_id'=>$b]],
];
$own=new BranchOwnership($org,fn(string $table,string $id)=>$rows[$table][$id]??null);
assertPartition($own->partition('org_units',['org_id'=>$org,'id'=>$a]),'CENTRAL','hierarchy central-only');
assertPartition($own->partition('role_grants',['org_id'=>$org,'unit_id'=>$a]),'CENTRAL','role grants central-only despite scoped unit');
assertPartition($own->partition('users',['id'=>$a]),'CENTRAL','global user identity central-only');
assertPartition($own->partition('auth_records',['credential_kind'=>'SESSION']),'LOCAL','local session excluded from replication');
assertPartition($own->partition('auth_records',['credential_kind'=>'PASSWORD']),'CENTRAL','password edits not independent branch authority');
assertPartition($own->partition('bookings',['org_id'=>$org,'unit_id'=>$a]),hex($a),'branch booking owner');
assertPartition($own->partition('document_lines',['org_id'=>$org,'document_id'=>$doc]),hex($a),'document line inherits document branch');
assertPartition($own->partition('work_order_lines',['org_id'=>$org,'work_order_id'=>$work]),hex($a),'work line inherits owner');
assertPartition($own->partition('ledger_entries',['org_id'=>$org,'operation_id'=>$op,'account_id'=>$accA]),hex($a),'ledger inherits operation and same branch account');
denied(fn()=>$own->partition('ledger_entries',['org_id'=>$org,'operation_id'=>$op,'account_id'=>$accB]),'cross-branch ledger refused');
denied(fn()=>$own->partition('calendar_blocks',['org_id'=>$org,'unit_id'=>$a,'resource_id'=>$resource]),'cross-branch calendar resource refused');
denied(fn()=>$own->partition('attachments',['org_id'=>$org,'unit_id'=>$a,'target_booking_id'=>$booking]),'cross-branch attachment refused');
denied(fn()=>$own->partition('approvals',['org_id'=>$org,'unit_id'=>$a,'target_booking_id'=>$booking]),'cross-branch approval refused');
denied(fn()=>$own->partition('booking_lines',['org_id'=>$org,'unit_id'=>$a]),'unknown table refused');
denied(fn()=>$own->partition('bookings',['org_id'=>$foreign,'unit_id'=>$a]),'cross-org row refused');
denied(fn()=>$own->partition('bookings',['org_id'=>$org,'unit_id'=>$foreign]),'foreign unit refused');
denied(fn()=>$own->partition('document_lines',['org_id'=>$org,'document_id'=>$foreign]),'missing parent refused');
denied(fn()=>$own->assertSamePartition('bookings',['org_id'=>$org,'unit_id'=>$a],['org_id'=>$org,'unit_id'=>$b]),'branch ownership change refused');
echo "Ownership scope contract passed (no runtime activation).\n";

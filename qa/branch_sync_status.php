<?php
declare(strict_types=1);
require __DIR__.'/../src/app/bootstrap.php';
if(!function_exists('branchSyncStatus'))throw new RuntimeException('RED: branch sync status projection not implemented');
function verdict(bool $ok,string $message):void{if(!$ok)throw new RuntimeException($message);echo "PASS $message\n";}
$db=new Database(['secret'=>bin2hex(random_bytes(32)),'db_dsn'=>'mysql:host=127.0.0.1;port='.getenv('SYNC_QA_PORT').';dbname=transport;charset=utf8mb4','db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);$db->install();
$org=newId();$a=newId();$b=newId();$operator=newId();$node=newId();$nodeB=newId();$peer=newId();$q1=newId();$q2=newId();
$db->tx(null,function()use($db,$org,$a,$b,$operator){
 $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ROOT','display_name'=>'Status QA','public_slug'=>'sync-status-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 foreach([[$a,'A','فرع اختبار أ'],[$b,'B','فرع اختبار ب']] as [$id,$code,$name])$db->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$name,'state'=>'ACTIVE'],'fixture');
 $db->insert('users',['id'=>$operator,'display_name'=>'QA operator','state'=>'ACTIVE'],'fixture');
});
$ctx=new Context($db,'sync-status-qa');
verdict(branchSyncStatus($ctx)===null,'unauthenticated status denied');
$ctx->user=$db->get('users',$operator);
$ctx->grants=[['audience'=>'STAFF','supplier_id'=>null,'unit_id'=>$a,'scope_mode'=>'SELF','permissions'=>['settings'],'role_code'=>'BRANCH','role_label'=>'Branch']];
verdict(branchSyncStatus($ctx)===null,'branch settings cannot read organization status');
$ctx->grants=[['audience'=>'STAFF','supplier_id'=>null,'unit_id'=>$org,'scope_mode'=>'SUBTREE','permissions'=>['bookings'],'role_code'=>'STAFF','role_label'=>'Staff']];
verdict(branchSyncStatus($ctx)===null,'ordinary staff denied');
$ctx->grants[0]['permissions']=['settings'];
$empty=branchSyncStatus($ctx);
verdict($empty['runtime_active']===false&&$empty['manual_sync_allowed']===false&&$empty['nodes']===[],'empty status never implies branch runtime activation');
$actor='sync-outbox:'.hex($node).':'.hex($peer);
$db->tx($org,function()use($db,$org,$a,$b,$node,$nodeB,$peer,$q1,$q2,$actor){
 foreach([[$a,$node],[$b,$nodeB]] as [$unit,$id])audit($db,'MIGRATION_EVENT',$org,$unit,'fixture',['org'=>hex($org),'branch'=>hex($unit),'node'=>hex($id),'public_key'=>'SECRET_KEY_SENTINEL','state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false],['result_code'=>'BRANCH_NODE_STAGED','entity_id'=>$id]);
 $summary=['state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false,'org'=>hex($org),'revision'=>1,'node'=>hex($node),'partition'=>hex($a),'epoch'=>1,'server_uuid'=>'SECRET_DB_UUID','database_name'=>'SECRET_DB_NAME','binding_sha256'=>str_repeat('a',64)];
 audit($db,'MIGRATION_EVENT',$org,$a,'sync-authority-state:v1',['summary'=>$summary,'manifest_wire'=>'SECRET_MANIFEST','binding_wire'=>'SECRET_BINDING'],['result_code'=>'BRANCH_AUTHORITY_STAGED_V1','entity_id'=>$node,'reason_code'=>'0000000001']);
 foreach([[$q1,1],[$q2,2]] as [$id,$seq])audit($db,'MIGRATION_EVENT',$org,$a,$actor,['seq'=>$seq,'batch_id'=>hex($id),'wire_box'=>'SECRET_PACKET','wire_sha256'=>str_repeat('b',64)],['result_code'=>'BRANCH_BATCH_OUT_PENDING_V1','entity_id'=>$id,'reason_code'=>sprintf('0000000001:%010d',$seq)]);
 audit($db,'MIGRATION_EVENT',$org,$a,$actor,['seq'=>1,'wire_sha256'=>str_repeat('b',64),'receipt'=>'SECRET_RECEIPT'],['result_code'=>'BRANCH_BATCH_OUT_DELIVERED_V1','entity_id'=>$q1,'reason_code'=>'0000000001:0000000001']);
 audit($db,'MIGRATION_EVENT',$org,$b,'sync-inbox:'.hex($peer),['seq'=>1,'receipt'=>'SECRET_INBOX_RECEIPT'],['result_code'=>'BRANCH_BATCH_APPLIED_V1','entity_id'=>newId()]);
});
$status=branchSyncStatus($ctx);
verdict(count($status['nodes'])===2&&$status['nodes'][0]['state']==='STAGED','staged node identities projected');
verdict(count($status['authority'])===1&&$status['authority'][0]['revision']===1,'staged authority summary projected');
verdict($status['outbox']['pending']===1&&$status['outbox']['acknowledged']===1,'actual local queue counts match recorded ack');
verdict($status['outbox']['last_receipt_at']!==null&&$status['inbox']['applied']===1,'receipt and applied events read from durable journal');
verdict($status['runtime_active']===false&&$status['manual_sync_allowed']===false&&$status['errors']===null,'staged evidence does not activate runtime or invent error count');
verdict(!str_contains(packJson($status),'SECRET_'),'projection excludes signed wires, key and physical database identifiers');
$ctx->grants[0]['permissions']=['*'];$state=stateFor($ctx);
verdict($state['branch_sync']===$status,'owner state includes safe projection');
verdict(!str_contains(packJson($state['audit']),'SECRET_'),'generic state audit excludes branch transport and authority secrets');
$ctx->grants[0]['permissions']=['bookings'];$denied=stateFor($ctx);
verdict($denied['branch_sync']===null,'unauthorized state has no status projection');
file_put_contents(getenv('STATUS_FIXTURE'),packJson(['empty'=>$empty,'owner'=>$status,'unauthorized'=>$denied['branch_sync']]));

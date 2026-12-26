<?php
declare(strict_types=1);
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
$c=require __DIR__.'/../src/app/config.php';
$db=new Database($c);$root=$db->one("SELECT id FROM org_units WHERE unit_kind='ORG'");
if(!$root)throw new RuntimeException('Native root missing.');
$org=$root['id'];$marker=$db->one("SELECT * FROM audit_events WHERE org_id=? AND created_actor='setup:install' AND event_kind='MIGRATION_EVENT'",[bytes($org)]);
if(!$marker)throw new RuntimeException('Original native marker missing after actual UI fence.');
function verifyCenter(array $c):void{
 $runtime=BranchRuntimeBootstrap::open(new Database($c));
 if(!$runtime||$runtime->mode()!=='CENTRAL_FENCED')throw new RuntimeException('Guarded restart failed.');
}
function requireQuarantine(array $c,string $label):void{
 $blocked=false;
 try{verifyCenter($c);}catch(Throwable $e){$blocked=str_contains($e->getMessage(),'Native initial schema install evidence')||str_contains($e->getMessage(),'Unknown or conflicting prior runtime history')||str_contains($e->getMessage(),'Center fence')||str_contains($e->getMessage(),'تعذر التحقق من مرجعية الخادم المستقل');}
 if(!$blocked)throw new RuntimeException('Guarded center restart did not reject '.$label);
 echo "PASS guarded center restart rejects $label\n";
}
verifyCenter($c);echo "PASS actual native setup center fence survives guarded restart\n";
// Disposable CI store only. Deliberately corrupt and restore with an unbound
// QA database connection; never an application or migration repair operation.
$db->execute('UPDATE audit_events SET event_details=? WHERE id=?',[packJson(['action'=>'schema.install','table_count'=>20]),bytes($marker['id'])]);
try{requireQuarantine($c,'altered native marker');}finally{$db->execute('UPDATE audit_events SET event_details=? WHERE id=?',[$marker['event_details'],bytes($marker['id'])]);}
$x=audit($db,'MIGRATION_EVENT',$org,$org,'setup:install',['action'=>'schema.install','table_count'=>count(MRASIM_ENTITIES)]);
try{requireQuarantine($c,'duplicate native marker');}finally{$db->execute('DELETE FROM audit_events WHERE id=?',[bytes($x['id'])]);}
$x=audit($db,'MIGRATION_EVENT',$org,$org,'fixture:untrusted',['action'=>'schema.install','table_count'=>count(MRASIM_ENTITIES)]);
try{requireQuarantine($c,'unknown migration activity');}finally{$db->execute('DELETE FROM audit_events WHERE id=?',[bytes($x['id'])]);}
verifyCenter($c);echo "PASS exact marker restored; guarded center still active\n";

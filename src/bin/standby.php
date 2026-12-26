<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(2);
require_once __DIR__.'/../app/MigrationControl.php';
$locks=[];
try{
    $op=$argv[1]??'';
    if(!in_array($op,['refresh','cutover'],true)||($op==='refresh'&&$argc!==4)||($op==='cutover'&&($argc!==5||$argv[4]!=='RETIRE_SOURCE')))throw new RuntimeException('Usage: standby.php refresh SOURCE_JSON TARGET_JSON | cutover SOURCE_JSON TARGET_JSON RETIRE_SOURCE');
    $s=migrationConfig($argv[2]);$t=migrationConfig($argv[3]);
    if($s['storage']===$t['storage']||file_exists($s['storage'].'/.migration-quarantine')||!is_file($t['storage'].'/.migration-quarantine'))throw new RuntimeException('Active source and quarantined standby required');
    foreach([$s['storage'],$t['storage']] as $dir){
        $l=fopen($dir.'/.maintenance.lock','c+b');
        if(!$l||!flock($l,LOCK_EX|LOCK_NB)){if(is_resource($l))fclose($l);throw new RuntimeException('Server busy');}
        $locks[]=$l;
    }
    $a=new Database($s);$b=new Database($t);migrationAssertActive($a);migrationAssertActive($b);
    $root=migrationRoot($a);$org=$root['id'];
    $path=$t['storage'].'/.standby-manifest.json';$old=migrationReadManifest($path);
    if(($old['source']??null)!==InitialMigration::identity($a->pdo)||($old['target']??null)!==InitialMigration::identity($b->pdo)||($old['org']??null)!==hex($org))throw new RuntimeException('Standby identity mismatch');
    $plan=migrationPlan($a,$org);
    if($op==='cutover'&&!in_array($plan['requested_mode'],['LOCAL','CLOUD'],true))throw new RuntimeException('A single authority mode must be staged before cutover');
    if($op==='cutover'&&$plan['status']!=='AWAITING_MIGRATION_VERIFICATION')throw new RuntimeException('No pending mode transition');
    if($op==='cutover'&&$plan['active_mode']===$plan['requested_mode'])throw new RuntimeException('Same mode cutover not authorized');
    $files=migrationCheckFiles($a,$s['storage']);
    if(is_link($t['storage'].'/files')||!is_dir($t['storage'].'/files'))throw new RuntimeException('Invalid target files directory');
    migrationEnsureFiles($files,$s['storage'],$t['storage']);
    $r=InitialMigration::copy($a,$b,$old['tables']);
    if(migrationCheckFiles($b,$t['storage'])!==$files)throw new RuntimeException('Standby attachment inventory mismatch');
    $verified=InitialMigration::verify($a,$b);
    $old['tables']=$verified;$old['files']=$files;
    migrationAtomicFile($path,$old);
    if($op==='refresh'){
        echo packJson(['refreshed'=>true,'tables'=>count($verified),'source_remains_authoritative'=>true,'standby_quarantined'=>true]).PHP_EOL;exit(0);
    }
    // Both storage roots remain locked. Once the source is fenced, any error
    // leaves the two servers unavailable rather than allowing two writers.
    $sourceFence=$s['storage'].'/.migration-quarantine';
    $f=fopen($sourceFence,'xb');if(!$f)throw new RuntimeException('Cannot fence source');
    if(!fwrite($f,"Retired source. Do not remove.\n")||!fflush($f)){fclose($f);throw new RuntimeException('Cannot persist source fence');}fclose($f);
    $a->tx($org,function()use($a,$org,$old){
        audit($a,'MIGRATION_EVENT',$org,$org,'server:cutover',['target'=>$old['target']],['result_code'=>'AUTHORITY_RETIRED']);
    });
    $b->tx($org,function()use($b,$org,$plan){
        $active=$plan;$active['active_mode']=$plan['requested_mode'];$active['status']='ACTIVE';$active['revision']++;
        // Sessions and transient tokens must be reissued at the new authority.
        $b->execute("UPDATE auth_records SET state='REVOKED',revoked_at=?,updated_at=?,updated_actor='server:cutover',row_version=row_version+1 WHERE state='ACTIVE' AND credential_kind IN ('SESSION','EMAIL_VERIFY','PHONE_OTP','PASSWORD_RESET','WEBAUTHN_CHALLENGE','OIDC_STATE')",[utc(),utc()]);
        audit($b,'MIGRATION_EVENT',$org,$org,'server:cutover',$active,['result_code'=>'DEPLOYMENT_PLAN','reason_code'=>sprintf('%010d',$active['revision'])]);
    });
    // The database fence remains even if somebody removes the source marker.
    // Decommission a previous hybrid relay before opening the new primary.
    $relay=$t['storage'].'/hybrid-gateway.json';
    if((file_exists($relay)||is_link($relay))&&!unlink($relay))throw new RuntimeException('Cannot remove retired relay configuration');
    if(!unlink($t['storage'].'/.migration-quarantine'))throw new RuntimeException('Could not release verified destination');
    echo packJson(['activated'=>true,'active_mode'=>$plan['requested_mode'],'source_retired'=>true,'reauthentication_required'=>true,'tables'=>count($verified)]).PHP_EOL;
}catch(Throwable $e){if($e->getMessage()===InitialMigration::TECHNICAL_STATE_BLOCKED)fwrite(STDERR,InitialMigration::TECHNICAL_STATE_BLOCKED.PHP_EOL);fwrite(STDERR,'Standby operation failed; preserve state and check the private server logs. Never remove a fence manually.'.PHP_EOL);error_log(get_class($e).': '.$e->getMessage());exit(1);}
finally{foreach(array_reverse($locks) as $l){flock($l,LOCK_UN);fclose($l);}}

<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(2);
require_once __DIR__.'/../app/MigrationControl.php';
require_once __DIR__.'/../app/MobileConnectionProfile.php';
try{
    if($argc!==6)throw new RuntimeException('Usage: publish-connection.php RETIRED_SOURCE_JSON ACTIVE_TARGET_JSON ORIGINAL_CERT ORIGINAL_KEY ACTIVE_ENDPOINT');
    $s=migrationConfig($argv[1]);$t=migrationConfig($argv[2]);
    $a=new Database($s);$b=new Database($t);
    $root=migrationRoot($b);$org=hex($root['id']);
    if(hex(migrationRoot($a)['id'])!==$org||!file_exists($s['storage'].'/.migration-quarantine')||file_exists($t['storage'].'/.migration-quarantine'))throw new RuntimeException('Completed authority cutover required');
    $retired=$a->one("SELECT event_details FROM audit_events WHERE org_id=? AND result_code='AUTHORITY_RETIRED' ORDER BY occurred_at DESC LIMIT 1",[bytes($root['id'])]);
    if(!$retired||unpackJson($retired['event_details'])['target']!==InitialMigration::identity($b->pdo))throw new RuntimeException('Target was not the approved authority');
    migrationAssertActive($b);
    $plan=migrationPlan($b,$root['id']);
    if($plan['status']!=='ACTIVE'||!in_array($plan['active_mode'],['LOCAL','CLOUD'],true))throw new RuntimeException('Active mode not verified');
    $url=MobileConnectionProfile::endpoint($argv[5]);
    if($plan['active_mode']==='CLOUD'&&$url!==$plan['cloud_url'])throw new RuntimeException('Endpoint differs from approved cloud plan');
    $wire=MobileConnectionProfile::sign($org,$plan['revision'],$plan['active_mode'],$url,$argv[3],$argv[4]);
    foreach([$s['storage'],$t['storage']] as $dir){
        $path=$dir.'/mobile-connection.json';
        if(is_file($path)){
            $prior=MobileConnectionProfile::verify(migrationReadManifest($path),openssl_x509_fingerprint(file_get_contents($argv[3]),'sha256',true),$org);
            if($prior['revision']>$plan['revision']||($prior['revision']===$plan['revision']&&$prior['endpoint']!==$url))throw new RuntimeException('Profile rollback or conflicting revision');
        }
        migrationAtomicFile($path,$wire);
    }
    echo packJson(['published'=>true,'revision'=>$plan['revision'],'mode'=>$plan['active_mode']]).PHP_EOL;
}catch(Throwable $e){fwrite(STDERR,'Connection profile publication rejected.'.PHP_EOL);error_log(get_class($e).': '.$e->getMessage());exit(1);}

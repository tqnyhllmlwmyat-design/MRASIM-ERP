<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(2);
require_once __DIR__.'/../app/HybridGateway.php';
$locks=[];
function takeLocks(array $dirs):array{
    $locks=[];
    try{foreach($dirs as $dir){$l=fopen($dir.'/.maintenance.lock','c+b');if(!$l||!flock($l,LOCK_EX|LOCK_NB)){if(is_resource($l))fclose($l);throw new RuntimeException('Server busy');}$locks[]=$l;}return $locks;}
    catch(Throwable $e){releaseLocks($locks);throw $e;}
}
function releaseLocks(array $locks):void{foreach(array_reverse($locks) as $l){flock($l,LOCK_UN);fclose($l);}}
try{
    $op=$argv[1]??'';
    if(($op==='enable'&&$argc!==10)||($op==='disable'&&$argc!==7)||!in_array($op,['enable','disable'],true))throw new RuntimeException('Usage: hybrid.php enable SOURCE_JSON TARGET_JSON ORIGIN_URL ORIGIN_PIN ORIGIN_CA ORIGINAL_CERT ORIGINAL_KEY LOCAL_URL | disable SOURCE_JSON TARGET_JSON ORIGINAL_CERT ORIGINAL_KEY LOCAL_URL');
    $s=migrationConfig($argv[2]);$t=migrationConfig($argv[3]);
    $a=new Database($s);$b=new Database($t);$root=migrationRoot($a);$org=$root['id'];$orgHex=hex($org);
    if($s['storage']===$t['storage']||file_exists($s['storage'].'/.migration-quarantine')||!file_exists($t['storage'].'/.migration-quarantine'))throw new RuntimeException('Active local source and quarantined cloud standby required');
    $locks=takeLocks([$s['storage'],$t['storage']]);
    migrationAssertActive($a);migrationAssertActive($b);
    $manifest=migrationReadManifest($t['storage'].'/.standby-manifest.json');
    if(($manifest['source']??null)!==InitialMigration::identity($a->pdo)||($manifest['target']??null)!==InitialMigration::identity($b->pdo)||($manifest['org']??null)!==$orgHex)throw new RuntimeException('Unverified standby');
    $plan=migrationPlan($a,$org);
    if($op==='enable'){
        if($plan['requested_mode']!=='HYBRID'||!in_array($plan['active_mode'],['LOCAL','HYBRID'],true))throw new RuntimeException('Owner must stage hybrid mode');
        $local=MobileConnectionProfile::endpoint($argv[9]);$cert=$argv[7];$key=$argv[8];
        $existing=HybridGateway::load($s['storage'],'hybrid-origin.json');
        if($existing&&$existing['org']!==$orgHex)throw new RuntimeException('Existing foreign relay identity');
        $token=$existing['token']??bin2hex(random_bytes(32));
        $origin=['org'=>$orgHex,'token'=>$token,'origin'=>MobileConnectionProfile::endpoint($argv[4]),'pin'=>$argv[5]];
        if($argv[6]!=='-'){$ca=realpath($argv[6]);if(!$ca||!is_file($ca))throw new RuntimeException('Invalid CA');$origin['ca_file']=$ca;}
        // The target must have the same trusted CA file available locally.
        migrationAtomicFile($s['storage'].'/hybrid-origin.json',['org'=>$orgHex,'token'=>$token]);
        $expected=$plan['revision'];releaseLocks($locks);$locks=[];
        [$r,$status]=HybridGateway::open($origin,'hybrid-proof.php','GET');
        try{$proof=json_decode(stream_get_contents($r,65536),true,10,JSON_THROW_ON_ERROR);}finally{fclose($r);}
        if($status!==200||($proof['org']??null)!==$orgHex||($proof['revision']??null)!==$expected||($proof['requested_mode']??null)!=='HYBRID')throw new RuntimeException('Origin HTTPS proof rejected');
        $locks=takeLocks([$s['storage'],$t['storage']]);
        $plan=migrationPlan($a,$org);if($plan['revision']!==$expected)throw new RuntimeException('Owner changed plan during verification');
        migrationAssertActive($a);
        $next=$plan;if($next['active_mode']!=='HYBRID'||$next['status']!=='ACTIVE'){$next['revision']++;$next['active_mode']='HYBRID';$next['status']='ACTIVE';}
        $wire=MobileConnectionProfile::sign($orgHex,$next['revision'],'HYBRID',$next['cloud_url'],$cert,$key,$local);
        // Record only public configuration, never the relay token or DB credentials.
        if($next['revision']!==$plan['revision'])$a->tx($org,fn()=>audit($a,'MIGRATION_EVENT',$org,$org,'server:hybrid',$next,['result_code'=>'DEPLOYMENT_PLAN','reason_code'=>sprintf('%010d',$next['revision'])]));
        migrationAtomicFile($t['storage'].'/hybrid-gateway.json',$origin);
    }else{
        if($plan['requested_mode']!=='LOCAL'||!in_array($plan['active_mode'],['HYBRID','LOCAL'],true))throw new RuntimeException('Owner must request local mode');
        $cert=$argv[4];$key=$argv[5];$local=MobileConnectionProfile::endpoint($argv[6]);
        $next=$plan;if($next['active_mode']!=='LOCAL'||$next['status']!=='LOCAL_ACTIVE'){$next['revision']++;$next['active_mode']='LOCAL';$next['status']='LOCAL_ACTIVE';$next['cloud_url']='';}
        $wire=MobileConnectionProfile::sign($orgHex,$next['revision'],'LOCAL',$local,$cert,$key);
        if($next['revision']!==$plan['revision'])$a->tx($org,fn()=>audit($a,'MIGRATION_EVENT',$org,$org,'server:hybrid',$next,['result_code'=>'DEPLOYMENT_PLAN','reason_code'=>sprintf('%010d',$next['revision'])]));
        // Cloud database remains quarantined; disabling relay never enables writes there.
        if(is_file($t['storage'].'/hybrid-gateway.json'))unlink($t['storage'].'/hybrid-gateway.json');
    }
    foreach([$s['storage'],$t['storage']] as $dir)migrationAtomicFile($dir.'/mobile-connection.json',$wire);
    echo packJson(['active_mode'=>$next['active_mode'],'revision'=>$next['revision'],'local_authority'=>true,'cloud_database_quarantined'=>true,'signed_mobile_profile'=>true]).PHP_EOL;
}catch(Throwable $e){error_log(get_class($e).': '.$e->getMessage());fwrite(STDERR,'Hybrid transition rejected; inspect private server logs. No second writer enabled.'.PHP_EOL);exit(1);}
finally{releaseLocks($locks);}

<?php
declare(strict_types=1);
require_once __DIR__.'/test-ports.php';
require __DIR__.'/../app/MigrationControl.php';
require_once __DIR__.'/../app/MobileConnectionProfile.php';
function ck(bool $ok,string $name):void{if(!$ok)throw new RuntimeException('FAIL '.$name);echo "PASS $name\n";}
function cmd(array $args,bool $success=true):array{
    $proc=proc_open([PHP_BINARY,...$args],[0=>['pipe','r'],1=>['pipe','w'],2=>['pipe','w']],$pipes);
    if(!is_resource($proc))throw new RuntimeException('Cannot start QA command');
    fclose($pipes[0]);$o=stream_get_contents($pipes[1]);$e=stream_get_contents($pipes[2]);fclose($pipes[1]);fclose($pipes[2]);
    $rc=proc_close($proc);
    if(($rc===0)!==$success)throw new RuntimeException('Unexpected CLI result '.$rc.': '.$e);
    return $success?json_decode(trim($o),true,30,JSON_THROW_ON_ERROR):[];
}
function clean(string $dir):void{
    if(!is_dir($dir))return;foreach(new FilesystemIterator($dir) as $f){if($f->isDir()&&!$f->isLink())clean($f->getPathname());else unlink($f->getPathname());}rmdir($dir);
}
$tmp=sys_get_temp_dir().'/mrasim-authority-'.bin2hex(random_bytes(8));mkdir($tmp,0700);
try{
    $s=$tmp.'/source';$t=$tmp.'/target';mkdir($s,0700);mkdir($t,0700);mkdir($s.'/files',0700);
    $configs=[];
    foreach(array_map('syncQaPort',[33306,33307]) as $i=>$port){
        $configs[$i]=['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'storage'=>$i===0?$s:$t];
        file_put_contents($tmp.'/'.$i.'.json',packJson($configs[$i]));chmod($tmp.'/'.$i.'.json',0600);
    }
    $a=new Database($configs[0]);$b=new Database($configs[1]);$org=migrationRoot($a)['id'];$orgHex=hex($org);
    // Only disposable test receiver. Never clear a real institution database.
    $b->pdo->exec('SET FOREIGN_KEY_CHECKS=0');
    foreach(array_reverse(array_keys(MRASIM_ENTITIES)) as $table)$b->pdo->exec('DELETE FROM '.$table);
    $b->pdo->exec('SET FOREIGN_KEY_CHECKS=1');
    $key=bin2hex(random_bytes(32));file_put_contents($s.'/app.key',$key);
    $src=$tmp.'/0.json';$dst=$tmp.'/1.json';$bin=__DIR__.'/../bin/';
    $revision=migrationPlan($a,$org)['revision']+1;
    $plan=['revision'=>$revision,'active_mode'=>'LOCAL','requested_mode'=>'CLOUD','status'=>'AWAITING_MIGRATION_VERIFICATION','cloud_url'=>'https://example.invalid/mrasim/','sync_seconds'=>60];
    audit($a,'MIGRATION_EVENT',$org,$org,'qa:owner',$plan,['result_code'=>'DEPLOYMENT_PLAN','reason_code'=>sprintf('%010d',$revision)]);
    $r=cmd([$bin.'migrate-initial.php','stage',$src,$dst]);
    ck($r['table_count']===21&&$r['target_quarantined']&&file_exists($t.'/.standby-manifest.json'),'operator staging creates verified standby manifest and quarantine');
    ck(hash_equals($key,file_get_contents($t.'/app.key')),'application key copied without alteration');
    $u=$a->get('org_units',$org);$a->update('org_units',$u,['display_name'=>'Changed after staging'],'qa:owner');
    try{InitialMigration::verify($a,$b);throw new LogicException('Stale replica accepted');}catch(RuntimeException $e){ck(str_contains($e->getMessage(),'Source changed'),'stale standby detected');}
    $r=cmd([$bin.'standby.php','refresh',$src,$dst]);
    ck($r['refreshed']&&$r['tables']===21&&$b->get('org_units',$org)['display_name']==='Changed after staging','standby refresh includes changes since initial staging');
    ck(file_exists($t.'/.migration-quarantine')&&!file_exists($s.'/.migration-quarantine'),'refresh does not activate second writer');
    $b->execute('UPDATE org_units SET display_name=? WHERE id=?',['Independent change',bytes($org)]);
    cmd([$bin.'standby.php','refresh',$src,$dst],false);
    ck($b->get('org_units',$org)['display_name']==='Independent change','independent standby changes preserved and rejected');
    $b->execute('UPDATE org_units SET display_name=? WHERE id=?',['Changed after staging',bytes($org)]);
    $u=$a->get('org_units',$org);$a->update('org_units',$u,['display_name'=>'Final source change'],'qa:owner');
    file_put_contents($t.'/hybrid-gateway.json','{"old_relay":true}');
    $r=cmd([$bin.'standby.php','cutover',$src,$dst,'RETIRE_SOURCE']);
    ck(!file_exists($t.'/hybrid-gateway.json'),'old hybrid relay removed before new primary opens');
    ck($r['activated']&&$r['source_retired']&&$r['active_mode']==='CLOUD','single authority cutover completed');
    ck(file_exists($s.'/.migration-quarantine')&&!file_exists($t.'/.migration-quarantine'),'persistent source fence precedes destination activation');
    ck($b->get('org_units',$org)['display_name']==='Final source change','last source write included before cutover');
    try{migrationAssertActive($a);throw new LogicException('Retired source authorized');}catch(Fault $e){ck($e->status===503,'database fence rejects retired source independently of marker');}
    migrationAssertActive($b);
    ck(migrationPlan($b,$org)['active_mode']==='CLOUD'&&migrationPlan($b,$org)['revision']===$revision+1,'active mode and revision recorded on target');
    cmd([$bin.'standby.php','cutover',$src,$dst,'RETIRE_SOURCE'],false);
    ck(true,'duplicate cutover rejected');
    // Real RSA signature; synthetic certificate only.
    $cert=$tmp.'/cert.pem';$priv=$tmp.'/key.pem';
    $keypair=openssl_pkey_new(['private_key_type'=>OPENSSL_KEYTYPE_RSA,'private_key_bits'=>2048]);
    $csr=openssl_csr_new(['commonName'=>'MRASIM QA'],$keypair,['digest_alg'=>'sha256']);
    $x=openssl_csr_sign($csr,null,$keypair,1,['digest_alg'=>'sha256']);
    openssl_x509_export_to_file($x,$cert);openssl_pkey_export_to_file($keypair,$priv);
    $r=cmd([$bin.'publish-connection.php',$src,$dst,$cert,$priv,'https://example.invalid/mrasim/']);
    $wire=migrationReadManifest($t.'/mobile-connection.json');$pin=openssl_x509_fingerprint($x,'sha256',true);
    $p=MobileConnectionProfile::verify($wire,$pin,$orgHex);
    ck($r['published']&&$p['mode']==='CLOUD'&&$p['revision']===$revision+1,'signed active connection published to both servers');
    ck(file_get_contents($s.'/mobile-connection.json')===file_get_contents($t.'/mobile-connection.json'),'retired and active server publish identical profile');
    $tamper=$wire;$payload=json_decode(base64_decode($wire['body']),true);$payload['endpoint']='https://wrong.invalid/';$tamper['body']=base64_encode(packJson($payload));
    try{MobileConnectionProfile::verify($tamper,$pin,$orgHex);throw new LogicException('Tampered profile accepted');}catch(RuntimeException $e){ck(str_contains($e->getMessage(),'signature'),'tampered mobile endpoint rejected');}
    try{MobileConnectionProfile::verify($wire,random_bytes(32),$orgHex);throw new LogicException('Wrong pin accepted');}catch(RuntimeException $e){ck(str_contains($e->getMessage(),'certificate'),'wrong certificate pin rejected');}
    cmd([$bin.'publish-connection.php',$src,$dst,$cert,$priv,'https://wrong.invalid/'],false);
    ck(true,'unapproved cloud endpoint rejected');
    foreach([$a,$b] as $db)ck((int)$db->pdo->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'")->fetchColumn()===21,'cutover retains exact 21 tables');
}finally{clean($tmp);}

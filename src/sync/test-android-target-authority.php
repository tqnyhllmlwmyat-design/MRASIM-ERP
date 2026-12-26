<?php
// Included only after the actual two-store activation/network fixture.
$runTarget=function(array $cfg,string $id,bool $expected=true):array{
    $env=array_merge(getenv(),['MRASIM_STORAGE'=>$cfg['storage'],'MRASIM_DB_DSN'=>$cfg['db_dsn'],
      'MRASIM_DB_USER'=>$cfg['db_user'],'MRASIM_DB_PASSWORD'=>$cfg['db_password']]);
    unset($env['MRASIM_APP_KEY']);
    if(!is_file($cfg['storage'].'/app.key'))file_put_contents($cfg['storage'].'/app.key',$cfg['secret']);
    chmod($cfg['storage'].'/app.key',0600);
    $process=proc_open([PHP_BINARY,__DIR__.'/../bin/android-targets.php',$id],[1=>['pipe','w'],2=>['pipe','w']],$pipes,null,$env);
    if(!is_resource($process))throw new RuntimeException('Fixture CLI unavailable');
    $out=stream_get_contents($pipes[1]);$err=stream_get_contents($pipes[2]);fclose($pipes[1]);fclose($pipes[2]);$code=proc_close($process);
    if(!$expected){ck($code!==0&&$out===''&&$err==="Cannot read active Android export targets.\n",'CLI refuses unsafe lookup without target/private detail');return [];}
    if($code!==0||$err!=='')throw new RuntimeException('Unexpected CLI export refusal');
    return json_decode($out,true,512,JSON_THROW_ON_ERROR);
};
if(!isset($hallId))return;
$rootHall=$freshCenter->tx($org,fn()=>$freshCenter->insert('catalog_items',['org_id'=>$org,'unit_id'=>$org,'item_kind'=>'HALL','item_code'=>'ANDROID-ROOT','name'=>'Root export hall','state'=>'ACTIVE'],'fixture'));
$centerTargets=$runTarget($cc,$o);$ids=array_column($centerTargets,'id');
ck(in_array($o,$ids,true)&&in_array(hex($rootHall['id']),$ids,true)&&!in_array($br,$ids,true)&&!in_array(hex($sibling),$ids,true)&&!in_array(hex($hallId),$ids,true),'central target list excludes independent branch units and mirrored halls');
$localTargets=$runTarget($lc,$o);$ids=array_column($localTargets,'id');
ck(in_array($o,$ids,true)&&in_array($br,$ids,true)&&in_array(hex($hallId),$ids,true)&&!in_array(hex($rootHall['id']),$ids,true)&&!in_array(hex($sibling),$ids,true),'actual active branch lists only own org, branch and halls');
$runTarget($lc,hex(newId()),false);$runTarget($cc,hex(newId()),false);
foreach([[$lc,'branch-seed.pending'],[$lc,'recovery.pending'],[$cc,'installation.json.pending'],[$lc,'server-cert.pending']] as [$cfg,$marker]){
    $path=dirname($cfg['storage']).'/'.$marker;file_put_contents($path,'fixture');
    try{$runTarget($cfg,$o,false);}finally{unlink($path);}
}
foreach([$lc,$cc] as $cfg){
    $path=$cfg['storage'].'/.migration-quarantine';file_put_contents($path,'fixture');
    try{$runTarget($cfg,$o,false);}finally{unlink($path);}
    $path=$cfg['storage'].'/branch-runtime.json';rename($path,$path.'.moved');
    try{$runTarget($cfg,$o,false);}finally{rename($path.'.moved',$path);}
    $path=$cfg['storage'].'/app.key';rename($path,$path.'.moved');
    try {
        // The fixture helper normally publishes app.key; using an intentionally wrong
        // key while retaining the private identity demonstrates fail-closed proof.
        file_put_contents($path,'fixture-wrong-installation-key');chmod($path,0600);
        $runTarget($cfg,$o,false);
    }finally{unlink($path);rename($path.'.moved',$path);}
    $path=$cfg['storage'].'/.maintenance.lock';$lock=fopen($path,'c+b');flock($lock,LOCK_EX);
    try{$runTarget($cfg,$o,false);}finally{flock($lock,LOCK_UN);fclose($lock);}
}
$expiry=$manualRuntime->leaseExpiry();
if(!is_int($expiry)||$expiry<=time()||$expiry-time()>60)throw new RuntimeException('Expected short actual fixture lease');
sleep($expiry-time()+1);
$runTarget($lc,$o,false);
ck($runTarget($cc,$o)!==[],'center remains available after actual branch lease expiry');
echo "Android export authority CLI contract passed.\n";

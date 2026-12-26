<?php
declare(strict_types=1);
require_once __DIR__.'/../src/sync/BranchAttachmentDelivery.php';
function ck(bool $ok,string $label):void{if(!$ok)throw new RuntimeException('FAIL '.$label);echo 'PASS '.$label."\n";}
function denied(callable $f,string $label):void{try{$f();}catch(InvalidArgumentException $e){echo 'PASS '.$label."\n";return;}throw new RuntimeException('FAIL unexpected acceptance: '.$label);}
$base=realpath(sys_get_temp_dir());if(!$base)throw new RuntimeException('Temporary fixture unavailable');
$dir=$base.DIRECTORY_SEPARATOR.'mrasim-canonical-ca-'.bin2hex(random_bytes(8));mkdir($dir,0700);
$caDir=BranchAttachmentFiles::subdir($dir,'branch-transport-v1',true);
$leaf='peer-ca.pem';$fixture="synthetic fixture only\n";
$native=$caDir.DIRECTORY_SEPARATOR.$leaf;$mixed=$caDir.'/'.$leaf;
$endpoint='https://localhost:44321/branch-attachment';$pin='sha256//'.base64_encode(random_bytes(32));
$construct=fn(string $p)=>new BranchAttachmentHttps($endpoint,$p,$pin);
try{
 ck(BranchAttachmentFiles::put($caDir,$leaf,$fixture),'exact private regular fixture CA');
 ck(BranchAttachmentFiles::read($caDir,$leaf,1024)===$fixture,'verified bytes in canonical private directory');
 ck(realpath($native)===$native&&!is_link($native)&&is_file($native),'native realpath regular file');
 $construct($native);ck(true,'native canonical attachment HTTPS constructor');
 if(PHP_OS_FAMILY==='Windows'){
  ck(realpath($mixed)!==$mixed&&str_replace('\\','/',(string)realpath($mixed))===str_replace('\\','/',$mixed),'actual mixed separators resolve to same native canonical path');
 }
 $construct($mixed);ck(true,'exact sender mixed path accepted without changing CA bytes');
 denied(fn()=>$construct($caDir.'/../branch-transport-v1/'.$leaf),'dot-dot alias rejected');
 denied(fn()=>$construct($caDir.'/./'.$leaf),'dot alias rejected');
 denied(fn()=>$construct($caDir.'/missing.pem'),'missing CA refused');
 denied(fn()=>$construct($caDir),'directory CA refused');
 $hard=$caDir.DIRECTORY_SEPARATOR.'hard.pem';if(!link($native,$hard))throw new RuntimeException('Fixture hardlink creation failed');
 try{denied(fn()=>$construct($hard),'hardlink CA refused');}finally{unlink($hard);}
 if(PHP_OS_FAMILY==='Windows'){
  $junction=$dir.DIRECTORY_SEPARATOR.'redirect';$ps=getenv('SystemRoot').'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  $env=getenv();$env['MRASIM_QA_JUNCTION']=$junction;$env['MRASIM_QA_JUNCTION_TARGET']=$caDir;
  $proc=proc_open([$ps,'-NoProfile','-NonInteractive','-Command','New-Item -ItemType Junction -Path $env:MRASIM_QA_JUNCTION -Target $env:MRASIM_QA_JUNCTION_TARGET -ErrorAction Stop | Out-Null'],[0=>['pipe','r'],1=>['pipe','w'],2=>['pipe','w']],$pipes,null,$env,['bypass_shell'=>true]);
  if(!is_resource($proc))throw new RuntimeException('Junction fixture unavailable');
  fclose($pipes[0]);stream_get_contents($pipes[1]);fclose($pipes[1]);stream_get_contents($pipes[2]);fclose($pipes[2]);
  if(proc_close($proc)!==0||!is_dir($junction))throw new RuntimeException('Junction fixture creation failed');
  try{denied(fn()=>$construct($junction.DIRECTORY_SEPARATOR.$leaf),'parent junction refused');}finally{rmdir($junction);}
 }else{
  $sym=$caDir.'/sym.pem';if(!symlink($native,$sym))throw new RuntimeException('Link fixture unavailable');
  try{denied(fn()=>$construct($sym),'symlink CA refused');}finally{unlink($sym);}
 }
}finally{if(is_file($native))unlink($native);if(is_dir($caDir))rmdir($caDir);if(is_dir($dir))rmdir($dir);}
echo "CANONICAL ATTACHMENT CA PATH CONTRACT PASSED\n";

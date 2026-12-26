# Explicit local authority registration only. No installation publication, worker or service launch.
function Confirm-ActivationStore([switch]$AllowReleaseProfile) {
 $context=Confirm-StagedStore -AllowActivationPreparation -AllowReleaseProfile:$AllowReleaseProfile
 $storage=Get-Item -LiteralPath "$data\storage" -Force
 if(!$storage.PSIsContainer -or ($storage.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Invalid protected runtime storage'}
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 $allowed=@($sid,'S-1-5-18','S-1-5-32-544')
 if(@((Get-Acl -LiteralPath $storage.FullName).Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed}).Count){throw 'Unexpected runtime storage access'}
 foreach($name in @('app.key','branch-runtime.json','branch-activation-preparation.json','.maintenance.lock','branch-transport-v1','files')){
  $path=Join-Path $storage.FullName $name
  if(ExistingPath $path){
   $item=Get-Item -LiteralPath $path -Force
   $directory=$name -in @('branch-transport-v1','files')
   if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.PSIsContainer -ne $directory){throw 'Unexpected local runtime object'}
   if(@((Get-Acl -LiteralPath $path).Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed}).Count){throw 'Unexpected runtime object access'}
  }
 }
 if(ExistingPath (Join-Path $storage.FullName '.migration-quarantine')){throw 'Conflicting migration quarantine'}
 return $context
}
function Invoke-ActivationPhp([string]$action,[hashtable]$payload){
 $psi=[Diagnostics.ProcessStartInfo]::new("$root\runtime\php\php.exe")
 $psi.Arguments='"'+$root+'\bin\windows-local-activation.php" '+$action
 $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 $psi.StandardOutputEncoding=[Text.Encoding]::UTF8;$psi.StandardErrorEncoding=[Text.Encoding]::UTF8
 $psi.EnvironmentVariables['PHPRC']="$root\runtime\php"
 $worker=[Diagnostics.Process]::Start($psi)
 try{
  $out=$worker.StandardOutput.ReadToEndAsync();$err=$worker.StandardError.ReadToEndAsync()
  $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($payload|ConvertTo-Json -Compress -Depth 8))
  $worker.StandardInput.BaseStream.Write($bytes,0,$bytes.Length);$worker.StandardInput.BaseStream.Close()
  if(!$worker.WaitForExit(120000)){$worker.Kill();throw 'Local activation verifier timeout'}
  if($worker.ExitCode -ne 0 -or $out.Result.Length -gt 65536){
   if($err.Result -match 'ACTIVATION_REJECTED [a-z-]+ [A-Za-z0-9_.-]+:[0-9]+ [A-Za-z_]+'){throw $Matches[0]}
   throw 'Local activation verification denied'
  }
  return ($out.Result|ConvertFrom-Json)
 }finally{if($bytes){[Array]::Clear($bytes,0,$bytes.Length)};$worker.Dispose()}
}
function Invoke-LocalActivationAction([string]$action,$request){
 $script:activationStep='request'
 $fields=switch($action){
  'activation-status'{'centralFingerprint,centralPublicKey,rootPublicKey'}
  'activation-preflight'{'centralFingerprint,centralPublicKey,leasePath,leaseSha256,rootPublicKey,topologyPath,topologySha256'}
  'activation-commit'{'centralFingerprint,centralPublicKey,confirmed,leasePath,leaseSha256,rootPublicKey,topologyPath,topologySha256'}
  default{throw 'Unsupported local activation operation'}
 }
 if((@($request.PSObject.Properties.Name|Sort-Object) -join ',') -cne $fields -or !(PublicBytes $request.rootPublicKey 32) -or !(PublicBytes $request.centralPublicKey 32) -or !(SeedDigest $request.centralFingerprint)){throw 'Invalid local activation request'}
 if($action -eq 'activation-commit' -and ($request.confirmed -isnot [bool] -or !$request.confirmed)){throw 'Explicit final activation confirmation required'}
 $script:activationStep='filesystem';$context=Confirm-ActivationStore
 $payload=@{rootPublicKey=$request.rootPublicKey;centralPublicKey=$request.centralPublicKey;centralFingerprint=$request.centralFingerprint;
  org=$context.public.org;branch=$context.public.branch;node=$context.public.node;nodePublicKey=$context.public.public_key;seedSha256=$context.seed.sha256;dataRoot=$data}
 $script:activationStep='package-path'
 if($action -ne 'activation-status'){
  foreach($kind in @('topology','lease')){
   $file=@{packagePath=$request.($kind+'Path');packageSha256=$request.($kind+'Sha256')}
   $payload[$kind+'Path']=Confirm-StagedPackage $kind $file
   $payload[$kind+'Sha256']=$file.packageSha256
  }
 }
 $script:activationStep='ports'
 foreach($port in @(43306,43900,43789,43790)){if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw 'Quarantined activation requires free service ports'}}
 try{
  $script:activationStep='database-start'
  Send-Bridge @{kind='progress';stage='activation-db';message='فتح قاعدة البيانات المعزولة للتحقق من الترخيص المحلي…'}
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -DatabaseOnly|Out-Null
  if(!(Assert-SeedDatabaseProcess)){throw 'Could not prove quarantined database process'}
  $script:activationStep='php-verifier'
  $result=Invoke-ActivationPhp $action $payload
 }finally{
  try{Stop-SeedDatabase}finally{Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue}
 }
 $script:activationStep='postcheck';[void](Confirm-ActivationStore)
 return $result
}

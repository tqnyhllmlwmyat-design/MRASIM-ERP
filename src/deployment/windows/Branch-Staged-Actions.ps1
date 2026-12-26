# Staged branch only; never starts web services, even after signed evidence is stored.
. "$PSScriptRoot\Runtime-FileSha256.ps1"
function Confirm-StagedStore([switch]$AllowActivationPreparation,[switch]$AllowReleaseProfile) {
 if($data -ine $defaultData){throw 'Fixed local profile required'}
 $public=Get-PublicIdentity
 $status=Get-SeedStatus $public -ReleaseRepair:$AllowReleaseProfile
 if(!$public -or $status.state -cne 'IMPORTED'){throw 'Verified staged seed result required'}
 Assert-SeedDirectory $data;Assert-SeedDirectory $identityDir
 foreach($name in @('branch-seed.pending','recovery.pending','branch-seed-result.json','database.dpapi','root.dpapi','mysql.ini','mysql-data')){
  $item=Get-Item -LiteralPath (Join-Path $data $name) -Force
  if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Staged path is a reparse point'}
  if($item.PSIsContainer -ne ($name -ceq 'mysql-data')){throw 'Staged path invalid'}
 }
 if((Get-Content -LiteralPath "$data\branch-seed.pending" -Raw) -cne 'STAGED' -or (Get-Content -LiteralPath "$data\recovery.pending" -Raw) -cne 'BRANCH_SEED_STAGED'){throw 'Exact quarantine markers required'}
 if((!$AllowReleaseProfile -and (ExistingPath "$data\installation.json")) -or (ExistingPath "$data\connected-workstation.json") -or (!$AllowActivationPreparation -and (ExistingPath "$data\storage\app.key"))){throw 'Activated profile not eligible'}
 # Do not bootstrap a mysqld from a loose/untrusted configuration file.
 $base=("$root\runtime\mysql").Replace('\','/');$db=("$data\mysql-data").Replace('\','/')
 $expected="[mysqld]`nbasedir=$base`ndatadir=$db`nbind-address=127.0.0.1`nport=43306`nmysqlx=0`ncharacter-set-server=utf8mb4`ncollation-server=utf8mb4_0900_ai_ci`nlocal-infile=0`n"
 if([IO.File]::ReadAllText("$data\mysql.ini") -cne $expected){throw 'Unexpected staged MySQL configuration'}
 $private=Get-Item -LiteralPath "$identityDir\branch-node.json" -Force
 if($private.PSIsContainer -or ($private.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $private.Length -gt 4096){throw 'Protected recipient identity unavailable'}
 return @{public=$public;seed=$status.result}
}
function Confirm-StagedPackage([string]$kind,$request){
 if($request.packagePath -isnot [string] -or !(SeedDigest $request.packageSha256)){throw 'Invalid staged package request'}
 $path=[IO.Path]::GetFullPath($request.packagePath)
 $pattern=switch($kind){
  'credential'{'(?i)(\.credential\.json|\.mrasimcred|\.mrasim-credential)$'}
  'acceptance'{'(?i)(\.credential\.json|\.mrasimcred|\.mrasim-credential)$'}
  'binding'{'(?i)(\.binding\.json|\.mrasimbinding|\.mrasim-binding)$'}
  'grant'{'(?i)(\.grant\.json|\.mrasimgrant|\.mrasim-grant)$'}
  'topology'{'(?i)\.mrasimtopology$'}
  'lease'{'(?i)\.mrasimlease$'}
  default{throw 'Invalid package kind'}
 }
 $max=if($kind -in @('credential','acceptance','lease')){32768}elseif($kind -eq 'topology'){4194304}else{131072}
 if($path -notmatch '^[a-zA-Z]:\\' -or $path.Substring(2).Contains(':') -or $path -notmatch $pattern){throw 'Only matching local package file accepted'}
 $file=Get-Item -LiteralPath $path -Force
 if($file.PSIsContainer -or $file.Length -le 0 -or $file.Length -gt $max -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Invalid staged package file'}
 $ancestor=$file.Directory
 while($ancestor){if($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse package path rejected'};$ancestor=$ancestor.Parent}
 if((Get-MrasimRuntimeFileSha256 -LiteralPath $path).ToLowerInvariant() -cne $request.packageSha256){throw 'Package digest mismatch'}
 return $path
}
function Invoke-StagedPhp([string]$action,[hashtable]$payload){
 $psi=[Diagnostics.ProcessStartInfo]::new("$root\runtime\php\php.exe")
 $psi.Arguments='"'+$root+'\bin\windows-staged-branch.php" '+$action
 $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 $psi.StandardOutputEncoding=[Text.Encoding]::UTF8;$psi.StandardErrorEncoding=[Text.Encoding]::UTF8
 $psi.EnvironmentVariables['PHPRC']="$root\runtime\php"
 $worker=[Diagnostics.Process]::Start($psi)
 try{
  $out=$worker.StandardOutput.ReadToEndAsync();$err=$worker.StandardError.ReadToEndAsync()
  $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($payload|ConvertTo-Json -Compress -Depth 8))
  $worker.StandardInput.BaseStream.Write($bytes,0,$bytes.Length);$worker.StandardInput.BaseStream.Close()
  if(!$worker.WaitForExit(120000)){$worker.Kill();throw 'Staged action timeout'}
  if($worker.ExitCode -ne 0 -or $out.Result.Length -gt 262144){throw 'Staged action rejected'}
  return ($out.Result|ConvertFrom-Json)
 }finally{if($bytes){[Array]::Clear($bytes,0,$bytes.Length)};$worker.Dispose()}
}
function Invoke-StagedBranchAction([string]$action,$request){
 $fields=switch($action){
  'staged-branch-status'{'rootPublicKey'}
  'physical-binding-request'{'rootPublicKey'}
  'acceptance-current'{'centralFingerprint,centralPublicKey,rootPublicKey'}
  'credential-prepare'{'grantIds,roleIds,rootPublicKey,user,username'}
  'credential-inspect'{'packagePath,packageSha256,rootPublicKey'}
  'credential-stage'{'confirmed,confirmPassword,packagePath,packageSha256,password,rootPublicKey'}
  'binding-stage'{'confirmed,packagePath,packageSha256,rootPublicKey'}
  'grant-stage'{'centralFingerprint,centralPublicKey,confirmed,packagePath,packageSha256,rootPublicKey'}
  'acceptance-stage'{'centralFingerprint,centralPublicKey,confirmed,packagePath,packageSha256,rootPublicKey'}
  default{throw 'Unsupported staged action'}
 }
 if((@($request.PSObject.Properties.Name|Sort-Object) -join ',') -cne $fields -or !(PublicBytes $request.rootPublicKey 32)){throw 'Invalid staged request'}
 if($action.EndsWith('-stage') -and ($request.confirmed -isnot [bool] -or !$request.confirmed)){throw 'Explicit confirmation required'}
 if($action -eq 'credential-stage'){
  if($request.password -isnot [string] -or $request.confirmPassword -isnot [string] -or $request.password -cne $request.confirmPassword -or [Text.Encoding]::UTF8.GetByteCount($request.password) -lt 12 -or [Text.Encoding]::UTF8.GetByteCount($request.password) -gt 72){throw 'Password confirmation invalid'}
 }
 $context=Confirm-StagedStore
 $payload=@{rootPublicKey=$request.rootPublicKey;org=$context.public.org;branch=$context.public.branch;node=$context.public.node;nodePublicKey=$context.public.public_key;seedSha256=$context.seed.sha256;dataRoot=$data}
 if($action -eq 'credential-prepare'){
  if(!(NodeId $request.user) -or $request.username -isnot [string] -or $request.username -cnotmatch '\A[a-z0-9][a-z0-9_.-]{2,63}\z' -or $request.roleIds -isnot [array] -or $request.grantIds -isnot [array] -or !$request.roleIds.Count -or !$request.grantIds.Count -or $request.roleIds.Count -gt 128 -or $request.grantIds.Count -gt 128){throw 'Invalid credential selection'}
  foreach($id in @($request.roleIds)+@($request.grantIds)){if(!(NodeId $id)){throw 'Invalid credential selection identity'}}
  $payload.user=$request.user;$payload.roleIds=$request.roleIds;$payload.grantIds=$request.grantIds;$payload.username=$request.username
 }elseif($action -notin @('staged-branch-status','physical-binding-request','acceptance-current')){
  $kind=$action.Split('-')[0]
  $payload.packagePath=Confirm-StagedPackage $kind $request
  $payload.packageSha256=$request.packageSha256
  if($action -eq 'credential-stage'){$payload.password=$request.password}
 }
 if($action -in @('grant-stage','acceptance-stage','acceptance-current')){
   if(!(PublicBytes $request.centralPublicKey 32) -or !(SeedDigest $request.centralFingerprint)){throw 'Independent center pin invalid'}
   $payload.centralPublicKey=$request.centralPublicKey;$payload.centralFingerprint=$request.centralFingerprint
 }
 foreach($port in @(43306,43900,43789,43790)){if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw 'Staged maintenance requires free loopback service ports'}}
 try{
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -DatabaseOnly|Out-Null
  if(!(Assert-SeedDatabaseProcess)){throw 'Could not prove local staged database process'}
  $result=Invoke-StagedPhp $action $payload
 }finally{
  try{Stop-SeedDatabase}finally{
   Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
   if($payload.ContainsKey('password')){$payload.password=$null}
   if($request.PSObject.Properties.Name -contains 'password'){$request.password=$null;$request.confirmPassword=$null}
  }
 }
 # Remaining quarantine is mandatory after every operation, including grant stage.
 [void](Confirm-StagedStore)
 return $result
}

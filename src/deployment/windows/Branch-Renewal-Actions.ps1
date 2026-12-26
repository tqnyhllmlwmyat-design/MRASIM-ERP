param([ValidateSet('renewal-status','renewal-inspect','renewal-commit','repair-inspect','repair-commit','external-repair-inspect','external-repair-commit')][string]$Action='renewal-status',[switch]$Library)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
. "$PSScriptRoot\Runtime-FileSha256.ps1"
$script:RenewalPhase='ENTRY'
$script:RenewalRoot=(Resolve-Path "$PSScriptRoot\..\..").Path
$script:RenewalData=[IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'MRASIM'))
$script:RenewalWindows=Join-Path $script:RenewalRoot 'deployment\windows'
. "$PSScriptRoot\Branch-Sync-Lifecycle.ps1"
. "$PSScriptRoot\Branch-Release-Guard.ps1"
function Test-RenewDigest($value){return ($value -is [string] -and $value -cmatch '\A[a-f0-9]{64}\z')}
function Test-RenewPath([string]$path){return [bool](Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue)}
function Assert-RenewPrivate([string]$path,[bool]$directory,[bool]$protected=$false){
 $item=Get-Item -LiteralPath $path -Force
 if($item.PSIsContainer -ne $directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Invalid private maintenance path'}
 $acl=Get-Acl -LiteralPath $path
 if($protected -and !$acl.AreAccessRulesProtected){throw 'Managed data profile is not protected'}
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 $allowed=@($sid,'S-1-5-18','S-1-5-32-544')
 foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
  if($rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and $rule.IdentityReference.Value -notin $allowed){throw 'Unexpected private profile access'}
 }
}
function Confirm-RenewalStore {
 $data=$script:RenewalData;$root=$script:RenewalRoot
 $script:RenewalPhase='STORE_ROOT_ACL'
 Assert-RenewPrivate $data $true $true
 Assert-RenewPrivate "$data\storage" $true
 Assert-RenewPrivate "$data\mysql-data" $true
 $script:RenewalPhase='STORE_FILES_ACL'
 foreach($name in @('installation.json','database.dpapi','root.dpapi','mysql.ini','server.crt','server-ca.crt','server.key','storage\app.key','storage\branch-runtime.json','storage\branch-activation-preparation.json','storage\branch-release.json','storage\branch-release-complete.json','logo.png')){
  Assert-RenewPrivate (Join-Path $data $name) $false
 }
 $script:RenewalPhase='STORE_MARKERS'
 foreach($name in @('branch-seed.pending','recovery.pending','installation.json.pending','server-cert.pending','connected-workstation.json','storage\.migration-quarantine')){
  if(Test-RenewPath (Join-Path $data $name)){throw 'Profile not fully released; keep quarantine and use original setup recovery'}
 }
 foreach($name in @('.branch-sync-stop','storage\.maintenance.lock')){
  $p=Join-Path $data $name;if(Test-RenewPath $p){Assert-RenewPrivate $p $false}
 }
 $script:RenewalPhase='STORE_ANCHORS'
 $anchor=Join-Path $data 'storage\branch-lease-renewals-v1'
 if(Test-RenewPath $anchor){
  Assert-RenewPrivate $anchor $true
  foreach($item in @(Get-ChildItem -LiteralPath $anchor -Force)){
   if($item.Name -cnotmatch '\A[0-9]{10}\.receipt\z'){throw 'Unexpected private renewal anchor object'}
   Assert-RenewPrivate $item.FullName $false
  }
 }
 $externalAnchor=Join-Path $data 'storage\branch-external-acceptance-v1'
 if(Test-RenewPath $externalAnchor){
  Assert-RenewPrivate $externalAnchor $true
  foreach($item in @(Get-ChildItem -LiteralPath $externalAnchor -Force)){
   if($item.Name -cnotmatch '\A[a-f0-9]{32}-[0-9]{4}\.sha256\z'){throw 'Unexpected private external acceptance anchor object'}
   Assert-RenewPrivate $item.FullName $false
  }
 }
 $script:RenewalPhase='STORE_MYSQL_CONFIG'
 $base=("$root\runtime\mysql").Replace('\','/');$db=("$data\mysql-data").Replace('\','/')
 $expected=(@('[mysqld]',"basedir=$base","datadir=$db",'bind-address=127.0.0.1','port=43306','mysqlx=0','character-set-server=utf8mb4','collation-server=utf8mb4_0900_ai_ci','local-infile=0','') -join [char]10)
 if([IO.File]::ReadAllText("$data\mysql.ini") -cne $expected){throw 'Unexpected local MySQL configuration'}
 $script:RenewalPhase='STORE_PUBLICATION'
 $release=Get-BranchReleaseJournal $data
 if(!$release -or !$release.complete -or !$release.profileExists){throw 'Incomplete local branch release; maintenance denied'}
 $settings=Get-Content -LiteralPath "$data\installation.json" -Raw -Encoding UTF8|ConvertFrom-Json
 if($settings.independentBranch -isnot [bool] -or !$settings.independentBranch -or $settings.activeMode -cne 'LOCAL' -or $settings.requestedMode -cne 'LOCAL' -or
    $settings.orgId -cnotmatch '\A[a-f0-9]{32}\z' -or $settings.branchId -cnotmatch '\A[a-f0-9]{32}\z'){throw 'Only released local independent branch accepted'}
}
function Confirm-RenewalPackage([string]$path,[string]$sha){
 if(!(Test-RenewDigest $sha)){throw 'Invalid successor digest'}
 $full=[IO.Path]::GetFullPath($path)
 if($full -notmatch '^[a-zA-Z]:\\' -or $full.Substring(2).Contains(':') -or $full -notmatch '(?i)(\.mrasimlease|\.lease\.json)$'){throw 'Only local successor lease package accepted'}
 $file=Get-Item -LiteralPath $full -Force
 if($file.PSIsContainer -or $file.Length -le 0 -or $file.Length -gt 32768 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Invalid successor lease file'}
 $ancestor=$file.Directory
 while($ancestor){if($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse package path rejected'};$ancestor=$ancestor.Parent}
 if((Get-MrasimRuntimeFileSha256 -LiteralPath $full).ToLowerInvariant() -cne $sha){throw 'Successor file digest mismatch'}
 return $full
}
function Assert-RenewalPorts([bool]$DatabaseOnly){
 $listeners=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$_.LocalPort -in @(43306,43900,43789,43790)})
 if(!$DatabaseOnly){if($listeners.Count){throw 'Managed service ports must be free'};return}
 if(@($listeners|Where-Object {$_.LocalPort -ne 43306}).Count -or !$listeners.Count){throw 'Unexpected web or database listener during maintenance'}
 $exe=Join-Path $script:RenewalRoot 'runtime\mysql\bin\mysqld.exe';$ini=Join-Path $script:RenewalData 'mysql.ini'
 foreach($l in $listeners){
  if($l.LocalAddress -ne '127.0.0.1'){throw 'Database is not private loopback'}
  $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
  if(!$p.ExecutablePath -or ![string]::Equals([IO.Path]::GetFullPath($p.ExecutablePath),$exe,[StringComparison]::OrdinalIgnoreCase) -or
     !$p.CommandLine -or $p.CommandLine.IndexOf($ini,[StringComparison]::OrdinalIgnoreCase) -lt 0){throw 'Cannot prove managed database process'}
 }
}
function Invoke-RenewalPhp([string]$action,[hashtable]$payload){
 $root=$script:RenewalRoot
 $psi=[Diagnostics.ProcessStartInfo]::new("$root\runtime\php\php.exe")
 $psi.Arguments='"'+$root+'\bin\windows-branch-renewal.php" '+$action
 $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 $psi.StandardOutputEncoding=[Text.Encoding]::UTF8;$psi.StandardErrorEncoding=[Text.Encoding]::UTF8;$psi.EnvironmentVariables['PHPRC']="$root\runtime\php"
 $worker=[Diagnostics.Process]::Start($psi);$bytes=$null
 try{
  $out=$worker.StandardOutput.ReadToEndAsync();$err=$worker.StandardError.ReadToEndAsync()
  $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($payload|ConvertTo-Json -Compress -Depth 8))
  $worker.StandardInput.BaseStream.Write($bytes,0,$bytes.Length);$worker.StandardInput.BaseStream.Close()
  if(!$worker.WaitForExit(120000)){$worker.Kill();throw 'Maintenance verification timeout; data retained'}
  if($worker.ExitCode -ne 0 -or $out.Result.Length -gt 65536){
   if($err.Result -match 'phase=([A-Z_]+)'){$script:RenewalPhase='PHP_'+$Matches[1]}
   throw 'Renewal or anchor verification denied; data retained'
  }
  return ($out.Result|ConvertFrom-Json)
 }finally{if($bytes){[Array]::Clear($bytes,0,$bytes.Length)};$worker.Dispose()}
}
function Invoke-BranchRenewalAction([string]$action,$request){
 $script:RenewalPhase='REQUEST_FIELDS'
 [string]$fields=switch($action){
  'renewal-status'{''}
  'renewal-inspect'{'leasePath,leaseSha256'}
  'renewal-commit'{'confirmed,leasePath,leaseSha256'}
  'repair-inspect'{''}
  'repair-commit'{'confirmed,receiptSha256,sequence'}
  'external-repair-inspect'{''}
  'external-repair-commit'{'anchorSha256,confirmed,sequence,user'}
  default{throw 'Unsupported branch maintenance operation'}
 }
 $actual=@();if($null -ne $request){$actual=@($request.PSObject.Properties|ForEach-Object {$_.Name}|Sort-Object)}
 if(($actual -join ',') -cne $fields){throw 'Invalid native maintenance request'}
 if($action.EndsWith('-commit') -and ($request.confirmed -isnot [bool] -or !$request.confirmed)){throw 'Explicit maintenance confirmation required'}
 $root=$script:RenewalRoot;$data=$script:RenewalData;$payload=@{dataRoot=$data}
 if($action -in @('renewal-inspect','renewal-commit')){
  if($request.leasePath -isnot [string]){throw 'Invalid lease package'}
  $payload.leasePath=Confirm-RenewalPackage $request.leasePath $request.leaseSha256;$payload.leaseSha256=$request.leaseSha256
 }
 if($action -eq 'repair-commit'){
  if(($request.sequence -isnot [int] -and $request.sequence -isnot [long]) -or $request.sequence -lt 2 -or !(Test-RenewDigest $request.receiptSha256)){throw 'Invalid approved anchor fingerprint'}
  $payload.sequence=[int]$request.sequence;$payload.receiptSha256=$request.receiptSha256
 }
 if($action -eq 'external-repair-commit'){
  if($request.user -isnot [string] -or $request.user -cnotmatch '\A[a-f0-9]{32}\z' -or
     ($request.sequence -isnot [int] -and $request.sequence -isnot [long]) -or $request.sequence -lt 1 -or $request.sequence -gt 1024 -or !(Test-RenewDigest $request.anchorSha256)){throw 'Invalid exact external anchor confirmation'}
  $payload.user=$request.user;$payload.sequence=[int]$request.sequence;$payload.anchorSha256=$request.anchorSha256
 }
 if($action.EndsWith('-commit')){$payload.confirmed=$true}
 $script:RenewalPhase='MUTEX_CREATE'
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 $mutex=[Threading.Mutex]::new($false,('Global\MRASIM-FirstRun-'+$sid));$held=$false;$lifecycle=$null;$managed=$false;$keep=$false
 try{
  $script:RenewalPhase='MUTEX_ACQUIRE'
  try{$held=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$held=$true}
  if(!$held){throw 'Another native maintenance operation is running'}
  Confirm-RenewalStore
  $script:RenewalPhase='STOP_MANAGED'
  & "$script:RenewalWindows\Stop-ManagedServer.ps1" -InstallRoot $root -DataRoot $data *> $null
  $managed=$true
  $script:RenewalPhase='PORTS_STOPPED';Assert-RenewalPorts $false
  $script:RenewalPhase='DATABASE_START'
  & "$script:RenewalWindows\Server.ps1" -InstallRoot $root -DataRoot $data -DatabaseOnly *> $null
  # Managed lifecycle excludes other starts/stops while the private PHP
  # maintenance helper holds the existing exclusive cooperative lock.
  $script:RenewalPhase='LIFECYCLE_LOCK'
  $lifecycle=Open-BranchSyncLifecycle $data
  Assert-RenewalPorts $true
  $workerLease=Open-BranchSyncFileLock $data '.branch-sync-worker.lock'
  if(!$workerLease){throw 'Managed worker still active'}
  $workerLease.Dispose()
  if(!(Get-BranchSyncSafeItem "$data\.branch-sync-stop")){throw 'Managed worker stop evidence missing'}
  Remove-Item Env:MRASIM_APP_KEY -ErrorAction SilentlyContinue
  $script:RenewalPhase='PHP_VERIFICATION'
  $result=Invoke-RenewalPhp $action $payload
  $workerStarted=$false
  if($action -in @('external-repair-inspect','external-repair-commit')){
   $expectedState=if($action -eq 'external-repair-inspect'){'EXTERNAL_ANCHOR_REPAIR_VERIFIED'}else{'EXTERNAL_ANCHOR_REPAIRED'}
   if($result.state -cne $expectedState -or $result.write_authority -ne $false -or $result.replication_enabled -ne $false -or
      $result.login_enabled -ne $false -or $result.service_started -ne $false -or $result.user -cnotmatch '\A[a-f0-9]{32}\z' -or
      $result.sequence -lt 1 -or $result.sequence -gt 1024 -or !(Test-RenewDigest $result.anchor_sha256) -or !(Test-RenewDigest $result.lease_sha256)){throw 'External anchor repair verification unavailable'}
   if($action -eq 'external-repair-commit' -and ($result.user -cne $payload.user -or $result.sequence -ne $payload.sequence -or $result.anchor_sha256 -cne $payload.anchorSha256)){throw 'External anchor candidate changed'}
  }
  if($action -eq 'renewal-commit'){
   if($result.state -cne 'LEASE_RENEWED' -or $result.bootstrap_verified -ne $true -or $result.sender_bound -ne $true -or
      $result.lease_live -ne $true -or $result.session_created -ne $false -or $result.write_authority -ne $false -or
      $result.replication_enabled -ne $false -or $result.lease_sha256 -cne $payload.leaseSha256){throw 'Verified successor restart gate unavailable'}
   Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
   $script:RenewalPhase='WORKER_START'
   & "$script:RenewalWindows\Branch-Sync-Worker.ps1" -InstallRoot $root -DataRoot $data -Mode Start *> $null
   for($i=0;$i -lt 40;$i++){
    $lease=Open-BranchSyncFileLock $data '.branch-sync-worker.lock'
    if($lease){$lease.Dispose()}elseif(!(Get-BranchSyncSafeItem "$data\.branch-sync-stop")){$workerStarted=$true;break}
    Start-Sleep -Milliseconds 150
   }
   if($workerStarted){Assert-RenewalPorts $true}
  }
  Confirm-RenewalStore
  $keep=$workerStarted
  $result|Add-Member -NotePropertyName worker_started -NotePropertyValue $workerStarted -Force
  $result|Add-Member -NotePropertyName database_kept -NotePropertyValue $keep -Force
  return $result
 }finally{
  Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
  if($lifecycle){$lifecycle.Dispose()}
  try{
   if($managed -and !$keep){
    & "$script:RenewalWindows\Stop-ManagedServer.ps1" -InstallRoot $root -DataRoot $data *> $null
    Assert-RenewalPorts $false
   }
  }finally{if($held){$mutex.ReleaseMutex()};$mutex.Dispose()}
 }
}
if(!$Library){
 [Console]::InputEncoding=[Text.UTF8Encoding]::new($false);[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
 # Match Management-Bridge: detached worker must not inherit caller pipes.
 Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class MrasimRenewalHandles {
 [DllImport("kernel32.dll")] public static extern IntPtr GetStdHandle(int id);
 [DllImport("kernel32.dll")] public static extern bool SetHandleInformation(IntPtr handle,uint mask,uint flags);
}
'@
 foreach($streamId in @(-10,-11,-12)){
  $handle=[MrasimRenewalHandles]::GetStdHandle($streamId)
  if($handle -ne [IntPtr]::Zero -and $handle -ne [IntPtr]::new(-1)){[void][MrasimRenewalHandles]::SetHandleInformation($handle,1,0)}
 }
 try{
  $script:RenewalPhase='JSON_INPUT'
  $reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.UTF8Encoding]::new($false),$true)
  try{$raw=$reader.ReadToEnd().Trim([char]0xFEFF)}finally{$reader.Dispose()}
  if([Text.Encoding]::UTF8.GetByteCount($raw) -gt 65536 -or $raw.TrimStart() -notmatch '^\{'){throw 'Invalid request object'}
  $request=$raw|ConvertFrom-Json
  $result=Invoke-BranchRenewalAction $Action $request
  [Console]::WriteLine((@{ok=$true;data=$result}|ConvertTo-Json -Depth 10 -Compress));exit 0
 }catch{[Console]::WriteLine((@{ok=$false;phase=$script:RenewalPhase;message='تعذر التحقق من التفويض المحلي؛ البيانات محفوظة والخدمات لم تُفعّل.'}|ConvertTo-Json -Compress));exit 1}
}

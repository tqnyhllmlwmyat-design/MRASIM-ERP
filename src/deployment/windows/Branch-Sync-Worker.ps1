param(
 [Parameter(Mandatory=$true)][string]$InstallRoot,
 [Parameter(Mandatory=$true)][string]$DataRoot,
 [Parameter(Mandatory=$true)][ValidateSet('Start','Stop','Run')][string]$Mode
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
. "$PSScriptRoot\Branch-Sync-Lifecycle.ps1"
$root=Resolve-BranchSyncRoot $DataRoot
$install=(Get-Item -LiteralPath ([IO.Path]::GetFullPath($InstallRoot)) -Force).FullName
if(![string]::Equals([IO.Path]::GetFullPath($PSCommandPath),(Join-Path $install 'deployment\windows\Branch-Sync-Worker.ps1'),[StringComparison]::OrdinalIgnoreCase)){throw 'Worker installation path mismatch'}
$storage=Join-Path $root 'storage'
$stop=Join-Path $root '.branch-sync-stop'
$php=Join-Path $install 'runtime\php\php.exe'
$cli=Join-Path $install 'bin\branch-sync-worker.php'
$mysql=Join-Path $install 'runtime\mysql\bin\mysqld.exe'
function Test-BranchSyncBlocked([bool]$IncludeStop){
 if(!(Get-BranchSyncSafeItem (Join-Path $root 'installation.json'))){return $true}
 foreach($p in @("$root\installation.json.pending","$root\branch-seed.pending","$root\recovery.pending","$root\server-cert.pending","$storage\.migration-quarantine")){
  if(Get-BranchSyncSafeItem $p){return $true}
 }
 return ($IncludeStop -and [bool](Get-BranchSyncSafeItem $stop))
}
function Test-BranchSyncDatabaseOwner {
 $listeners=@(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue)
 if(!$listeners.Count){return $false}
 foreach($l in $listeners){
  if($l.LocalAddress -ne '127.0.0.1'){return $false}
  $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)" -ErrorAction SilentlyContinue
  if(!$p.ExecutablePath -or ![string]::Equals([IO.Path]::GetFullPath($p.ExecutablePath),$mysql,[StringComparison]::OrdinalIgnoreCase)){return $false}
 }
 return $true
}
function Test-BranchSyncPrivateAcl([string]$Path,[bool]$RequireProtected){
 try{
  $acl=Get-Acl -LiteralPath $Path
  if($RequireProtected -and !$acl.AreAccessRulesProtected){return $false}
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $allow=@($sid,'S-1-5-18','S-1-5-32-544')
  foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
   if($rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and $rule.IdentityReference.Value -notin $allow){return $false}
  }
  return $true
 }catch{return $false}
}
function Invoke-BranchSyncTick([string]$Tick){
 # Check the managed port owner before even unlocking its DPAPI password.
 if((Test-BranchSyncBlocked ($Tick -eq 'once')) -or !(Test-BranchSyncDatabaseOwner)){return 10}
 $st=Get-Item -LiteralPath $storage -Force
 if(!$st.PSIsContainer -or ($st.Attributes -band [IO.FileAttributes]::ReparsePoint)){return 10}
 $secret=Get-BranchSyncSafeItem (Join-Path $root 'database.dpapi')
 if(!$secret -or !(Get-BranchSyncSafeItem $php) -or !(Get-BranchSyncSafeItem $cli)){return 10}
 if(!(Test-BranchSyncPrivateAcl $root $true) -or !(Test-BranchSyncPrivateAcl $storage $false) -or !(Test-BranchSyncPrivateAcl $secret.FullName $false)){return 10}
 $secure=$null
 try{
  $secure=Get-Content -LiteralPath $secret.FullName | ConvertTo-SecureString
  $env:MRASIM_DB_PASSWORD=[Net.NetworkCredential]::new('',$secure).Password
  Remove-Item Env:MRASIM_APP_KEY -ErrorAction SilentlyContinue
  $env:PHPRC=Join-Path $install 'runtime\php'
  $env:MRASIM_STORAGE=$storage
  $env:MRASIM_DB_DSN='mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4'
  $env:MRASIM_DB_USER='mrasim_app'
  $env:MRASIM_MAIL_ENABLED='0';$env:MRASIM_DEMO='0';$env:MRASIM_TRUST_PROXY='0'
  # No credentials on command line and no private exception/body/log output.
  & $php '-d' 'display_errors=0' '-d' 'log_errors=0' '-d' 'error_reporting=0' $cli $Tick *> $null
  return [int]$LASTEXITCODE
 }catch{return 10}finally{
  Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
  if($secure){$secure.Dispose()}
 }
}
# Parent server calls Start or Stop while holding the lifecycle file lock.
# Run also obtains the independent lifetime lock; duplicate invocations exit
# before unlocking a database credential. Stop does not kill an active batch.
if($Mode -eq 'Stop'){
 $prior=Get-BranchSyncSafeItem $stop
 if(!$prior){
  $f=[IO.File]::Open($stop,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read)
  try{$b=[Text.Encoding]::ASCII.GetBytes("Stop requested.");$f.Write($b,0,$b.Length);$f.Flush($true)}finally{$f.Dispose()}
 }
 for($i=0;$i -lt 120;$i++){
  $lease=Open-BranchSyncFileLock $root '.branch-sync-worker.lock'
  if($lease){$lease.Dispose();return}
  Start-Sleep -Milliseconds 250
 }
 throw 'Automatic sync is still draining; services were not stopped. Retry safely.'
}
if($Mode -eq 'Start'){
 # If an instance is already healthy, never start a duplicate or clear a
 # pending stop request. New worker only after verified active probe.
 $lease=Open-BranchSyncFileLock $root '.branch-sync-worker.lock'
 if(!$lease){return}
 $lease.Dispose()
 $code=Invoke-BranchSyncTick 'probe'
 for($i=0;$code -eq 22 -and $i -lt 3;$i++){Start-Sleep -Milliseconds 500;$code=Invoke-BranchSyncTick 'probe'}
 if($code -ne 0){return}
 if(Get-BranchSyncSafeItem $stop){Remove-Item -LiteralPath $stop}
 $args='-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "'+$PSCommandPath+'" -InstallRoot "'+$install+'" -DataRoot "'+$root+'" -Mode Run'
 # Avoid inheriting the parent server's unlocked credential into the new
 # supervisor. Each pass obtains only its own short-lived DPAPI credential.
 Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
 Start-Process "$PSHOME\powershell.exe" -ArgumentList $args -WindowStyle Hidden
 return
}
Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
$lifetime=Open-BranchSyncFileLock $root '.branch-sync-worker.lock'
if(!$lifetime){return}
try{
 while(!(Test-BranchSyncBlocked $true)){
  $code=Invoke-BranchSyncTick 'once'
  $wait=switch($code){0{10};20{3};21{30};22{5};default{0}}
  if($wait -le 0){break}
  for($i=0;$i -lt $wait -and !(Test-BranchSyncBlocked $true);$i++){Start-Sleep -Seconds 1}
 }
}finally{$lifetime.Dispose()}

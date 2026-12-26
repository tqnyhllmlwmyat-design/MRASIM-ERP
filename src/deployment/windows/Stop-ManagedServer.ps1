param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$DataRoot)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
$root=(Resolve-Path $InstallRoot).Path.TrimEnd('\')
. "$PSScriptRoot\Branch-Sync-Lifecycle.ps1"
$branchLifecycle=Open-BranchSyncLifecycle $DataRoot
try {
# Stop new outgoing batches and wait for cooperative worker release before
# shutting down HTTP or draining the application's shared maintenance lock.
& "$PSScriptRoot\Branch-Sync-Worker.ps1" -InstallRoot $InstallRoot -DataRoot $DataRoot -Mode Stop
function ManagedProcesses([string]$name){
 @(Get-CimInstance Win32_Process -Filter "Name='$name'" -ErrorAction Stop | Where-Object {$_.ExecutablePath -and $_.ExecutablePath.StartsWith($root+'\runtime\',[StringComparison]::OrdinalIgnoreCase)})
}
# Stop entry point before draining PHP; never force-kill MySQL.
foreach($p in (ManagedProcesses 'caddy.exe')){Stop-Process -Id $p.ProcessId -ErrorAction Stop;Wait-Process -Id $p.ProcessId -Timeout 15 -ErrorAction SilentlyContinue}
# Wait for the application's cooperative maintenance lock to become available.
$env:PHPRC="$root\runtime\php";$env:MRASIM_STORAGE="$DataRoot\storage"
& "$root\runtime\php\php.exe" "$root\bin\drain-before-stop.php"
if($LASTEXITCODE -ne 0){throw 'توجد عمليات قيد التنفيذ. لم يتم إيقاف قاعدة البيانات؛ أعد المحاولة.'}
foreach($p in (ManagedProcesses 'php-cgi.exe')){Stop-Process -Id $p.ProcessId -ErrorAction Stop;Wait-Process -Id $p.ProcessId -Timeout 15 -ErrorAction SilentlyContinue}
$running=@(ManagedProcesses 'mysqld.exe')
if($running.Count){
 $listeners=@(Get-NetTCPConnection -State Listen -LocalPort 43306 -ErrorAction SilentlyContinue)
 if(!$listeners.Count -or @($listeners|Where-Object {$_.OwningProcess -notin $running.ProcessId}).Count){throw 'تعذر التحقق من هوية خادم قاعدة البيانات.'}
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$DataRoot\root.dpapi"|ConvertTo-SecureString)).Password
 try{
  & "$root\runtime\mysql\bin\mysqladmin.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u root shutdown
  if($LASTEXITCODE -ne 0){throw 'فشل إيقاف MySQL بصورة آمنة.'}
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 foreach($p in $running){Wait-Process -Id $p.ProcessId -Timeout 30 -ErrorAction SilentlyContinue}
 if(@(ManagedProcesses 'mysqld.exe').Count){throw 'MySQL ما زال قيد التشغيل؛ لم يُسمح بالتحديث.'}
}
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object {$_.CommandLine -and $_.CommandLine.Contains($root+'\deployment\windows\Discovery.ps1') -and $_.CommandLine.Contains('-Listen')} | ForEach-Object {Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue}
if(@(ManagedProcesses 'caddy.exe').Count -or @(ManagedProcesses 'php-cgi.exe').Count){throw 'ما زالت خدمات مراسيم تعمل.'}

}finally{$branchLifecycle.Dispose()}

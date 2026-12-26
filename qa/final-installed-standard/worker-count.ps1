param([switch]$SelfTest)
$ErrorActionPreference='Stop'
function Get-BranchWorkerRole([string]$Name,[string]$CommandLine){
 if($Name -ieq 'php.exe' -and $CommandLine -match '(?i)branch-sync-worker\.php'){
  if($CommandLine -match '(?i)branch-sync-worker\.php["'']?\s+(probe|once)(?:\s|$)'){return $Matches[1].ToLowerInvariant()}
  return 'unknown'
 }
 if($Name -in @('powershell.exe','pwsh.exe') -and $CommandLine -match '(?i)Branch-Sync-Worker\.ps1'){
  if($CommandLine -match '(?i)-Mode\s+["'']?(Run|Start|Stop)["'']?(?:\s|$)'){return $Matches[1].ToLowerInvariant()}
  return 'unknown'
 }
 return $null
}
if($SelfTest){
 $fixtures=@(
  @{name='php.exe';cmd='"C:\Program Files\MRASIM\runtime\php\php.exe" -d display_errors=0 "C:\Program Files\MRASIM\bin\branch-sync-worker.php" probe';expected='probe'},
  @{name='php.exe';cmd='"php.exe" "C:\Program Files\MRASIM\bin\branch-sync-worker.php" once';expected='once'},
  @{name='powershell.exe';cmd='powershell.exe -File "C:\Program Files\MRASIM\deployment\windows\Branch-Sync-Worker.ps1" -InstallRoot "C:\Program Files\MRASIM" -Mode Run';expected='run'},
  @{name='powershell.exe';cmd='powershell.exe -File "C:\Program Files\MRASIM\deployment\windows\Branch-Sync-Worker.ps1" -Mode Start';expected='start'},
  @{name='powershell.exe';cmd='powershell.exe -File "C:\Program Files\MRASIM\deployment\windows\Branch-Sync-Worker.ps1" -Mode Stop';expected='stop'},
  @{name='php.exe';cmd='php.exe branch-sync-worker.php unexpected';expected='unknown'},
  @{name='powershell.exe';cmd='powershell.exe -File worker-count.ps1';expected=$null}
 )
 foreach($fixture in $fixtures){$actual=Get-BranchWorkerRole $fixture.name $fixture.cmd;if($actual -ne $fixture.expected){throw 'Worker role classifier regression'}}
 Write-Output '7 synthetic role classifier checks passed'
 exit
}
$self=$PID
$counts=[ordered]@{probe=0;once=0;run=0;start=0;stop=0;unknown=0}
foreach($proc in @(Get-CimInstance Win32_Process | Where-Object {$_.ProcessId -ne $self -and $_.Name -in @('php.exe','powershell.exe','pwsh.exe')})){
 $role=Get-BranchWorkerRole $proc.Name ([string]$proc.CommandLine)
 if($role){$counts[$role]++}
}
# Never expose command lines, usernames, process IDs, or paths. Only role counts.
$counts|ConvertTo-Json -Compress

# Engineering only: exact Build41 installed runtime, source correction tested without package construction.
# Never count this as installed new candidate or visible GUI acceptance.
param([Parameter(Mandatory=$true)][string]$ReportDirectory)
$ErrorActionPreference='Stop'
$root=Join-Path $env:ProgramFiles 'MRASIM'
$native=Join-Path $root 'deployment\windows'
$runtime=Join-Path $root 'runtime'
$src=(Resolve-Path "$PSScriptRoot\..\src\deployment\windows").Path
foreach($file in @('Prepare-Offline.ps1','Runtime-FileSha256.ps1')){
 Copy-Item -LiteralPath (Join-Path $src $file) -Destination (Join-Path $native ('source-test-'+$file))
}
# Test-only separate installed source file; helper filename is exact product dependency.
Copy-Item -LiteralPath (Join-Path $src 'Runtime-FileSha256.ps1') -Destination (Join-Path $native 'Runtime-FileSha256.ps1')
$prepare=Join-Path $native 'source-test-Prepare-Offline.ps1'
$attempt=[Guid]::NewGuid().ToString('N')
$runner=Join-Path $env:RUNNER_TEMP 'mrasim-corrected-preparation-child.ps1'
@'
param([string]$Prepare,[string]$InstallRoot,[string]$Attempt,[string]$Report)
$ErrorActionPreference='Stop'
$commandStatus=@{}
foreach($name in @('Get-FileHash','Get-Content','ConvertFrom-Json','Get-AuthenticodeSignature','Start-Process','Set-Content')){
 $cmd=Get-Command -Name $name -ErrorAction SilentlyContinue
 $commandStatus[$name]=[bool]$cmd
}
@{psVersion=$PSVersionTable.PSVersion.ToString();is64Bit=[Environment]::Is64BitProcess;modulePathEntryCount=@($env:PSModulePath -split ';'|Where-Object{$_}).Count;builtInUtilityModulePresent=(Test-Path (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Utility'));commandAvailable=$commandStatus}|ConvertTo-Json -Depth 4|Set-Content -LiteralPath $Report -Encoding UTF8
function Get-FileHash { throw 'QA forced Get-FileHash unavailable' }
& $Prepare -InstallRoot $InstallRoot -AttemptId $Attempt
'@|Set-Content -LiteralPath $runner -Encoding UTF8
$reportPath=Join-Path $ReportDirectory 'corrected-command-availability.json'
$ps=Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$proc=Start-Process -FilePath $ps -ArgumentList @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',('"'+$runner+'"'),'-Prepare',('"'+$prepare+'"'),'-InstallRoot',('"'+$root+'"'),'-Attempt',$attempt,'-Report',('"'+$reportPath+'"')) -PassThru
if(!$proc.WaitForExit(660000)){throw 'Corrected preparation timeout'}
$marker=Join-Path $runtime 'ready.json'
$m=if(Test-Path -LiteralPath $marker -PathType Leaf){Get-Content -Raw -LiteralPath $marker -Encoding UTF8|ConvertFrom-Json}else{$null}
$errorPath=Join-Path $root 'offline-setup-error.txt'
$errorText=if(Test-Path -LiteralPath $errorPath){Get-Content -Raw -LiteralPath $errorPath}else{''}
$safeError=([regex]::Replace($errorText,'[\x00-\x1f]+',' ')).Trim()
$safeError=$safeError.Replace($root,'[INSTALL_ROOT]').Replace($env:RUNNER_TEMP,'[RUNNER_TEMP]')
$safeError=[regex]::Replace($safeError,'(?i)(https?://\S+|[A-Z]:\\[^;,"\r\n]+)','[LOCATION]')
$safeError=[regex]::Replace($safeError,'(?i)(token|secret|password|authorization)\s*[=:]\s*\S+','$1=[REDACTED]')
if($safeError.Length -gt 512){$safeError=$safeError.Substring(0,512)}
$log=Get-Content -LiteralPath (Join-Path $root 'offline-setup.log') -Raw
$stages=@([regex]::Matches($log,'MRASIM_STAGE\|([a-z]+)\|([A-Z]+)')|ForEach-Object{$_.Groups[1].Value+':'+$_.Groups[2].Value})
$valid=($proc.ExitCode -eq 0 -and $m -and $m.attemptId -ceq $attempt -and $m.source -ceq 'bundled offline QA runtime' -and $m.networkDownload -eq $false -and (Test-Path -LiteralPath (Join-Path $native 'MRASIM.Desktop.exe') -PathType Leaf))
@{scope='ENGINEERING_PINNED_RUNTIME_CORRECTED_SOURCE_NOT_UI_ACCEPTANCE';actualOriginalBuildRun=51891172823;forcedGetFileHashUnavailable=$true;correctedPrepareExitCode=$proc.ExitCode;currentMarkerValid=[bool]$valid;stageMarkers=$stages;safeSystemException=$safeError;vcInstallerExitCode=if($m){$m.vcInstallerExitCode}else{$null}}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $ReportDirectory 'corrected-preparation-result.json') -Encoding UTF8
if(!$valid){throw 'Actual source-corrected preparation did not produce valid current runtime marker; sanitized report retained'}
Write-Host 'PASS actual exact bundled runtime preparation with Get-FileHash unavailable, current marker verified'

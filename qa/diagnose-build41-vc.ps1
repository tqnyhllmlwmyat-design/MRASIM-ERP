param([Parameter(Mandatory=$true)][string]$Installer,[Parameter(Mandatory=$true)][string]$Report)
$ErrorActionPreference='Stop'
# Engineering only: invoke exact same installed engine switches/destination as product host.
# Do not claim this unattended run as GUI or acceptance evidence.
if((Get-FileHash -LiteralPath $Installer -Algorithm SHA256).Hash.ToLowerInvariant() -ne '7ab6dc5cd4db8122966e5e41ea2f4cea96753e168b4b172eaeb1ed1713db3ea9'){throw 'Unpinned diagnostic installer'}
$root=Join-Path $env:ProgramFiles 'MRASIM'
if(Test-Path -LiteralPath $root){throw 'Disposable runner destination was not empty'}
$engineLog=Join-Path $env:RUNNER_TEMP 'mrasim-original-engine.log'
New-Item -ItemType Directory -Force (Split-Path $Report)|Out-Null
$started=[DateTime]::UtcNow
$proc=Start-Process -FilePath $Installer -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="'+$root+'"'),('/LOG="'+$engineLog+'"')) -PassThru
if(!$proc.WaitForExit(540000)){throw 'Original engine prerequisite diagnosis timed out'}
$offline=Join-Path $root 'offline-setup.log';$errorFile=Join-Path $root 'offline-setup-error.txt';$vcLog=Join-Path $root 'vc-redist-install.log'
$off=if(Test-Path -LiteralPath $offline){Get-Content -Raw -LiteralPath $offline}else{''}
$err=if(Test-Path -LiteralPath $errorFile){Get-Content -Raw -LiteralPath $errorFile}else{''}
$engine=if(Test-Path -LiteralPath $engineLog){Get-Content -Raw -LiteralPath $engineLog}else{''}
$vcText=if(Test-Path -LiteralPath $vcLog){Get-Content -Raw -LiteralPath $vcLog}else{''}
$vcExit=@([regex]::Matches($off,'Visual C\+\+ installer exit code: (-?\d+)')|ForEach-Object{[int64]$_.Groups[1].Value})
$validation=@([regex]::Matches($engine,'Offline validation exit code: (-?\d+)')|ForEach-Object{[int]$_.Groups[1].Value})
$stages=@([regex]::Matches($off,'MRASIM_STAGE\|([a-z]+)\|([A-Z]+)')|ForEach-Object{$_.Groups[1].Value+':'+$_.Groups[2].Value})
$errorClass=switch -Regex ($err) {
 '^Incomplete Visual C\+\+ prerequisite' {'VC_INCOMPLETE';break}
 '^Visual C\+\+ prerequisite SHA-256 mismatch' {'VC_DIGEST_MISMATCH';break}
 '^Visual C\+\+ installer timed out' {'VC_TIMEOUT';break}
 '^Visual C\+\+ installation failed: -?\d+' {'VC_INSTALLER_EXIT';break}
 '^$' {'NONE';break}
 default {'OTHER_UNCLASSIFIED';break}
}
$vc=Join-Path $root 'runtime\prerequisites\vc_redist.x64.exe'
$meta=Join-Path $root 'runtime\prerequisites\vc-redist.json'
$actualHash=if(Test-Path -LiteralPath $vc -PathType Leaf){(Get-FileHash -LiteralPath $vc -Algorithm SHA256).Hash.ToLowerInvariant()}else{$null}
$expectedHash=if(Test-Path -LiteralPath $meta -PathType Leaf){(Get-Content -Raw -LiteralPath $meta|ConvertFrom-Json).sha256.ToLowerInvariant()}else{$null}
$registries=@('HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64','HKLM:\SOFTWARE\WOW6432Node\Microsoft\VisualStudio\14.0\VC\Runtimes\x64')
$reg=@(foreach($key in $registries){$v=Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue;if($v){@{installed=$v.Installed;version=$v.Version;major=$v.Major;minor=$v.Minor;build=$v.Bld}}})
# This runner contains only the synthetic install. Capture bounded system exception text;
# never upload raw logs, environment values, or arbitrary application data.
$safeError=([regex]::Replace($err,'[\x00-\x1f]+',' ')).Trim()
$safeError=$safeError.Replace($root,'[INSTALL_ROOT]').Replace($env:RUNNER_TEMP,'[RUNNER_TEMP]')
$safeError=[regex]::Replace($safeError,'(?i)(https?://\S+|[A-Z]:\\[^;,"\r\n]+)','[LOCATION]')
$safeError=[regex]::Replace($safeError,'(?i)(token|secret|password|authorization)\s*[=:]\s*\S+','$1=[REDACTED]')
if($safeError.Length -gt 512){$safeError=$safeError.Substring(0,512)}
$reportData=@{safeSystemException=$safeError;scope='ENGINEERING_EXACT_BUILD41_NOT_UI_ACCEPTANCE';elapsedSeconds=([DateTime]::UtcNow-$started).TotalSeconds;sourceExeSha256='7ab6dc5cd4db8122966e5e41ea2f4cea96753e168b4b172eaeb1ed1713db3ea9';wrapperExit=$proc.ExitCode;offlineValidationExitCodes=$validation;vcInstallerExitCodes=$vcExit;stageMarkers=$stages;errorClass=$errorClass;offlineErrorPresent=(Test-Path -LiteralPath $errorFile);offlineLogPresent=(Test-Path -LiteralPath $offline);vcInstallLogPresent=(Test-Path -LiteralPath $vcLog);vcBurnErrorCodes=@([regex]::Matches($vcText,'(?i)(?:error|result|exit code):?\s*(0x[0-9a-f]{8})')|ForEach-Object{$_.Groups[1].Value.ToLowerInvariant()}|Select-Object -Unique);vcActualSha256=$actualHash;vcExpectedSha256=$expectedHash;vcRegistry=$reg;readyMarkerPresent=(Test-Path -LiteralPath (Join-Path $root 'runtime\ready.json') -PathType Leaf);desktopHostPresent=(Test-Path -LiteralPath (Join-Path $root 'deployment\windows\MRASIM.Desktop.exe') -PathType Leaf)}
$reportData|ConvertTo-Json -Depth 6|Set-Content -LiteralPath $Report -Encoding UTF8
$reportData|ConvertTo-Json -Depth 6|Write-Host
# Unknown raw error strings and logs intentionally remain in disposable runner.

# Engineering only: exact Build41 installed runtime, source correction tested without package construction.
# Never count this as installed new candidate or visible GUI acceptance.
param([Parameter(Mandatory=$true)][string]$ReportDirectory)
$ErrorActionPreference='Stop'
$root=Join-Path $env:ProgramFiles 'MRASIM'
$native=Join-Path $root 'deployment\windows'
$runtime=Join-Path $root 'runtime'
$src=(Resolve-Path "$PSScriptRoot\..\src\deployment\windows").Path
foreach($file in @('Prepare-Offline.ps1','Runtime-FileSha256.ps1','Runtime-Authenticode.ps1','Runtime-NativePowerShell.ps1')){
 Copy-Item -LiteralPath (Join-Path $src $file) -Destination (Join-Path $native ('source-test-'+$file))
}
# Test-only separate installed source file; helper filename is exact product dependency.
Copy-Item -LiteralPath (Join-Path $src 'Runtime-FileSha256.ps1') -Destination (Join-Path $native 'Runtime-FileSha256.ps1')
Copy-Item -LiteralPath (Join-Path $src 'Runtime-Authenticode.ps1') -Destination (Join-Path $native 'Runtime-Authenticode.ps1')
Copy-Item -LiteralPath (Join-Path $src 'Runtime-NativePowerShell.ps1') -Destination (Join-Path $native 'Runtime-NativePowerShell.ps1')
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
$moduleCandidates=@(Get-Module -ListAvailable -Name Microsoft.PowerShell.Security,Microsoft.PowerShell.Utility | ForEach-Object{@{name=$_.Name;version=$_.Version.ToString();nativeBuiltIn=$_.Path.StartsWith((Join-Path $PSHOME 'Modules'),[StringComparison]::OrdinalIgnoreCase)}})
@{moduleCandidates=$moduleCandidates;psVersion=$PSVersionTable.PSVersion.ToString();is64Bit=[Environment]::Is64BitProcess;modulePathEntryCount=@($env:PSModulePath -split ';'|Where-Object{$_}).Count;builtInUtilityModulePresent=(Test-Path (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Utility'));commandAvailable=$commandStatus}|ConvertTo-Json -Depth 4|Set-Content -LiteralPath $Report -Encoding UTF8
function Get-FileHash { throw 'QA forced Get-FileHash unavailable' }
. (Join-Path (Split-Path $Prepare) 'Runtime-FileSha256.ps1')
. (Join-Path (Split-Path $Prepare) 'Runtime-Authenticode.ps1')
$bundle=Join-Path $InstallRoot 'runtime\prerequisites\webview2-x64.exe'
$meta=Get-Content -LiteralPath (Join-Path $InstallRoot 'runtime\prerequisites\webview2-x64.json') -Raw -Encoding UTF8|ConvertFrom-Json
if((Get-MrasimRuntimeFileSha256 -LiteralPath $bundle) -ne $meta.sha256){throw 'Exact bundled signature test source digest differs'}
$fakeRoot=Join-Path $env:TEMP ('mrasim-fake-signature-module-'+[Guid]::NewGuid().ToString('N'))
$fake=Join-Path $fakeRoot 'Microsoft.PowerShell.Security';[IO.Directory]::CreateDirectory($fake)|Out-Null
[IO.File]::WriteAllText((Join-Path $fake 'Microsoft.PowerShell.Security.psm1'),"throw 'Untrusted synthetic module loaded'")
$prior=$env:PSModulePath;$env:PSModulePath=$fakeRoot+';'+$prior
try {
 $contaminated=$env:PSModulePath
 $sig=Get-MrasimTrustedAuthenticodeSignature -LiteralPath $bundle
 if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Microsoft Corporation'){throw 'Actual exact signed bundled WebView prerequisite invalid'}
 if($env:PSModulePath -cne $contaminated){throw 'Original process module path not restored'}
 $tampered=Join-Path $fakeRoot 'tampered-webview.exe'
 Copy-Item -LiteralPath $bundle -Destination $tampered
 $stream=[IO.File]::Open($tampered,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
 try{$stream.Position=4096;$byte=$stream.ReadByte();$stream.Position=4096;$stream.WriteByte([byte]($byte -bxor 1));$stream.Flush($true)}finally{$stream.Dispose()}
 $bad=Get-MrasimTrustedAuthenticodeSignature -LiteralPath $tampered
 if($bad.Status -eq 'Valid' -or (Get-MrasimRuntimeFileSha256 -LiteralPath $tampered) -eq $meta.sha256){throw 'Tampered signed bundle accepted'}
 @{exactBundledSha256=$meta.sha256;realSignatureStatus=[string]$sig.Status;microsoftSignerConfirmed=$true;tamperedSignatureStatus=[string]$bad.Status;tamperedDigestRejected=$true;contaminatedModulePathIgnored=$true;priorModulePathRestored=$true}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path (Split-Path $Report) 'corrected-bundle-signature-proof.json') -Encoding UTF8
}finally{$env:PSModulePath=$prior;[IO.Directory]::Delete($fakeRoot,$true)}
exit 0
'@|Set-Content -LiteralPath $runner -Encoding UTF8
$reportPath=Join-Path $ReportDirectory 'corrected-command-availability.json'
$ps=Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$proc=Start-Process -FilePath $ps -ArgumentList @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',('"'+$runner+'"'),'-Prepare',('"'+$prepare+'"'),'-InstallRoot',('"'+$root+'"'),'-Attempt',$attempt,'-Report',('"'+$reportPath+'"')) -PassThru
if(!$proc.WaitForExit(180000) -or $proc.ExitCode -ne 0){throw 'Actual pinned signature/command diagnostic failed'}
# The diagnostic intentionally loads the wrong Utility module to reproduce
# the prior fault. Product bootstrap now rightly refuses already-loaded
# conflicting modules. Exercise corrected Prep in a NEW native process.
$freshRunner=Join-Path $env:RUNNER_TEMP 'mrasim-corrected-preparation-fresh-child.ps1'
@'
param([string]$Prepare,[string]$InstallRoot,[string]$Attempt,[string]$ObservedModulePath)
$ErrorActionPreference='Stop'
# Recreate actual observed inherited PS7 module list before any cmdlet.
$env:PSModulePath=$ObservedModulePath
function Get-FileHash { throw 'QA forced Get-FileHash unavailable' }
& $Prepare -InstallRoot $InstallRoot -AttemptId $Attempt
exit $LASTEXITCODE
'@|Set-Content -LiteralPath $freshRunner -Encoding UTF8
$errorPath=Join-Path $root 'offline-setup-error.txt'
$oldError=if(Test-Path -LiteralPath $errorPath){Get-Item -LiteralPath $errorPath}else{$null}
$oldErrorHash=if($oldError){(Get-FileHash -LiteralPath $errorPath -Algorithm SHA256).Hash}else{$null}
$nativeModules=[IO.Path]::Combine([IO.Path]::GetDirectoryName($ps),'Modules')
$observed=[IO.Path]::Combine($PSHOME,'Modules')+';'+$nativeModules
$start=[Diagnostics.ProcessStartInfo]::new($ps)
$start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
$start.EnvironmentVariables['PSModulePath']=$observed
foreach($arg in @('-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',$freshRunner,'-Prepare',$prepare,'-InstallRoot',$root,'-Attempt',$attempt,'-ObservedModulePath',$observed)){[void]$start.ArgumentList.Add($arg)}
$proc=[Diagnostics.Process]::Start($start)
$o=$proc.StandardOutput.ReadToEndAsync();$e=$proc.StandardError.ReadToEndAsync()
if(!$proc.WaitForExit(660000)){$proc.Kill();throw 'Corrected fresh preparation timeout'}
$childError=$e.GetAwaiter().GetResult();$null=$o.GetAwaiter().GetResult()
$marker=Join-Path $runtime 'ready.json'
$m=if(Test-Path -LiteralPath $marker -PathType Leaf){Get-Content -Raw -LiteralPath $marker -Encoding UTF8|ConvertFrom-Json}else{$null}
$errorPath=Join-Path $root 'offline-setup-error.txt'
$newError=if(Test-Path -LiteralPath $errorPath){Get-Item -LiteralPath $errorPath}else{$null}
$staleOriginalError=($oldError -and $newError -and $oldError.LastWriteTimeUtc -eq $newError.LastWriteTimeUtc -and $oldErrorHash -ceq (Get-FileHash -LiteralPath $errorPath -Algorithm SHA256).Hash)
$errorText=if($newError -and !$staleOriginalError){Get-Content -Raw -LiteralPath $errorPath}else{$childError}
$safeError=([regex]::Replace($errorText,'[\x00-\x1f]+',' ')).Trim()
$safeError=$safeError.Replace($root,'[INSTALL_ROOT]').Replace($env:RUNNER_TEMP,'[RUNNER_TEMP]')
$safeError=[regex]::Replace($safeError,'(?i)(https?://\S+|[A-Z]:\\[^;,"\r\n]+)','[LOCATION]')
$safeError=[regex]::Replace($safeError,'(?i)(token|secret|password|authorization)\s*[=:]\s*\S+','$1=[REDACTED]')
if($safeError.Length -gt 512){$safeError=$safeError.Substring(0,512)}
$log=Get-Content -LiteralPath (Join-Path $root 'offline-setup.log') -Raw
$stages=@([regex]::Matches($log,'MRASIM_STAGE\|([a-z]+)\|([A-Z]+)')|ForEach-Object{$_.Groups[1].Value+':'+$_.Groups[2].Value})
$valid=($proc.ExitCode -eq 0 -and $m -and $m.attemptId -ceq $attempt -and $m.source -ceq 'bundled offline QA runtime' -and $m.networkDownload -eq $false -and (Test-Path -LiteralPath (Join-Path $native 'MRASIM.Desktop.exe') -PathType Leaf))
@{scope='ENGINEERING_PINNED_RUNTIME_CORRECTED_SOURCE_NOT_UI_ACCEPTANCE';actualOriginalBuildRun=51891172823;forcedGetFileHashUnavailable=$true;freshNativeProcess=$true;staleOriginalErrorPreserved=[bool]$staleOriginalError;correctedPrepareExitCode=$proc.ExitCode;currentMarkerValid=[bool]$valid;stageMarkers=$stages;safeSystemException=$safeError;vcInstallerExitCode=if($m){$m.vcInstallerExitCode}else{$null}}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $ReportDirectory 'corrected-preparation-result.json') -Encoding UTF8
if(!$valid){throw 'Actual source-corrected preparation did not produce valid current runtime marker; sanitized report retained'}
Write-Host 'PASS actual exact bundled runtime preparation with Get-FileHash unavailable, current marker verified'

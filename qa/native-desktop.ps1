param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$Sdk,[Parameter(Mandatory=$true)][string]$Report)
$ErrorActionPreference='Stop'
$qa=Join-Path $InstallRoot 'deployment\desktop-qa'
Copy-Item (Join-Path $InstallRoot 'deployment\windows') $qa -Recurse
& "$PSScriptRoot\..\src\deployment\windows\Build-DesktopHost.ps1" -SdkDirectory $Sdk -OutputDirectory $qa -Qa
$previous=$env:MRASIM_QA_REPORT
$previousLocal=$env:LOCALAPPDATA
$previousWebView=$env:WEBVIEW2_USER_DATA_FOLDER
$profile=Join-Path $env:RUNNER_TEMP ('mrasim-native-wizard-qa-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $profile -ErrorAction Stop|Out-Null
$env:MRASIM_QA_REPORT=$Report
# The installed shortcut test deliberately uses the real profile. An already
# configured profile correctly redirects from setup to login, so it cannot
# satisfy a fresh-wizard assertion. Isolate BOTH the bridge and WebView data.
$env:LOCALAPPDATA=$profile
$env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $profile 'WebView2'
try{
 $bridge=Join-Path $qa 'Setup-Bridge.ps1'
 $nativePs=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
 $statusWire=& $nativePs -NoProfile -STA -ExecutionPolicy RemoteSigned -File $bridge -Action status
 if($LASTEXITCODE -ne 0){throw 'Fresh-profile native status preflight failed'}
 $status=($statusWire -join '')|ConvertFrom-Json
 if($status.kind -ne 'result' -or !$status.data.runtimeReady -or $status.data.configured -or $status.data.preparedBranchIdentity -or $status.data.branchPreparationBlocked -or !$status.data.branchPreparationEligible){throw 'Fresh-profile status unexpectedly configured or not ready'}
 @{runtimeReady=$true;configured=$false;isolatedProfile=$true}|ConvertTo-Json|Set-Content -Encoding UTF8 ($Report+'.profile.json')
 Write-Host 'PASS native wizard QA uses fresh unconfigured profile, not the installed organization'
 $app=Start-Process (Join-Path $qa 'MRASIM.Desktop.exe') -PassThru
 if(!$app.WaitForExit(120000)){$app.Kill();throw 'Native WebView2 test timed out'}
 if($app.ExitCode -ne 0 -or !(Test-Path $Report)){
  if(Test-Path $Report){$result=Get-Content -Raw -Encoding UTF8 $Report|ConvertFrom-Json;throw ('Native WebView2 test failed: '+$result.error)}
  throw ('Native WebView2 exited without a fresh wizard report; exit code '+$app.ExitCode)
 }
 $result=Get-Content -Raw -Encoding UTF8 $Report|ConvertFrom-Json
 if(!$result.nativeWebView2 -or !$result.actualStatusBridge -or !$result.wizardVisible){throw 'Native WebView2 report failed'}
 if(!(Test-Path ($Report+'.png') -PathType Leaf)){throw 'Native WebView2 wizard screenshot missing'}
 Write-Host 'PASS actual WebView2 fresh wizard and native status bridge'
}finally{
 $env:MRASIM_QA_REPORT=$previous
 $env:LOCALAPPDATA=$previousLocal
 $env:WEBVIEW2_USER_DATA_FOLDER=$previousWebView
}

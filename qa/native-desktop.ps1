param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$Sdk,[Parameter(Mandatory=$true)][string]$Report)
$ErrorActionPreference='Stop'
$qa=Join-Path $InstallRoot 'deployment\desktop-qa'
Copy-Item (Join-Path $InstallRoot 'deployment\windows') $qa -Recurse
& "$PSScriptRoot\..\src\deployment\windows\Build-DesktopHost.ps1" -SdkDirectory $Sdk -OutputDirectory $qa -Qa
$previous=$env:MRASIM_QA_REPORT
$env:MRASIM_QA_REPORT=$Report
try{
 $app=Start-Process (Join-Path $qa 'MRASIM.Desktop.exe') -PassThru
 if(!$app.WaitForExit(60000)){$app.Kill();throw 'Native WebView2 test timed out'}
 if($app.ExitCode -ne 0 -or !(Test-Path $Report)){throw 'Native WebView2 test failed'}
 $result=Get-Content -Raw $Report|ConvertFrom-Json
 if(!$result.nativeWebView2 -or !$result.actualStatusBridge -or !$result.wizardVisible){throw 'Native WebView2 report failed'}
}finally{$env:MRASIM_QA_REPORT=$previous}

param([Parameter(Mandatory=$true)][string]$Runtime,[Parameter(Mandatory=$true)][string]$ReportDirectory)
$ErrorActionPreference='Stop'
$source=Join-Path $env:GITHUB_WORKSPACE 'src\deployment\windows'
$output=Join-Path $env:RUNNER_TEMP 'MRASIM-QA-WebInstaller.exe'
$install=Join-Path $env:RUNNER_TEMP 'mrasim-native-installer-acceptance'
$report=Join-Path $ReportDirectory 'native-installer.json'
$env:MRASIM_QA_INSTALL_DIR=$install
$env:MRASIM_QA_INSTALL_REPORT=$report
try{
 & "$source\Build-InstallerHost.ps1" -RuntimeDirectory $Runtime -Engine "$source\output\MRASIM.Engine.exe" -Output $output -Qa
 $process=Start-Process $output -PassThru
 if(!$process.WaitForExit(720000)){$process.Kill();throw 'Native installer acceptance timed out'}
 if($process.ExitCode -ne 0 -or !(Test-Path $report)){throw 'Native installer acceptance failed'}
 $result=Get-Content -Raw -Encoding UTF8 $report|ConvertFrom-Json
 if(!$result.nativeInstallerRendered -or !$result.realEngineInstalled -or !$result.runtimeReady){throw 'Native installer result incomplete'}
}finally{
 Remove-Item Env:MRASIM_QA_INSTALL_DIR,Env:MRASIM_QA_INSTALL_REPORT -ErrorAction SilentlyContinue
 if(Test-Path "$install\unins000.exe"){Start-Process "$install\unins000.exe" -ArgumentList '/VERYSILENT /NORESTART' -Wait}
}

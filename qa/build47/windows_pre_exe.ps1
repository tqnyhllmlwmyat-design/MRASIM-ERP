param([Parameter(Mandatory=$true)][string]$Stage,[Parameter(Mandatory=$true)][string]$ReportDirectory)
$ErrorActionPreference='Stop'
$data=Join-Path $env:LOCALAPPDATA 'MRASIM'
if(Test-Path "$data\installation.json"){throw 'Fresh runner required'}
$payload=@{kind='INSTITUTION';mode='LOCAL';ip='127.0.0.1';endpoint='';key='';name='Build47 Native QA';branch='QA Branch';city='Taiz';owner='QA Owner';username='qaowner';password='Synthetic-native-2026!';confirm='Synthetic-native-2026!';logo='';customers=$true;suppliers=$true;cloudNew=$false}
$native=Join-Path $Stage 'deployment\windows'
$start=New-Object Diagnostics.ProcessStartInfo
$start.FileName=Join-Path $PSHOME 'powershell.exe'
$start.Arguments='-NoProfile -ExecutionPolicy RemoteSigned -File "'+(Join-Path $native 'Setup-Bridge.ps1')+'" -Action provision'
$start.UseShellExecute=$false
$start.RedirectStandardInput=$true
$start.RedirectStandardOutput=$true
$start.RedirectStandardError=$true
$start.CreateNoWindow=$true
$p=[Diagnostics.Process]::Start($start)
$p.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress));$p.StandardInput.Close()
$output=$p.StandardOutput.ReadToEndAsync();$err=$p.StandardError.ReadToEndAsync()
if(!$p.WaitForExit(900000)){$p.Kill();throw 'Provisioning timed out'}
$lines=@($output.GetAwaiter().GetResult() -split "\r?\n"|Where-Object {$_}|ForEach-Object {$_|ConvertFrom-Json})
$lines|Select-Object kind,stage|ConvertTo-Json|Set-Content -Encoding UTF8 "$ReportDirectory\native-provision-stages.json"
if($p.ExitCode -ne 0 -or $lines.kind -contains 'error' -or $lines.kind -notcontains 'result'){throw ('Native provisioning failed: '+(($lines|Where-Object kind -eq 'error').message -join '; '))}
foreach($stageName in @('prepare','database','identity','server','android')){
 if($lines.stage -notcontains $stageName){throw "Missing actual native progress stage: $stageName"}
}
$settings=Join-Path $data 'installation.json'
if(!(Test-Path $settings)){throw 'Missing actual provisioned identity'}
$session=Invoke-RestMethod 'http://127.0.0.1:43789/api.php?r=session' -TimeoutSec 30
if(!$session.ok){throw 'Provisioned runtime did not respond'}
& "$PSScriptRoot\..\test-android-identities.ps1" -InstallRoot $Stage -Settings $settings -OutputDirectory (Join-Path $ReportDirectory 'android-identity')

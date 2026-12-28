param([Parameter(Mandatory=$true)][string]$Stage,[Parameter(Mandatory=$true)][string]$ReportDirectory)
$ErrorActionPreference='Stop'
$data=Join-Path $env:LOCALAPPDATA 'MRASIM'
if(Test-Path "$data\installation.json"){throw 'Fresh runner required'}
$payload=@{kind='INSTITUTION';mode='LOCAL';ip='127.0.0.1';endpoint='';key='';name='Build47 Native QA';branch='QA Branch';city='Taiz';owner='QA Owner';username='qaowner';password='Synthetic-native-2026!';confirm='Synthetic-native-2026!';logo='';customers=$true;suppliers=$true;cloudNew=$false}
$native=Join-Path $Stage 'deployment\windows'
$start=New-Object Diagnostics.ProcessStartInfo
$start.FileName=Join-Path $PSHOME 'powershell.exe'
$start.Arguments='-NoProfile -STA -ExecutionPolicy RemoteSigned -File "'+(Join-Path $native 'Setup-Bridge.ps1')+'" -Action provision'
$start.UseShellExecute=$false
$start.RedirectStandardInput=$true
$start.RedirectStandardOutput=$true
$start.RedirectStandardError=$true
$start.StandardOutputEncoding=[Text.Encoding]::UTF8
$start.StandardErrorEncoding=[Text.Encoding]::UTF8
$start.CreateNoWindow=$true
$p=[Diagnostics.Process]::Start($start)
$errTask=$p.StandardError.ReadToEndAsync()
$bytes=[Text.Encoding]::UTF8.GetBytes(($payload|ConvertTo-Json -Depth 8 -Compress))
$p.StandardInput.BaseStream.Write($bytes,0,$bytes.Length);$p.StandardInput.BaseStream.Flush();$p.StandardInput.BaseStream.Close()
# Use the proven terminal-message protocol instead of waiting for EOF on server subprocess handles.
$lines=@();$terminal=$false;$watch=[Diagnostics.Stopwatch]::StartNew()
try {
 while(!$terminal){
  $task=$p.StandardOutput.ReadLineAsync()
  $remaining=[int][Math]::Max(1,360000-$watch.ElapsedMilliseconds)
  if(!$task.Wait($remaining)){throw 'Native provisioning bridge timed out before terminal message'}
  $line=$task.GetAwaiter().GetResult()
  if($null -eq $line){break}
  if($line -notmatch '^\{'){continue}
  $message=$line|ConvertFrom-Json
  $lines+=@($message)
  if($message.kind -eq 'progress'){Write-Host ('Native provision stage: '+$message.stage)}
  if($message.kind -in @('result','error')){$terminal=$true}
 }
 if(!$p.WaitForExit(15000)){throw 'Native provisioning bridge did not exit after its terminal message'}
 if(!$terminal -or $p.ExitCode -ne 0 -or $lines.kind -contains 'error' -or $lines.kind -notcontains 'result'){throw ('Native provisioning failed: '+(($lines|Where-Object kind -eq 'error').message -join '; '))}
} finally {
 $lines|Select-Object kind,stage|ConvertTo-Json|Set-Content -Encoding UTF8 "$ReportDirectory\native-provision-stages.json"
 if(!$p.HasExited){$p.Kill()}
 $p.Dispose()
}
foreach($stageName in @('prepare','database','identity','server','android')){
 if($lines.stage -notcontains $stageName){throw "Missing actual native progress stage: $stageName"}
}
$settings=Join-Path $data 'installation.json'
if(!(Test-Path $settings)){throw 'Missing actual provisioned identity'}
$session=Invoke-RestMethod 'http://127.0.0.1:43789/api.php?r=session' -TimeoutSec 30
if(!$session.ok){throw 'Provisioned runtime did not respond'}
& "$PSScriptRoot\..\test-android-identities.ps1" -InstallRoot $Stage -Settings $settings -OutputDirectory (Join-Path $ReportDirectory 'android-identity')

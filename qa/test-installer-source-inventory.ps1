param([Parameter(Mandatory=$true)][string]$NativeRuntimeDirectory)
$ErrorActionPreference='Stop'
$root=(Resolve-Path 'src').Path
$script=Join-Path $root 'deployment\windows\Stage-InstallerSource.ps1'
if(!(Test-Path $script -PathType Leaf)){throw 'RED: deterministic installer source inventory/stager absent'}
. $script
$base=Join-Path $env:RUNNER_TEMP ('mrasim-stage-only-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $base|Out-Null
function Check([bool]$ok,[string]$label){if(!$ok){throw $label};Write-Host "PASS $label"}
function Reject([scriptblock]$action,[string]$label){$rejected=$false;try{& $action}catch{$rejected=$true};if(!$rejected){throw "Expected rejection: $label"};Write-Host "PASS $label"}
try{
 $inv=Read-MrasimInstallerInventory -SourceRoot $root
 $offline=Join-Path $base 'offline';$online=Join-Path $base 'online'
 Copy-MrasimInstallerSource -SourceRoot $root -StageRoot $offline -Mode Offline
 Copy-MrasimInstallerSource -SourceRoot $root -StageRoot $online -Mode Online
 Copy-MrasimInstallerNativeRuntime -SourceRoot $root -StageRoot $offline -RuntimeDirectory $NativeRuntimeDirectory
 Copy-MrasimInstallerNativeRuntime -SourceRoot $root -StageRoot $online -RuntimeDirectory $NativeRuntimeDirectory
 foreach($stage in @($offline,$online)){
  foreach($rel in @($inv.common)){
   Check ((Test-Path (Join-Path $stage $rel) -PathType Leaf) -and ((Get-FileHash (Join-Path $root $rel) -Algorithm SHA256).Hash -eq (Get-FileHash (Join-Path $stage $rel) -Algorithm SHA256).Hash)) "exact product source $(Split-Path $stage -Leaf)/$rel"
  }
  foreach($name in @($inv.native_runtime)){
   Check ((Get-FileHash (Join-Path $NativeRuntimeDirectory ('desktop\'+$name)) -Algorithm SHA256).Hash -eq (Get-FileHash (Join-Path $stage ('deployment\windows\'+$name)) -Algorithm SHA256).Hash) "native runtime $(Split-Path $stage -Leaf)/$name"
  }
  $bad=@(Get-ChildItem $stage -Recurse -Force -File | Where-Object {$_.Name -match '^(test[-.]|qa[-.])' -or $_.Extension -in @('.key','.p12','.jks','.dpapi','.apk','.pem','.sqlite')})
  Check ($bad.Count -eq 0) "no tests QA artifacts or private identity in $(Split-Path $stage -Leaf)"
 }
 Check ((Test-Path "$offline\deployment\windows\Prepare-Offline.ps1") -and !(Test-Path "$offline\deployment\windows\Provision-Runtime.ps1")) 'offline mode retains only offline provisioning'
 Check ((Test-Path "$online\deployment\windows\Provision-Runtime.ps1") -and !(Test-Path "$online\deployment\windows\Prepare-Offline.ps1")) 'online mode retains only online provisioning'
 foreach($doc in @($inv.offline_docs)){Check (Test-Path (Join-Path $offline (Split-Path $doc -Leaf)) -PathType Leaf) "offline document preserved $doc"}
 Assert-MrasimInnoStage -SourceRoot $root -Mode Offline
 Assert-MrasimInnoStage -SourceRoot $root -Mode Online
 Check $true 'both exact Inno Files sections recursively install staged source'
 Reject {Copy-MrasimInstallerSource -SourceRoot $root -StageRoot $offline -Mode Offline} 'existing stage refused without overwrite'
 $fixture=Join-Path $base 'fixture';Copy-Item $root $fixture -Recurse
 $missing=Join-Path $fixture 'sync\BranchRuntimeSender.php';$save=[IO.File]::ReadAllBytes($missing);Remove-Item $missing
 $rejectStage=Join-Path $base 'rejected'
 Reject {Copy-MrasimInstallerSource -SourceRoot $fixture -StageRoot $rejectStage -Mode Online} 'missing required runtime PHP class refused'
 Check (!(Test-Path $rejectStage)) 'missing source never creates partial stage'
 [IO.File]::WriteAllBytes($missing,$save)
 $extra=Join-Path $fixture 'app\UnlistedProduction.php';[IO.File]::WriteAllText($extra,'<?php // synthetic candidate')
 Reject {Copy-MrasimInstallerSource -SourceRoot $fixture -StageRoot $rejectStage -Mode Offline} 'unclassified new production file fails closed'
 Remove-Item $extra
 $secret=Join-Path $fixture 'config\local.php';[IO.File]::WriteAllText($secret,'<?php // synthetic private local settings')
 Reject {Copy-MrasimInstallerSource -SourceRoot $fixture -StageRoot $rejectStage -Mode Offline} 'unlisted local config secret refused, never copied'
 Remove-Item $secret
 $qa=Join-Path $fixture 'sync\test-inventory-excluded.php';[IO.File]::WriteAllText($qa,'<?php // synthetic QA only')
 $testStage=Join-Path $base 'test-exclusion'
 Copy-MrasimInstallerSource -SourceRoot $fixture -StageRoot $testStage -Mode Online
 Check (!(Test-Path (Join-Path $testStage 'sync\test-inventory-excluded.php'))) 'new explicitly named QA fixture excluded from stage'
 $path=Join-Path $fixture 'deployment\windows\Installer-Source-Inventory.json'
 $original=[IO.File]::ReadAllText($path)
 $m=$original|ConvertFrom-Json;$m.common=@($m.common)+@('sync/test-inventory-excluded.php')
 [IO.File]::WriteAllText($path,($m|ConvertTo-Json -Depth 5))
 Reject {Copy-MrasimInstallerSource -SourceRoot $fixture -StageRoot $rejectStage -Mode Online} 'manifest cannot whitelist QA fixture'
 [IO.File]::WriteAllText($path,$original)
 $m=$original|ConvertFrom-Json;$m.common=@($m.common)+@('../escape.php')
 [IO.File]::WriteAllText($path,($m|ConvertTo-Json -Depth 5))
 Reject {Copy-MrasimInstallerSource -SourceRoot $fixture -StageRoot $rejectStage -Mode Online} 'manifest path traversal refused'
 [IO.File]::WriteAllText($path,$original)
 $nativeMissing=Join-Path $base 'missing-native';New-Item -ItemType Directory -Force "$nativeMissing\desktop"|Out-Null
 Reject {Copy-MrasimInstallerNativeRuntime -SourceRoot $root -StageRoot $testStage -RuntimeDirectory $nativeMissing} 'missing native desktop binaries refused'
 Check (!(Test-Path "$testStage\deployment\windows\MRASIM.Desktop.exe")) 'missing native runtime never writes partial helper'
}finally{Remove-Item $base -Recurse -Force -ErrorAction SilentlyContinue}

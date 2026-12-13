param([Parameter(Mandatory=$true)][string]$Manifest,[Parameter(Mandatory=$true)][string]$InnoCompiler)
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot\..\..").Path;$stage="$PSScriptRoot\stage-online"
if(Test-Path $stage){throw 'Existing stage; do not overwrite'}
New-Item -ItemType Directory $stage|Out-Null
foreach($dir in @('app','bin','database','public','config')){Copy-Item "$root\$dir" $stage -Recurse}
New-Item -ItemType Directory "$stage\deployment\windows" -Force|Out-Null
Copy-Item "$root\deployment\android" "$stage\deployment" -Recurse
New-Item -ItemType Directory "$stage\sync" -Force|Out-Null
Copy-Item "$root\sync\BranchTransport.php","$root\sync\TransportNetwork.php" "$stage\sync"
foreach($script in @('Launch.ps1','First-Run.ps1','Complete-Setup.ps1','Stop-ManagedServer.ps1','Export-Android.ps1','Server.ps1','Invoke-Provision.ps1','Local-Backup.ps1','Restore-NewServer.ps1','Scheduled-Backup.ps1','Discovery.ps1','Provision-Runtime.ps1','php.ini.template')){Copy-Item "$PSScriptRoot\$script" "$stage\deployment\windows"}
Copy-Item $Manifest "$stage\deployment\windows\runtime-manifest.json"
& $InnoCompiler "$PSScriptRoot\setup-online.iss"
if($LASTEXITCODE -ne 0){throw 'Online QA installer build failed'}

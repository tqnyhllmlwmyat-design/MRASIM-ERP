param([Parameter(Mandatory=$true)][string]$Manifest,[Parameter(Mandatory=$true)][string]$InnoCompiler,[Parameter(Mandatory=$true)][string]$RuntimeDirectory)
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot\..\..").Path;$stage="$PSScriptRoot\stage-online"
. "$PSScriptRoot\Stage-InstallerSource.ps1"
Copy-MrasimInstallerSource -SourceRoot $root -StageRoot $stage -Mode Online
Copy-MrasimInstallerNativeRuntime -SourceRoot $root -StageRoot $stage -RuntimeDirectory $RuntimeDirectory
Copy-Item $Manifest "$stage\deployment\windows\runtime-manifest.json"
& $InnoCompiler "$PSScriptRoot\setup-online.iss"
if($LASTEXITCODE -ne 0){throw 'Online QA installer build failed'}

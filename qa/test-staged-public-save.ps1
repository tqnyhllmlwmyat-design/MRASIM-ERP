param([Parameter(Mandatory=$true)][string]$DesktopExe)
$ErrorActionPreference='Stop'
$scope=Join-Path $env:RUNNER_TEMP ('staged-public-export-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $scope|Out-Null
try{
 $compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
 $probe=Join-Path $scope 'StagedPublicSaveProbe.exe'
 & $compiler /nologo /target:exe /platform:x64 "/out:$probe" "$PSScriptRoot\StagedPublicSaveProbe.cs"
 if($LASTEXITCODE -ne 0){throw 'Native export probe compilation failed'}
 & $probe $DesktopExe $scope
 if($LASTEXITCODE -ne 0){throw 'Native export probe failed'}
}finally{Remove-Item -LiteralPath $scope -Recurse -Force}

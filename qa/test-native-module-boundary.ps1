# Engineering source only; explicitly reproduce native PowerShell 5.1 inheriting PowerShell 7 module paths.
$ErrorActionPreference='Stop'
if($PSVersionTable.PSEdition -ne 'Core'){throw 'Use actual PowerShell 7 parent to recreate incompatible inherited paths'}
$ps7=[IO.Path]::Combine($PSHOME,'Modules')
$native=[IO.Path]::Combine([Environment]::SystemDirectory,'WindowsPowerShell','v1.0','powershell.exe')
$nativeModules=[IO.Path]::Combine([IO.Path]::GetDirectoryName($native),'Modules')
if(!(Test-Path -LiteralPath $ps7) -or !(Test-Path -LiteralPath $native)){throw 'Real PS7/native WindowsPowerShell paths required'}
$src=(Resolve-Path "$PSScriptRoot\..\src\deployment\windows").Path
$helper=Join-Path $src 'Runtime-NativePowerShell.ps1'
$child=Join-Path $PSScriptRoot 'test-native-module-boundary-child.ps1'
$fixture=Join-Path $env:RUNNER_TEMP ('mrasim-native-module-fixture-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixture|Out-Null
$old=$env:PSModulePath
try{
 $fake=Join-Path $fixture 'Microsoft.PowerShell.Security';New-Item -ItemType Directory -Path $fake|Out-Null
 # Synthetic poison module must never load from search path; preload test explicitly imports it.
 [IO.File]::WriteAllText((Join-Path $fake 'Microsoft.PowerShell.Security.psm1'),"function ConvertTo-SecureString { throw 'Untrusted test module' }; Export-ModuleMember -Function ConvertTo-SecureString")
 $env:PSModulePath=$ps7+';'+$nativeModules
 & $native -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File $child -Mode Original -Helper $helper -Fixture $fixture
 if($LASTEXITCODE -ne 71){throw "Original observed PS7 shadow failure not reproduced: $LASTEXITCODE"}
 $env:PSModulePath=$ps7+';'+$fixture+';'+$nativeModules
 & $native -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File $child -Mode Corrected -Helper $helper -Fixture $fixture
 if($LASTEXITCODE -ne 0){throw 'Native source corrected module test failed'}
 & $native -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File $child -Mode Preloaded -Helper $helper -Fixture $fixture
 if($LASTEXITCODE -ne 0){throw 'Native source preloaded module test failed'}
 if($env:PSModulePath -cne ($ps7+';'+$fixture+';'+$nativeModules)){throw 'Child mutated parent module path'}
 Write-Host 'PASS native child normalization did not mutate parent environment'
}finally{$env:PSModulePath=$old;[IO.Directory]::Delete($fixture,$true)}

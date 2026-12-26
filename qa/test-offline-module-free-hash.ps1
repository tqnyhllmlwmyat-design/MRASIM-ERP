# Real actual preparation helper, isolated from the script's stateful installation body.
$ErrorActionPreference='Stop'
$tokens=$null;$parseErrors=$null
$source=(Resolve-Path "$PSScriptRoot\..\src\deployment\windows\Prepare-Offline.ps1").Path
$ast=[System.Management.Automation.Language.Parser]::ParseFile($source,[ref]$tokens,[ref]$parseErrors)
if($parseErrors.Count){throw 'Actual Prepare-Offline failed to parse'}
$helper=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-BundledSha256'},$true)
if(!$helper){throw 'RED actual Prepare-Offline helper missing: Get-FileHash module unavailable can abort signed prerequisite'}
. ([scriptblock]::Create($helper.Extent.Text))
function Get-FileHash { throw 'Regression: Get-FileHash is unavailable on this test process' }
$commands=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.CommandAst]},$true)|ForEach-Object{$_.GetCommandName()})
if($commands -contains 'Get-FileHash'){throw 'Actual prerequisite still depends on unavailable cmdlet'}
if(@($commands|Where-Object{$_ -eq 'Get-BundledSha256'}).Count -ne 2){throw 'Both VC and WebView prerequisite digest checks must call the helper'}
$root=Join-Path $env:TEMP ('mrasim-bundled-sha-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root|Out-Null
try {
 $path=Join-Path $root 'bundle.exe'
 [IO.File]::WriteAllBytes($path,[Text.Encoding]::ASCII.GetBytes('abc'))
 $expected='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
 if((Get-BundledSha256 $path) -cne $expected){throw 'Actual module-independent SHA256 differs from exact known value'}
 Write-Host 'PASS actual module-independent SHA256 known digest (Get-FileHash forced absent)'
 [IO.File]::WriteAllBytes($path,[Text.Encoding]::ASCII.GetBytes('abd'))
 if((Get-BundledSha256 $path) -ceq $expected){throw 'Tampered bytes accepted'}
 Write-Host 'PASS changed prerequisite bytes rejected by exact digest comparison'
 [IO.File]::Delete($path)
 $rejected=$false;try{Get-BundledSha256 $path|Out-Null}catch{$rejected=$true}
 if(!$rejected){throw 'Missing file accepted'}
 Write-Host 'PASS missing prerequisite fails closed; both actual prerequisite checks use helper'
}finally{[IO.Directory]::Delete($root,$true)}

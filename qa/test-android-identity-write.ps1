$ErrorActionPreference='Stop'
$script=Join-Path (Split-Path -Parent $PSScriptRoot) 'src\deployment\windows\Export-Android.ps1'
$tokens=$null
$parseErrors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($script,[ref]$tokens,[ref]$parseErrors)
if($parseErrors.Count){throw ($parseErrors.Message -join '; ')}
$writerDefinition=$ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Save-Identity' },$false)
if(!$writerDefinition){throw 'Save-Identity not found'}
. ([scriptblock]::Create($writerDefinition.Extent.Text))
$work=Join-Path ([IO.Path]::GetTempPath()) ('mrasim-identity-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
try{
 $path=Join-Path $work 'installation.json'
 $fixture=[pscustomobject]@{orgId=('a'*32);package=('org.mrasim.i'+('a'*32));name='قاعة تجريبية';nextVersion=1;certificateSha256=('f'*64)}
 Save-Identity $fixture $path
 $first=Get-Content -Raw -LiteralPath $path -Encoding UTF8 | ConvertFrom-Json
 if($first.nextVersion -ne 1 -or $first.name -ne $fixture.name){throw 'Initial identity did not round-trip'}
 $fixture.nextVersion=2
 $fixture.name='قاعة تجريبية محدثة'
 Save-Identity $fixture $path
 $updated=Get-Content -Raw -LiteralPath $path -Encoding UTF8 | ConvertFrom-Json
 if($updated.nextVersion -ne 2 -or $updated.name -ne $fixture.name -or $updated.package -ne $first.package -or $updated.certificateSha256 -ne $first.certificateSha256){throw 'Existing identity was not updated intact'}
 if(@(Get-ChildItem -LiteralPath $work -Force).Count -ne 1){throw 'Identity replacement left temporary files'}
 Write-Host 'PASS: initial identity and atomic replacement on Windows PowerShell.'
}finally{
 Remove-Item -LiteralPath $work -Recurse -Force
}

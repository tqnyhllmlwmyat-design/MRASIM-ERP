$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot '..\..\src\deployment\windows\Management-Bridge.ps1'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path $file),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Management bridge syntax invalid'}
$fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Convert-MrasimExportTargets'},$true)
if(!$fn){throw 'Product target projection function missing'}
. ([scriptblock]::Create($fn.Extent.Text))
$json='[{"id":"one","kind":"ORG","name":"institution","unitId":"one"},{"id":"two","kind":"BRANCH","name":"branch","unitId":"two"},{"id":"three","kind":"HALL","name":"hall","unitId":"two"}]'
$list=Convert-MrasimExportTargets $json
if(!($list -is [Array]) -or $list.Count -ne 3 -or $list[2].id -ne 'three' -or $list[2].kind -ne 'HALL'){throw 'Multiple targets were collapsed or malformed'}
$single=Convert-MrasimExportTargets '[{"id":"one","kind":"ORG","name":"institution","unitId":"one"}]'
if(!($single -is [Array]) -or $single.Count -ne 1 -or $single[0].id -ne 'one'){throw 'Single-target result must still be a list'}
$reject=$false;try{Convert-MrasimExportTargets '[{"id":["one","two"],"kind":"ORG","name":"bad"}]'|Out-Null}catch{$reject=$true}
if(!$reject){throw 'Nested invalid target data was not rejected'}
Write-Host 'PASS product target projection (one, several, invalid nested data)'

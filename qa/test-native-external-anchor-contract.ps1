$ErrorActionPreference='Stop'
$src=(Resolve-Path "$PSScriptRoot\..\src").Path
$ui=[IO.File]::ReadAllText("$src\deployment\windows\Renew-BranchLease.ps1")
$actions=[IO.File]::ReadAllText("$src\deployment\windows\Branch-Renewal-Actions.ps1")
$cli=[IO.File]::ReadAllText("$src\bin\windows-branch-renewal.php")
if(!$ui.Contains('فحص سجل الحسابات المحلية') -or !$ui.Contains('تأكيد إصلاح سجل الحسابات')){throw 'RED: visible external anchor repair controls missing'}
foreach($a in @('external-repair-inspect','external-repair-commit')){
 if(!$actions.Contains($a) -or !$cli.Contains($a)){throw ('External native action unavailable: '+$a)}
}
if(!$cli.Contains('inspectLatestExternalAnchorRepair()') -or !$cli.Contains('repairExternalAnchor(')){throw 'Exact native anchor API not connected'}
if(!$actions.Contains('branch-external-acceptance-v1') -or !$actions.Contains('anchorSha256')){throw 'Protected external anchor verification missing'}
foreach($f in @('Renew-BranchLease.ps1','Branch-Renewal-Actions.ps1')){
 $tokens=$null;$errors=$null
 [void][System.Management.Automation.Language.Parser]::ParseFile("$src\deployment\windows\$f",[ref]$tokens,[ref]$errors)
 if($errors.Count){throw ($f+': '+(($errors|ForEach-Object Message) -join '; '))}
}
& php.exe -l "$src\bin\windows-branch-renewal.php"
if($LASTEXITCODE){throw 'Native external anchor CLI source syntax failed'}
Write-Host 'PASS distinct visible external repair actions exact CLI and protected anchor path'

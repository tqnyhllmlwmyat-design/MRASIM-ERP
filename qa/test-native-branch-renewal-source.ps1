# Windows native post-release renewal and explicit anchor repair contract.
$ErrorActionPreference='Stop'
$src=(Resolve-Path "$PSScriptRoot\..\src").Path
foreach($file in @("$src\bin\windows-branch-renewal.php","$src\deployment\windows\Branch-Renewal-Actions.ps1","$src\deployment\windows\Renew-BranchLease.ps1")){
 if(!(Test-Path -LiteralPath $file -PathType Leaf)){throw "RED: native renewal maintenance missing"}
}
foreach($file in @("$src\deployment\windows\Branch-Renewal-Actions.ps1","$src\deployment\windows\Renew-BranchLease.ps1")){
 $tokens=$null;$errors=$null;[void][System.Management.Automation.Language.Parser]::ParseFile($file,[ref]$tokens,[ref]$errors)
 if($errors.Count){throw (($errors|ForEach-Object Message)-join '; ')}
}
$dialog=[IO.File]::ReadAllText("$src\deployment\windows\Renew-BranchLease.ps1")
if($dialog -notmatch 'OpenFileDialog' -or $dialog -notmatch 'DialogResult' -or $dialog -notmatch 'renewal-inspect' -or $dialog -notmatch 'renewal-commit' -or $dialog -notmatch 'repair-inspect'){throw 'Native chooser/confirmation maintenance wiring absent'}
Write-Host 'PASS actual PowerShell native maintenance source parses and picker/confirmation wiring exists'

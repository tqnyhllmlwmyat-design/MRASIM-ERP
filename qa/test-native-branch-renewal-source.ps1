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

# Confirm the actual empty status JSON reaches profile validation, not an
# entrypoint field ambiguity, without downloading or starting any runtime.
$priorLocal=$env:LOCALAPPDATA;$temp=Join-Path $env:RUNNER_TEMP ('renewal-entry-'+[guid]::NewGuid().ToString('N'));New-Item -ItemType Directory $temp|Out-Null
$env:LOCALAPPDATA=$temp;$p=$null
try{
 $psi=[Diagnostics.ProcessStartInfo]::new((Join-Path $PSHOME 'powershell.exe'))
 $psi.Arguments='-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "'+$src+'\deployment\windows\Branch-Renewal-Actions.ps1" -Action renewal-status'
 $psi.UseShellExecute=$false;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 $psi.StandardOutputEncoding=[Text.Encoding]::UTF8;$psi.StandardErrorEncoding=[Text.Encoding]::UTF8
 $p=[Diagnostics.Process]::Start($psi);$p.StandardInput.WriteLine('{}');$p.StandardInput.Close()
 $out=$p.StandardOutput.ReadToEndAsync();$err=$p.StandardError.ReadToEndAsync()
 if(!$p.WaitForExit(30000)){throw 'Entrypoint test timeout'}
 $body=($out.Result.Trim()|ConvertFrom-Json)
 if($p.ExitCode -eq 0 -or $body.phase -ne 'STORE_ROOT_ACL'){throw ('Native empty status request diagnostic phase='+$body.phase)}
 Write-Host 'PASS empty native status request reaches fixed-profile validation before any service'
}finally{if($p){$p.Dispose()};$env:LOCALAPPDATA=$priorLocal;Remove-Item -LiteralPath $temp -Recurse -Force}

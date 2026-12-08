param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$Payload)
$ErrorActionPreference='Stop'
$psi=New-Object Diagnostics.ProcessStartInfo
$psi.FileName="$InstallRoot\runtime\php\php.exe"
$psi.Arguments='"'+$InstallRoot+'\bin\windows-provision.php"'
$psi.UseShellExecute=$false
$psi.CreateNoWindow=$true
$psi.RedirectStandardInput=$false
# ASCII envelope is passed only in the child process environment, never in argv or a file.
$bytes=[Text.UTF8Encoding]::new($false).GetBytes($Payload)
$psi.EnvironmentVariables['MRASIM_PROVISION_B64']=[Convert]::ToBase64String($bytes)
$psi.RedirectStandardOutput=$true
$psi.RedirectStandardError=$true
$p=New-Object Diagnostics.Process
$p.StartInfo=$psi
try{
 if(!$p.Start()){throw 'Failed to start PHP'}
 $out=$p.StandardOutput.ReadToEndAsync()
 $err=$p.StandardError.ReadToEndAsync()
 $psi.EnvironmentVariables.Remove('MRASIM_PROVISION_B64')
 if(!$p.WaitForExit(120000)){ $p.Kill();throw 'Database provisioning timed out' }
 $output=$out.GetAwaiter().GetResult()
 $errorText=$err.GetAwaiter().GetResult()
 if($p.ExitCode -ne 0){throw ('Database provisioning failed: '+$errorText.Trim())}
 $output.Trim()
}finally{$psi.EnvironmentVariables.Remove('MRASIM_PROVISION_B64');if($bytes){[Array]::Clear($bytes,0,$bytes.Length)};$p.Dispose()}

param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$Payload)
$ErrorActionPreference='Stop'
$psi=New-Object Diagnostics.ProcessStartInfo
$psi.FileName="$InstallRoot\runtime\php\php.exe"
$psi.Arguments='"'+$InstallRoot+'\bin\windows-provision.php"'
$psi.UseShellExecute=$false
$psi.CreateNoWindow=$true
$psi.RedirectStandardInput=$true
$psi.RedirectStandardOutput=$true
$psi.RedirectStandardError=$true
$p=New-Object Diagnostics.Process
$p.StartInfo=$psi
try{
 if(!$p.Start()){throw 'Failed to start PHP'}
 $out=$p.StandardOutput.ReadToEndAsync()
 $err=$p.StandardError.ReadToEndAsync()
 $bytes=[Text.UTF8Encoding]::new($false).GetBytes($Payload)
 $stream=$p.StandardInput.BaseStream
 $stream.Write($bytes,0,$bytes.Length);$stream.Flush();$stream.Close()
 if(!$p.WaitForExit(120000)){ $p.Kill();throw 'Database provisioning timed out' }
 $output=$out.GetAwaiter().GetResult()
 $errorText=$err.GetAwaiter().GetResult()
 if($p.ExitCode -ne 0){throw ('Database provisioning failed: '+$errorText.Trim())}
 $output.Trim()
}finally{if($bytes){[Array]::Clear($bytes,0,$bytes.Length)};$p.Dispose()}

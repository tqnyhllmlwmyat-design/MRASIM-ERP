param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$Payload)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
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
 # Remove installation-only schema privileges after the atomic seed succeeds.
 $dataRoot=Split-Path $env:MRASIM_STORAGE
 $rootPassFile=Join-Path $dataRoot 'root.dpapi'
 if(!(Test-Path $rootPassFile)){throw 'Root credential missing for privilege finalization'}
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content $rootPassFile|ConvertTo-SecureString)).Password
 try{
  $sql="SELECT PRIVILEGE_TYPE FROM information_schema.SCHEMA_PRIVILEGES WHERE TABLE_SCHEMA='mrasim' AND GRANTEE=CONCAT(CHAR(39),'mrasim_app',CHAR(39),'@',CHAR(39),'localhost',CHAR(39)) AND PRIVILEGE_TYPE IN ('CREATE','ALTER','INDEX','REFERENCES')"
  $grants=@(& "$InstallRoot\runtime\mysql\bin\mysql.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u root -N -B -e $sql)
  if($LASTEXITCODE -ne 0){throw 'Could not inspect application privileges'}
  if($grants.Count){
   if(@($grants|Where-Object {$_ -notin @('CREATE','ALTER','INDEX','REFERENCES')}).Count){throw 'Unexpected schema privilege'}
   & "$InstallRoot\runtime\mysql\bin\mysql.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u root -e ("REVOKE "+($grants -join ',')+" ON mrasim.* FROM 'mrasim_app'@'localhost';")
   if($LASTEXITCODE -ne 0){throw 'Could not finalize least-privilege database permissions'}
  }
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 $output.Trim()
}finally{$psi.EnvironmentVariables.Remove('MRASIM_PROVISION_B64');if($bytes){[Array]::Clear($bytes,0,$bytes.Length)};$p.Dispose()}

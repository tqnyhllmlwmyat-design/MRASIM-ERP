param([ValidateSet('Original','Corrected','Preloaded')][string]$Mode,[string]$Helper,[string]$Fixture,[string]$ObservedModulePath)
$ErrorActionPreference='Stop'
$nativeModules=[IO.Path]::Combine([Environment]::SystemDirectory,'WindowsPowerShell','v1.0','Modules')
# If this runner's PowerShell startup sanitizes its inherited path, recreate the
# exact observed post-start contamination from Build42's native child.
if($env:PSModulePath -cne $ObservedModulePath){[Console]::WriteLine('Native startup adjusted inherited module list; reproducing observed Build42 child state before first cmdlet');$env:PSModulePath=$ObservedModulePath}
if($Mode -eq 'Original'){
 try{
  # Exact failing Server.ps1 operation; disposable synthetic value only.
  $x='Synthetic-QA-only'|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString
  Write-Host 'ORIGINAL unexpectedly completed DPAPI conversion under PS7 contamination';exit 72
 }catch{
  if($_.Exception.Message -notmatch 'ConvertTo-SecureString|ConvertFrom-SecureString|Microsoft.PowerShell.Security'){throw}
  Write-Host ('REPRODUCED original native DPAPI module failure: '+$_.Exception.Message);exit 71
 }
}
if(![IO.File]::Exists($Helper)){throw 'RED production native module bootstrap missing'}
if($Mode -eq 'Preloaded'){
 $fake=[IO.Path]::Combine($Fixture,'Microsoft.PowerShell.Security','Microsoft.PowerShell.Security.psm1')
 Microsoft.PowerShell.Core\Import-Module -Name $fake -Force -ErrorAction Stop
 $refused=$false;try{. $Helper}catch{$refused=$true}
 if(!$refused){throw 'Preloaded untrusted Security module accepted'}
 Write-Host 'PASS preloaded untrusted Security module rejected';exit 0
}
# Read-only diagnostic: distinguish legitimate native binary modules preloaded
# by the Windows PowerShell engine from non-native/user module paths.
$windowsRoot=[IO.Directory]::GetParent([Environment]::SystemDirectory).FullName
foreach($m in @(Microsoft.PowerShell.Core\Get-Module -Name Microsoft.PowerShell.Security,Microsoft.PowerShell.Utility,Microsoft.PowerShell.Management)){
 $native=[bool]($m.Path -and $m.Path.StartsWith($windowsRoot+'\',[StringComparison]::OrdinalIgnoreCase))
 $path=if($native){$m.Path}else{'[NON_OS_PATH_OMITTED]'}
 [Console]::WriteLine("PRELOADED module=$($m.Name) version=$($m.Version) path=$path")
}
. $Helper
if($env:PSModulePath -cne $nativeModules){throw 'Process module path not exact trusted native built-ins'}
if($PSVersionTable.PSEdition -cne 'Desktop' -or ![Environment]::Is64BitProcess){throw 'Incorrect Windows PowerShell process'}
$secret='Synthetic-QA-only'
$enc=$secret|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString
$roundtrip=[Net.NetworkCredential]::new('',($enc|ConvertTo-SecureString)).Password
if($roundtrip -cne $secret -or $enc -eq $secret){throw 'Native DPAPI secure-string round trip failed'}
$secret=$null;$enc=$null;$roundtrip=$null
Write-Host 'PASS actual native DPAPI ConvertTo/From-SecureString under contaminated inherited PS7 path'
$file=Join-Path $Fixture 'acl-qa.txt'
[IO.File]::WriteAllText($file,'abc')
$acl=Get-Acl -LiteralPath $file
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$acl.SetAccessRuleProtection($true,$false)
$rule=[Security.AccessControl.FileSystemAccessRule]::new($sid,[Security.AccessControl.FileSystemRights]::FullControl,[Security.AccessControl.AccessControlType]::Allow)
$acl.SetAccessRule($rule);Set-Acl -LiteralPath $file -AclObject $acl
$verified=Get-Acl -LiteralPath $file
if(!$verified.AreAccessRulesProtected -or !@($verified.Access|Where-Object{$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -eq $sid.Value}).Count){throw 'Actual native ACL set/read failed'}
Write-Host 'PASS actual native Get-Acl/Set-Acl preserve protected current-user ACL'
$hash=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
if($hash -cne 'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD'){throw 'Actual trusted Utility hash failed'}
$sig=Get-AuthenticodeSignature -LiteralPath ([IO.Path]::Combine($PSHOME,'powershell.exe'))
if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Microsoft'){throw 'Actual native Authenticode failed'}
Write-Host 'PASS actual native trusted Utility and Security hash/signature commands available'
$ip=@(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop)
if(!$ip.Count){throw 'Native NetTCPIP returned no IPv4 interface'}
$null=@(Get-NetTCPConnection -ErrorAction SilentlyContinue)
$null=@(Get-NetUDPEndpoint -ErrorAction SilentlyContinue)
$process=Get-CimInstance -ClassName Win32_Process -Filter "ProcessId=$PID" -ErrorAction Stop
if(!$process -or $process.ProcessId -ne $PID){throw 'Native CimCmdlets process query failed'}
$tasks=@(Get-ScheduledTask -ErrorAction Stop)
if(!$tasks.Count){throw 'Native ScheduledTasks query failed'}
foreach($cmd in @('ConvertTo-SecureString','ConvertFrom-SecureString','Get-Acl','Set-Acl','Get-AuthenticodeSignature','Get-FileHash','Get-NetIPAddress','Get-NetTCPConnection','Get-NetUDPEndpoint','Get-CimInstance','Get-ScheduledTask')){
 $resolved=Get-Command $cmd -ErrorAction Stop
 $nativeManifest=[bool]($resolved.Module -and $resolved.Module.Path -and $resolved.Module.Path.StartsWith($nativeModules+'\',[StringComparison]::OrdinalIgnoreCase))
 $trustedCimBinary=$false
 if($cmd -eq 'Get-CimInstance' -and $resolved.Module -and $resolved.Module.Name -ceq 'CimCmdlets' -and $resolved.Module.Path){
  # Native WindowsPS CIM cmdlet is a GAC binary, not a module-directory
  # manifest: exact observed OS path and strong-name assembly identity.
  $cimPath=[IO.Path]::Combine($windowsRoot,'Microsoft.Net','assembly','GAC_MSIL','Microsoft.Management.Infrastructure.CimCmdlets','v4.0_1.0.0.0__31bf3856ad364e35','Microsoft.Management.Infrastructure.CimCmdlets.dll')
  if([string]::Equals($resolved.Module.Path,$cimPath,[StringComparison]::OrdinalIgnoreCase)){
   $assembly=[Reflection.AssemblyName]::GetAssemblyName($cimPath)
   $token=([BitConverter]::ToString($assembly.GetPublicKeyToken())).Replace('-','').ToLowerInvariant()
   $trustedCimBinary=($assembly.Name -ceq 'Microsoft.Management.Infrastructure.CimCmdlets' -and $assembly.Version.ToString() -ceq '1.0.0.0' -and $token -ceq '31bf3856ad364e35')
  }
 }
 if(!$nativeManifest -and !$trustedCimBinary){
  $osPath=[bool]($resolved.Module -and $resolved.Module.Path -and $resolved.Module.Path.StartsWith($windowsRoot+'\',[StringComparison]::OrdinalIgnoreCase))
  $display=if($osPath){$resolved.Module.Path}else{'[NON_OS_PATH_OR_MODULE_OMITTED]'}
  [Console]::WriteLine("COMMAND_PROVENANCE $cmd module=$($resolved.Module.Name) path=$display")
  throw "Non-native command resolution: $cmd"
 }
}
Write-Host 'PASS actual native NetTCPIP/CimCmdlets/ScheduledTasks operations and system module provenance'
exit 0

# Normalize only this native product PowerShell process and its descendants.
# Windows PowerShell 5.1 can inherit PowerShell 7 or user module locations;
# incompatible modules may then shadow native DPAPI, ACL and networking cmdlets.
# Never persist an environment change or load a module from an arbitrary path.
function Initialize-MrasimNativePowerShell {
 if($PSVersionTable.PSEdition -cne 'Desktop' -or $PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1 -or ![Environment]::Is64BitProcess){throw 'MRASIM native runtime requires 64-bit Windows PowerShell 5.1'}
 $nativePowerShellHome=[IO.Path]::GetFullPath([IO.Path]::Combine([Environment]::SystemDirectory,'WindowsPowerShell','v1.0'))
 if(![string]::Equals([IO.Path]::GetFullPath($PSHOME),$nativePowerShellHome,[StringComparison]::OrdinalIgnoreCase)){throw 'Untrusted native Windows PowerShell home'}
 $nativeModules=[IO.Path]::Combine($nativePowerShellHome,'Modules')
 for($directory=[IO.DirectoryInfo]::new($nativeModules);$null -ne $directory;$directory=$directory.Parent){
  $attributes=[IO.File]::GetAttributes($directory.FullName)
  if(!($attributes -band [IO.FileAttributes]::Directory) -or ($attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe native Windows PowerShell module path'}
 }
 # This assignment is process-local. A script launched directly from Inno,
 # a Start Menu shortcut, Task Scheduler or another process gets the same guard.
 $env:PSModulePath=$nativeModules
 foreach($name in @('Microsoft.PowerShell.Security','Microsoft.PowerShell.Utility','Microsoft.PowerShell.Management')){
  $moduleDirectory=[IO.Path]::Combine($nativeModules,$name)
  $manifest=[IO.Path]::Combine($moduleDirectory,$name+'.psd1')
  $dirAttr=[IO.File]::GetAttributes($moduleDirectory)
  $fileAttr=[IO.File]::GetAttributes($manifest)
  if(!($dirAttr -band [IO.FileAttributes]::Directory) -or ($dirAttr -band [IO.FileAttributes]::ReparsePoint) -or ($fileAttr -band [IO.FileAttributes]::Directory) -or ($fileAttr -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe native module manifest'}
  # An already-loaded conflicting module may have executed code. Do not
  # silently replace/trust that process; fail before any product mutation.
  $loaded=@(Microsoft.PowerShell.Core\Get-Module -Name $name)
  foreach($module in $loaded){
   if(!$module.Path -or ![string]::Equals([IO.Path]::GetFullPath($module.Path),$manifest,[StringComparison]::OrdinalIgnoreCase)){throw 'Non-native product module already loaded'}
  }
  if(!$loaded.Count){
   $loaded=@(Microsoft.PowerShell.Core\Import-Module -Name $manifest -Global -PassThru -ErrorAction Stop)
  }
  if($loaded.Count -ne 1 -or $loaded[0].Name -cne $name -or !$loaded[0].Path -or ![string]::Equals([IO.Path]::GetFullPath($loaded[0].Path),$manifest,[StringComparison]::OrdinalIgnoreCase)){throw 'Trusted native product module not loaded'}
 }
 # Native host uses NoProfile, but direct invocation may inherit functions or
 # aliases. Reject a shadowed required command rather than running it.
 $commands=@{
  'ConvertTo-SecureString'='Microsoft.PowerShell.Security';'ConvertFrom-SecureString'='Microsoft.PowerShell.Security';'Get-Acl'='Microsoft.PowerShell.Security';'Set-Acl'='Microsoft.PowerShell.Security';'Get-AuthenticodeSignature'='Microsoft.PowerShell.Security'
  'ConvertTo-Json'='Microsoft.PowerShell.Utility';'ConvertFrom-Json'='Microsoft.PowerShell.Utility'
  'Get-Item'='Microsoft.PowerShell.Management';'Set-Content'='Microsoft.PowerShell.Management';'Start-Process'='Microsoft.PowerShell.Management';'Test-Path'='Microsoft.PowerShell.Management'
 }
 foreach($name in $commands.Keys){
  $resolved=@(Microsoft.PowerShell.Core\Get-Command -Name $name -ErrorAction Stop)
  if($resolved.Count -ne 1 -or $resolved[0].CommandType -ne [System.Management.Automation.CommandTypes]::Cmdlet -or !$resolved[0].Module -or $resolved[0].Module.Name -cne $commands[$name] -or !$resolved[0].Module.Path -or !$resolved[0].Module.Path.StartsWith($nativeModules+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Required native product command shadowed or missing'}
 }
}
Initialize-MrasimNativePowerShell

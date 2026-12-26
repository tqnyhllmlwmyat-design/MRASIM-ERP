# Strict native Windows PowerShell Authenticode module resolution.
# Only use the OS-owned native Windows PowerShell 5.1 module manifest; do not
# auto-load a same-named PowerShell 7 or user module from inherited paths.
function Get-MrasimTrustedAuthenticodeSignature([Parameter(Mandatory=$true)][string]$LiteralPath) {
 if($PSVersionTable.PSEdition -cne 'Desktop' -or $PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1 -or ![Environment]::Is64BitProcess){throw 'Native Windows PowerShell 5.1 required for prerequisite signature verification'}
 $nativePowerShellHome=[IO.Path]::GetFullPath([IO.Path]::Combine([Environment]::SystemDirectory,'WindowsPowerShell','v1.0'))
 if(![string]::Equals([IO.Path]::GetFullPath($PSHOME),$nativePowerShellHome,[StringComparison]::OrdinalIgnoreCase)){throw 'Untrusted Windows PowerShell home'}
 $modules=[IO.Path]::Combine($nativePowerShellHome,'Modules')
 $security=[IO.Path]::Combine($modules,'Microsoft.PowerShell.Security')
 $manifest=[IO.Path]::Combine($security,'Microsoft.PowerShell.Security.psd1')
 $item=[IO.FileInfo]::new($manifest)
 $attr=[IO.File]::GetAttributes($item.FullName)
 if(($attr -band [IO.FileAttributes]::Directory) -or ($attr -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe native signature module manifest'}
 for($d=$item.Directory;$null -ne $d;$d=$d.Parent){
  $attr=[IO.File]::GetAttributes($d.FullName)
  if(!($attr -band [IO.FileAttributes]::Directory) -or ($attr -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe native signature module path'}
 }
 $full=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($LiteralPath)
 $fileAttr=[IO.File]::GetAttributes($full)
 if(($fileAttr -band [IO.FileAttributes]::Directory) -or ($fileAttr -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe prerequisite signature target'}
 $previous=$env:PSModulePath
 try{
  # Prevent a PS7/user module earlier in the inherited PSModulePath shadowing
  # native dependency resolution; restore this process's previous path afterward.
  $env:PSModulePath=$modules
  $loaded=@(Microsoft.PowerShell.Core\Import-Module -Name $manifest -Force -PassThru -ErrorAction Stop)
  if($loaded.Count -ne 1 -or $loaded[0].Name -cne 'Microsoft.PowerShell.Security' -or ![string]::Equals([IO.Path]::GetFullPath($loaded[0].Path),$manifest,[StringComparison]::OrdinalIgnoreCase)){throw 'Trusted native signature module was not loaded'}
  $command=$loaded[0].ExportedCommands['Get-AuthenticodeSignature']
  if(!$command -or $command.CommandType -ne [System.Management.Automation.CommandTypes]::Cmdlet){throw 'Trusted Authenticode cmdlet missing'}
  # Invoke the specific CmdletInfo exported by the verified native manifest;
  # never resolve the command through a user function or another module.
  $signature=@(& $command -LiteralPath $full -ErrorAction Stop)
  if($signature.Count -ne 1 -or !$signature[0]){throw 'Native signature result missing'}
  return $signature[0]
 }finally{$env:PSModulePath=$previous}
}

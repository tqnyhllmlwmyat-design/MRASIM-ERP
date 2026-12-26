# Engineering source only; explicitly reproduce native PowerShell 5.1 inheriting PowerShell 7 module paths.
$ErrorActionPreference='Stop'
if($PSVersionTable.PSEdition -ne 'Core'){throw 'Use actual PowerShell 7 parent to recreate incompatible inherited paths'}
$ps7=[IO.Path]::Combine($PSHOME,'Modules')
$native=[IO.Path]::Combine([Environment]::SystemDirectory,'WindowsPowerShell','v1.0','powershell.exe')
$nativeModules=[IO.Path]::Combine([IO.Path]::GetDirectoryName($native),'Modules')
if(!(Test-Path -LiteralPath $ps7) -or !(Test-Path -LiteralPath $native)){throw 'Real PS7/native WindowsPowerShell paths required'}
$src=(Resolve-Path "$PSScriptRoot\..\src\deployment\windows").Path
$helper=Join-Path $src 'Runtime-NativePowerShell.ps1'
$child=Join-Path $PSScriptRoot 'test-native-module-boundary-child.ps1'
$fixture=Join-Path $env:RUNNER_TEMP ('mrasim-native-module-fixture-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixture|Out-Null
$old=$env:PSModulePath
try{
 $fake=Join-Path $fixture 'Microsoft.PowerShell.Security';New-Item -ItemType Directory -Path $fake|Out-Null
 # Synthetic poison module must never load from search path; preload test explicitly imports it.
 [IO.File]::WriteAllText((Join-Path $fake 'Microsoft.PowerShell.Security.psm1'),"function ConvertTo-SecureString { throw 'Untrusted test module' }; Export-ModuleMember -Function ConvertTo-SecureString")
 function Invoke-NativeChild([string]$Mode,[string]$ModulePath){
  # Direct .NET ProcessStartInfo is how the real native hosts launch children;
  # do not let the PS7 native invocation operator sanitize the environment.
  $start=[Diagnostics.ProcessStartInfo]::new($native)
  $start.UseShellExecute=$false;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true;$start.CreateNoWindow=$true
  $start.EnvironmentVariables['PSModulePath']=$ModulePath
  foreach($arg in @('-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',$child,'-Mode',$Mode,'-Helper',$helper,'-Fixture',$fixture,'-ObservedModulePath',$ModulePath)){[void]$start.ArgumentList.Add($arg)}
  $proc=[Diagnostics.Process]::Start($start)
  try{
   $o=$proc.StandardOutput.ReadToEndAsync();$e=$proc.StandardError.ReadToEndAsync()
   if(!$proc.WaitForExit(60000)){$proc.Kill();throw 'Native module diagnostic timed out'}
   Write-Host ($o.GetAwaiter().GetResult());Write-Host ($e.GetAwaiter().GetResult())
   return $proc.ExitCode
  }finally{$proc.Dispose()}
 }
 $env:PSModulePath=$ps7+';'+$nativeModules
 $oldCode=Invoke-NativeChild 'Original' $env:PSModulePath
 if($oldCode -ne 71){throw "Original observed PS7 shadow failure not reproduced: $oldCode"}
 $env:PSModulePath=$ps7+';'+$fixture+';'+$nativeModules
 if((Invoke-NativeChild 'Corrected' $env:PSModulePath) -ne 0){throw 'Native source corrected module test failed'}
 if((Invoke-NativeChild 'Preloaded' $env:PSModulePath) -ne 0){throw 'Native source preloaded module test failed'}
 if($env:PSModulePath -cne ($ps7+';'+$fixture+';'+$nativeModules)){throw 'Child mutated parent module path'}
 Write-Host 'PASS native child normalization did not mutate parent environment'
 $unsupported=$false;try{. $helper}catch{$unsupported=$true}
 if(!$unsupported -or $env:PSModulePath -cne ($ps7+';'+$fixture+';'+$nativeModules)){throw 'Unsupported non-native PowerShell not rejected without environment mutation'}
 Write-Host 'PASS non-native PowerShell host refused before environment mutation'
 $inventory=Get-Content -LiteralPath (Join-Path $src 'Installer-Source-Inventory.json') -Raw -Encoding UTF8|ConvertFrom-Json
 if('deployment/windows/Runtime-NativePowerShell.ps1' -cnotin @($inventory.common)){throw 'Native entry bootstrap not in both package inventories'}
 $entryScripts=@('Setup-Bridge.ps1','Launch.ps1','Management-Bridge.ps1','Renew-BranchLease.ps1','Branch-Sync-Worker.ps1','Scheduled-Backup.ps1','Stop-ManagedServer.ps1','Server.ps1','Prepare-Offline.ps1','Provision-Runtime.ps1','Discovery.ps1','Export-Android.ps1','Complete-Setup.ps1','Invoke-Provision.ps1','Ensure-LocalCertificate.ps1','Local-Backup.ps1','Restore-NewServer.ps1','First-Run.ps1','Startup-Splash.ps1','Branch-Renewal-Actions.ps1')
 foreach($name in $entryScripts){
  $tokens=$null;$parseErrors=$null
  $ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $src $name),[ref]$tokens,[ref]$parseErrors)
  if($parseErrors.Count){throw "Native executable source parse failed: $name"}
  $commands=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.CommandAst]},$true)|Sort-Object {$_.Extent.StartOffset})
  $first=$commands[0]
  if(!$first -or $first.InvocationOperator -ne [System.Management.Automation.Language.TokenKind]::Dot -or $first.Extent.Text -notmatch 'Runtime-NativePowerShell\.ps1'){throw "Native entrypoint not normalized before first cmdlet: $name"}
 }
 Write-Host 'PASS actual source 20 executable native entrypoints bootstrap before first cmdlet and both package inventories include helper'
}finally{$env:PSModulePath=$old;[IO.Directory]::Delete($fixture,$true)}

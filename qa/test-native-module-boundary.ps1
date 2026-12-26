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
}finally{$env:PSModulePath=$old;[IO.Directory]::Delete($fixture,$true)}

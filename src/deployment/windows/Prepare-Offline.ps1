param([Parameter(Mandatory=$true)][string]$InstallRoot)
$ErrorActionPreference='Stop'
$log=Join-Path $InstallRoot 'offline-setup.log'
function Log([string]$message){[IO.File]::AppendAllText($log,([DateTime]::UtcNow.ToString('o')+' '+$message+[Environment]::NewLine))}
function Probe([string]$name,[string]$exe,[string]$arguments){
 if(!(Test-Path $exe -PathType Leaf)){throw "Missing $name executable"}
 Log "Checking $name"
 $p=New-Object Diagnostics.ProcessStartInfo
 $p.FileName=$exe;$p.Arguments=$arguments;$p.UseShellExecute=$false;$p.CreateNoWindow=$true
 $p.WorkingDirectory=Split-Path $exe;$p.RedirectStandardOutput=$true;$p.RedirectStandardError=$true
 $child=[Diagnostics.Process]::Start($p)
 try{
  $o=$child.StandardOutput.ReadToEndAsync();$e=$child.StandardError.ReadToEndAsync()
  if(!$child.WaitForExit(60000)){$child.Kill();throw "$name timed out"}
  Log ($o.GetAwaiter().GetResult());Log ($e.GetAwaiter().GetResult())
  if($child.ExitCode -ne 0){throw "$name exit code $($child.ExitCode)"}
 }finally{$child.Dispose()}
}
try{
 Log 'Offline initialization started'
 $rt=Join-Path $InstallRoot 'runtime'
 $vc=Join-Path $rt 'prerequisites\vc_redist.x64.exe'
 $vcMeta=Join-Path $rt 'prerequisites\vc-redist.json'
 $vcBundled=$false;$vcExit=$null
 if((Test-Path $vc) -or (Test-Path $vcMeta)){
  if(!(Test-Path $vc -PathType Leaf) -or !(Test-Path $vcMeta -PathType Leaf)){throw 'Incomplete Visual C++ prerequisite'}
  $m=Get-Content -Raw -Encoding UTF8 $vcMeta|ConvertFrom-Json
  if($m.sha256 -notmatch '^[a-fA-F0-9]{64}
 $ini=[IO.File]::ReadAllText("$PSScriptRoot\php.ini.template").Replace('extension_dir="ext"','extension_dir="'+("$rt\php\ext").Replace('\','/')+'"')
 [IO.File]::WriteAllText("$rt\php\php.ini",$ini,[Text.UTF8Encoding]::new($false))
 $env:PHPRC="$rt\php"
 Probe 'PHP' "$rt\php\php.exe" ('"'+$PSScriptRoot+'\Check-Offline.php"')
 Probe 'MySQL' "$rt\mysql\bin\mysqld.exe" '--version'
 Probe 'Caddy' "$rt\caddy\caddy.exe" 'version'
 Probe 'JDK' "$rt\jdk\bin\java.exe" '-version'
 foreach($p in @('android\android.jar','android\build-tools\aapt2.exe','android\build-tools\d8.bat','android\build-tools\zipalign.exe','android\build-tools\apksigner.bat')){if(!(Test-Path (Join-Path $rt $p) -PathType Leaf)){throw "Missing $p"}}
 @{source='bundled offline QA runtime';installedAt=[DateTime]::UtcNow.ToString('o');networkDownload=$false;vcRuntimeBundled=$vcBundled;vcInstallerExitCode=$vcExit;restartRequested=($vcExit -eq 3010)}|ConvertTo-Json|Set-Content -Encoding UTF8 "$rt\ready.json"
 Log 'Offline initialization complete'
 exit 0
}catch{Log ('FAILED '+$_.Exception.Message);[IO.File]::WriteAllText("$InstallRoot\offline-setup-error.txt",$_.Exception.Message);exit 1}
 -or (Get-FileHash $vc -Algorithm SHA256).Hash -ne $m.sha256){throw 'Visual C++ prerequisite SHA-256 mismatch'}
  Log 'Installing locally bundled Microsoft Visual C++ redistributable'
  $vcLog=Join-Path $InstallRoot 'vc-redist-install.log'
  $proc=Start-Process $vc -ArgumentList @('/install','/quiet','/norestart','/log',('"' + $vcLog + '"')) -PassThru
  if(!$proc.WaitForExit(300000)){$proc.Kill();throw 'Visual C++ installer timed out'}
  $vcExit=$proc.ExitCode
  Log "Visual C++ installer exit code: $vcExit"
  if($vcExit -notin @(0,1638,3010)){throw "Visual C++ installation failed: $vcExit"}
  $vcBundled=$true
 }

 $ini=[IO.File]::ReadAllText("$PSScriptRoot\php.ini.template").Replace('extension_dir="ext"','extension_dir="'+("$rt\php\ext").Replace('\','/')+'"')
 [IO.File]::WriteAllText("$rt\php\php.ini",$ini,[Text.UTF8Encoding]::new($false))
 $env:PHPRC="$rt\php"
 Probe 'PHP' "$rt\php\php.exe" ('"'+$PSScriptRoot+'\Check-Offline.php"')
 Probe 'MySQL' "$rt\mysql\bin\mysqld.exe" '--version'
 Probe 'Caddy' "$rt\caddy\caddy.exe" 'version'
 Probe 'JDK' "$rt\jdk\bin\java.exe" '-version'
 foreach($p in @('android\android.jar','android\build-tools\aapt2.exe','android\build-tools\d8.bat','android\build-tools\zipalign.exe','android\build-tools\apksigner.bat')){if(!(Test-Path (Join-Path $rt $p) -PathType Leaf)){throw "Missing $p"}}
 @{source='bundled offline QA runtime';installedAt=[DateTime]::UtcNow.ToString('o');networkDownload=$false;vcRuntimeBundled=$false}|ConvertTo-Json|Set-Content -Encoding UTF8 "$rt\ready.json"
 Log 'Offline initialization complete'
 exit 0
}catch{Log ('FAILED '+$_.Exception.Message);[IO.File]::WriteAllText("$InstallRoot\offline-setup-error.txt",$_.Exception.Message);exit 1}

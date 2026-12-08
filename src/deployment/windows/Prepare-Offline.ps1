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

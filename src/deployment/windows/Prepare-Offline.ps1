param([Parameter(Mandatory=$true)][string]$InstallRoot,[ValidatePattern('^[a-f0-9]{32}$')][string]$AttemptId=([Guid]::NewGuid().ToString('N')))
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
. "$PSScriptRoot\Runtime-FileSha256.ps1"
. "$PSScriptRoot\Runtime-Authenticode.ps1"
$log=Join-Path $InstallRoot 'offline-setup.log'
function Log([string]$message){[IO.File]::AppendAllText($log,([DateTime]::UtcNow.ToString('o')+' '+$message+[Environment]::NewLine))}
function Probe([string]$name,[string]$exe,[string]$arguments){
 if(!(Test-Path $exe -PathType Leaf)){throw "Missing $name executable"}
 Log ("MRASIM_STAGE|"+$name.ToLowerInvariant()+"|RUNNING")
 Log "Checking $name"
 Log ("MRASIM_FILE|"+$exe)
 $p=New-Object Diagnostics.ProcessStartInfo
 $p.FileName=$exe;$p.Arguments=$arguments;$p.UseShellExecute=$false;$p.CreateNoWindow=$true
 $p.WorkingDirectory=Split-Path $exe;$p.RedirectStandardOutput=$true;$p.RedirectStandardError=$true
 $child=[Diagnostics.Process]::Start($p)
 try{
  $o=$child.StandardOutput.ReadToEndAsync();$e=$child.StandardError.ReadToEndAsync()
  if(!$child.WaitForExit(60000)){$child.Kill();throw "$name timed out"}
  Log ($o.GetAwaiter().GetResult());Log ($e.GetAwaiter().GetResult())
  if($child.ExitCode -ne 0){throw "$name exit code $($child.ExitCode)"}
  Log ("MRASIM_STAGE|"+$name.ToLowerInvariant()+"|DONE")
 }finally{$child.Dispose()}
}
function Installed-WebViewVersion {
 foreach($key in @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}','HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')){
  $value=(Get-ItemProperty -LiteralPath $key -Name pv -ErrorAction SilentlyContinue).pv
  $version=$null
  if($value -and [version]::TryParse($value,[ref]$version) -and $version -ge [version]'130.0.0.0'){
   foreach($folder in @([Environment]::GetEnvironmentVariable('ProgramFiles(x86)'),$env:ProgramFiles,$env:LOCALAPPDATA)){
    if($folder -and (Test-Path (Join-Path $folder ('Microsoft\EdgeWebView\Application\'+$value+'\msedgewebview2.exe')) -PathType Leaf)){return $value}
   }
  }
 }
 return $null
}
try{
 Log 'Offline initialization started'
 $rt=Join-Path $InstallRoot 'runtime'
 # Only invalidate readiness metadata, never installed business data.
 if(Test-Path -LiteralPath "$rt\ready.json"){Remove-Item -LiteralPath "$rt\ready.json" -Force -ErrorAction Stop}
 if(Test-Path -LiteralPath "$rt\ready.pending.json"){Remove-Item -LiteralPath "$rt\ready.pending.json" -Force -ErrorAction Stop}
 if(Test-Path -LiteralPath "$InstallRoot\offline-setup-error.txt"){Remove-Item -LiteralPath "$InstallRoot\offline-setup-error.txt" -Force -ErrorAction Stop}
 $vc=Join-Path $rt 'prerequisites\vc_redist.x64.exe'
 $vcMeta=Join-Path $rt 'prerequisites\vc-redist.json'
 $vcBundled=$false;$vcExit=$null
 Log 'MRASIM_STAGE|vc|RUNNING'
 if((Test-Path $vc) -or (Test-Path $vcMeta)){
  if(!(Test-Path $vc -PathType Leaf) -or !(Test-Path $vcMeta -PathType Leaf)){throw 'Incomplete Visual C++ prerequisite'}
  $m=Get-Content -Raw -Encoding UTF8 $vcMeta|ConvertFrom-Json
  if($m.sha256 -notmatch '^[a-fA-F0-9]{64}$' -or (Get-MrasimRuntimeFileSha256 -LiteralPath $vc) -ne $m.sha256){throw 'Visual C++ prerequisite SHA-256 mismatch'}
  Log 'Installing locally bundled Microsoft Visual C++ redistributable'
  $vcLog=Join-Path $InstallRoot 'vc-redist-install.log'
  $proc=Start-Process $vc -ArgumentList @('/install','/quiet','/norestart','/log',('"' + $vcLog + '"')) -PassThru
  if(!$proc.WaitForExit(300000)){$proc.Kill();throw 'Visual C++ installer timed out'}
  $vcExit=$proc.ExitCode
  Log "Visual C++ installer exit code: $vcExit"
  if($vcExit -notin @(0,1638,3010)){throw "Visual C++ installation failed: $vcExit"}
  $vcBundled=$true
 }
 Log 'MRASIM_STAGE|vc|DONE'
 $ini=[IO.File]::ReadAllText("$PSScriptRoot\php.ini.template").Replace('extension_dir="ext"','extension_dir="'+("$rt\php\ext").Replace('\','/')+'"')
 [IO.File]::WriteAllText("$rt\php\php.ini",$ini,[Text.UTF8Encoding]::new($false))
 $env:PHPRC="$rt\php"
 Log 'MRASIM_STAGE|webview|RUNNING'
 $webview=Join-Path $rt 'prerequisites\webview2-x64.exe'
 if(Test-Path $webview -PathType Leaf){
  $meta=Get-Content -Raw -Encoding UTF8 (Join-Path $rt 'prerequisites\webview2-x64.json')|ConvertFrom-Json
  if($meta.sha256 -ne (Get-MrasimRuntimeFileSha256 -LiteralPath $webview)){throw 'WebView2 prerequisite digest mismatch'}
  $signature=Get-MrasimTrustedAuthenticodeSignature -LiteralPath $webview
  if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft Corporation'){throw 'WebView2 prerequisite signature invalid'}
  $installedWebView=Installed-WebViewVersion
  if($installedWebView){Log "Using installed WebView2 runtime $installedWebView"}
  else{
   Log 'Installing bundled offline WebView2 runtime'
   $process=Start-Process $webview -ArgumentList @('/silent','/install') -PassThru
   if(!$process.WaitForExit(300000)){$process.Kill();throw 'WebView2 runtime installation timed out'}
   Log "WebView2 installer exit code: $($process.ExitCode)"
   if($process.ExitCode -notin @(0,1638,3010)){throw "WebView2 runtime installation failed: $($process.ExitCode)"}
   if(!(Installed-WebViewVersion)){throw 'WebView2 runtime was not registered after offline installation'}
  }
 }
 Log 'MRASIM_STAGE|webview|DONE'
 Probe 'PHP' "$rt\php\php.exe" ('"'+$PSScriptRoot+'\Check-Offline.php"')
 Probe 'MySQL' "$rt\mysql\bin\mysqld.exe" '--version'
 Probe 'Caddy' "$rt\caddy\caddy.exe" 'version'
 Probe 'JDK' "$rt\jdk\bin\java.exe" '-version'
 Log 'MRASIM_STAGE|android|RUNNING'
 foreach($p in @('android\android.jar','android\build-tools\aapt2.exe','android\build-tools\d8.bat','android\build-tools\zipalign.exe','android\build-tools\apksigner.bat')){if(!(Test-Path (Join-Path $rt $p) -PathType Leaf)){throw "Missing $p"}}
 Log 'MRASIM_STAGE|android|DONE'
 @{source='bundled offline QA runtime';installedAt=[DateTime]::UtcNow.ToString('o');networkDownload=$false;vcRuntimeBundled=$vcBundled;vcInstallerExitCode=$vcExit;restartRequested=($vcExit -eq 3010);attemptId=$AttemptId}|ConvertTo-Json|Set-Content -Encoding UTF8 "$rt\ready.pending.json"
 Move-Item "$rt\ready.pending.json" "$rt\ready.json" -Force
 Log 'Offline initialization complete'
 exit 0
}catch{Log ('FAILED '+$_.Exception.Message);[IO.File]::WriteAllText("$InstallRoot\offline-setup-error.txt",$_.Exception.Message);exit 1}

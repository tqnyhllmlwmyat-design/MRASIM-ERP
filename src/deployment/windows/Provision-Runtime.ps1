param([Parameter(Mandatory=$true)][string]$InstallRoot,[switch]$AcceptAndroidSdkLicenses)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
. "$PSScriptRoot\Runtime-FileSha256.ps1"
. "$PSScriptRoot\Runtime-Authenticode.ps1"
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$InstallRoot=[IO.Path]::GetFullPath($InstallRoot)
$rt=Join-Path $InstallRoot 'runtime'
$log=Join-Path $InstallRoot 'online-setup.log'
$curl=Join-Path ([Environment]::SystemDirectory) 'curl.exe'
$work=$null;$cache=$null
function Log([string]$message){
 [IO.File]::AppendAllText($log,([DateTime]::UtcNow.ToString('o')+' '+$message+[Environment]::NewLine))
 Write-Host $message
}
function AssertPlainPath([string]$path){
 for($item=[IO.DirectoryInfo]::new($path);$null -ne $item;$item=$item.Parent){
  if($item.Exists -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw "Redirected runtime directory: $path"}
 }
}
function Run([string]$exe,[string[]]$argv){
 & $exe @argv | Out-Host
 if($LASTEXITCODE -ne 0){throw "Failed: $(Split-Path $exe -Leaf) ($LASTEXITCODE)"}
}
function Download([string]$url,[string]$name){
 if($url -notmatch '^https://'){throw "Unsafe download: $name"}
 $out=Join-Path $cache $name
 Run $curl @('--fail','--location','--retry','3','--retry-delay','2','--connect-timeout','30','--max-time','2400','--proto','=https','--proto-redir','=https','--output',$out,$url)
 if(!(Test-Path -LiteralPath $out -PathType Leaf) -or (Get-Item -LiteralPath $out).Length -le 0){throw "Empty download: $name"}
 return $out
}
function GetZip($entry,[string]$name,[string]$sourcePattern){
 if(!$entry -or [string]$entry.sha256 -notmatch '^[0-9a-fA-F]{64}$' -or [string]$entry.url -cnotmatch $sourcePattern){throw "Missing verified official download: $name"}
 $out=Download ([string]$entry.url) $name
 if((Get-MrasimRuntimeFileSha256 -LiteralPath $out) -ne $entry.sha256){throw "Checksum mismatch: $name"}
 Log "Verified SHA-256: $name"
 return $out
}
function UnpackSingle([string]$zip,[string]$target,[string]$name){
 $tmp=Join-Path $cache $name
 Expand-Archive -LiteralPath $zip -DestinationPath $tmp
 $items=@(Get-ChildItem -LiteralPath $tmp -Force)
 if($items.Count -ne 1 -or !$items[0].PSIsContainer){throw "Unexpected archive structure: $name"}
 Move-Item -LiteralPath $items[0].FullName -Destination $target
}
function MicrosoftInstaller([string]$url,[string]$name,[string[]]$arguments){
 $file=Download $url $name
 $sig=Get-MrasimTrustedAuthenticodeSignature -LiteralPath $file
 if($sig.Status -ne 'Valid' -or !$sig.SignerCertificate -or $sig.SignerCertificate.Subject -notmatch 'Microsoft Corporation'){throw "Microsoft signature verification failed: $name"}
 $p=Start-Process -FilePath $file -ArgumentList $arguments -PassThru
 try{
  if(!$p.WaitForExit(600000)){$p.Kill();throw "Microsoft prerequisite timed out: $name"}
  if($p.ExitCode -notin @(0,1638,3010)){throw "Microsoft prerequisite failed: $name ($($p.ExitCode))"}
  Log "Verified Microsoft prerequisite: $name (exit $($p.ExitCode))"
 }finally{$p.Dispose()}
}
function InstalledWebView {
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
function WritePhpIni([string]$root,[string]$futureRoot){
 $ini=[IO.File]::ReadAllText("$PSScriptRoot\php.ini.template").Replace('extension_dir="ext"','extension_dir="'+("$futureRoot\php\ext").Replace('\','/')+'"')
 [IO.File]::WriteAllText("$root\php\php.ini",$ini,[Text.UTF8Encoding]::new($false))
}
function ValidateRuntime([string]$root){
 AssertPlainPath $root
 foreach($file in @('php\php.exe','php\php-cgi.exe','php\ext\php_pdo_mysql.dll','mysql\bin\mysqld.exe','mysql\bin\mysql.exe','mysql\bin\mysqldump.exe','caddy\caddy.exe','jdk\bin\java.exe','jdk\bin\javac.exe','jdk\bin\keytool.exe','android\android.jar','android\build-tools\aapt2.exe','android\build-tools\d8.bat','android\build-tools\zipalign.exe','android\build-tools\apksigner.bat')){
  $path=Join-Path $root $file
  if(!(Test-Path -LiteralPath $path -PathType Leaf) -or ((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw "Missing or unsafe prerequisite: $file"}
 }
 if(!(InstalledWebView)){throw 'WebView2 130+ was not registered'}
 $env:PHPRC="$root\php"
 $env:JAVA_HOME="$root\jdk"
 $env:PATH="$env:JAVA_HOME\bin;"+[Environment]::SystemDirectory+';'+$env:SystemRoot
 Run "$root\php\php.exe" @("$PSScriptRoot\Check-Offline.php")
 Run "$root\mysql\bin\mysqld.exe" @('--version')
 Run "$root\caddy\caddy.exe" @('version')
 Run "$root\jdk\bin\java.exe" @('-version')
 Run "$root\android\build-tools\aapt2.exe" @('version')
 Log 'Runtime, PHP extensions and native WebView2 validated.'
}
try{
 AssertPlainPath $InstallRoot
 if(Test-Path -LiteralPath $rt){
  # Never overwrite or delete a pre-existing runtime or business data.
  if(!(Test-Path -LiteralPath "$rt\ready.json" -PathType Leaf)){throw 'Existing runtime without readiness record. Preserve it and contact support.'}
  ValidateRuntime $rt
  Log 'Existing verified runtime reused; no downloads required.'
  exit 0
 }
 if(!(Test-Path -LiteralPath $curl -PathType Leaf)){throw 'Windows system curl.exe is required (use a supported Windows 10/11 x64 or Server release).'}
 $m=Get-Content -Raw -Encoding UTF8 "$PSScriptRoot\runtime-manifest.json"|ConvertFrom-Json
 if($m.version -ne 1){throw 'Invalid runtime manifest version'}
 $work=Join-Path $InstallRoot ('runtime-build-'+[guid]::NewGuid().ToString('N'))
 $cache=Join-Path $InstallRoot ('online-download-'+[guid]::NewGuid().ToString('N'))
 New-Item -ItemType Directory -Path $work,$cache|Out-Null
 Log '1/8 - Visual C++ runtime'
 MicrosoftInstaller 'https://aka.ms/vc14/vc_redist.x64.exe' 'vc_redist.x64.exe' @('/install','/quiet','/norestart')
 Log '2/8 - Microsoft WebView2'
 if(!(InstalledWebView)){MicrosoftInstaller 'https://go.microsoft.com/fwlink/?linkid=2124701' 'webview2-x64.exe' @('/silent','/install')}
 if(!(InstalledWebView)){throw 'WebView2 runtime missing after installation'}
 Log '3/8 - PHP 8.4.28'
 $php=GetZip $m.php 'php.zip' '^https://downloads\.php\.net/~windows/releases/archives/php-8\.4\.28-nts-Win32-vs17-x64\.zip$'
 Expand-Archive -LiteralPath $php -DestinationPath "$work\php"
 Log '4/8 - MySQL 8.4.13'
 UnpackSingle (GetZip $m.mysql 'mysql.zip' '^https://cdn\.mysql\.com/Downloads/MySQL-8\.4/mysql-8\.4\.13-winx64\.zip$') "$work\mysql" 'mysql-extract'
 Log '5/8 - Caddy 2.11.9'
 Expand-Archive -LiteralPath (GetZip $m.caddy 'caddy.zip' '^https://github\.com/caddyserver/caddy/releases/download/v2\.11\.9/caddy_2\.11\.9_windows_amd64\.zip$') -DestinationPath "$work\caddy"
 Log '6/8 - JDK 17'
 UnpackSingle (GetZip $m.jdk 'jdk.zip' '^https://github\.com/adoptium/temurin17-binaries/releases/download/[^/]+/OpenJDK17U-jdk_x64_windows_hotspot_[^/]+\.zip$') "$work\jdk" 'jdk-extract'
 $env:JAVA_HOME="$work\jdk"
 $env:PATH="$env:JAVA_HOME\bin;"+[Environment]::SystemDirectory+';'+$env:SystemRoot
 Log '7/8 - Android SDK: review the terms; accept only if you agree.'
 $sdk=Join-Path $cache 'sdk'
 New-Item -ItemType Directory -Force "$sdk\cmdline-tools"|Out-Null
 UnpackSingle (GetZip $m.androidCommandLine 'android-tools.zip' '^https://dl\.google\.com/android/repository/commandlinetools-win-15859902_latest\.zip$') "$sdk\cmdline-tools\latest" 'sdk-extract'
 $manager="$sdk\cmdline-tools\latest\bin\sdkmanager.bat"
 if($AcceptAndroidSdkLicenses){
  # Explicit unattended authorization only; ordinary interactive setup never auto-accepts.
  1..100 | ForEach-Object {'y'} | & $manager "--sdk_root=$sdk" '--licenses' | Out-Host
  if($LASTEXITCODE -ne 0){throw 'Android SDK license acceptance failed'}
 }else{Run $manager @("--sdk_root=$sdk",'--licenses')}
 Run $manager @("--sdk_root=$sdk",'platforms;android-35','build-tools;35.0.0')
 New-Item -ItemType Directory "$work\android"|Out-Null
 Copy-Item -LiteralPath "$sdk\platforms\android-35\android.jar" -Destination "$work\android\android.jar"
 Copy-Item -LiteralPath "$sdk\build-tools\35.0.0" -Destination "$work\android\build-tools" -Recurse
 if(Test-Path "$sdk\licenses"){Copy-Item -LiteralPath "$sdk\licenses" -Destination "$work\android\licenses" -Recurse}
 Log '8/8 - Final validation'
 WritePhpIni $work $work
 ValidateRuntime $work
 WritePhpIni $work $rt
 @{source='official direct downloads';installedAt=[DateTime]::UtcNow.ToString('o');networkDownload=$true;phpSha256=$m.php.sha256;mysqlSha256=$m.mysql.sha256;caddySha256=$m.caddy.sha256;javaSha256=$m.jdk.sha256;androidCommandLineSha256=$m.androidCommandLine.sha256;androidPlatform=35;androidBuildTools='35.0.0';webviewVersion=(InstalledWebView)}|ConvertTo-Json -Depth 4|Set-Content -Encoding UTF8 "$work\ready.pending.json"
 Move-Item -LiteralPath "$work\ready.pending.json" -Destination "$work\ready.json"
 if(Test-Path -LiteralPath $rt){throw 'Runtime appeared during provisioning; refusing overwrite'}
 [IO.Directory]::Move($work,$rt)
 Log 'Prerequisites ready. Local operation is available without internet.'
 exit 0
}catch{
 Log ('FAILED: '+$_.Exception.Message)
 [IO.File]::WriteAllText("$InstallRoot\online-setup-error.txt",$_.Exception.Message)
 exit 1
}finally{
 if($work -and (Test-Path -LiteralPath $work)){Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue}
 if($cache -and (Test-Path -LiteralPath $cache)){Remove-Item -LiteralPath $cache -Recurse -Force -ErrorAction SilentlyContinue}
}

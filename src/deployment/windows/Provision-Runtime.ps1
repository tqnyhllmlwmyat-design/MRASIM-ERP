param([Parameter(Mandatory=$true)][string]$InstallRoot)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
. "$PSScriptRoot\Runtime-FileSha256.ps1"
. "$PSScriptRoot\Runtime-Authenticode.ps1"
Add-Type -AssemblyName System.Windows.Forms
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$rt=Join-Path $InstallRoot 'runtime'
if(Test-Path "$rt\ready.json"){exit 0}
if(Test-Path $rt){throw 'Existing runtime without readiness record. Preserve it and contact support.'}
$msg='MRASIM downloads PHP, MySQL Community, Caddy, Temurin and Android SDK from official providers once. Read and accept the Android SDK terms in the console. Review MySQL GPL and vendor terms. No Android Studio or Gradle required.'
if([Windows.Forms.MessageBox]::Show($msg,'MRASIM prerequisites','OKCancel','Information') -ne 'OK'){exit 2}
$m=Get-Content -Raw -Encoding UTF8 "$PSScriptRoot\runtime-manifest.json"|ConvertFrom-Json
$work=Join-Path $InstallRoot ('runtime-build-'+[guid]::NewGuid().ToString('N'))
$cache=Join-Path $env:TEMP ('MRASIM-download-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $work,$cache|Out-Null
function Run($exe,[string[]]$argv){& $exe @argv;if($LASTEXITCODE -ne 0){throw "Failed: $exe ($LASTEXITCODE)"}}
function GetZip($entry,$name){
 if($entry.sha256 -notmatch '^[0-9a-fA-F]{64}$' -or $entry.url -notmatch '^https://'){throw "Missing verified download: $name"}
 $out=Join-Path $cache $name
 Run 'curl.exe' @('--fail','--location','--retry','3','--proto','=https','--proto-redir','=https','--output',$out,[string]$entry.url)
 if((Get-MrasimRuntimeFileSha256 -LiteralPath $out) -ne $entry.sha256){throw "Checksum mismatch: $name"}
 return $out
}
function UnpackSingle($zip,$target,$name){
 $tmp=Join-Path $cache $name;Expand-Archive $zip $tmp
 $dirs=@(Get-ChildItem $tmp -Directory);if($dirs.Count -ne 1){throw "Unexpected archive structure: $name"}
 Move-Item $dirs[0].FullName $target
}
try{
 Write-Host '1/6 - Visual C++ runtime'
 $vc=Join-Path $cache 'vc_redist.x64.exe'
 Run 'curl.exe' @('--fail','--location','--retry','3','--proto','=https','--proto-redir','=https','--output',$vc,'https://aka.ms/vc14/vc_redist.x64.exe')
 $sig=Get-MrasimTrustedAuthenticodeSignature -LiteralPath $vc
 if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Microsoft Corporation'){throw 'Microsoft signature verification failed'}
 $p=Start-Process $vc -ArgumentList '/install /passive /norestart' -Wait -PassThru
 if($p.ExitCode -notin @(0,1638,3010)){throw "VC runtime: $($p.ExitCode)"}
 Write-Host '2/6 - PHP'
 Expand-Archive (GetZip $m.php 'php.zip') "$work\php"
 Write-Host '3/6 - MySQL'
 UnpackSingle (GetZip $m.mysql 'mysql.zip') "$work\mysql" 'mysql-extract'
 Write-Host '4/6 - Caddy'
 Expand-Archive (GetZip $m.caddy 'caddy.zip') "$work\caddy"
 Write-Host '5/6 - JDK'
 $java=@(Invoke-RestMethod 'https://api.adoptium.net/v3/assets/latest/17/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse')[0].binary.package
 if(!$java -or $java.link -notmatch '^https://github.com/adoptium/temurin17-binaries/releases/download/'){throw 'Unexpected JDK release source'}
 UnpackSingle (GetZip @{url=$java.link;sha256=$java.checksum} 'jdk.zip') "$work\jdk" 'jdk-extract'
 $env:JAVA_HOME="$work\jdk";$env:PATH="$env:JAVA_HOME\bin;$env:PATH"
 Write-Host '6/6 - Android SDK: read the license terms and accept if you agree'
 $sdk="$work\android";New-Item -ItemType Directory -Force "$sdk\cmdline-tools"|Out-Null
 UnpackSingle (GetZip $m.androidCommandLine 'android-tools.zip') "$sdk\cmdline-tools\latest" 'sdk-extract'
 $manager="$sdk\cmdline-tools\latest\bin\sdkmanager.bat"
 Run $manager @("--sdk_root=$sdk",'--licenses')
 Run $manager @("--sdk_root=$sdk",'platforms;android-35','build-tools;35.0.0')
 foreach($file in @('php\php.exe','php\php-cgi.exe','php\ext\php_pdo_mysql.dll','mysql\bin\mysqld.exe','mysql\bin\mysql.exe','caddy\caddy.exe','jdk\bin\javac.exe','jdk\bin\keytool.exe','android\platforms\android-35\android.jar','android\build-tools\35.0.0\aapt2.exe','android\build-tools\35.0.0\d8.bat','android\build-tools\35.0.0\zipalign.exe','android\build-tools\35.0.0\apksigner.bat')){
  if(!(Test-Path (Join-Path $work $file))){throw "Missing prerequisite: $file"}
 }
 $ini=[IO.File]::ReadAllText("$PSScriptRoot\php.ini.template").Replace('extension_dir="ext"','extension_dir="'+("$rt\php\ext").Replace('\','/')+'"')
 [IO.File]::WriteAllText("$work\php\php.ini",$ini,[Text.UTF8Encoding]::new($false))
 @{source='official direct downloads';installedAt=[DateTime]::UtcNow.ToString('o');javaSha256=$java.checksum}|ConvertTo-Json|Set-Content -Encoding UTF8 "$work\ready.json"
 Move-Item $work $rt
 Write-Host 'Prerequisites ready.'
} catch {
 [Windows.Forms.MessageBox]::Show($_.Exception.Message,'MRASIM prerequisites failed')|Out-Null
 throw
} finally {
 if(Test-Path $work){Remove-Item $work -Recurse -Force}
 if(Test-Path $cache){Remove-Item $cache -Recurse -Force}
}

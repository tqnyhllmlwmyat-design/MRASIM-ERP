param([Parameter(Mandatory=$true)][string]$RuntimeDirectory,[Parameter(Mandatory=$true)][string]$InnoCompiler)
$ErrorActionPreference='Stop';$root=(Resolve-Path "$PSScriptRoot\..\..").Path;$stage="$PSScriptRoot\stage"
# Staging is intentionally explicit; never download executables during customer setup.
foreach($f in @('php\php.exe','php\php-cgi.exe','php\ext\php_pdo_mysql.dll','mysql\bin\mysqld.exe','mysql\bin\mysql.exe','caddy\caddy.exe','jdk\bin\javac.exe','jdk\bin\keytool.exe','android\android.jar','android\build-tools\aapt2.exe','android\build-tools\d8.bat','android\build-tools\zipalign.exe','android\build-tools\apksigner.bat')){if(!(Test-Path (Join-Path $RuntimeDirectory $f))){throw "Missing required runtime: $f"}}
$vc=Join-Path $RuntimeDirectory 'prerequisites\vc_redist.x64.exe'
$vcMeta=Join-Path $RuntimeDirectory 'prerequisites\vc-redist.json'
if((Test-Path $vc) -or (Test-Path $vcMeta)){
 if(!(Test-Path $vc -PathType Leaf) -or !(Test-Path $vcMeta -PathType Leaf)){throw 'Incomplete VC prerequisite'}
 $sig=Get-AuthenticodeSignature $vc
 if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Microsoft Corporation'){throw 'Visual C++ signature verification failed'}
 $m=Get-Content -Raw -Encoding UTF8 $vcMeta|ConvertFrom-Json
 if($m.sha256 -ne (Get-FileHash $vc -Algorithm SHA256).Hash){throw 'Visual C++ digest mismatch at build'}
}
. "$PSScriptRoot\Stage-InstallerSource.ps1"
Copy-MrasimInstallerSource -SourceRoot $root -StageRoot $stage -Mode Offline
Copy-Item $RuntimeDirectory "$stage\runtime" -Recurse
Copy-Item "$PSScriptRoot\php.ini.template" "$stage\runtime\php\php.ini" -Force
Copy-MrasimInstallerNativeRuntime -SourceRoot $root -StageRoot $stage -RuntimeDirectory $RuntimeDirectory
foreach($file in @('webview2-x64.exe','webview2-x64.json')){if(!(Test-Path (Join-Path $RuntimeDirectory ('prerequisites\'+$file)) -PathType Leaf)){throw "Missing offline WebView2 prerequisite: $file"}}
if(Test-Path "$RuntimeDirectory\third-party-notices"){Copy-Item "$RuntimeDirectory\third-party-notices" "$stage\third-party-notices" -Recurse}
# Ensure the installer never contains a prebuilt APK or signing identity.
$bad=@(Get-ChildItem $stage -Recurse -File | Where-Object {$_.Extension -in @('.apk','.p12','.jks','.dpapi')})
if($bad.Count){throw 'Prebuilt APK or private signing material found in stage'}
& $InnoCompiler "$PSScriptRoot\setup.iss";if($LASTEXITCODE -ne 0){throw 'Installer build failed'}
$output=Join-Path $PSScriptRoot 'output\MRASIM_Setup_Offline_QA.exe'
$engine=Join-Path $PSScriptRoot 'output\MRASIM.Engine.exe'
Move-Item $output $engine -Force
& "$PSScriptRoot\Build-InstallerHost.ps1" -RuntimeDirectory $RuntimeDirectory -Engine $engine -Output $output

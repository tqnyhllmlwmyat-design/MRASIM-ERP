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
if(Test-Path $stage){throw 'Remove old staging directory manually after confirming it is a previous build.'};New-Item -ItemType Directory $stage|Out-Null
foreach($dir in @('app','bin','database','public','config')){Copy-Item "$root\$dir" $stage -Recurse};New-Item -ItemType Directory "$stage\deployment\windows" -Force|Out-Null;Copy-Item "$root\deployment\android" "$stage\deployment" -Recurse;New-Item -ItemType Directory "$stage\sync" -Force|Out-Null;Copy-Item "$root\sync\BranchTransport.php","$root\sync\TransportNetwork.php" "$stage\sync";foreach($script in @('Launch.ps1','Startup-Splash.ps1','MRASIM.ico','First-Run.ps1','Complete-Setup.ps1','Stop-ManagedServer.ps1','Export-Android.ps1','Android-Branding.ps1','Server.ps1','Invoke-Provision.ps1','Local-Backup.ps1','Restore-NewServer.ps1','Scheduled-Backup.ps1','Discovery.ps1','Prepare-Offline.ps1','Check-Offline.php','php.ini.template')){Copy-Item "$PSScriptRoot\$script" "$stage\deployment\windows"};Copy-Item $RuntimeDirectory "$stage\runtime" -Recurse; Copy-Item "$PSScriptRoot\php.ini.template" "$stage\runtime\php\php.ini" -Force
Copy-Item "$root\docs\ANDROID_VENUE_EXPORT_AR.md" "$stage\ANDROID_VENUE_EXPORT_AR.md"
Copy-Item "$root\docs\ACADEMIC_OFFLINE_AR.md" "$stage\ACADEMIC_OFFLINE_AR.md"
Copy-Item "$root\docs\INSTALLER_ADMIN_ACCEPTANCE_AR.md" "$stage\INSTALLER_ADMIN_ACCEPTANCE_AR.md"
foreach($file in @('MRASIM.Desktop.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll')){
 $desktopFile=Join-Path $RuntimeDirectory ('desktop\'+$file)
 if(!(Test-Path $desktopFile -PathType Leaf)){throw "Missing desktop runtime: $file"}
 Copy-Item $desktopFile "$stage\deployment\windows"
}
Copy-Item "$PSScriptRoot\Setup-Bridge.ps1","$PSScriptRoot\Management-Bridge.ps1" "$stage\deployment\windows"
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

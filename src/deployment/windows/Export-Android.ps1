param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$Settings,[Parameter(Mandatory=$true)][string]$Destination,[ValidateSet("ORG","BRANCH","HALL")][string]$TargetKind="ORG",[string]$TargetId,[string]$TargetName,[string]$Logo)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
. "$PSScriptRoot\Runtime-FileSha256.ps1"
Add-Type -AssemblyName System.Drawing
function Run([string]$exe,[string[]]$argv){ & $exe @argv; if($LASTEXITCODE -ne 0){throw "Build failed: $exe ($LASTEXITCODE)"} }
. (Join-Path $PSScriptRoot 'Android-Branding.ps1')
function Save-Identity($Object,[string]$Path){
 $tmp=$Path+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
 $previous=$tmp+'.previous'
 try{
  [IO.File]::WriteAllText($tmp,($Object|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
  if(Test-Path -LiteralPath $Path){
   # Windows PowerShell can bind a null string backup path as an empty string.
   # Use an explicit backup beside the destination to retain atomic replacement.
   [IO.File]::Replace($tmp,$Path,$previous)
   Remove-Item -LiteralPath $previous -ErrorAction SilentlyContinue
  }else{
   [IO.File]::Move($tmp,$Path)
  }
 }finally{
  Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue
 }
}
$c=Get-Content -Raw -Encoding UTF8 $Settings | ConvertFrom-Json
if($c.orgId -notmatch '^[a-f0-9]{32}$' -or $c.endpoint -notmatch '^https://[^?#]+/$'){throw 'Invalid organization configuration'}
if(Test-Path -LiteralPath $Destination){throw 'Choose a new output filename'}
$guardRoot=Join-Path (Split-Path $Settings) 'signing';New-Item -ItemType Directory -Force $guardRoot|Out-Null
$guard=[IO.File]::Open((Join-Path $guardRoot '.android-export.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
try{
if(!$TargetId){$TargetId=[string]$c.orgId}
if($TargetId -notmatch '^[a-f0-9]{32}$'){throw 'Invalid stable export target ID'}
$legacy=$TargetKind -eq 'ORG' -and $TargetId -eq $c.orgId
if($TargetKind -eq 'ORG' -and !$legacy){throw 'Organization mismatch'}
$keyDir=Join-Path (Split-Path $Settings) 'signing'
if(!$legacy){$keyDir=Join-Path $keyDir ('targets\'+$TargetKind.ToLowerInvariant()+'-'+$TargetId)}
New-Item -ItemType Directory -Force $keyDir|Out-Null
$lock=[IO.File]::Open((Join-Path $keyDir '.export.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
$work=$null;$oldPath=$env:PATH;$oldJava=$env:JAVA_HOME
try{
$identityPath=Join-Path $keyDir 'identity.json'
$identity=if(Test-Path $identityPath){Get-Content -Raw -Encoding UTF8 $identityPath|ConvertFrom-Json}else{$null}
$package=if($legacy){'org.mrasim.i'+$c.orgId}else{'org.mrasim.i'+$c.orgId+'.'+$TargetKind.ToLowerInvariant()+$TargetId}
if($identity -and ($identity.package -ne $package -or $identity.orgId -ne $c.orgId)){throw 'Export identity does not match this organization'}
if($identity -and !(Test-Path (Join-Path $keyDir 'release.p12'))){throw 'Original signing key missing; restore a backup, never replace the key'}
if(!$identity){$identity=[pscustomobject]@{orgId=$c.orgId;targetId=$TargetId;kind=$TargetKind;package=$package;name=$c.name;nextVersion=1;certificateSha256=''}}
if($TargetName){$identity.name=$TargetName}
if([string]::IsNullOrWhiteSpace([string]$identity.name) -or ([string]$identity.name).Length -gt 180){throw 'Invalid application name'}
$chosenLogo=if($Logo){$Logo}elseif(Test-Path (Join-Path $keyDir 'logo.png')){Join-Path $keyDir 'logo.png'}else{[string]$c.logo}
# Decode and normalize outside the public web root. Persist only after validation.
$im=[Drawing.Image]::FromFile($chosenLogo)
try{
 if($im.Width -gt 8192 -or $im.Height -gt 8192 -or (Get-Item -LiteralPath $chosenLogo).Length -gt 5242880){throw 'Logo is too large'}
 $tmpLogo=Join-Path $keyDir ('logo-'+[guid]::NewGuid().ToString('N')+'.png')
 $im.Save($tmpLogo,[Drawing.Imaging.ImageFormat]::Png)
}finally{$im.Dispose()}
Move-Item -LiteralPath $tmpLogo -Destination (Join-Path $keyDir 'logo.png') -Force
$chosenLogo=Join-Path $keyDir 'logo.png'
$rt=Join-Path $InstallRoot 'runtime';$jdk=Join-Path $rt 'jdk';$bt=Join-Path $rt 'android\build-tools';$jar=Join-Path $rt 'android\android.jar';if(Test-Path "$rt\android\platforms\android-35\android.jar"){$jar="$rt\android\platforms\android-35\android.jar";$bt="$rt\android\build-tools\35.0.0"};$env:JAVA_HOME=$jdk;$env:PATH="$jdk\bin;$env:PATH"
foreach($p in @("$jdk\bin\javac.exe","$jdk\bin\keytool.exe","$bt\aapt2.exe","$bt\d8.bat","$bt\apksigner.bat","$bt\zipalign.exe",$jar)){if(!(Test-Path $p)){throw "Missing build dependency: $p"}}
$work=Join-Path ([IO.Path]::GetTempPath()) ('MRASIM-'+[guid]::NewGuid()); New-Item -ItemType Directory -Path $work | Out-Null
try{
 $site="$work\assets\site";New-Item -ItemType Directory -Path $site,"$work\res\drawable","$work\res\values","$work\classes","$work\dex","$work\gen" | Out-Null
 $pub=Join-Path $InstallRoot 'public'; foreach($folder in @('css','js','assets','icons')){Copy-Item "$pub\$folder" $site -Recurse}
 $html=[IO.File]::ReadAllText("$pub\index.php");$html=$html.Substring($html.IndexOf('<!doctype html>'));[IO.File]::WriteAllText("$site\index.html",$html,[Text.UTF8Encoding]::new($false))
 $version=if($legacy){[Math]::Max([int]$c.nextVersion,[int]$identity.nextVersion)}else{[int]$identity.nextVersion}; if($version -lt 1 -or $version -ge 2147483647){throw 'Invalid version'}
 $manifest=[IO.File]::ReadAllText("$InstallRoot\deployment\android\AndroidManifest.xml.template").Replace('__PACKAGE__',$package).Replace('__VERSION__',[string]$version)
 [IO.File]::WriteAllText("$work\AndroidManifest.xml",$manifest,[Text.UTF8Encoding]::new($false))
 $name=[Security.SecurityElement]::Escape(([string]$identity.name).Replace("\","\\").Replace('"','\"'));$name=$name.Replace("'","\'")
 [IO.File]::WriteAllText("$work\res\values\strings.xml",'<resources><string name="app_name" formatted="false">"'+$name+'"</string></resources>',[Text.UTF8Encoding]::new($false))
 $branding=New-AndroidBranding $chosenLogo "$work\res"
 # Only the exported app gets the generated, strictly numeric palette CSS.
 # Keep business controls, contrast and the desktop portal theme unchanged.
 $brandCss=':root{--mrasim-brand-background:'+$branding.background+';--mrasim-brand-foreground:'+$branding.foreground+';--mrasim-brand-surface:'+$branding.surface+';background:var(--mrasim-brand-surface)}.p-portal,.p-portal-private{background:var(--mrasim-brand-surface)}.erp-shell{--erp-surface:var(--mrasim-brand-surface)}.brand-mark,.p-brand-mark,.erp-brand-mark{background:var(--mrasim-brand-background);color:var(--mrasim-brand-foreground)}'
 [IO.File]::WriteAllText("$site\css\organization-brand.css",$brandCss,[Text.UTF8Encoding]::new($false))
 if(!$html.Contains('</head>')){throw 'Packaged site head missing'}
 $html=$html.Replace('</head>','<link rel="stylesheet" href="./css/organization-brand.css"><script src="./js/native-files.js"></script></head>')
 [IO.File]::WriteAllText("$site\index.html",$html,[Text.UTF8Encoding]::new($false))
 Copy-Item "$work\res\drawable\logo.png" "$site\icons\organization.png"; $mobile=@{name=$identity.name;orgId=$c.orgId;targetId=$TargetId;targetKind=$TargetKind;package=$package;endpoint=$c.endpoint;pin=$c.pin;brandBackground=$branding.background;brandForeground=$branding.foreground;brandSurface=$branding.surface};[IO.File]::WriteAllText("$site\installation.json",($mobile|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
 $profile=Join-Path (Split-Path $Settings) 'storage\mobile-connection.json'
 if(Test-Path $profile -PathType Leaf){
  if((Get-Item $profile).Length -gt 32768){throw 'Connection profile exceeds limit'}
  Copy-Item $profile "$site\connection-profile.json"
 }
 Run "$bt\aapt2.exe" @('compile','--dir',"$work\res",'-o',"$work\compiled.zip")
 Run "$bt\aapt2.exe" @('link','-I',$jar,'--manifest',"$work\AndroidManifest.xml",'-A',"$work\assets",'--java',"$work\gen",'-o',"$work\base.apk","$work\compiled.zip")
 $java=Join-Path $InstallRoot 'deployment\android\src\org\mrasim\app\MainActivity.java';$compatibility=Join-Path $InstallRoot 'deployment\android\src\org\mrasim\app\WebViewCompatibility.java';$filePolicy=Join-Path $InstallRoot 'deployment\android\src\org\mrasim\app\MobileFilePolicy.java';$fileProvider=Join-Path $InstallRoot 'deployment\android\src\org\mrasim\app\MobileFileProvider.java';Run "$jdk\bin\javac.exe" @('-encoding','UTF-8','-source','8','-target','8','-classpath',$jar,'-d',"$work\classes",$java,$compatibility,$filePolicy,$fileProvider)
 $classes=@(Get-ChildItem "$work\classes" -Recurse -Filter *.class | ForEach-Object FullName);Run "$bt\d8.bat" (@('--min-api','23','--lib',$jar,'--output',"$work\dex")+$classes)
 Add-Type -AssemblyName System.IO.Compression; Add-Type -AssemblyName System.IO.Compression.FileSystem; $zip=[IO.Compression.ZipFile]::Open("$work\base.apk",[IO.Compression.ZipArchiveMode]::Update);try{
  # aapt2 on Windows may write assets/site\...; Android's AssetManager requires '/'.
  foreach($entry in @($zip.Entries|Where-Object {$_.FullName.Contains('\')})){
   $normalized=$entry.FullName.Replace('\','/')
   if($zip.GetEntry($normalized)){throw "Duplicate APK asset: $normalized"}
   $mem=New-Object IO.MemoryStream
   try{
    $src=$entry.Open();try{$src.CopyTo($mem)}finally{$src.Dispose()}
    $entry.Delete()
    $new=$zip.CreateEntry($normalized,[IO.Compression.CompressionLevel]::Optimal)
    $dest=$new.Open();try{$mem.Position=0;$mem.CopyTo($dest)}finally{$dest.Dispose()}
   }finally{$mem.Dispose()}
  }
  foreach($dex in (Get-ChildItem "$work\dex" -Filter *.dex)){[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$dex.FullName,$dex.Name)|Out-Null}
  foreach($required in @('AndroidManifest.xml','resources.arsc','classes.dex','assets/site/index.html','assets/site/installation.json','assets/site/icons/organization.png','assets/site/css/organization-brand.css','assets/site/js/native-files.js','assets/site/assets/cairo-ar.woff2')){
   if(!$zip.GetEntry($required)){throw "APK missing required entry: $required"}
  }
  if(@($zip.Entries|Where-Object {$_.FullName.Contains('\')}).Count -ne 0){throw 'Invalid APK asset path'}
 }finally{$zip.Dispose()}
 Run "$bt\zipalign.exe" @('-f','4',"$work\base.apk","$work\aligned.apk")
 $keystore="$keyDir\release.p12";$passwordFile="$keyDir\password.dpapi"
 if((Test-Path $keystore) -xor (Test-Path $passwordFile)){throw 'Signing key incomplete; restore the original key before exporting'}
 if(!(Test-Path $keystore)){ $rng=[Security.Cryptography.RandomNumberGenerator]::Create();$bytes=New-Object byte[] 32;$rng.GetBytes($bytes);$pass=[Convert]::ToBase64String($bytes);$pass|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString|Set-Content $passwordFile; $env:MRASIM_SIGN_PASS=$pass; Run "$jdk\bin\keytool.exe" @('-genkeypair','-alias','mrasim','-keyalg','RSA','-keysize','3072','-validity','10000','-storetype','PKCS12','-keystore',$keystore,'-storepass:env','MRASIM_SIGN_PASS','-dname','CN=MRASIM Organization') }
 else{ $secure=Get-Content $passwordFile|ConvertTo-SecureString;$env:MRASIM_SIGN_PASS=[Net.NetworkCredential]::new('',$secure).Password }
 Run "$jdk\bin\keytool.exe" @('-exportcert','-alias','mrasim','-keystore',$keystore,'-storepass:env','MRASIM_SIGN_PASS','-file',"$work\certificate.der")
 $certificate=(Get-MrasimRuntimeFileSha256 -LiteralPath "$work\certificate.der").ToLowerInvariant()
 if($identity.certificateSha256 -and $identity.certificateSha256 -ne $certificate){throw 'Signing certificate changed; restore the original key'}
 $identity.certificateSha256=$certificate
 Run "$bt\apksigner.bat" @('sign','--ks',$keystore,'--ks-key-alias','mrasim','--ks-pass','env:MRASIM_SIGN_PASS','--key-pass','env:MRASIM_SIGN_PASS','--out',"$work\signed.apk","$work\aligned.apk")
 Run "$bt\apksigner.bat" @('verify','--verbose',"$work\signed.apk")
 if(Test-Path -LiteralPath $Destination){throw 'Choose a new output filename to prevent overwriting an existing APK'}
 # Reserve a version before publishing: an interrupted export may skip a number,
 # but cannot reuse a published version or silently create a replacement key.
 $identity.nextVersion=$version+1;Save-Identity $identity $identityPath
 if($legacy){$c.nextVersion=$version+1;Save-Identity $c $Settings}
 Copy-Item "$work\signed.apk" $Destination
 @{package=$package;name=$identity.name;versionCode=$version;targetId=$TargetId;kind=$TargetKind;certificateSha256=$certificate;sha256=(Get-MrasimRuntimeFileSha256 -LiteralPath $Destination);bytes=(Get-Item -LiteralPath $Destination).Length}|ConvertTo-Json|Set-Content -Encoding UTF8 ($Destination+'.json')
 Write-Output "APK exported: $Destination"
}finally{Remove-Item Env:MRASIM_SIGN_PASS -ErrorAction SilentlyContinue;if($work){Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue}}
}finally{$env:PATH=$oldPath;$env:JAVA_HOME=$oldJava;$lock.Dispose()}

}finally{$guard.Dispose()}

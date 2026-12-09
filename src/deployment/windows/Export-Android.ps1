param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$Settings,[Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
function Run([string]$exe,[string[]]$argv){ & $exe @argv; if($LASTEXITCODE -ne 0){throw "Build failed: $exe ($LASTEXITCODE)"} }
$c=Get-Content -Raw -Encoding UTF8 $Settings | ConvertFrom-Json
if($c.orgId -notmatch '^[a-f0-9]{32}$' -or $c.endpoint -notmatch '^https://[^?#]+/$'){throw 'Invalid organization configuration'}
$rt=Join-Path $InstallRoot 'runtime';$jdk=Join-Path $rt 'jdk';$bt=Join-Path $rt 'android\build-tools';$jar=Join-Path $rt 'android\android.jar';if(Test-Path "$rt\android\platforms\android-35\android.jar"){$jar="$rt\android\platforms\android-35\android.jar";$bt="$rt\android\build-tools\35.0.0"};$env:JAVA_HOME=$jdk;$env:PATH="$jdk\bin;$env:PATH"
foreach($p in @("$jdk\bin\javac.exe","$jdk\bin\keytool.exe","$bt\aapt2.exe","$bt\d8.bat","$bt\apksigner.bat","$bt\zipalign.exe",$jar)){if(!(Test-Path $p)){throw "Missing build dependency: $p"}}
$work=Join-Path ([IO.Path]::GetTempPath()) ('MRASIM-'+[guid]::NewGuid()); New-Item -ItemType Directory -Path $work | Out-Null
try{
 $site="$work\assets\site";New-Item -ItemType Directory -Path $site,"$work\res\drawable","$work\res\values","$work\classes","$work\dex","$work\gen" | Out-Null
 $pub=Join-Path $InstallRoot 'public'; foreach($folder in @('css','js','assets','icons')){Copy-Item "$pub\$folder" $site -Recurse}
 $html=[IO.File]::ReadAllText("$pub\index.php");$html=$html.Substring($html.IndexOf('<!doctype html>'));[IO.File]::WriteAllText("$site\index.html",$html,[Text.UTF8Encoding]::new($false))
 $version=[int]$c.nextVersion; if($version -lt 1){throw 'Invalid version'}
 $package='org.mrasim.i'+$c.orgId
 $manifest=[IO.File]::ReadAllText("$InstallRoot\deployment\android\AndroidManifest.xml.template").Replace('__PACKAGE__',$package).Replace('__VERSION__',[string]$version)
 [IO.File]::WriteAllText("$work\AndroidManifest.xml",$manifest,[Text.UTF8Encoding]::new($false))
 $name=[Security.SecurityElement]::Escape([string]$c.name);$name=$name.Replace("'","\'")
 [IO.File]::WriteAllText("$work\res\values\strings.xml",'<resources><string name="app_name">'+$name+'</string></resources>',[Text.UTF8Encoding]::new($false))
 $logo=[Drawing.Image]::FromFile([string]$c.logo);try{$bitmap=[Drawing.Bitmap]::new(512,512);$g=[Drawing.Graphics]::FromImage($bitmap);$g.Clear([Drawing.Color]::Transparent);$g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic;$scale=[Math]::Min(512/$logo.Width,512/$logo.Height);$w=[int]($logo.Width*$scale);$h=[int]($logo.Height*$scale);$g.DrawImage($logo,[int]((512-$w)/2),[int]((512-$h)/2),$w,$h);$g.Dispose();$bitmap.Save("$work\res\drawable\logo.png",[Drawing.Imaging.ImageFormat]::Png);$bitmap.Dispose()}finally{$logo.Dispose()}
 Copy-Item "$work\res\drawable\logo.png" "$site\icons\organization.png"; $mobile=@{name=$c.name;orgId=$c.orgId;endpoint=$c.endpoint;pin=$c.pin};[IO.File]::WriteAllText("$site\installation.json",($mobile|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
 $profile=Join-Path (Split-Path $Settings) 'storage\mobile-connection.json'
 if(Test-Path $profile -PathType Leaf){
  if((Get-Item $profile).Length -gt 32768){throw 'Connection profile exceeds limit'}
  Copy-Item $profile "$site\connection-profile.json"
 }
 Run "$bt\aapt2.exe" @('compile','--dir',"$work\res",'-o',"$work\compiled.zip")
 Run "$bt\aapt2.exe" @('link','-I',$jar,'--manifest',"$work\AndroidManifest.xml",'-A',"$work\assets",'--java',"$work\gen",'-o',"$work\base.apk","$work\compiled.zip")
 $java=Join-Path $InstallRoot 'deployment\android\src\org\mrasim\app\MainActivity.java';Run "$jdk\bin\javac.exe" @('-encoding','UTF-8','-source','8','-target','8','-classpath',$jar,'-d',"$work\classes",$java)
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
  foreach($required in @('AndroidManifest.xml','resources.arsc','classes.dex','assets/site/index.html','assets/site/installation.json','assets/site/icons/organization.png','assets/site/assets/cairo-ar.woff2')){
   if(!$zip.GetEntry($required)){throw "APK missing required entry: $required"}
  }
  if(@($zip.Entries|Where-Object {$_.FullName.Contains('\')}).Count -ne 0){throw 'Invalid APK asset path'}
 }finally{$zip.Dispose()}
 Run "$bt\zipalign.exe" @('-f','4',"$work\base.apk","$work\aligned.apk")
 $keyDir=Join-Path (Split-Path $Settings) 'signing';New-Item -ItemType Directory -Force $keyDir|Out-Null;$keystore="$keyDir\release.p12";$passwordFile="$keyDir\password.dpapi"
 if((Test-Path $keystore) -xor (Test-Path $passwordFile)){throw 'Signing key incomplete; restore the original key before exporting'}
 if(!(Test-Path $keystore)){ $rng=[Security.Cryptography.RandomNumberGenerator]::Create();$bytes=New-Object byte[] 32;$rng.GetBytes($bytes);$pass=[Convert]::ToBase64String($bytes);$pass|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString|Set-Content $passwordFile; $env:MRASIM_SIGN_PASS=$pass; Run "$jdk\bin\keytool.exe" @('-genkeypair','-alias','mrasim','-keyalg','RSA','-keysize','3072','-validity','10000','-storetype','PKCS12','-keystore',$keystore,'-storepass:env','MRASIM_SIGN_PASS','-dname','CN=MRASIM Organization') }
 else{ $secure=Get-Content $passwordFile|ConvertTo-SecureString;$env:MRASIM_SIGN_PASS=[Net.NetworkCredential]::new('',$secure).Password }
 Run "$bt\apksigner.bat" @('sign','--ks',$keystore,'--ks-key-alias','mrasim','--ks-pass','env:MRASIM_SIGN_PASS','--key-pass','env:MRASIM_SIGN_PASS','--out',"$work\signed.apk","$work\aligned.apk")
 Run "$bt\apksigner.bat" @('verify','--verbose',"$work\signed.apk")
 if(Test-Path $Destination){throw 'Choose a new output filename to prevent overwriting an existing APK'}
 Copy-Item "$work\signed.apk" $Destination; $c.nextVersion=$version+1; $c|ConvertTo-Json|Set-Content -Encoding UTF8 $Settings
 Write-Output "APK exported: $Destination"
}finally{Remove-Item Env:MRASIM_SIGN_PASS -ErrorAction SilentlyContinue;Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue}

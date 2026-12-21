param([string]$InstallRoot,[string]$Settings,[string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force $OutputDirectory|Out-Null
$export=Join-Path $InstallRoot 'deployment\windows\Export-Android.ps1'
$a='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';$b='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
foreach($case in @(@('hall-a-v1','HALL',$a,'قاعة الياسمين'),@('hall-a-v2','HALL',$a,'قاعة الياسمين الجديدة'),@('hall-b-v1','HALL',$b,'قاعة الورد & الندى @ 20%'),@('branch-a-v1','BRANCH',$a,'مركز الاحتفالات'))){
 & $export -InstallRoot $InstallRoot -Settings $Settings -Destination (Join-Path $OutputDirectory ($case[0]+'.apk')) -TargetKind $case[1] -TargetId $case[2] -TargetName $case[3]
}
function Read($name){Get-Content -Raw -Encoding UTF8 (Join-Path $OutputDirectory ($name+'.apk.json'))|ConvertFrom-Json}
$a1=Read 'hall-a-v1';$a2=Read 'hall-a-v2';$b1=Read 'hall-b-v1';$branch=Read 'branch-a-v1'
if($a1.package -ne $a2.package -or $a1.certificateSha256 -ne $a2.certificateSha256 -or $a2.versionCode -ne 2){throw 'Hall update identity changed'}
if(@($a1.package,$b1.package,$branch.package|Select-Object -Unique).Count -ne 3){throw 'Target package collision'}
if(@($a1.certificateSha256,$b1.certificateSha256,$branch.certificateSha256|Select-Object -Unique).Count -ne 3){throw 'Target signing certificates are not independent'}
if($b1.versionCode -ne 1 -or $branch.versionCode -ne 1 -or $a2.name -ne 'قاعة الياسمين الجديدة'){throw 'Versions or target names are incorrect'}
$bt=Join-Path $InstallRoot 'runtime\android\build-tools'
$reports=@()
foreach($name in @('hall-a-v1','hall-a-v2','hall-b-v1','branch-a-v1')){
 $apk=Join-Path $OutputDirectory ($name+'.apk')
 $cert=& "$bt\apksigner.bat" verify --print-certs $apk
 if($LASTEXITCODE -ne 0){throw 'Actual APK signature verification failed'}
 $meta=Read $name
 $fingerprint=($cert|Where-Object {$_ -match 'certificate SHA-256 digest:'}|Select-Object -First 1)-replace '^.*digest:\s*',''
 if($fingerprint.Trim().ToLowerInvariant() -ne $meta.certificateSha256){throw 'APK certificate differs from recorded identity'}
 $badging=& "$bt\aapt2.exe" dump badging $apk
 if($LASTEXITCODE -ne 0 -or ($badging -join "`n") -notmatch ([regex]::Escape("name='$($meta.package)'"))){throw 'Compiled APK package differs from identity'}
 $reports+=@{file=$name+'.apk';package=$meta.package;version=$meta.versionCode;certificate=$fingerprint.Trim();verified=$true}
}
# Refuse missing original key rather than silently issuing a new signer.
$key=Join-Path (Split-Path $Settings) ('signing\targets\hall-'+$a+'\release.p12')
Move-Item $key ($key+'.held')
$rejected=$false
try{try{& $export -InstallRoot $InstallRoot -Settings $Settings -Destination (Join-Path $OutputDirectory 'must-not-exist.apk') -TargetKind HALL -TargetId $a}catch{$rejected=$true}}finally{Move-Item ($key+'.held') $key}
if(!$rejected -or (Test-Path (Join-Path $OutputDirectory 'must-not-exist.apk'))){throw 'Missing signing key was not rejected'}
$busy=[IO.File]::Open((Join-Path (Split-Path $Settings) 'signing\.android-export.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
$rejected=$false
try{try{& $export -InstallRoot $InstallRoot -Settings $Settings -Destination (Join-Path $OutputDirectory 'concurrent-must-not-exist.apk') -TargetKind HALL -TargetId $a}catch{$rejected=$true}}finally{$busy.Dispose()}
if(!$rejected){throw 'Concurrent export was not rejected'}
# Verify generated icon dimensions, transparency and safe margins directly.
. (Join-Path $InstallRoot 'deployment\windows\Android-Branding.ps1')
$res=Join-Path $OutputDirectory 'branding';New-Item -ItemType Directory -Force $res|Out-Null
$c=Get-Content -Raw -Encoding UTF8 $Settings|ConvertFrom-Json
New-AndroidBranding $c.logo $res
foreach($size in @(@('mdpi',48),@('hdpi',72),@('xhdpi',96),@('xxhdpi',144),@('xxxhdpi',192))){
 $im=[Drawing.Bitmap]::FromFile((Join-Path $res ('mipmap-'+$size[0]+'\ic_launcher.png')))
 try{if($im.Width -ne $size[1] -or $im.Height -ne $size[1] -or $im.GetPixel(0,0).A -ne 0){throw 'Incorrect icon dimensions or transparent margin'}}finally{$im.Dispose()}
}
@{apks=$reports;independentTargets=$true;stableUpdate=$true;missingKeyRejected=$true;iconSizesVerified=$true}|ConvertTo-Json -Depth 6|Set-Content -Encoding UTF8 (Join-Path $OutputDirectory 'android-identities.json')

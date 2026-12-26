$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$root=Split-Path $PSScriptRoot
. "$root\src\deployment\windows\Android-Branding.ps1"
Add-Type -AssemblyName System.Drawing
$dir=Join-Path ([IO.Path]::GetTempPath()) ('mrasim-org-brand-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir | Out-Null
function Require($condition,[string]$message){if(!$condition){throw $message};Write-Host "PASS $message"}
function Fixture([string]$path,[Drawing.Color]$color){
 $b=[Drawing.Bitmap]::new(200,100);try{$g=[Drawing.Graphics]::FromImage($b);try{$g.Clear([Drawing.Color]::Transparent);$brush=[Drawing.SolidBrush]::new($color);try{$g.FillRectangle($brush,15,10,170,80)}finally{$brush.Dispose()}}finally{$g.Dispose()};$b.Save($path,[Drawing.Imaging.ImageFormat]::Png)}finally{$b.Dispose()}
}
function Luminance([string]$hex){
 $c=[Drawing.ColorTranslator]::FromHtml($hex)
 $v=@($c.R,$c.G,$c.B)|ForEach-Object {$x=$_/255.0;if($x -le .04045){$x/12.92}else{[Math]::Pow(($x+.055)/1.055,2.4)}}
 return (.2126*$v[0]+.7152*$v[1]+.0722*$v[2])
}
try{
 $a=Join-Path $dir 'a.png';$b=Join-Path $dir 'b.png';Fixture $a ([Drawing.Color]::FromArgb(255,185,36,28));Fixture $b ([Drawing.Color]::FromArgb(255,20,75,190))
 $resA=Join-Path $dir 'a-res';$resB=Join-Path $dir 'b-res';$resA2=Join-Path $dir 'a2-res'
 $brandA=New-AndroidBranding $a $resA
 Require ($null -ne $brandA -and $brandA.background) 'branding generates a palette from actual supplied logo'
 $brandB=New-AndroidBranding $b $resB;$brandA2=New-AndroidBranding $a $resA2
 Require ($brandA.background -cne $brandB.background -and $brandA.surface -cne $brandB.surface) 'clearly different logo produces independent brand background and surface'
 Require ($brandA.background -ceq $brandA2.background -and $brandA.foreground -ceq $brandA2.foreground -and $brandA.surface -ceq $brandA2.surface) 'same logo produces stable palette'
 foreach($pair in @(@($resA,$brandA),@($resB,$brandB))){
  $res=$pair[0];$pal=$pair[1]
  foreach($color in @($pal.background,$pal.foreground,$pal.surface)){Require ($color -cmatch '^#[0-9A-F]{6}$') 'palette is strict six-digit RGB'}
  $l1=Luminance $pal.background;$l2=Luminance $pal.foreground
  Require (([Math]::Max($l1,$l2)+.05)/([Math]::Min($l1,$l2)+.05) -ge 4.5) 'native title text contrast at least 4.5:1'
  Require ((Luminance $pal.surface) -ge .80) 'business surface stays light/readable'
  [xml]$colors=Get-Content -Raw "$res\values\colors.xml"
  Require (($colors.resources.color|Where-Object name -eq 'brand_background').'#text' -ceq $pal.background) 'actual adaptive and splash color generated'
  Require (Test-Path "$res\values\styles.xml") 'native theme provides branded window background'
  Require (Test-Path "$res\values-v31\styles.xml") 'modern Android splash theme generated'
  foreach($d in @(@('mdpi',48,108),@('hdpi',72,162),@('xhdpi',96,216),@('xxhdpi',144,324),@('xxxhdpi',192,432))){
   foreach($v in @(@('ic_launcher.png',$d[1]),@('ic_foreground.png',$d[2]))){
    $im=[Drawing.Bitmap]::new("$res\mipmap-$($d[0])\$($v[0])");try{Require ($im.Width -eq $v[1] -and $im.Height -eq $v[1]) 'exact Android density canvas';Require ($im.GetPixel(0,0).A -eq 0) 'transparent padding preserved'}finally{$im.Dispose()}
   }
  }
  Require ((Get-Content -Raw "$res\mipmap-anydpi-v33\ic_launcher.xml") -match 'monochrome') 'Android adaptive monochrome icon preserved'
 }
 $export=Get-Content -Raw "$root\src\deployment\windows\Export-Android.ps1"
 $manifest=Get-Content -Raw "$root\src\deployment\android\AndroidManifest.xml.template"
 $activity=Get-Content -Raw "$root\src\deployment\android\src\org\mrasim\app\MainActivity.java"
 $control=Get-Content -Raw -Encoding UTF8 "$root\src\public\setup\control.html"
 $controlJs=Get-Content -Raw "$root\src\public\js\desktop-control.js"
 Require ($manifest.Contains('@style/MrasimBrandTheme')) 'actual APK manifest uses brand theme'
 Require ($activity.Contains('brand_background') -and $activity.Contains('brand_foreground')) 'native splash and controls honor generated colors'
 Require ($export.Contains('organization-brand.css') -and $export.Contains('brandBackground')) 'actual APK bundles brand surface and public palette metadata'
 Require ($activity.Contains('else if("ORG".equals(config.optString("targetKind")))start+="#/catalog";')) 'unified organization APK starts direct public catalog, not staff-only default'
 Require ($control.Contains('تطبيق المؤسسة الموحد') -and $controlJs.Contains("t.kind==='ORG'")) 'organization app recommended/default visibly while legacy targets retained'
 Write-Host 'Organization Android branding engineering test complete; no installer or phone acceptance.'
}finally{Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue}

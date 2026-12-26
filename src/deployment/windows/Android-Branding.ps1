function Write-AndroidImage([Drawing.Image]$Image,[int]$Size,[double]$Fraction,[string]$Path,[bool]$Mono=$false){
 $bitmap=[Drawing.Bitmap]::new($Size,$Size)
 try{
  $g=[Drawing.Graphics]::FromImage($bitmap)
  try{
   $g.Clear([Drawing.Color]::Transparent);$g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
   $g.CompositingQuality=[Drawing.Drawing2D.CompositingQuality]::HighQuality;$g.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::HighQuality
   $scale=[Math]::Min($Size*$Fraction/$Image.Width,$Size*$Fraction/$Image.Height)
   $w=[Math]::Max(1,[int]($Image.Width*$scale));$h=[Math]::Max(1,[int]($Image.Height*$scale))
   $g.DrawImage($Image,[int](($Size-$w)/2),[int](($Size-$h)/2),$w,$h)
  }finally{$g.Dispose()}
  if($Mono){for($y=0;$y -lt $Size;$y++){for($x=0;$x -lt $Size;$x++){$p=$bitmap.GetPixel($x,$y);$bitmap.SetPixel($x,$y,[Drawing.Color]::FromArgb($p.A,255,255,255))}}}
  $bitmap.Save($Path,[Drawing.Imaging.ImageFormat]::Png)
 }finally{$bitmap.Dispose()}
}
# Brand palette is deterministic, alpha-weighted and bounded; artwork is
# never stretched or replaced by a generated background.
function Convert-AndroidBrandHex([double[]]$Rgb){
 return ('#{0:X2}{1:X2}{2:X2}' -f [int][Math]::Round($Rgb[0]),[int][Math]::Round($Rgb[1]),[int][Math]::Round($Rgb[2]))
}
function Get-AndroidBrandLuminance([string]$Hex){
 $c=[Drawing.ColorTranslator]::FromHtml($Hex)
 $v=@($c.R,$c.G,$c.B)|ForEach-Object {$x=$_/255.0;if($x -le .04045){$x/12.92}else{[Math]::Pow(($x+.055)/1.055,2.4)}}
 return (.2126*$v[0]+.7152*$v[1]+.0722*$v[2])
}
function Get-AndroidBrandContrast([string]$A,[string]$B){
 $la=Get-AndroidBrandLuminance $A;$lb=Get-AndroidBrandLuminance $B
 return (([Math]::Max($la,$lb)+.05)/([Math]::Min($la,$lb)+.05))
}
function Get-AndroidBrandPalette([Drawing.Image]$Image){
 $sample=[Drawing.Bitmap]::new(32,32,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
 try{
  $g=[Drawing.Graphics]::FromImage($sample)
  try{$g.Clear([Drawing.Color]::Transparent);$g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
   $scale=[Math]::Min(32.0/$Image.Width,32.0/$Image.Height);$w=[Math]::Max(1,[int]($scale*$Image.Width));$h=[Math]::Max(1,[int]($scale*$Image.Height))
   $g.DrawImage($Image,[int]((32-$w)/2),[int]((32-$h)/2),$w,$h)
  }finally{$g.Dispose()}
  [double]$r=0;[double]$gr=0;[double]$b=0;[double]$total=0
  for($y=0;$y -lt 32;$y++){for($x=0;$x -lt 32;$x++){
   $p=$sample.GetPixel($x,$y);if($p.A -lt 32){continue}
   $a=$p.A/255.0;$r+=$p.R*$a;$gr+=$p.G*$a;$b+=$p.B*$a;$total+=$a
  }}
  $rgb=if($total -gt 0){@(($r/$total),($gr/$total),($b/$total))}else{@(18,62,53)}
  $logo=Convert-AndroidBrandHex $rgb
  $dark=Convert-AndroidBrandHex @($rgb|ForEach-Object {.22*$_+.78*16})
  $light=Convert-AndroidBrandHex @($rgb|ForEach-Object {.16*$_+.84*255})
  $background=if((Get-AndroidBrandContrast $logo $dark) -gt (Get-AndroidBrandContrast $logo $light)){$dark}else{$light}
  $foreground=if((Get-AndroidBrandContrast $background '#FFFFFF') -gt (Get-AndroidBrandContrast $background '#10251F')){'#FFFFFF'}else{'#10251F'}
  $surface=Convert-AndroidBrandHex @($rgb|ForEach-Object {.07*$_+.93*255})
  return [pscustomobject]@{background=$background;foreground=$foreground;surface=$surface}
 }finally{$sample.Dispose()}
}
function New-AndroidBranding([string]$Logo,[string]$Res){
 Add-Type -AssemblyName System.Drawing
 if((Get-Item -LiteralPath $Logo).Length -gt 5242880){throw 'Logo exceeds 5 MiB'}
 $image=[Drawing.Image]::FromFile($Logo)
 try{
  if($image.Width -gt 8192 -or $image.Height -gt 8192){throw 'Logo dimensions exceed 8192 pixels'}
  $palette=Get-AndroidBrandPalette $image
  $values=Join-Path $Res 'values';$modern=Join-Path $Res 'values-v31'
  New-Item -ItemType Directory -Force $values,$modern|Out-Null
  [IO.File]::WriteAllText("$values\colors.xml",('<resources><color name="icon_background">'+$palette.background+'</color><color name="brand_background">'+$palette.background+'</color><color name="brand_foreground">'+$palette.foreground+'</color><color name="brand_surface">'+$palette.surface+'</color></resources>'),[Text.UTF8Encoding]::new($false))
  $barLight=if($palette.foreground -eq '#FFFFFF'){'false'}else{'true'}
  $style='<style name="MrasimBrandTheme" parent="android:style/Theme.Material.Light.NoActionBar"><item name="android:windowBackground">@color/brand_background</item><item name="android:statusBarColor">@color/brand_background</item><item name="android:navigationBarColor">@color/brand_background</item><item name="android:windowLightStatusBar">'+$barLight+'</item>'
  [IO.File]::WriteAllText("$values\styles.xml",('<resources>'+$style+'</style></resources>'),[Text.UTF8Encoding]::new($false))
  [IO.File]::WriteAllText("$modern\styles.xml",('<resources>'+$style+'<item name="android:windowSplashScreenBackground">@color/brand_background</item><item name="android:windowSplashScreenAnimatedIcon">@mipmap/ic_launcher</item></style></resources>'),[Text.UTF8Encoding]::new($false))
  foreach($density in @(@('mdpi',48,108),@('hdpi',72,162),@('xhdpi',96,216),@('xxhdpi',144,324),@('xxxhdpi',192,432))){
   $dir=Join-Path $Res ('mipmap-'+$density[0]);New-Item -ItemType Directory -Force $dir|Out-Null
   Write-AndroidImage $image $density[1] 0.82 "$dir\ic_launcher.png"
   Write-AndroidImage $image $density[2] (60.0/108) "$dir\ic_foreground.png"
  }
  $drawable=Join-Path $Res 'drawable';New-Item -ItemType Directory -Force $drawable|Out-Null
  Write-AndroidImage $image 512 0.90 "$drawable\logo.png"
  Write-AndroidImage $image 432 (60.0/108) "$drawable\ic_monochrome.png" $true
  foreach($api in @(26,33)){
   $dir=Join-Path $Res ('mipmap-anydpi-v'+$api);New-Item -ItemType Directory -Force $dir|Out-Null
   $mono=if($api -ge 33){'<monochrome android:drawable="@drawable/ic_monochrome"/>'}else{''}
   [IO.File]::WriteAllText("$dir\ic_launcher.xml",'<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/icon_background"/><foreground android:drawable="@mipmap/ic_foreground"/>'+$mono+'</adaptive-icon>',[Text.UTF8Encoding]::new($false))
  }
  return $palette
 }finally{$image.Dispose()}
}

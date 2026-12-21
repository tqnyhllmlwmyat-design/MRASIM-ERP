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
function New-AndroidBranding([string]$Logo,[string]$Res){
 Add-Type -AssemblyName System.Drawing
 if((Get-Item -LiteralPath $Logo).Length -gt 5242880){throw 'Logo exceeds 5 MiB'}
 $image=[Drawing.Image]::FromFile($Logo)
 try{
  if($image.Width -gt 8192 -or $image.Height -gt 8192){throw 'Logo dimensions exceed 8192 pixels'}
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
 }finally{$image.Dispose()}
}

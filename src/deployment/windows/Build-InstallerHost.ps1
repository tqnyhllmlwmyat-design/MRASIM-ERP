param([Parameter(Mandatory=$true)][string]$RuntimeDirectory,[Parameter(Mandatory=$true)][string]$Engine,[Parameter(Mandatory=$true)][string]$Output,[switch]$Qa)
$ErrorActionPreference='Stop'
$stage=Join-Path (Split-Path $Output) 'bootstrap-ui'
New-Item -ItemType Directory -Force "$stage\public\setup","$stage\public\css","$stage\public\js","$stage\public\assets"|Out-Null
$public=Join-Path $PSScriptRoot '..\..\public'
Copy-Item "$public\setup\install.html" "$stage\public\setup"
Copy-Item "$public\css\base.css","$public\css\installer.css","$public\css\desktop-control.css" "$stage\public\css"
Copy-Item "$public\js\windows-install.js" "$stage\public\js"
Copy-Item "$public\assets\mrasim-startup.png","$public\assets\cairo-ar.woff2","$public\assets\cairo-lat.woff2","$public\assets\dm-sans.woff2" "$stage\public\assets"
Copy-Item "$RuntimeDirectory\desktop\Microsoft.Web.WebView2.Core.dll","$RuntimeDirectory\desktop\Microsoft.Web.WebView2.WinForms.dll","$RuntimeDirectory\desktop\WebView2Loader.dll" $stage
Copy-Item "$PSScriptRoot\MRASIM.ico" $stage
$zip=Join-Path (Split-Path $Output) 'bootstrap-ui.zip'
Compress-Archive -Path "$stage\*" -DestinationPath $zip -Force
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$flags=@();if($Qa){$flags+=('/define:MRASIM_QA')}
& $compiler @flags /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/out:$Output" "/win32icon:$PSScriptRoot\MRASIM.ico" /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.Web.Extensions.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/reference:$RuntimeDirectory\desktop\Microsoft.Web.WebView2.Core.dll" "/reference:$RuntimeDirectory\desktop\Microsoft.Web.WebView2.WinForms.dll" "/resource:$Engine,engine" "/resource:$zip,ui" "/resource:$RuntimeDirectory\prerequisites\webview2-x64.exe,webview" "$PSScriptRoot\InstallerHost.cs"
if($LASTEXITCODE -ne 0){throw 'Installer web host compilation failed'}
Remove-Item $stage -Recurse -Force
Remove-Item $zip -Force

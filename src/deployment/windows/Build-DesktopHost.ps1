param([Parameter(Mandatory=$true)][string]$SdkDirectory,[Parameter(Mandatory=$true)][string]$OutputDirectory,[switch]$Qa)
$ErrorActionPreference='Stop'
$core=Join-Path $SdkDirectory 'lib\net462\Microsoft.Web.WebView2.Core.dll'
$forms=Join-Path $SdkDirectory 'lib\net462\Microsoft.Web.WebView2.WinForms.dll'
$loader=Join-Path $SdkDirectory 'runtimes\win-x64\native\WebView2Loader.dll'
foreach($file in @($core,$forms,$loader)){if(!(Test-Path $file -PathType Leaf)){throw "Missing desktop SDK file: $file"}}
New-Item -ItemType Directory -Force $OutputDirectory|Out-Null
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$executable=Join-Path $OutputDirectory 'MRASIM.Desktop.exe'
$flags=@();if($Qa){$flags+=('/define:MRASIM_QA')}
& $compiler @flags /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/out:$executable" "/win32icon:$PSScriptRoot\MRASIM.ico" /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.Web.Extensions.dll "/reference:$core" "/reference:$forms" "$PSScriptRoot\DesktopHost.cs"
if($LASTEXITCODE -ne 0){throw 'Desktop host compilation failed'}
Copy-Item $core,$forms,$loader $OutputDirectory
@{sdkVersion='1.0.2903.40';exeSha256=(Get-FileHash $executable -Algorithm SHA256).Hash}|ConvertTo-Json|Set-Content -Encoding UTF8 (Join-Path $OutputDirectory 'desktop-build.json')

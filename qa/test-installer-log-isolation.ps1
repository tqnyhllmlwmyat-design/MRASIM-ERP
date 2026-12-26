# Source-only regression. No installer construction, installation, database or branch identity mutation.
param([Parameter(Mandatory=$true)][string]$SdkDirectory,[Parameter(Mandatory=$true)][string]$Evidence)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$src=(Resolve-Path "$PSScriptRoot\..\src").Path
$native=Join-Path $src 'deployment\windows'
$root=Join-Path $env:LOCALAPPDATA 'MRASIM'
$legacy=Join-Path $root 'installer-logs'
$sibling=Join-Path $env:LOCALAPPDATA 'MRASIM-InstallerLogs'
$identity=Join-Path $env:LOCALAPPDATA 'MRASIM-BranchIdentity'
$profile=Join-Path $env:LOCALAPPDATA 'MRASIM-SetupWebView'
foreach($path in @($root,$sibling,$identity,$profile)){if(Test-Path -LiteralPath $path){throw 'Fresh disposable Windows runner required'}}
New-Item -ItemType Directory -Path $Evidence|Out-Null
$Evidence=(Resolve-Path $Evidence).Path
$runtime=Join-Path $src 'runtime'
if(Test-Path -LiteralPath $runtime){throw 'Unexpected source runtime directory'}
New-Item -ItemType Directory $runtime|Out-Null
# A synthetic readiness marker is enough for status and visible first stage;
# no database/provisioning runtime is claimed or created.
[IO.File]::WriteAllText((Join-Path $runtime 'ready.json'),'{}',[Text.UTF8Encoding]::new($false))
$core=Join-Path $SdkDirectory 'lib\net462\Microsoft.Web.WebView2.Core.dll'
$forms=Join-Path $SdkDirectory 'lib\net462\Microsoft.Web.WebView2.WinForms.dll'
& "$native\Build-DesktopHost.ps1" -SdkDirectory $SdkDirectory -OutputDirectory $native
$hostFile=Join-Path $native 'MRASIM.Desktop.exe'
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$library=Join-Path $env:RUNNER_TEMP 'InstallerHost.LogPath.SourceOnly.dll'
& $compiler /nologo /codepage:65001 /target:library /platform:x64 "/out:$library" /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.Web.Extensions.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/reference:$core" "/reference:$forms" "$native\InstallerHost.cs"
if($LASTEXITCODE -ne 0){throw 'Actual source InstallerHost library compilation failed'}
[void][Reflection.Assembly]::LoadFrom($core);[void][Reflection.Assembly]::LoadFrom($forms)
$installer=[Reflection.Assembly]::LoadFrom($library)
$method=$installer.GetType('InstallerEntry',$true).GetMethod('CreateInstallerLogDirectory',[Reflection.BindingFlags]'NonPublic,Static')
if(!$method){throw 'Actual production installer log path method missing'}
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing,System.Windows.Forms
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public static class LogIsolationForeground {
 [DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr h,int n);
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
}
'@
$helper=Join-Path $PSScriptRoot 'final-ui\independent-setup-uia.ps1'
function Capture([string]$name){
 $bounds=[Windows.Forms.Screen]::PrimaryScreen.Bounds
 $bmp=[Drawing.Bitmap]::new($bounds.Width,$bounds.Height);$g=[Drawing.Graphics]::FromImage($bmp)
 try{$g.CopyFromScreen($bounds.X,$bounds.Y,0,0,$bmp.Size);$bmp.Save((Join-Path $Evidence ($name+'.png')),[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
}
function Invoke-Ui([string]$action,[string]$kind,[string]$id,[string]$name) {
 $args=@('-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',$helper,'-Action',$action,'-InstalledHost',$hostFile,'-Kind',$kind,'-Timeout','30')
 if($id){$args+=@('-AutomationId',$id)}
 if($name){$args+=@('-NamePattern',$name)}
 & "$PSHOME\powershell.exe" @args
 if($LASTEXITCODE -ne 0){throw "Actual native source UI operation failed: $action $kind $id $name"}
}
function Test-Wizard([string]$name,[bool]$expected,[bool]$advance){
 $app=Start-Process -FilePath $hostFile -PassThru
 try {
  $end=[DateTime]::UtcNow.AddSeconds(30)
  do{$app.Refresh();if($app.HasExited){throw 'Actual source DesktopHost exited'};if($app.MainWindowHandle -ne [IntPtr]::Zero){break};Start-Sleep -Milliseconds 250}while([DateTime]::UtcNow -lt $end)
  if($app.MainWindowHandle -eq [IntPtr]::Zero){throw 'Actual native source window unavailable'}
  [void][LogIsolationForeground]::ShowWindowAsync($app.MainWindowHandle,3);[void][LogIsolationForeground]::SetForegroundWindow($app.MainWindowHandle)
  Invoke-Ui 'click' 'Button' 'install-next' ''
  Invoke-Ui 'assert' 'Text' 'title' '^ابدأ إعداد مراسيم$'
  $window=[System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
  $items=@(foreach($el in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){
   try{$v=$el.Current;if(!$v.IsOffscreen -and $v.Name){@{name=$v.Name;id=$v.AutomationId;type=$v.ControlType.ProgrammaticName}}}catch{}
  })
  $branch=@($items|Where-Object {$_.name -match '^خادم فرع مستقل'})
  $linked=@($items|Where-Object {$_.name -match '^ربط جهاز فرع'})
  if(!$linked.Count -or ([bool]$branch.Count -ne $expected)){throw "Actual visible independent branch eligibility differs: $name expected=$expected"}
  $items|ConvertTo-Json -Depth 4|Set-Content -LiteralPath (Join-Path $Evidence ($name+'.json')) -Encoding UTF8
  Capture $name
  Write-Host "PASS ACTUAL NATIVE visible step1 independent card expected=$expected case=$name"
  if($advance){
   Invoke-Ui 'click' 'Text' '' '^خادم فرع مستقل
   Invoke-Ui 'click' 'Button' '' '^متابعة$'
   Invoke-Ui 'assert' 'Text' 'title' '^معرّفات الربط$'
   Capture ($name+'-pairing')
   Write-Host 'PASS ACTUAL NATIVE source independent radio visible selection reached pairing step; no identity created'
  }
 }finally{
  $app.Refresh();if(!$app.HasExited){[void]$app.CloseMainWindow();if(!$app.WaitForExit(8000)){$app.Kill();$app.WaitForExit()}};$app.Dispose()
 }
}
# Reproduce the exact Build41 old path without invoking package construction.
New-Item -ItemType Directory $legacy -Force|Out-Null
$oldLog=Join-Path $legacy 'setup-fixture.log'
[IO.File]::WriteAllText($oldLog,'legacy log fixture',[Text.UTF8Encoding]::new($false))
$oldHash=(Get-FileHash -LiteralPath $oldLog -Algorithm SHA256).Hash
Test-Wizard 'old-installer-path-ineligible' $false $false
# Invoke actual compiled corrected InstallerHost method. Existing legacy data
# must stay untouched; no automatic migration or deletion is permitted.
$actual=[string]$method.Invoke($null,@())
if($actual -ine $sibling -or !(Test-Path -LiteralPath $sibling -PathType Container) -or (Get-FileHash -LiteralPath $oldLog -Algorithm SHA256).Hash -cne $oldHash){throw 'Installer diagnostics path or legacy log preservation failed'}
Write-Host 'PASS ACTUAL compiled InstallerHost method logs in sibling; legacy log preserved byte-for-byte'
# Remove ONLY this test's own known synthetic fixture; no recursive delete.
[IO.File]::Delete($oldLog);[IO.Directory]::Delete($legacy,$false);[IO.Directory]::Delete($root,$false)
if(Test-Path -LiteralPath $root){throw 'Synthetic legacy cleanup not empty'}
$actual=[string]$method.Invoke($null,@())
if($actual -ine $sibling -or (Test-Path -LiteralPath $root)){throw 'Corrected installer log path created operational DataRoot'}
$log=Join-Path $actual 'setup-sibling-fixture.log';[IO.File]::WriteAllText($log,'new installer log fixture',[Text.UTF8Encoding]::new($false))
if((Get-Content -LiteralPath $log -Raw) -cne 'new installer log fixture'){throw 'Installer sibling log not writable/readable'}
Test-Wizard 'corrected-installer-path-eligible' $true $true
if((Test-Path -LiteralPath $root) -or (Test-Path -LiteralPath $identity)){throw 'Visible pairing-only test created operational data or identity'}
# Unknown operational data must remain ineligible; do not weaken FreshEligible.
New-Item -ItemType Directory $root|Out-Null
$unknown=Join-Path $root 'unknown.fixture';[IO.File]::WriteAllText($unknown,'must preserve',[Text.UTF8Encoding]::new($false))
Test-Wizard 'unknown-existing-root-ineligible' $false $false
if((Get-Content -LiteralPath $unknown -Raw) -cne 'must preserve'){throw 'Unknown data changed'}
[IO.File]::Delete($unknown);[IO.Directory]::Delete($root,$false)
Write-Host 'PASS Existing unknown DataRoot remains blocked and untouched; corrected fresh source shows independent pairing; no install or database.'

   Invoke-Ui 'click' 'Button' '' '^متابعة$'
   Invoke-Ui 'assert' 'Text' 'title' '^معرّفات الربط$'
   Capture ($name+'-pairing')
   Write-Host 'PASS ACTUAL NATIVE source independent radio visible selection reached pairing step; no identity created'
  }
 }finally{
  $app.Refresh();if(!$app.HasExited){[void]$app.CloseMainWindow();if(!$app.WaitForExit(8000)){$app.Kill();$app.WaitForExit()}};$app.Dispose()
 }
}
# Reproduce the exact Build41 old path without invoking package construction.
New-Item -ItemType Directory $legacy -Force|Out-Null
$oldLog=Join-Path $legacy 'setup-fixture.log'
[IO.File]::WriteAllText($oldLog,'legacy log fixture',[Text.UTF8Encoding]::new($false))
$oldHash=(Get-FileHash -LiteralPath $oldLog -Algorithm SHA256).Hash
Test-Wizard 'old-installer-path-ineligible' $false $false
# Invoke actual compiled corrected InstallerHost method. Existing legacy data
# must stay untouched; no automatic migration or deletion is permitted.
$actual=[string]$method.Invoke($null,@())
if($actual -ine $sibling -or !(Test-Path -LiteralPath $sibling -PathType Container) -or (Get-FileHash -LiteralPath $oldLog -Algorithm SHA256).Hash -cne $oldHash){throw 'Installer diagnostics path or legacy log preservation failed'}
Write-Host 'PASS ACTUAL compiled InstallerHost method logs in sibling; legacy log preserved byte-for-byte'
# Remove ONLY this test's own known synthetic fixture; no recursive delete.
[IO.File]::Delete($oldLog);[IO.Directory]::Delete($legacy,$false);[IO.Directory]::Delete($root,$false)
if(Test-Path -LiteralPath $root){throw 'Synthetic legacy cleanup not empty'}
$actual=[string]$method.Invoke($null,@())
if($actual -ine $sibling -or (Test-Path -LiteralPath $root)){throw 'Corrected installer log path created operational DataRoot'}
$log=Join-Path $actual 'setup-sibling-fixture.log';[IO.File]::WriteAllText($log,'new installer log fixture',[Text.UTF8Encoding]::new($false))
if((Get-Content -LiteralPath $log -Raw) -cne 'new installer log fixture'){throw 'Installer sibling log not writable/readable'}
Test-Wizard 'corrected-installer-path-eligible' $true $true
if((Test-Path -LiteralPath $root) -or (Test-Path -LiteralPath $identity)){throw 'Visible pairing-only test created operational data or identity'}
# Unknown operational data must remain ineligible; do not weaken FreshEligible.
New-Item -ItemType Directory $root|Out-Null
$unknown=Join-Path $root 'unknown.fixture';[IO.File]::WriteAllText($unknown,'must preserve',[Text.UTF8Encoding]::new($false))
Test-Wizard 'unknown-existing-root-ineligible' $false $false
if((Get-Content -LiteralPath $unknown -Raw) -cne 'must preserve'){throw 'Unknown data changed'}
[IO.File]::Delete($unknown);[IO.Directory]::Delete($root,$false)
Write-Host 'PASS Existing unknown DataRoot remains blocked and untouched; corrected fresh source shows independent pairing; no install or database.'

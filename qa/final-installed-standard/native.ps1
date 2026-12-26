param([Parameter(Mandatory=$true)][string]$Installer,[Parameter(Mandatory=$true)][string]$Evidence)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms,System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class NativeWindowB35 {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
'@
function Mark([string]$phase) {
 $j=@{utc=[DateTime]::UtcNow.ToString('o');phase=$phase}|ConvertTo-Json -Compress
 Add-Content -LiteralPath (Join-Path $Evidence 'native-events.jsonl') -Value $j -Encoding UTF8
 try{
  $bounds=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$bmp=New-Object Drawing.Bitmap($bounds.Width,$bounds.Height);$g=[Drawing.Graphics]::FromImage($bmp)
  try{$g.CopyFromScreen($bounds.Location,[Drawing.Point]::Empty,$bounds.Size);$bmp.Save((Join-Path $Evidence ('native-'+$phase+'.png')),[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
 }catch{}
 Write-Host "FINAL NATIVE: $phase"
}
function Find-Button($app,[string]$name){
 $app.Refresh()
 if($app.HasExited -or $app.MainWindowHandle -eq [IntPtr]::Zero){return}
 try {
  $root=[System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
  foreach($el in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){
   try{$v=$el.Current;if($v.ControlType -eq [System.Windows.Automation.ControlType]::Button -and $v.Name.Trim() -eq $name -and $v.IsEnabled -and !$v.IsOffscreen){return $el}}catch [System.Windows.Automation.ElementNotAvailableException]{}
  }
 }catch [System.Windows.Automation.ElementNotAvailableException]{}
}
function Wait-Button($app,[string]$name,[int]$seconds,[switch]$FailOnVisibleRetry){
 $until=[DateTime]::UtcNow.AddSeconds($seconds)
 do {
  if($app.HasExited){throw "Installer exited before visible milestone: $name"}
  $el=Find-Button $app $name;if($el){return $el}
  if($FailOnVisibleRetry -and (Find-Button $app 'إعادة محاولة التثبيت')){throw 'Installer visibly reported failure and retry; no automatic retry attempted'}
  Start-Sleep -Milliseconds 600
 }while([DateTime]::UtcNow -lt $until)
 throw "Installer button not visible: $name"
}
# Recorder only: use the actual visible selected destination, never silently
# change it or invoke setup through a hidden route. The isolated standard and
# center runner both expect the normal ProgramFiles destination.
function Wait-VisibleInstallRoot($app,[string]$expected,[int]$seconds=30){
 $until=[DateTime]::UtcNow.AddSeconds($seconds)
 do {
  $app.Refresh()
  if($app.HasExited){throw 'Installer exited before destination verification'}
  $paths=@()
  if($app.MainWindowHandle -ne [IntPtr]::Zero){
   try{
    $surface=[System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
    foreach($el in $surface.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){
     try{
      if($el.Current.ControlType -ne [System.Windows.Automation.ControlType]::Edit -or $el.Current.IsOffscreen){continue}
      $value=$null
      if(!$el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$value)){continue}
      $path=[string]$value.Current.Value
      if($path -notmatch '^[A-Za-z]:\\' -or $path -notmatch '(?i)\\MRASIM\\?$'){continue}
      $paths+=([IO.Path]::GetFullPath($path)).TrimEnd([char]92)
     }catch [System.Windows.Automation.ElementNotAvailableException]{}
    }
   }catch [System.Windows.Automation.ElementNotAvailableException]{}
  }
  $paths=@($paths|Sort-Object -Unique)
  if($paths.Count -eq 1){
   $selected=$paths[0]
   @{visibleSelectedPath=$selected;expectedPath=$expected;matchesExpected=($selected -ieq $expected);observedUtc=[DateTime]::UtcNow.ToString('o')}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $Evidence 'native-install-destination.json') -Encoding UTF8
   if($selected -ine $expected){throw 'Visible installer destination differs from expected isolated runner destination; no override made'}
   return $selected
  }
  Start-Sleep -Milliseconds 600
 }while([DateTime]::UtcNow -lt $until)
 throw 'Exact visible installer destination could not be verified; no override made'
}
function Readiness-File([string]$path){
 $state=@{path=$path;present=$false;regular=$false;bytes=0;lastWriteUtc=$null}
 try{
  $item=Get-Item -LiteralPath $path -ErrorAction Stop
  $state.present=$true
  $state.regular= -not $item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
  if($state.regular){$state.bytes=[long]$item.Length;$state.lastWriteUtc=$item.LastWriteTimeUtc.ToString('o')}
 }catch{}
 return $state
}
function Readiness-State([string]$selected,[datetime]$began){
 $readyPath=Join-Path $selected 'runtime\ready.json'
 $hostPath=Join-Path $selected 'deployment\windows\MRASIM.Desktop.exe'
 $r=Readiness-File $readyPath;$h=Readiness-File $hostPath
 $markerValid=$false;$safeMarker=$null
 $attemptFormat=$false;$attemptLogMatches=$false;$timestampCurrent=$false
 if($r.regular -and $r.bytes -gt 0 -and $r.bytes -le 65536){
  try{
   $meta=Get-Content -Raw -LiteralPath $readyPath -Encoding UTF8 -ErrorAction Stop|ConvertFrom-Json
   $attemptFormat=($meta.attemptId -is [string] -and $meta.attemptId -cmatch '^[0-9a-f]{32}$')
   $stamp=[datetime]::MinValue
   $timestampCurrent=($meta.installedAt -is [string] -and [datetime]::TryParseExact([string]$meta.installedAt,'o',[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind,[ref]$stamp) -and $stamp.Kind -eq [DateTimeKind]::Utc -and $stamp -ge $began -and $stamp -le [datetime]::UtcNow.AddSeconds(5))
   $dir=Join-Path $env:LOCALAPPDATA 'MRASIM-InstallerLogs'
   $latest=Get-ChildItem -LiteralPath $dir -Filter 'setup-*.log' -File -ErrorAction SilentlyContinue|Where-Object {$_.LastWriteTimeUtc -ge $began.AddSeconds(-5)}|Sort-Object LastWriteTimeUtc -Descending|Select-Object -First 1
   $attemptLogMatches=($attemptFormat -and $null -ne $latest -and $latest.Name -cmatch ('^setup-[0-9]{8}-[0-9]{6}-'+[regex]::Escape($meta.attemptId)+'\.log$'))
   $markerValid=($meta.source -ceq 'bundled offline QA runtime' -and $meta.networkDownload -is [bool] -and $meta.networkDownload -eq $false -and $attemptFormat -and $timestampCurrent -and $attemptLogMatches)
   $safeMarker=@{attemptIdFormatValid=$attemptFormat;currentAttemptLogMatches=$attemptLogMatches;installedTimestampCurrent=$timestampCurrent;sourceMatchesExpected=($meta.source -ceq 'bundled offline QA runtime');networkDownloadIsFalse=($meta.networkDownload -is [bool] -and $meta.networkDownload -eq $false);installedAtPresent=($meta.installedAt -is [string] -and ![string]::IsNullOrWhiteSpace($meta.installedAt));restartRequested=($meta.restartRequested -eq $true)}
  }catch{}
 }
 return @{selectedPath=$selected;runtimeReady=$r;desktopHost=$h;runtimeMarkerValid=[bool]$markerValid;runtimeMarker=$safeMarker;ready=([bool]$markerValid -and $h.regular -and $h.bytes -gt 0)}
}
function Readiness-LogSummary([string]$selected,[datetime]$began){
 # Only pre-owner install stage/exit markers and error-file existence are
 # retained. No raw configuration, credential, full installer log or secrets.
 $offline=Join-Path $selected 'offline-setup.log'
 $errorFile=Join-Path $selected 'offline-setup-error.txt'
 $dir=Join-Path $env:LOCALAPPDATA 'MRASIM-InstallerLogs'
 $latest=Get-ChildItem -LiteralPath $dir -Filter 'setup-*.log' -File -ErrorAction SilentlyContinue|Where-Object {$_.LastWriteTimeUtc -ge $began.AddSeconds(-5)}|Sort-Object LastWriteTimeUtc -Descending|Select-Object -First 1
 $paths=@($offline);if($latest){$paths+=$latest.FullName}
 $stages=@();$exits=@()
 foreach($path in $paths){
  if(!(Test-Path -LiteralPath $path -PathType Leaf)){continue}
  try{
   foreach($line in (Get-Content -LiteralPath $path -Tail 3000 -ErrorAction Stop)){
    if($line -match 'MRASIM_STAGE\|([a-zA-Z0-9_-]+)\|(RUNNING|DONE|FAILED)'){$stages+=($Matches[1]+':'+$Matches[2])}
    if($line -match 'Offline validation exit code:\s*(-?\d+)'){$exits+=[int]$Matches[1]}
   }
  }catch{}
 }
 return @{offlineLogPresent=(Test-Path -LiteralPath $offline -PathType Leaf);offlineErrorFilePresent=(Test-Path -LiteralPath $errorFile -PathType Leaf);currentInstallerLogPresent=[bool]$latest;stageMarkers=@($stages|Select-Object -Unique);offlineValidationExitCodes=@($exits|Select-Object -Unique)}
}
function Wait-InstalledReadiness([string]$selected,[datetime]$began,[int]$seconds=90){
 $timer=[Diagnostics.Stopwatch]::StartNew();$state=$null
 do{
  $state=Readiness-State $selected $began
  if($state.ready){break}
  Start-Sleep -Milliseconds 1200
 }while($timer.Elapsed.TotalSeconds -lt $seconds)
 $state['waitSeconds']=[Math]::Round($timer.Elapsed.TotalSeconds,2)
 $state['observedUtc']=[DateTime]::UtcNow.ToString('o')
 $state['diagnostics']=Readiness-LogSummary $selected $began
 $state|ConvertTo-Json -Depth 6|Set-Content -LiteralPath (Join-Path $Evidence 'native-install-readiness.json') -Encoding UTF8
 if(!$state.ready){Mark 'installer-readiness-incomplete';throw 'Visible installer complete but exact destination runtime marker or DesktopHost remains missing/invalid after bounded wait'}
 Mark 'installed-runtime-verified'
}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility'
$root=([IO.Path]::GetFullPath((Join-Path $env:ProgramFiles 'MRASIM'))).TrimEnd([char]92)
$ready=Join-Path $root 'runtime\ready.json'
if(Test-Path $ready){throw 'Unexpected existing MRASIM installation on isolated runner'}
$installBegan=[DateTime]::UtcNow
$app=Start-Process -FilePath $Installer -PassThru
Mark 'installer-launched'
$button=Wait-Button $app 'تثبيت مراسيم' 180
[void][NativeWindowB35]::ShowWindowAsync($app.MainWindowHandle,3)
[void][NativeWindowB35]::SetForegroundWindow($app.MainWindowHandle)
$button=Wait-Button $app 'تثبيت مراسيم' 30
$selected=Wait-VisibleInstallRoot $app $root 30
Mark 'visible-install-destination-verified'
$button=Wait-Button $app 'تثبيت مراسيم' 15
$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
Mark 'actual-install-button-invoked'
try{$open=Wait-Button $app 'فتح معالج المؤسسة' 950 -FailOnVisibleRetry}catch{
 $state=Readiness-State $selected $installBegan;$state['diagnostics']=Readiness-LogSummary $selected $installBegan;$state['observedUtc']=[DateTime]::UtcNow.ToString('o')
 $state|ConvertTo-Json -Depth 6|Set-Content -LiteralPath (Join-Path $Evidence 'native-install-readiness.json') -Encoding UTF8
 Mark 'installer-completion-unavailable';throw
}
Mark 'visible-installer-complete-before-readiness'
Wait-InstalledReadiness $selected $installBegan 90
$open=Wait-Button $app 'فتح معالج المؤسسة' 15
$open.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
Mark 'actual-open-wizard-button-invoked'
& (Join-Path $PSScriptRoot 'wizard.ps1') -Report (Join-Path $Evidence 'native-wizard.json')
Mark 'native-overview-verified'

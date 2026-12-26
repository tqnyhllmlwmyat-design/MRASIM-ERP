param([Parameter(Mandatory=$true)][string]$Installer,[Parameter(Mandatory=$true)][string]$ReportDirectory)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms,System.Drawing
$root=Join-Path $env:RUNNER_TEMP 'mrasim-clean-install-online'
$ready=Join-Path $root 'runtime\ready.json'
$data=Join-Path $env:LOCALAPPDATA 'MRASIM'
if((Test-Path $root) -or (Test-Path $data)){throw 'Unexpected preexisting online QA installation or data'}
$events=New-Object Collections.Generic.List[string]
function Snap([string]$label){
 $events.Add($label)
 @{phases=@($events.ToArray());syntheticData=$true;newRuntime=$true}|ConvertTo-Json|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'online-visible-installer.json')
 try{
  $bounds=[Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bitmap=[Drawing.Bitmap]::new($bounds.Width,$bounds.Height)
  try{$g=[Drawing.Graphics]::FromImage($bitmap);try{$g.CopyFromScreen($bounds.Location,[Drawing.Point]::Empty,$bounds.Size);$bitmap.Save((Join-Path $ReportDirectory ("online-"+$label+".png")),[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose()}}finally{$bitmap.Dispose()}
 }catch{Write-Warning "Screen capture unavailable: $($_.Exception.Message)"}
 Write-Host "VISIBLE: $label"
}
function FindInstallerButton([string]$pattern){
 $desktop=[System.Windows.Automation.AutomationElement]::RootElement
 foreach($window in $desktop.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)){
  try{
   if($window.Current.Name -notmatch 'مراسيم|MRASIM'){continue}
   foreach($e in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){
    try{
     $c=$e.Current
     if($c.ControlType -eq [System.Windows.Automation.ControlType]::Button -and $c.Name.Trim() -match $pattern -and $c.IsEnabled -and !$c.IsOffscreen){return $e}
    }catch [System.Windows.Automation.ElementNotAvailableException]{}
   }
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
 }
}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility'
$env:QA_TEMP_PASSWORD='QA-Online-Temp-'+[guid]::NewGuid().ToString('N')+'!'
$env:QA_OWNER_PASSWORD='QA-Online-Owner-'+[guid]::NewGuid().ToString('N')+'!'
$log=Join-Path $ReportDirectory 'visible-installer.log'
# The ephemeral GitHub Windows QA environment already uses the licensed Android SDK;
# this explicit flag exercises the supported opt-in unattended license path, not normal customer consent.
$app=Start-Process -FilePath $Installer -ArgumentList @('/NORESTART',('/DIR="'+$root+'"'),('/LOG="'+$log+'"'),'/ACCEPTANDROIDSDKLICENSES=YES') -PassThru
Snap 'launched'
$deadline=(Get-Date).AddMinutes(55)
$installClicked=$false;$finishClicked=$false;$nextCount=0;$journeyFailure=$null;$cleanupFailure=$null
try{
 while((Get-Date) -lt $deadline){
  if(!$installClicked){
   $button=FindInstallerButton '(?i)^&?Install$'
   if($button){
    Snap 'install-button'
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $installClicked=$true
    Snap 'installation-started'
   }else{
    $button=FindInstallerButton '(?i)^&?Next\s*>?$'
    if($button){
     $nextCount++;if($nextCount -gt 12){throw 'Unexpected repeated Next page'}
     Snap "next-$nextCount"
     $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
     Start-Sleep -Seconds 1
    }
   }
  }else{
   $button=FindInstallerButton '(?i)^&?Finish$'
   if($button){
    if(!(Test-Path -LiteralPath $ready -PathType Leaf)){throw 'Installer showed Finish without readiness'}
    $record=Get-Content -Raw $ready|ConvertFrom-Json
    if($record.source -ne 'official direct downloads' -or $record.networkDownload -ne $true){throw 'Runtime was not genuinely downloaded'}
    Copy-Item -LiteralPath $ready -Destination (Join-Path $ReportDirectory 'online-ready.json')
    Snap 'finish-verified'
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $finishClicked=$true
    break
   }
  }
  Start-Sleep -Milliseconds 800
 }
 if(!$finishClicked){throw 'Visible Inno installer did not complete in the allowed time'}
 & "$PSScriptRoot\online-visible-wizard.ps1" -Report (Join-Path $ReportDirectory 'online-visible-wizard.json')
 Snap 'admin-overview'
}catch{
 $journeyFailure = $_
 Write-Host ('Online visible journey failed: '+$journeyFailure.Exception.Message)
 @{message=$journeyFailure.Exception.Message;script=$journeyFailure.InvocationInfo.ScriptName;line=$journeyFailure.InvocationInfo.ScriptLineNumber;stack=$journeyFailure.ScriptStackTrace}|ConvertTo-Json -Depth 4|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'online-visible-failure.json')
 try{Snap 'journey-failed'}catch{Write-Warning $_.Exception.Message}
 # Capture only the visible labels of the installed application's controls, never values of edits or passwords.
 try{
  $labels=@()
  foreach($p in @(Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object MainWindowHandle -ne 0)){
   $window=[System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
   foreach($el in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){
    try{$c=$el.Current;if(!$c.IsOffscreen -and !$c.IsPassword -and $c.ControlType.ProgrammaticName -in @('ControlType.Button','ControlType.Text','ControlType.CheckBox','ControlType.Hyperlink')){$labels+=@{pid=$p.Id;type=$c.ControlType.ProgrammaticName;label=$c.Name;enabled=$c.IsEnabled}}}catch [System.Windows.Automation.ElementNotAvailableException]{}
   }
  }
  @{controls=$labels}|ConvertTo-Json -Depth 5|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'online-visible-controls.json')
 }catch{Write-Warning $_.Exception.Message}
}finally{
 try{
  foreach($name in @('online-setup.log','online-setup-error.txt')){if(Test-Path "$root\$name"){Copy-Item "$root\$name" (Join-Path $ReportDirectory "visible-$name")}}
  # Only this disposable runner's synthetic data; the script already refused a preexisting profile.
  if(Test-Path "$data\installation.json"){& "$root\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $root -DataRoot $data}
  Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Stop-Process -Force -ErrorAction SilentlyContinue
  $cleanupDeadline=(Get-Date).AddSeconds(60)
  do{
   # Wait for WebView2 to release handles; stop only browser processes explicitly using this app's synthetic profile.
   Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe'" -ErrorAction SilentlyContinue|Where-Object {$_.CommandLine -and $_.CommandLine.IndexOf("$data\webview",[StringComparison]::OrdinalIgnoreCase) -ge 0}|ForEach-Object {Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue}
   if(!(Test-Path -LiteralPath $data)){break}
   try{Remove-Item -LiteralPath $data -Recurse -Force -ErrorAction Stop}catch{Start-Sleep -Milliseconds 700}
  }while((Get-Date) -lt $cleanupDeadline)
  if(Test-Path -LiteralPath $data){throw 'Synthetic WebView2 profile remained locked after bounded cleanup'}
  @{cleaned=$true;productDataSynthetic=$true}|ConvertTo-Json|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'online-cleanup.json')
 }catch{
  $cleanupFailure=$_
  @{cleaned=$false;message=$cleanupFailure.Exception.Message}|ConvertTo-Json|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'online-cleanup.json')
  Write-Warning ('Online cleanup failure: '+$cleanupFailure.Exception.Message)
 }
 foreach($name in @('QA_TEMP_PASSWORD','QA_OWNER_PASSWORD')){Remove-Item "Env:$name" -ErrorAction SilentlyContinue}
}
if($journeyFailure){throw $journeyFailure}
if($cleanupFailure){throw $cleanupFailure}


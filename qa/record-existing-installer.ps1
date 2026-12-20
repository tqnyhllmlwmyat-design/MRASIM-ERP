param(
 [Parameter(Mandatory=$true)][string]$ArtifactRoot,
 [Parameter(Mandatory=$true)][string]$OutputDirectory,
 [switch]$ContinueToAdmin,
 [switch]$UseCurrentRunBuild,
 [switch]$RecordAllOperations,
 [string]$SourceRun='50647123070',
 [string]$SourceCommit='b712a556b7a9c684da6006c9b94988767e5b1d05',
 [string]$SourceArtifact='17374029505'
)
$ErrorActionPreference='Stop'
$exe=@(Get-ChildItem -LiteralPath $ArtifactRoot -Recurse -File -Filter 'MRASIM_Setup_Offline_QA.exe')
if($exe.Count -ne 1){throw 'Expected a single installer in the verified build artifact'}
$exe=$exe[0]
$metadata=Get-Content -Raw -LiteralPath (Join-Path $exe.DirectoryName 'offline-installer-build.json')|ConvertFrom-Json
$hash=(Get-FileHash -Algorithm SHA256 -LiteralPath $exe.FullName).Hash
$expectedRun=if($UseCurrentRunBuild){[string]$env:GITHUB_RUN_ID}else{$SourceRun}
$expectedCommit=if($UseCurrentRunBuild){$env:GITHUB_SHA}else{$SourceCommit}
if(!$expectedRun -or !$expectedCommit -or [string]$metadata.runId -ne $expectedRun -or $metadata.commit -ne $expectedCommit -or $metadata.sha256 -ne $hash -or [long]$metadata.bytes -ne $exe.Length){
 throw 'Installer does not match the earlier successful build report'
}
$null=New-Item -ItemType Directory -Force $OutputDirectory
$out=(Resolve-Path $OutputDirectory).Path
$video=Join-Path $out $(if($RecordAllOperations){'MRASIM_Windows_Continuous_Full_Journey.mp4'}elseif($ContinueToAdmin){'MRASIM_Windows_Installation_to_Admin.mp4'}else{'MRASIM_Windows_Installation_Full.mp4'})
$events=Join-Path $out 'recording-events.log'
$ffmpeg=(& python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())' | Select-Object -Last 1)
if($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $ffmpeg)){throw 'FFmpeg executable not available'}
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class RecordingWindow {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr window,int command);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
 delegate bool Visitor(IntPtr window, IntPtr arg);
 [DllImport("user32.dll")] static extern bool EnumWindows(Visitor visitor, IntPtr arg);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
 public static void MinimizeRunnerConsoles() {
   EnumWindows(delegate(IntPtr window, IntPtr arg) {
     if(!IsWindowVisible(window)) return true;
     uint pid; GetWindowThreadProcessId(window,out pid);
     try {
       string name=System.Diagnostics.Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant();
       if(name=="windowsterminal" || name=="openconsole" || name=="conhost" || name=="powershell" || name=="pwsh" || name=="cmd") ShowWindowAsync(window,6);
     } catch (ArgumentException) {}
     return true;
   }, IntPtr.Zero);
 }
}
'@
function Find-Button($name) {
 $app.Refresh()
 if($app.HasExited){throw 'The actual installer exited before finishing the recording'}
 if($app.MainWindowHandle -eq [IntPtr]::Zero){return}
 $root=[System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
 if(!$root){return}
 $matches=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
 foreach($el in $matches){
  try {
   $v=$el.Current
   if($v.ControlType -eq [System.Windows.Automation.ControlType]::Button -and $v.Name -eq $name -and $v.IsEnabled -and !$v.IsOffscreen){return $el}
  } catch [System.Windows.Automation.ElementNotAvailableException] {}
 }
}
function Wait-Button($name,[int]$seconds) {
 $limit=(Get-Date).AddSeconds($seconds)
 do{
  $button=Find-Button $name
  if($button){return $button}
  Start-Sleep -Milliseconds 750
 }while((Get-Date) -lt $limit)
 throw "Installer button was not visible: $name"
}
function Mark([string]$event) {
 $t=$timer.Elapsed.TotalSeconds.ToString('F3',[Globalization.CultureInfo]::InvariantCulture)
 "$t $event" | Add-Content -LiteralPath $events
 Write-Host "Recording +$t s: $event"
 return $timer.Elapsed.TotalSeconds
}
$startInfo=New-Object System.Diagnostics.ProcessStartInfo
$startInfo.FileName=$ffmpeg
$startInfo.Arguments='-hide_banner -loglevel warning -y -thread_queue_size 256 -f gdigrab -framerate 15 -draw_mouse 1 -i desktop -an -vf scale=trunc(iw/2)*2:trunc(ih/2)*2 -c:v libx264 -preset ultrafast -crf 21 -pix_fmt yuv420p -movflags +faststart "'+$video+'"'
$startInfo.UseShellExecute=$false
$startInfo.RedirectStandardInput=$true
$startInfo.CreateNoWindow=$true
[RecordingWindow]::MinimizeRunnerConsoles();Start-Sleep -Milliseconds 700
$timer=[Diagnostics.Stopwatch]::StartNew()
$env:MRASIM_RECORD_STARTED_UTC=[DateTime]::UtcNow.ToString("o")
$recorder=[Diagnostics.Process]::Start($startInfo)
$debugPolicy='HKCU:\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments'
$policySaved=$false;$policyHadValue=$false;$policyPrevious=$null
try{
 # Scope the documented WebView2 override to our app on this ephemeral QA VM.
 # Shell/UAC child processes are not guaranteed to inherit the runner environment.
 if($RecordAllOperations){
  $null=New-Item -Path $debugPolicy -Force
  $existing=Get-ItemProperty -LiteralPath $debugPolicy
  $property=$existing.PSObject.Properties['MRASIM.Desktop.exe']
  $policyHadValue=$null -ne $property
  if($policyHadValue){$policyPrevious=[string]$property.Value}
  $policySaved=$true
  $null=New-ItemProperty -LiteralPath $debugPolicy -Name 'MRASIM.Desktop.exe' -Value '--force-renderer-accessibility --remote-debugging-port=9222 --remote-debugging-address=127.0.0.1' -PropertyType String -Force
 }
 Start-Sleep -Seconds 2
 if($recorder.HasExited){throw "Windows desktop capture could not start (FFmpeg $($recorder.ExitCode))"}
 $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=if($RecordAllOperations){'--force-renderer-accessibility --remote-debugging-port=9222 --remote-debugging-address=127.0.0.1'}else{'--force-renderer-accessibility'}
 $app=Start-Process -FilePath $exe.FullName -PassThru
 $null=Mark 'installer launched'
 $button=Wait-Button 'تثبيت مراسيم' 150
 [void][RecordingWindow]::ShowWindowAsync($app.MainWindowHandle,3)
 [void][RecordingWindow]::SetForegroundWindow($app.MainWindowHandle)
 Start-Sleep -Seconds 3
 $first=Mark 'ready to install'
 $button=Wait-Button 'تثبيت مراسيم' 15
 $pattern=$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
 $pattern.Invoke()
 $null=Mark 'clicked the actual Install button'
 $open=Wait-Button 'فتح معالج المؤسسة' 850
 $installed=Mark 'installer displayed completion'
 if($ContinueToAdmin){
  Start-Sleep -Seconds 3
  $open.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  $null=Mark 'clicked Open Institution Wizard'
  $journeyReport=Join-Path $out 'admin-journey.json'
  $env:MRASIM_RECORD_ALL=$(if($RecordAllOperations){'1'}else{'0'})
  & (Join-Path $PSScriptRoot 'record-admin-journey.ps1') -Report $journeyReport
  Remove-Item Env:MRASIM_RECORD_ALL -ErrorAction SilentlyContinue
  if($RecordAllOperations){
   $functional=Get-Content -Raw -Encoding UTF8 (Join-Path $out 'functional-audit.json')|ConvertFrom-Json
   if(!$functional.acceptancePassed){throw 'The complete visible operation journey did not pass'}
   $null=Mark 'all required visible role and management journeys completed'
  }
  if(!(Test-Path -LiteralPath $journeyReport)){throw 'The recording could not reach the real administration overview'}
  $journey=Get-Content -LiteralPath $journeyReport -Raw -Encoding UTF8 | ConvertFrom-Json
  if(-not ($journey.phases -contains 'real administration overview visible')){throw 'Dashboard was not verified'}
  $last=Mark 'real administration overview visible'
  Start-Sleep -Seconds 4
 }else{$last=$installed;Start-Sleep -Seconds 5}
}catch{
 $captureFailure=$_
}finally{
 if($policySaved){
  if($policyHadValue){$null=New-ItemProperty -LiteralPath $debugPolicy -Name 'MRASIM.Desktop.exe' -Value $policyPrevious -PropertyType String -Force}
  else{Remove-ItemProperty -LiteralPath $debugPolicy -Name 'MRASIM.Desktop.exe' -ErrorAction SilentlyContinue}
 }
 Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS,Env:MRASIM_RECORD_ALL,Env:MRASIM_RECORD_STARTED_UTC,Env:MRASIM_VIDEO_OFFSET_SECONDS -ErrorAction SilentlyContinue
 if(!$recorder.HasExited){
  try{$recorder.StandardInput.WriteLine('q');$recorder.StandardInput.Flush()}catch [IO.IOException]{}
  if(!$recorder.WaitForExit(30000)){$recorder.Kill();throw 'FFmpeg could not finalize the recording'}
 }
}
if($captureFailure){
 if(Test-Path -LiteralPath $video){
  $failureFrame=Join-Path $out 'recording-failure-frame.png'
  & $ffmpeg -hide_banner -loglevel error -y -sseof -2 -i $video -frames:v 1 -update 1 $failureFrame
 }
 throw $captureFailure
}
if($recorder.ExitCode -ne 0 -or !(Test-Path -LiteralPath $video) -or (Get-Item -LiteralPath $video).Length -lt 2048){throw 'Invalid desktop video output'}
foreach($frame in @(@{Time=$first-1;Name='start-frame.png'},@{Time=$last+1;Name='end-frame.png'})){
 $timestamp=([double]$frame.Time).ToString('F3',[Globalization.CultureInfo]::InvariantCulture)
 $png=Join-Path $out $frame.Name
 & $ffmpeg -hide_banner -loglevel error -y -ss $timestamp -i $video -frames:v 1 -update 1 $png
 if($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $png)){throw "Could not decode video frame $($frame.Name)"}
}
& $ffmpeg -hide_banner -v error -xerror -i $video -map 0:v:0 -f null -
if($LASTEXITCODE -ne 0){throw 'Recording does not decode cleanly'}
@{
 sourceRun=$expectedRun; sourceCommit=$expectedCommit; sourceArtifact=$(if($UseCurrentRunBuild){'current-run Windows QA artifact'}else{$SourceArtifact}); sourceExe=$exe.Name; sourceExeSha256=$hash
 recordingRun=$env:GITHUB_RUN_ID; videoSha256=(Get-FileHash -Algorithm SHA256 -LiteralPath $video).Hash
 videoBytes=(Get-Item -LiteralPath $video).Length; enteredActualInstaller=$true; observedCompletionButton=$true
 administrationOverviewVisible=[bool]$ContinueToAdmin; fullOperationJourney=[bool]$RecordAllOperations; installCompleteSeconds=[Math]::Round($installed,2); lastStageSeconds=[Math]::Round($last,2)
 elapsedSeconds=[Math]::Round($timer.Elapsed.TotalSeconds,2); capture='actual Windows desktop, continuous, 15 fps'
} | ConvertTo-Json | Set-Content -Encoding UTF8 -LiteralPath (Join-Path $out 'video-info.json')
Write-Host "Recorded actual installer through completion: $((Get-Item -LiteralPath $video).Length) bytes; last milestone at $([Math]::Round($last,1)) seconds"

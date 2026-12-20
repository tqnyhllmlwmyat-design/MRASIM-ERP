param(
 [Parameter(Mandatory=$true)][string]$ArtifactRoot,
 [Parameter(Mandatory=$true)][string]$OutputDirectory
 
)
$ErrorActionPreference='Stop'
$exe=@(Get-ChildItem -LiteralPath $ArtifactRoot -Recurse -File -Filter 'MRASIM_Setup_Offline_QA.exe')
if($exe.Count -ne 1){throw 'Expected a single installer in the verified build artifact'}
$exe=$exe[0]
$metadata=Get-Content -Raw -LiteralPath (Join-Path $exe.DirectoryName 'offline-installer-build.json')|ConvertFrom-Json
$hash=(Get-FileHash -Algorithm SHA256 -LiteralPath $exe.FullName).Hash
$expectedRun='50548556999'
$expectedCommit='b9c12c1dc7bbb74fca1c5fce5b1cc66ac31e24b4'
if(!$expectedRun -or !$expectedCommit -or [string]$metadata.runId -ne $expectedRun -or $metadata.commit -ne $expectedCommit -or $metadata.sha256 -ne $hash -or [long]$metadata.bytes -ne $exe.Length){
 throw 'Installer does not match the earlier successful build report'
}
$null=New-Item -ItemType Directory -Force $OutputDirectory
$out=(Resolve-Path $OutputDirectory).Path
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

$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility'
$app=Start-Process -FilePath $exe.FullName -PassThru
try {
 $button=Wait-Button 'تثبيت مراسيم' 150
 [void][RecordingWindow]::ShowWindowAsync($app.MainWindowHandle,3)
 [void][RecordingWindow]::SetForegroundWindow($app.MainWindowHandle)
 $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
 $open=Wait-Button 'فتح معالج المؤسسة' 850
 Write-Host 'Installer completed and institution wizard button is enabled'
 $open.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
 & (Join-Path $PSScriptRoot 'audit-first-run.ps1') -Report (Join-Path $out 'first-run.json') -RecordAdminOperations
} finally {
 if(!$app.HasExited){ $app.CloseMainWindow() | Out-Null }
}

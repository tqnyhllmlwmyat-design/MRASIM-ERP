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
function Wait-Button($app,[string]$name,[int]$seconds){
 $until=[DateTime]::UtcNow.AddSeconds($seconds)
 do {
  if($app.HasExited){throw "Installer exited before visible milestone: $name"}
  $el=Find-Button $app $name;if($el){return $el}
  Start-Sleep -Milliseconds 600
 }while([DateTime]::UtcNow -lt $until)
 throw "Installer button not visible: $name"
}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility'
$root=Join-Path $env:ProgramFiles 'MRASIM'
$ready=Join-Path $root 'runtime\ready.json'
if(Test-Path $ready){throw 'Unexpected existing MRASIM installation on isolated runner'}
$app=Start-Process -FilePath $Installer -PassThru
Mark 'installer-launched'
$button=Wait-Button $app 'تثبيت مراسيم' 180
[void][NativeWindowB35]::ShowWindowAsync($app.MainWindowHandle,3)
[void][NativeWindowB35]::SetForegroundWindow($app.MainWindowHandle)
$button=Wait-Button $app 'تثبيت مراسيم' 30
$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
Mark 'actual-install-button-invoked'
$open=Wait-Button $app 'فتح معالج المؤسسة' 950
if(!(Test-Path $ready) -or !(Test-Path (Join-Path $root 'deployment\windows\MRASIM.Desktop.exe'))){throw 'Real installed runtime or DesktopHost missing'}
Mark 'installed-runtime-verified'
$open.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
Mark 'actual-open-wizard-button-invoked'
& (Join-Path $PSScriptRoot 'wizard.ps1') -Report (Join-Path $Evidence 'native-wizard.json')
Mark 'native-overview-verified'

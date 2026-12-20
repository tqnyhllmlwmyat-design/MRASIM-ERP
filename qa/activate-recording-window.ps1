param([Parameter(Mandatory=$true)][string]$ControlName)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class RecordedWindow {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr handle,int command);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr handle);
}
'@
$limit=[DateTime]::UtcNow.AddSeconds(15)
do{
 foreach($process in @(Get-Process -Name 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object MainWindowHandle -ne 0)){
  try{
   $root=[System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
   $condition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$ControlName)
   $match=$root.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$condition)
   if($match){
    [void][RecordedWindow]::ShowWindowAsync($process.MainWindowHandle,3)
    [void][RecordedWindow]::SetForegroundWindow($process.MainWindowHandle)
    exit 0
   }
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
 }
 Start-Sleep -Milliseconds 250
}while([DateTime]::UtcNow -lt $limit)
throw 'The requested visible MRASIM window could not be activated'

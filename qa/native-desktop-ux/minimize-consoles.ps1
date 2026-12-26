$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class FinalVisualConsoles {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int command);
 public static void Minimize(){
  foreach(var p in System.Diagnostics.Process.GetProcesses())try{
   var n=p.ProcessName.ToLowerInvariant();
   if(n=="windowsterminal"||n=="openconsole"||n=="conhost"||n=="powershell"||n=="pwsh"||n=="cmd"){
    var h=p.MainWindowHandle;if(h!=IntPtr.Zero)ShowWindowAsync(h,6);
   }
  }catch(System.Exception){}
 }
}
'@
[FinalVisualConsoles]::Minimize()
Start-Sleep -Milliseconds 450

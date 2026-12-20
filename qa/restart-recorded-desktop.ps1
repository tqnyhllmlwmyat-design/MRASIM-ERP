param([string]$ReportDirectory,[switch]$ValidateOnly)
$ErrorActionPreference='Stop'
# Only the display host is restarted. The installed server and data remain intact.
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
public static class RecordingUserHost {
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct Startup {
  public int cb;public string reserved;public string desktop;public string title;
  public int x,y,width,height,xChars,yChars,fill,flags;public short show,reservedSize;
  public IntPtr reservedPtr,input,output,error;
 }
 [StructLayout(LayoutKind.Sequential)] struct ProcessInfo {public IntPtr process,thread;public int pid,tid;}
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool OpenProcessToken(IntPtr process,int access,out IntPtr token);
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool GetTokenInformation(IntPtr token,int kind,IntPtr info,int size,out int returned);
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool DuplicateTokenEx(IntPtr token,int access,IntPtr attrs,int level,int type,out IntPtr result);
 [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool CreateProcessWithTokenW(IntPtr token,int flags,string app,StringBuilder args,int creation,IntPtr env,string dir,ref Startup startup,out ProcessInfo info);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
 static bool Elevated(IntPtr token) {
  IntPtr p=Marshal.AllocHGlobal(4);try {int n;if(!GetTokenInformation(token,20,p,4,out n))throw new Win32Exception();return Marshal.ReadInt32(p)!=0;}finally{Marshal.FreeHGlobal(p);}
 }
 static IntPtr UserToken() {
  IntPtr current;if(!OpenProcessToken(Process.GetCurrentProcess().Handle,0xA,out current))throw new Win32Exception();
  try {
   IntPtr p=Marshal.AllocHGlobal(IntPtr.Size);
   try {int n;if(GetTokenInformation(current,19,p,IntPtr.Size,out n)) {IntPtr linked=Marshal.ReadIntPtr(p);if(!Elevated(linked))return linked;CloseHandle(linked);}}
   finally{Marshal.FreeHGlobal(p);}
  }finally{CloseHandle(current);}
  foreach(var shell in Process.GetProcessesByName("explorer")) {
   if(shell.SessionId!=Process.GetCurrentProcess().SessionId)continue;
   IntPtr source;if(!OpenProcessToken(shell.Handle,0xA,out source))continue;
   try {if(Elevated(source))continue;IntPtr copy;if(DuplicateTokenEx(source,0x2000000,IntPtr.Zero,2,1,out copy))return copy;}
   finally{CloseHandle(source);}
  }
  throw new InvalidOperationException("No normal interactive user token is available; refusing an elevated CDP fallback");
 }
 public static int Start(string file,string arguments) {
  IntPtr token=UserToken();try {
   Startup startup=new Startup();startup.cb=Marshal.SizeOf(typeof(Startup));startup.desktop="winsta0\\default";
   ProcessInfo info;
   if(!CreateProcessWithTokenW(token,1,file,new StringBuilder("\""+file+"\" "+arguments),0,IntPtr.Zero,System.IO.Path.GetDirectoryName(file),ref startup,out info))throw new Win32Exception();
   CloseHandle(info.thread);CloseHandle(info.process);return info.pid;
  }finally{CloseHandle(token);}
 }
}
'@
if($ValidateOnly){Write-Host 'Normal-user native launcher compiled successfully';return}
if(!$ReportDirectory){throw 'ReportDirectory is required for actual launch'}
$hosts=@(Get-Process -Name 'MRASIM.Desktop' -ErrorAction SilentlyContinue)
foreach($process in $hosts){[void]$process.CloseMainWindow()}
$limit=[DateTime]::UtcNow.AddSeconds(20)
do{
 $remaining=@(Get-Process -Name 'MRASIM.Desktop' -ErrorAction SilentlyContinue)
 if(!$remaining.Count){break}
 Start-Sleep -Milliseconds 300
}while([DateTime]::UtcNow -lt $limit)
if($remaining.Count){throw 'A native MRASIM window did not close; refusing to start another profile concurrently'}
Start-Sleep -Seconds 3
$desktop=Join-Path $env:ProgramFiles 'MRASIM\deployment\windows\MRASIM.Desktop.exe'
$appPid=[RecordingUserHost]::Start($desktop,'--app "http://127.0.0.1:43789/#/overview"')
Start-Sleep -Seconds 3
$managementPid=[RecordingUserHost]::Start($desktop,'--manage')
@{appPid=$appPid;managementPid=$managementPid;displayMode='normal interactive user token';serverRestarted=$false;binaryModified=$false}|ConvertTo-Json|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'native-launch.json')

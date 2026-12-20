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
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool CreateRestrictedToken(IntPtr token,int flags,int disable,IntPtr sids,int delete,IntPtr privs,int restrict,IntPtr restrictSids,out IntPtr result);
 [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool ConvertStringSidToSid(string text,out IntPtr sid);
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool SetTokenInformation(IntPtr token,int kind,IntPtr info,int size);
 [DllImport("advapi32.dll")] static extern int GetLengthSid(IntPtr sid);
 [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);
 [StructLayout(LayoutKind.Sequential)] struct Label {public IntPtr sid;public int attributes;}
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
  // Hosted runners can have UAC disabled and no Explorer/linked token.
  // Use the same account with administrator membership disabled and medium integrity.
  IntPtr sourceToken;
  if(!OpenProcessToken(Process.GetCurrentProcess().Handle,0xF01FF,out sourceToken))throw new Win32Exception();
  try {
   IntPtr restricted;
   // Avoid LUA_TOKEN: its extra restrictions can break Chromium startup.
   // Disable administrator membership and privileges explicitly, preserving
   // the account SID and normal profile access, then assign Medium integrity.
   IntPtr administrators;
   if(!ConvertStringSidToSid("S-1-5-32-544",out administrators))throw new Win32Exception();
   try {
    Label group=new Label();group.sid=administrators;group.attributes=0;
    IntPtr buffer=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Label)));
    try {Marshal.StructureToPtr(group,buffer,false);if(!CreateRestrictedToken(sourceToken,1,1,buffer,0,IntPtr.Zero,0,IntPtr.Zero,out restricted))throw new Win32Exception();}
    finally {Marshal.FreeHGlobal(buffer);}
   }finally {LocalFree(administrators);}
   try {
    IntPtr sid;if(!ConvertStringSidToSid("S-1-16-8192",out sid))throw new Win32Exception();
    try {
     Label label=new Label();label.sid=sid;label.attributes=0x20;
     IntPtr buffer=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Label)));
     try {Marshal.StructureToPtr(label,buffer,false);if(!SetTokenInformation(restricted,25,buffer,Marshal.SizeOf(typeof(Label))+GetLengthSid(sid)))throw new Win32Exception();}
     finally {Marshal.FreeHGlobal(buffer);}
    }finally {LocalFree(sid);}
    if(Elevated(restricted))throw new InvalidOperationException("Refusing an elevated display token");
    return restricted;
   }catch {CloseHandle(restricted);throw;}
  }finally {CloseHandle(sourceToken);}
 }
 public static void Check() {IntPtr token=UserToken();CloseHandle(token);}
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
if($ValidateOnly){[RecordingUserHost]::Check();Write-Host 'Native launcher compiled and non-elevated token verified';return}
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

param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$DataRoot,
 [Parameter(Mandatory=$true)][string]$User,[Parameter(Mandatory=$true)][string]$Digest,
 [Parameter(Mandatory=$true)][string]$AnchorPrefix)
$ErrorActionPreference='Stop'
if($User -cnotmatch '\A[a-f0-9]{32}\z' -or $Digest -cnotmatch '\A[a-f0-9]{64}\z' -or $AnchorPrefix -cnotmatch '\A[a-f0-9]{12}\z' -or !$Digest.StartsWith($AnchorPrefix)){throw 'Synthetic exact anchor fixture required'}
$sourceScript=Join-Path $InstallRoot 'deployment\windows\Renew-BranchLease.ps1'
$shellExe=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$mainTitle='مراسيم | تجديد تفويض الفرع المستقل';$DiagnosticFixture=$true
$evidence=Join-Path (Get-Location) 'external-anchor-evidence';New-Item -ItemType Directory -Force $evidence|Out-Null
$prefix=Join-Path $evidence 'native-external-anchor'
$anchor=Join-Path $DataRoot ('storage\branch-external-acceptance-v1\'+$User+'-0002.sha256')
function PortsFree{return (!(@(43306,43900,43789,43790)|Where-Object {Get-NetTCPConnection -LocalPort $_ -State Listen -ErrorAction SilentlyContinue}).Count)}
function Check([bool]$ok,[string]$name){if(!$ok){throw $name};Write-Host ('PASS '+$name)}
Add-Type -AssemblyName System.Windows.Forms,System.Drawing,UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class RenewalRecorderInput {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,uint data,UIntPtr info);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr SendMessageTimeout(IntPtr h,uint msg,IntPtr w,System.Text.StringBuilder text,uint flags,uint timeout,out IntPtr result);
 public static string VisibleEditText(IntPtr h) {
  if(h==IntPtr.Zero||!IsWindowVisible(h))return null;
  var text=new System.Text.StringBuilder(16384);IntPtr result;
  if(SendMessageTimeout(h,0x000D,(IntPtr)text.Capacity,text,2,1000,out result)==IntPtr.Zero)return null;
  return text.ToString();
 }
 [DllImport("shell32.dll",SetLastError=true)] static extern IntPtr CommandLineToArgvW([MarshalAs(UnmanagedType.LPWStr)] string command,out int count);
 [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
 public static bool ExactFileArgument(string command,string expected) {
  int n;IntPtr p=CommandLineToArgvW(command,out n);if(p==IntPtr.Zero)return false;
  try{
   int hits=0;
   for(int i=0;i<n;i++){
    string v=Marshal.PtrToStringUni(Marshal.ReadIntPtr(p,i*IntPtr.Size));
    if(String.Equals(v,"-File",StringComparison.OrdinalIgnoreCase)){
     if(i+1!=n-1)return false;
     string file=Marshal.PtrToStringUni(Marshal.ReadIntPtr(p,(i+1)*IntPtr.Size));
     if(!String.Equals(System.IO.Path.GetFullPath(file),System.IO.Path.GetFullPath(expected),StringComparison.OrdinalIgnoreCase))return false;
     hits++;
    }
   }
   return hits==1;
  }finally{LocalFree(p);}
 }
}
'@
function Shot([string]$suffix){
 $screen=[Windows.Forms.SystemInformation]::VirtualScreen;$bmp=[Drawing.Bitmap]::new($screen.Width,$screen.Height)
 $g=[Drawing.Graphics]::FromImage($bmp)
 try{$g.CopyFromScreen($screen.Left,$screen.Top,0,0,$bmp.Size);$bmp.Save($prefix+'-'+$suffix+'.png',[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
}
function Foreground{
 $h=[RenewalRecorderInput]::GetForegroundWindow()
 if($h -eq [IntPtr]::Zero -or ![RenewalRecorderInput]::IsWindowVisible($h)){throw 'Actual visible foreground absent'}
 $e=[System.Windows.Automation.AutomationElement]::FromHandle($h)
 if(!$e -or $e.Current.IsOffscreen){throw 'Actual visible foreground unavailable'}
 return @{handle=$h;element=$e}
}
function Owner($e,[string]$expected,[string]$script=''){
 $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($e.Current.ProcessId)"
 if(!$p.ExecutablePath -or [IO.Path]::GetFullPath($p.ExecutablePath) -ine [IO.Path]::GetFullPath($expected)){throw 'Unexpected actual foreground process owner'}
 if($script -and (!$p.CommandLine -or ![RenewalRecorderInput]::ExactFileArgument($p.CommandLine,$script))){throw 'Foreground script not exact installed renewal tool'}
}
function CurrentWindow([string]$title,[string]$class=''){
 $w=Foreground
 if($w.element.Current.Name -cne $title -or ($class -and $w.element.Current.ClassName -cne $class)){throw 'Unexpected foreground title or class'}
 Owner $w.element $shellExe $sourceScript
 return $w
}
function WaitWindow([string]$title,[string]$class='',[int]$seconds=60){
 $end=[DateTime]::UtcNow.AddSeconds($seconds)
 while([DateTime]::UtcNow -lt $end){
  try{return (CurrentWindow $title $class)}catch{}
  # An actually visible exact owned window may be behind Explorer. Select
  # only that verified top-level window, then repeat foreground validation.
  try{
   $root=[System.Windows.Automation.AutomationElement]::RootElement
   $windows=@(foreach($e in $root.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)){
    if($e.Current.Name -ceq $title -and (!$class -or $e.Current.ClassName -ceq $class) -and !$e.Current.IsOffscreen){try{Owner $e $shellExe $installedScript;$e}catch{}}
   })
   if($windows.Count -eq 1){[void][RenewalRecorderInput]::SetForegroundWindow([IntPtr]$windows[0].Current.NativeWindowHandle)}
  }catch{}
  Start-Sleep -Milliseconds 250
 }
 if($DiagnosticFixture){
  try{$q=Foreground;[Console]::Error.WriteLine('Synthetic foreground title='+$q.element.Current.Name+' class='+$q.element.Current.ClassName)}catch{}
  $count=@(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'"|Where-Object {$_.CommandLine -and [RenewalRecorderInput]::ExactFileArgument($_.CommandLine,$installedScript)}).Count
  [Console]::Error.WriteLine('Synthetic exact script processes='+$count)
 }
 throw ('Actual native window did not appear: '+$title)
}
function Descendants($w){
 $all=$w.element.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
 return @(foreach($e in $all){$e})
}
function Visible($e){
 try{$v=$e.Current;$r=$v.BoundingRectangle;return (!$v.IsOffscreen -and $v.IsEnabled -and $r.Width -ge 5 -and $r.Height -ge 5)}catch{return $false}
}
function Click($w,$e,[bool]$double=$false){
 if([RenewalRecorderInput]::GetForegroundWindow() -ne $w.handle -or !(Visible $e)){throw 'Visible exact UI control not foreground/enabled'}
 $r=$e.Current.BoundingRectangle;[void][RenewalRecorderInput]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
 [RenewalRecorderInput]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[RenewalRecorderInput]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
 if($double){Start-Sleep -Milliseconds 100;[RenewalRecorderInput]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[RenewalRecorderInput]::mouse_event(4,0,0,0,[UIntPtr]::Zero)}
 Start-Sleep -Milliseconds 250
}
function IsButton($e){try{$v=$e.Current;return ($v.ControlType -eq [System.Windows.Automation.ControlType]::Button -or $v.ClassName -match '^(?:WindowsForms[0-9]+\.BUTTON(?:\.|$)|Button$)')}catch{return $false}}
function MainButton([string]$name){
 $until=[DateTime]::UtcNow.AddSeconds(12);$items=@();$all=@();$w=$null
 while([DateTime]::UtcNow -lt $until){
  $w=CurrentWindow $mainTitle;$all=Descendants $w
  $items=@($all|Where-Object {try{$_.Current.Name -ceq $name -and (IsButton $_) -and (Visible $_)}catch{$false}})
  if($items.Count -eq 1){break};Start-Sleep -Milliseconds 250
 }
 if($items.Count -ne 1){
  if($DiagnosticFixture){$diag=@($all|ForEach-Object {try{$v=$_.Current;@{name=$v.Name;class=$v.ClassName;type=$v.ControlType.ProgrammaticName;enabled=$v.IsEnabled;offscreen=$v.IsOffscreen;visible=(Visible $_)}}catch{}});[Console]::Error.WriteLine('Synthetic native control inventory '+($diag|ConvertTo-Json -Compress -Depth 4))}
  throw 'Expected exact enabled native renewal button not uniquely visible'
 }
 Click $w $items[0]
}
function ModalChoice([string]$title,[string]$expected,[bool]$yes,[string]$suffix){
 $w=WaitWindow $title '#32770'
 $all=Descendants $w
 if(!(@($all|Where-Object {try{(Visible $_) -and $_.Current.Name.Contains($expected)}catch{$false}}).Count)){throw 'Expected explicit native confirmation text absent'}
 Shot $suffix
 $label=if($yes){'^&?(Yes|نعم)$'}else{'^&?(No|لا)$'}
 $b=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name.Trim() -match $label -and (IsButton $_)}catch{$false}})
 if($b.Count -ne 1){throw 'Expected actual Yes/No confirmation control not unique'}
 Click $w $b[0];$null=WaitWindow $mainTitle
}
function MainText([string[]]$expected){
 $deadline=[DateTime]::UtcNow.AddSeconds(150)
 while([DateTime]::UtcNow -lt $deadline){
  try{
   $w=CurrentWindow $mainTitle
   foreach($e in (Descendants $w)){
    $v=$e.Current
    if(!(Visible $e) -or $v.IsPassword -or ($v.ControlType -ne [System.Windows.Automation.ControlType]::Edit -and $v.ClassName -notmatch '^WindowsForms[0-9]+\.EDIT(?:\.|$)')){continue}
    $pattern=$null;$value=$null
    if($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern)){$value=$pattern.Current.Value}
    elseif($e.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern,[ref]$pattern)){$value=$pattern.DocumentRange.GetText(-1)}
    if(!$value -and $v.ClassName -match '^WindowsForms[0-9]+\.EDIT(?:\.|$)'){$value=[RenewalRecorderInput]::VisibleEditText([IntPtr]$v.NativeWindowHandle)}
    if($value -isnot [string]){continue}
    $missing=@($expected|Where-Object {!$value.Contains($_)})
    if(!$missing.Count){return $value}
   }
  }catch{}
  Start-Sleep -Milliseconds 300
 }
 throw 'Expected exact native external anchor readback not shown'
}

$p=Start-Process $shellExe -ArgumentList @('-NoProfile','-STA','-WindowStyle','Hidden','-ExecutionPolicy','RemoteSigned','-File',('"'+$sourceScript+'"')) -WindowStyle Hidden -PassThru
try{
 $null=WaitWindow $mainTitle '' 45
 Shot 'initial'
 MainButton 'فحص سجل الحسابات المحلية'
 ModalChoice 'تأكيد الصيانة' 'ستتوقف خدمات مراسيم' $true 'maintenance-confirm'
 $null=MainText @($User,$Digest,'التسلسل: 2','لا تعديل قبل التأكيد.')
 Shot 'verified'
 Check ([IO.File]::ReadAllText($anchor) -ceq $AnchorPrefix -and (PortsFree)) 'actual visible inspection exact user/sequence/digest changed no anchor'
 MainButton 'تأكيد إصلاح سجل الحسابات'
 ModalChoice 'تأكيد إصلاح سجل الحسابات' $Digest $false 'cancel'
 Check ([IO.File]::ReadAllText($anchor) -ceq $AnchorPrefix -and (PortsFree)) 'actual visible No preserves incomplete prefix and services stopped'
 MainButton 'تأكيد إصلاح سجل الحسابات'
 ModalChoice 'تأكيد إصلاح سجل الحسابات' $Digest $true 'confirm'
 $null=MainText @('تم إصلاح سجل الحساب المحلي الموقّع فقط','لم تُفعّل الخدمات أو الحساب')
 Shot 'repaired'
 Check ([IO.File]::ReadAllText($anchor) -ceq ($Digest+[char]10) -and (PortsFree)) 'actual visible Yes completes exact prefix only; no worker/web restart'
 MainButton 'عرض حالة التفويض'
 $null=MainText @('بصمة التفويض:','التفويض ساري: نعم')
 Shot 'lease-verified'
 Check (PortsFree) 'post-repair visible lease status verified without service restart'
 MainButton 'إغلاق'
 if(!$p.WaitForExit(30000)){throw 'Native repair window did not close normally'}
}finally{
 if(!$p.HasExited){$p.Kill();$p.WaitForExit(10000)|Out-Null}
}

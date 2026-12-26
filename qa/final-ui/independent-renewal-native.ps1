# Visible installed renewal maintenance automation only; no native bridge calls.
param([Parameter(Mandatory=$true)][ValidateSet('open','status','preview','commit','app')][string]$Action,
 [Parameter(Mandatory=$true)][string]$Install,[Parameter(Mandatory=$true)][string]$EvidencePrefix,
 [string]$LeasePath,[string]$ExpectedSha,[switch]$DiagnosticFixture)
$ErrorActionPreference='Stop'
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
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
[ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IRenewalShellLinkW {
 void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file,int cch,IntPtr data,uint flags);
 void GetIDList(out IntPtr id); void SetIDList(IntPtr id);
 void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text,int cch);
 void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
 void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir,int cch);
 void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
 void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args,int cch);
 void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
 void GetHotkey(out short key);void SetHotkey(short key);
 void GetShowCmd(out int cmd);void SetShowCmd(int cmd);
 void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder icon,int cch,out int index);
 void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string icon,int index);
 void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path,uint reserved);
 void Resolve(IntPtr owner,uint flags);
 void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
}
public static class RenewalShortcutRead {
 public static string[] Read(string file) {
  object o=Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
  try {
   ((IPersistFile)o).Load(file,0);
   var l=(IRenewalShellLinkW)o;var p=new StringBuilder(32768);var a=new StringBuilder(32768);var d=new StringBuilder(32768);
   l.GetPath(p,p.Capacity,IntPtr.Zero,0);l.GetArguments(a,a.Capacity);l.GetWorkingDirectory(d,d.Capacity);
   return new[]{p.ToString(),a.ToString(),d.ToString()};
  } finally {Marshal.FinalReleaseComObject(o);}
 }
}
'@
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$installFull=(Get-Item -LiteralPath $Install -Force).FullName
$installedScript=Join-Path $installFull 'deployment\windows\Renew-BranchLease.ps1'
$installedHost=Join-Path $installFull 'deployment\windows\MRASIM.Desktop.exe'
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$mainTitle='مراسيم | تجديد تفويض الفرع المستقل';$pickerTitle='اختر تفويض الفرع الجديد الموقّع'
$prefix=[IO.Path]::GetFullPath($EvidencePrefix)
if(!(Test-Path -LiteralPath $installedScript -PathType Leaf) -or !(Test-Path -LiteralPath $installedHost -PathType Leaf)){throw 'Exact installed native maintenance files absent'}
if($Action -in @('status','preview','commit') -and $ExpectedSha -cnotmatch '\A[a-f0-9]{64}\z'){throw 'Expected visible lease fingerprint required'}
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
 Owner $w.element $ps $installedScript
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
    if($e.Current.Name -ceq $title -and (!$class -or $e.Current.ClassName -ceq $class) -and !$e.Current.IsOffscreen){try{Owner $e $ps $installedScript;$e}catch{}}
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
function MainText([string]$state,[string]$sha,[string]$sequence,[string]$extra=''){
 $deadline=[DateTime]::UtcNow.AddSeconds(120)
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
    if($value.Contains("الحالة: $state") -and $value.Contains("بصمة التفويض: $sha") -and $value.Contains("التسلسل: $sequence") -and (!$extra -or $value.Contains($extra))){
     return $value
    }
   }
  }catch{}
  Start-Sleep -Milliseconds 300
 }
 throw ('Expected exact visible renewal readback not shown: '+$state)
}
function Pick([string]$path){
 $full=(Get-Item -LiteralPath $path -Force).FullName
 if($full -notmatch '\A[A-Za-z]:\\' -or $full -notmatch '\.mrasimlease$' -or (Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLowerInvariant() -cne $ExpectedSha){throw 'Exact disposable signed package required'}
 $w=WaitWindow $pickerTitle '#32770';Shot 'picker-before'
 $edit=@();$all=@();$until=[DateTime]::UtcNow.AddSeconds(12)
 while([DateTime]::UtcNow -lt $until){
  $w=CurrentWindow $pickerTitle '#32770';$all=Descendants $w
  $edit=@($all|Where-Object {try{$v=$_.Current;(Visible $_) -and (($v.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and ($v.AutomationId -in @('1148','FileNameControlHost','FileName') -or $v.Name -match '^(File name:?|اسم الملف)')) -or $v.AutomationId -eq '1148')}catch{$false}}|Select-Object -First 1)
  if(!$edit.Count){$edit=@($all|Where-Object {try{$_.Current.AutomationId -eq 'FileNameControlHost' -and (Visible $_)}catch{$false}}|Select-Object -First 1)}
  if($edit.Count -eq 1){break};Start-Sleep -Milliseconds 250
 }
 if($edit.Count -ne 1){throw 'Actual native renewal filename field unavailable'}
 Click $w $edit[0];$null=CurrentWindow $pickerTitle '#32770';[Windows.Forms.Clipboard]::SetText($full)
 try{[Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^v');Start-Sleep -Milliseconds 400;Shot 'picker-typed'}finally{[Windows.Forms.Clipboard]::Clear()}
 $w=CurrentWindow $pickerTitle '#32770'
 $b=@((Descendants $w)|Where-Object {try{$_.Current.AutomationId -eq '1' -and $_.Current.Name.Trim() -match '^&?(Open|فتح)$' -and (Visible $_)}catch{$false}})
 if($b.Count -ne 1){throw 'Actual native renewal Open confirmation not unique'}
 Click $w $b[0];$null=WaitWindow $mainTitle
}
function OpenInstalledShortcut{
 # Actual existing installed shortcut selected visibly in Explorer, never
 # invoke its command/arguments from this recorder. Metadata is read only
 # to prove the visible shortcut belongs to the exact installation.
 $paths=@((Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\مراسيم\تجديد تفويض الفرع المستقل.lnk'),(Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\مراسيم\تجديد تفويض الفرع المستقل.lnk'))
 $links=@($paths|Where-Object {Test-Path -LiteralPath $_ -PathType Leaf})
 if($links.Count -ne 1){throw 'Installed renewal Start Menu shortcut not unique'}
 $link=(Get-Item -LiteralPath $links[0] -Force).FullName
 $shortcut=[RenewalShortcutRead]::Read($link)
 if($shortcut.Count -ne 3 -or [IO.Path]::GetFullPath($shortcut[0]) -ine $ps -or $shortcut[1] -cne ('-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "'+$installedScript+'"') -or $shortcut[2] -ine $installFull){throw 'Visible shortcut does not target exact installed maintenance'}
 # Close the actual prior installed WebView window using a visible keyboard
 # action; no process kill, no direct application/maintenance command.
 $before=Foreground
 if($before.element.Current.Name -cne 'مراسيم'){throw 'Actual installed staff desktop must be foreground'}
 Owner $before.element $installedHost
 Shot 'staff-before-close';[Windows.Forms.SendKeys]::SendWait('%{F4}')
 $end=[DateTime]::UtcNow.AddSeconds(15);while([RenewalRecorderInput]::GetForegroundWindow() -eq $before.handle -and [DateTime]::UtcNow -lt $end){Start-Sleep -Milliseconds 250}
 if([RenewalRecorderInput]::GetForegroundWindow() -eq $before.handle){throw 'Actual installed app did not close visibly'}
 Start-Process (Join-Path $env:SystemRoot 'explorer.exe') -ArgumentList ('/select,"'+$link+'"')
 $until=[DateTime]::UtcNow.AddSeconds(40);$w=$null;$item=$null
 while([DateTime]::UtcNow -lt $until){
  try{
   $q=Foreground
   if($q.element.Current.ClassName -cne 'CabinetWClass'){throw 'Explorer window not foreground'}
   Owner $q.element (Join-Path $env:SystemRoot 'explorer.exe')
   $matches=@((Descendants $q)|Where-Object {try{(Visible $_) -and $_.Current.Name -in @('تجديد تفويض الفرع المستقل','تجديد تفويض الفرع المستقل.lnk') -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::ListItem}catch{$false}})
   if($matches.Count -eq 1){$w=$q;$item=$matches[0];break}
  }catch{}
  Start-Sleep -Milliseconds 250
 }
 if(!$item){throw 'Actual installed renewal shortcut not visibly found in Explorer'}
 Click $w $item
 $selection=$null
 if(!$item.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$selection) -or !$selection.Current.IsSelected){throw 'Exact visible shortcut was not selected in Explorer'}
 Shot 'shortcut-selected';[Windows.Forms.SendKeys]::SendWait('{ENTER}')
 $null=WaitWindow $mainTitle;Shot 'renewal-open'
}
$result=@{action=$Action}
switch($Action){
 'open'{OpenInstalledShortcut;$result.state='NATIVE_WINDOW_OPEN'}
 'status'{
  MainButton 'عرض حالة التفويض'
  ModalChoice 'تأكيد الصيانة' 'ستتوقف خدمات مراسيم المحلية والمزامنة مؤقتًا' $true 'maintenance-confirm'
  $null=MainText 'LEASE_EXPIRED' $ExpectedSha '1' 'التفويض ساري: لا'
  $result.state='LEASE_EXPIRED';$result.lease_sha256=$ExpectedSha;$result.sequence=1
 }
 'preview'{
  MainButton 'اختيار تفويض جديد';Pick $LeasePath
  $null=MainText 'RENEWAL_VERIFIED' $ExpectedSha '2' 'لا تعديل قبل التأكيد.'
  $result.state='RENEWAL_VERIFIED';$result.lease_sha256=$ExpectedSha;$result.sequence=2
 }
 'commit'{
  MainButton 'تأكيد التجديد';ModalChoice 'تأكيد التجديد' $ExpectedSha $false 'renew-cancel'
  $null=MainText 'RENEWAL_VERIFIED' $ExpectedSha '2' 'لا تعديل قبل التأكيد.'
  MainButton 'تأكيد التجديد';ModalChoice 'تأكيد التجديد' $ExpectedSha $true 'renew-confirm'
  $null=MainText 'LEASE_RENEWED' $ExpectedSha '2' 'تم تشغيل عامل المزامنة والتحقق منه. يمكن فتح مراسيم.'
  $result.state='LEASE_RENEWED';$result.lease_sha256=$ExpectedSha;$result.sequence=2;$result.worker_visible=$true;$result.cancel_verified=$true
 }
 'app'{
  MainButton 'فتح مراسيم'
  $deadline=[DateTime]::UtcNow.AddSeconds(20)
  while([DateTime]::UtcNow -lt $deadline){try{$null=CurrentWindow $mainTitle;Start-Sleep -Milliseconds 250}catch{break}}
  try{$null=CurrentWindow $mainTitle;throw 'Renewal form did not close'}catch{if($_.Exception.Message -eq 'Renewal form did not close'){throw}}
  $result.state='OPEN_APP_CLICKED'
 }
}
[Console]::WriteLine(($result|ConvertTo-Json -Compress))

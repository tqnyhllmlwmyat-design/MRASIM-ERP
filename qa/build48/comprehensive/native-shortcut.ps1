param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$DataRoot,[Parameter(Mandatory=$true)][string]$Report)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
$expectedData=Join-Path $env:LOCALAPPDATA 'MRASIM'
if([IO.Path]::GetFullPath($DataRoot) -ine [IO.Path]::GetFullPath($expectedData)){throw 'Normal shortcut must use the real per-user QA data root'}
if((Get-Item -LiteralPath $DataRoot -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Normal shortcut test cannot use a junction'}
$link=Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'مراسيم.lnk'
# Verify the actual MS-SHLLINK argument data. COM can return a short path,
# unresolved target, or normalized argument string on a hosted runner.
$bytes=[IO.File]::ReadAllBytes($link)
if($bytes.Length -lt 76 -or [BitConverter]::ToUInt32($bytes,0) -ne 76){throw 'Invalid installed shell link'}
$flags=[BitConverter]::ToUInt32($bytes,20);$offset=76
if($flags -band 1){$offset+=2+[BitConverter]::ToUInt16($bytes,$offset)}
$basePath='';$suffix=''
if($flags -band 2){
 $size=[BitConverter]::ToUInt32($bytes,$offset)
 $header=[BitConverter]::ToUInt32($bytes,$offset+4)
 function LinkString([int]$position,[bool]$unicode){
  if($position -le 0 -or $position -ge $size){return ''}
  $start=$offset+$position;$finish=$start;$width=if($unicode){2}else{1}
  while($finish+$width -le $offset+$size -and ($bytes[$finish] -ne 0 -or ($unicode -and $bytes[$finish+1] -ne 0))){$finish+=$width}
  $enc=if($unicode){[Text.Encoding]::Unicode}else{[Text.Encoding]::Default}
  return $enc.GetString($bytes,$start,$finish-$start)
 }
 $basePath=LinkString ([BitConverter]::ToUInt32($bytes,$offset+16)) $false
 $suffix=LinkString ([BitConverter]::ToUInt32($bytes,$offset+24)) $false
 if($header -ge 36){
  $u=LinkString ([BitConverter]::ToUInt32($bytes,$offset+28)) $true;if($u){$basePath=$u}
  $u=LinkString ([BitConverter]::ToUInt32($bytes,$offset+32)) $true;if($u){$suffix=$u}
 }
 $offset+=$size
}
$enc=[Text.Encoding]::Default;$width=1
if($flags -band 128){$enc=[Text.Encoding]::Unicode;$width=2}
$fields=@{}
foreach($flag in @(4,8,16,32,64)){
 if($flags -band $flag){
  $count=[BitConverter]::ToUInt16($bytes,$offset)*$width;$offset+=2
  $fields[$flag]=$enc.GetString($bytes,$offset,$count).Trim([char]0);$offset+=$count
 }
}
if($fields[32].Trim() -cne '--launch'){throw "Unexpected installed shortcut arguments: [$($fields[32])]"}
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class B48ShortcutNative {
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]public static extern uint GetLongPathName(string path,StringBuilder output,uint length);
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr hwnd,int mode);
 [DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")]public static extern void mouse_event(uint f,uint dx,uint dy,int data,UIntPtr info);
}
"@
function LongPath([string]$path){
 if(!$path){return ''}
 try{
  $expanded=[Environment]::ExpandEnvironmentVariables($path.Trim('"'))
  if(![IO.Path]::IsPathRooted($expanded)){return ''}
  $buffer=[Text.StringBuilder]::new(32768)
  $n=[B48ShortcutNative]::GetLongPathName($expanded,$buffer,32768)
  if($n -gt 0 -and $n -lt 32768){return [IO.Path]::GetFullPath($buffer.ToString())}
 }catch{}
 return ''
}
$shell=New-Object -ComObject WScript.Shell
$shortcut=$shell.CreateShortcut($link)
$expected=Join-Path $InstallRoot 'deployment\windows\MRASIM.Desktop.exe'
$canonical=LongPath $expected
if(!$canonical){throw 'Installed desktop executable missing'}
$candidates=@($shortcut.TargetPath,$basePath)
if($basePath -and $suffix){$candidates+=Join-Path $basePath $suffix}
if($fields[8]){
 $candidates+=Join-Path (Split-Path $link) $fields[8]
 if($fields[16]){$candidates+=Join-Path $fields[16] $fields[8]}
}
$resolved=@($candidates|ForEach-Object {LongPath $_}|Where-Object {$_})
Write-Host ("Shortcut target COM=[{0}], arguments COM=[{1}], raw args=[{2}], raw base=[{3}], expected=[{4}]" -f $shortcut.TargetPath,$shortcut.Arguments,$fields[32],$basePath,$canonical)
if($canonical -notin $resolved){throw 'Installed shell link target does not resolve to the expected executable'}
function Nodes([int]$HostProcessId=0){
 foreach($p in @(Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0 -and (!$HostProcessId -or $_.Id -eq $HostProcessId)})){
  try{$root=[Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle);foreach($e in $root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)){$e}}catch{}
 }
}
function FindControl([string]$kind,[string]$pattern,[string]$id='', [int]$HostProcessId=0,[switch]$AllowOffscreen){
 foreach($e in @(Nodes $HostProcessId)){
  try{$c=$e.Current;if(($kind -eq '*' -or $c.ControlType.ProgrammaticName -eq ('ControlType.'+$kind)) -and ($AllowOffscreen -or !$c.IsOffscreen) -and $c.IsEnabled -and (($id -and $c.AutomationId -eq $id) -or ($pattern -and $c.Name.Trim() -match $pattern))){return $e}}catch{}
 }
}
function Later([string]$kind,[string]$pattern,[string]$id='',[int]$seconds=90,[int]$HostProcessId=0,[switch]$AllowOffscreen){
 $end=[DateTime]::UtcNow.AddSeconds($seconds)
 do{
  $e=FindControl $kind $pattern $id $HostProcessId -AllowOffscreen:$AllowOffscreen
  if($e){return $e}
  Start-Sleep -Milliseconds 400
 }while([DateTime]::UtcNow -lt $end)
 throw "Visible shortcut control not found: $kind $pattern $id"
}
function FocusApp{
 $apps=@(Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0})
 if($apps.Count -ne 1){throw 'Expected exactly one visible login window before entering credentials'}
 $hwnd=$apps[0].MainWindowHandle
 [void][B48ShortcutNative]::ShowWindowAsync($hwnd,3)
 [void][B48ShortcutNative]::SetForegroundWindow($hwnd)
 Start-Sleep -Milliseconds 350
}
function Entry([string]$label,[string]$val){
 FocusApp
 $e=Later 'Edit' $label '' 120
 $e.SetFocus();Start-Sleep -Milliseconds 350
 if(!$e.Current.HasKeyboardFocus){throw "Visible input lacks keyboard focus: $label"}
 if(!$e.Current.IsPassword){
  $pattern=$e.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
  $pattern.SetValue($val);Start-Sleep -Milliseconds 350
  if($pattern.Current.Value -cne $val){throw 'Visible username entry was not accepted'}
 }else{
  # The earlier test cleared the clipboard immediately after asynchronous
  # paste, and focused the UIA provider process rather than the host window.
  # Type synthetic credentials directly into the confirmed focused field.
  if($val -cnotmatch '^[A-Za-z0-9!-]+$'){throw 'Unexpected synthetic password character'}
  [Windows.Forms.SendKeys]::SendWait('^a')
  [Windows.Forms.SendKeys]::SendWait($val)
  Start-Sleep -Milliseconds 500
 }
}
function Click($e){
 $e.SetFocus();Start-Sleep -Milliseconds 250
 $e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
 Start-Sleep -Milliseconds 700
}
function FocusMaintenance($process){
 $process.Refresh();$handle=$process.MainWindowHandle
 if($handle -eq [IntPtr]::Zero){throw 'Maintenance window has no main handle'}
 [void][B48ShortcutNative]::ShowWindowAsync($handle,3)
 [void][B48ShortcutNative]::SetForegroundWindow($handle)
 Start-Sleep -Milliseconds 350
 if([B48ShortcutNative]::GetForegroundWindow() -ne $handle){
  [void]$shell.AppActivate([int]$process.Id);Start-Sleep -Milliseconds 350
 }
 if([B48ShortcutNative]::GetForegroundWindow() -ne $handle){throw 'Maintenance window did not become foreground'}
}
function RevealMaintenanceButton($process,[string]$label){
 FocusMaintenance $process
 $pattern='^'+[regex]::Escape($label)+'$'
 $e=FindControl 'Button' $pattern '' $process.Id -AllowOffscreen
 if($e){
  try{
   $scroll=$null
   if($e.Current.IsOffscreen -and $e.TryGetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scroll)){$scroll.ScrollIntoView()}
   $e.SetFocus();Start-Sleep -Milliseconds 250
  }catch{}
 }
 $e=FindControl 'Button' $pattern '' $process.Id
 if($e){return $true}
 # Chrome accessibility may not expose offscreen controls until the viewport
 # reaches them. Traverse the actual focused window with ordinary scrolling.
 FocusMaintenance $process
 $root=[Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
 $rect=$root.Current.BoundingRectangle
 if($rect.Width -lt 100 -or $rect.Height -lt 100){throw 'Maintenance window rectangle unavailable'}
 [void][B48ShortcutNative]::SetCursorPos([int]($rect.X+$rect.Width*0.4),[int]($rect.Y+$rect.Height*0.7))
 [B48ShortcutNative]::mouse_event(0x0800,0,0,2400,[UIntPtr]::Zero);Start-Sleep -Milliseconds 400
 for($i=0;$i -le 12;$i++){
  $e=FindControl 'Button' $pattern '' $process.Id
  if($e){return $true}
  if([B48ShortcutNative]::GetForegroundWindow() -ne $process.MainWindowHandle){throw 'Maintenance focus changed during scrolling'}
  [B48ShortcutNative]::mouse_event(0x0800,0,0,-360,[UIntPtr]::Zero);Start-Sleep -Milliseconds 350
 }
 throw "Maintenance button missing, disabled or unreachable after scroll: $label"
}
function VerifyMaintenanceButtons([int]$loginProcessId){
 # Opened by the actual modular sidebar button; never start another host ourselves.
 $end=[DateTime]::UtcNow.AddSeconds(60);$center=$null
 do {
  foreach($p in @(Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object {$_.Id -ne $loginProcessId -and $_.MainWindowHandle -ne 0})){
   try{
    if((LongPath $p.Path) -ieq $canonical -and (FindControl '*' '^(إدارة تشغيل مراسيم$|شعار التطبيق — اختياري)' '' $p.Id -AllowOffscreen)){$center=$p;break}
   }catch{}
  }
  if($center){break}
  Start-Sleep -Milliseconds 400
 }while([DateTime]::UtcNow -lt $end)
 if(!$center){throw 'A separate installed maintenance window did not open'}
 Write-Host 'PASS actual maintenance window launched from modular sidebar'
 FocusMaintenance $center
 # Verify every local operation control, not only the first button and not
 # by invoking destructive operations. Independent-branch renewal is conditional.
 $labels=@('إنشاء تطبيق Android','إنشاء نسخة احتياطية مشفرة','التحقق واستخراج النسخة للاستعادة','تفعيل النسخ اليومي','تعطيل النسخ اليومي','إيقاف الخادم بأمان')
 $results=@(foreach($label in $labels){
  try{
   $null=RevealMaintenanceButton $center $label
   Write-Host ("PASS visible maintenance button: "+$label)
   @{label=$label;status='PASS'}
  }catch{
   Write-Warning ("FAIL maintenance button: "+$label+'; '+$_.Exception.Message)
   @{label=$label;status='FAIL';reason=$_.Exception.Message}
  }
 })
 $results|ConvertTo-Json -Depth 4|Set-Content -Encoding UTF8 ($Report+'.maintenance-buttons.json')
 if(@($results|Where-Object {$_.status -ne 'PASS'}).Count){throw 'One or more local maintenance buttons were not reachable; see complete button audit'}
 return $results
}
function DescribeVisibleState{
 $controls=@(foreach($e in @(Nodes)){
  try{
   $c=$e.Current
   if($c.ControlType.ProgrammaticName -in @('ControlType.Button','ControlType.Hyperlink','ControlType.Text','ControlType.Document','ControlType.Edit')){
    # Never include a value or password. Restrict label lengths; QA data only.
    $name=if($c.IsPassword){'[masked field]'}else{$c.Name}
    if($name.Length -gt 150){$name=$name.Substring(0,150)}
    @{kind=$c.ControlType.ProgrammaticName;name=$name;id=$c.AutomationId;enabled=$c.IsEnabled;offscreen=$c.IsOffscreen}
   }
  }catch{}
 })
 @{controls=@($controls|Select-Object -First 120);foreground=[B48ShortcutNative]::GetForegroundWindow().ToInt64()}|ConvertTo-Json -Depth 4|Set-Content -Encoding UTF8 ($Report+'.failure.json')
 Write-Host ('Visible shortcut controls: '+(($controls|Where-Object {$_.kind -in @('ControlType.Button','ControlType.Hyperlink') -and !$_.offscreen}|Select-Object -First 30|ForEach-Object {$_.name}) -join ' | '))
}
try {
 # Invoke the actual installed shortcut, not a reconstructed launch command.
 Invoke-Item -LiteralPath $link
 $null=Later 'Edit' '^اسم المستخدم' '' 180
 $visible=@(Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0})
 if($visible.Count -ne 1){throw 'Multiple visible application windows on normal startup'}
 if((LongPath $visible[0].Path) -ine $canonical){throw 'The visible program was not started from the installed executable'}
 Write-Host 'PASS installed shortcut target, single visible login window and process path'
 Entry '^اسم المستخدم' 'qaowner'
 Entry '^كلمة المرور' $env:QA_OWNER_PASSWORD
 Click (Later 'Button' '^تسجيل الدخول$')
 Write-Host 'Submitted login through the focused native window'
 $null=Later 'Button' '^دليل كل الشاشات$' 'allScreensBtn' 120
 Write-Host 'PASS native shortcut login reached modular workspace'
 $m=Later 'Button' '^مركز التشغيل والصيانة — Windows$' 'nativeManagementLaunch' 60
 Click $m
 $buttons=@(VerifyMaintenanceButtons $visible[0].Id)
 @{shortcutTargetVerified=$true;oneWindowAtStartup=$true;visibleLogin=$true;modularWorkspaceFromNormalShortcut=$true;maintenanceLaunch=$true;maintenanceButtons=$buttons;video=$false}|ConvertTo-Json|Set-Content -Encoding UTF8 $Report
}catch{
 try{DescribeVisibleState}catch{Write-Warning 'Could not capture visible control diagnostics'}
 throw
}finally{
 Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Stop-Process -Force -ErrorAction SilentlyContinue
 & "$InstallRoot\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $InstallRoot -DataRoot $DataRoot
}

param([Parameter(Mandatory=$true)][string]$Evidence,[string]$Tag='primary')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms,System.Drawing
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public static class NativeVisual {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [StructLayout(LayoutKind.Sequential)]public struct Rect{public int Left,Top,Right,Bottom;}
}
'@
$expectedHost=[IO.Path]::GetFullPath((Join-Path $env:ProgramFiles 'MRASIM\deployment\windows\MRASIM.Desktop.exe'))
$ids=@(Get-CimInstance Win32_Process -Filter "Name='MRASIM.Desktop.exe'"|Where-Object {$_.ExecutablePath -eq $expectedHost -and $_.CommandLine -match '(?:^|\s)--app(?:\s|$)' -and $_.CommandLine -notmatch '(?:^|\s)--manage(?:\s|$)'}|ForEach-Object ProcessId)
$apps=@(Get-Process -Id $ids -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -eq 'مراسيم'})
if($apps.Count -ne 1){throw 'Expected unique visible installed --app native window'}
$h=$apps[0].MainWindowHandle
[void][NativeVisual]::ShowWindowAsync($h,3);[void][NativeVisual]::SetForegroundWindow($h);Start-Sleep -Milliseconds 650
if([NativeVisual]::GetForegroundWindow() -ne $h){[Windows.Forms.SendKeys]::SendWait('%{TAB}');Start-Sleep -Milliseconds 650}
if([NativeVisual]::GetForegroundWindow() -ne $h){throw 'Actual native --app foreground not established'}
$screen=[Windows.Forms.Screen]::PrimaryScreen
$rect=New-Object 'NativeVisual+Rect';[void][NativeVisual]::GetWindowRect($h,[ref]$rect)
$context=@{host='MRASIM.Desktop.exe --app';pid=$apps[0].Id;title=$apps[0].MainWindowTitle;window=@($rect.Left,$rect.Top,$rect.Right,$rect.Bottom);screen=@($screen.Bounds.Width,$screen.Bounds.Height);workarea=@($screen.WorkingArea.X,$screen.WorkingArea.Y,$screen.WorkingArea.Width,$screen.WorkingArea.Height);dpi=[NativeVisual]::GetDpiForWindow($h)}
function AssertForeground {if([NativeVisual]::GetForegroundWindow() -ne $h){throw 'Native --app window lost foreground'}}
function Elements {
 AssertForeground
 $root=[System.Windows.Automation.AutomationElement]::FromHandle($h)
 $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
}
function Recordables {
 $v=@()
 foreach($el in (Elements)){try{$c=$el.Current;$kind=$c.ControlType.ProgrammaticName
 if($c.IsPassword -or !$c.Name -or $c.IsOffscreen -or $kind -notin @('ControlType.Hyperlink','ControlType.Button','ControlType.Text','ControlType.Edit','ControlType.ComboBox','ControlType.CheckBox')){continue}
 $b=$c.BoundingRectangle
 if($b.Width -le 0 -or $b.Height -le 0){continue}
 $v+=@{kind=$kind;name=$c.Name.Substring(0,[Math]::Min(120,$c.Name.Length));enabled=$c.IsEnabled;rect=@([int]$b.X,[int]$b.Y,[int]$b.Width,[int]$b.Height)}
 }catch [System.Windows.Automation.ElementNotAvailableException]{}}
 return @($v)
}
function Find-Visible([string]$pattern,[string[]]$kinds,[int]$seconds=8){
 $end=[DateTime]::UtcNow.AddSeconds($seconds)
 do{
 foreach($el in (Elements)){try{
 $c=$el.Current
 if($c.ControlType.ProgrammaticName -notin $kinds -or !$c.Name -or $c.Name.Trim() -notmatch $pattern -or $c.IsOffscreen -or !$c.IsEnabled){continue}
 $b=$c.BoundingRectangle
 if($b.Width -gt 0 -and $b.Height -gt 0 -and $b.IntersectsWith([Windows.Rect]::new($screen.WorkingArea.X,$screen.WorkingArea.Y,$screen.WorkingArea.Width,$screen.WorkingArea.Height))){return $el}
 }catch [System.Windows.Automation.ElementNotAvailableException]{}}
 Start-Sleep -Milliseconds 300
 }while([DateTime]::UtcNow -lt $end)
 return $null
}
function Activate([string]$pattern,[string[]]$kind){
 $el=Find-Visible $pattern $kind
 if(!$el){
  # Deliberate, bounded scroll only to a named real navigation element.
  foreach($candidate in (Elements)){try{
   $v=$candidate.Current
   if($v.ControlType.ProgrammaticName -notin $kind -or !$v.Name -or $v.Name.Trim() -notmatch $pattern -or !$v.IsEnabled){continue}
   $scroll=$null
   if($candidate.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scroll)){$scroll.ScrollIntoView()}
   else{$candidate.SetFocus()}
   Start-Sleep -Milliseconds 450
   $el=Find-Visible $pattern $kind 2
   if($el){Write-Host 'Deliberately revealed exact named control';break}
  }catch [System.Windows.Automation.ElementNotAvailableException]{}}
 }
 if(!$el){throw 'Named visible control not found after deliberate reveal: '+$pattern}
 $name=$el.Current.Name
 $el.SetFocus();Start-Sleep -Milliseconds 250;AssertForeground
 if(!$el.Current.HasKeyboardFocus){throw 'Exact visible control focus not verified: '+$pattern}
 [Windows.Forms.SendKeys]::SendWait('{ENTER}')
 Start-Sleep -Milliseconds 900;AssertForeground
 return $name
}
function Shot([string]$name){
 AssertForeground
 $s=[Windows.Forms.SystemInformation]::VirtualScreen;$bmp=[Drawing.Bitmap]::new($s.Width,$s.Height);$g=[Drawing.Graphics]::FromImage($bmp)
 $p=Join-Path $Evidence ($Tag+'-'+$name+'.png')
 try{$g.CopyFromScreen($s.Left,$s.Top,0,0,$bmp.Size);$bmp.Save($p,[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
 return @{path=[IO.Path]::GetFileName($p);bytes=(Get-Item $p).Length;sha256=(Get-FileHash $p -Algorithm SHA256).Hash.ToLowerInvariant();width=$s.Width;height=$s.Height}
}
$cases=@()
function Save { @{scope='ACTUAL_INSTALLED_NATIVE_VISUAL_ONLY';context=$context;cases=@($script:cases)}|ConvertTo-Json -Depth 10|Set-Content -LiteralPath (Join-Path $Evidence ($Tag+'-visual-cases.json')) -Encoding UTF8 }
function Visit([string]$id,[string]$nav,[string]$title,[string]$action=''){
 $c=@{id=$id;status='NOT_OBSERVED';before=(Shot ($id+'-before'));controls_before=@(Recordables);action=$null;assertion=$null}
 try{
 if($nav){$c.action=Activate $nav @('ControlType.Hyperlink','ControlType.Button')}
 $heading=Find-Visible $title @('ControlType.Text','ControlType.Header','ControlType.Group') 12
 if(!$heading){throw 'Expected actual visible page heading not found: '+$title}
 $c.assertion=$heading.Current.Name
 $c.status='OBSERVED';$c.controls=@(Recordables)
 if($action){
 $c.dialog_action=Activate $action @('ControlType.Button','ControlType.Hyperlink')
 $c.dialog=(Shot ($id+'-dialog'));$c.dialog_controls=@(Recordables)
 if(!($c.dialog_controls|Where-Object {$_.kind -in @('ControlType.Edit','ControlType.ComboBox')})){throw 'No visible form field after selecting booking form'}
 }
 }catch{$c.status='NOT_OBSERVED';$c.reason=$_.Exception.Message}
 $c.after=(Shot ($id+'-after'));$script:cases+=,$c;Save;Write-Host ('Native visual '+$id+': '+$c.status)
}
Visit 'overview' '^نظرة عامة$' '^نظرة عامة$'
Visit 'booking-form' '' '^نظرة عامة
Visit 'calendar' '^التقويم$' 'التقويم'
Visit 'operations' '^(العمليات|التشغيل|العمليات والتشغيل|مركز العمليات)$' 'العمليات|التشغيل'
Visit 'finance' '^(المالية|الإدارة والمالية|إدارة المالية|الحسابات والمالية)$' 'المالية|الحسابات'
Visit 'organization' '^(المنشأة والفروع|الفروع والمنشأة|المنشأة|الفروع|المؤسسة والفروع|إدارة الفروع)$' 'الفروع|المنشأة|المؤسسة'
Visit 'roles' '^(المستخدمون والصلاحيات|الحسابات والصلاحيات|المستخدمين والصلاحيات|إدارة المستخدمين|المستخدمون|الحسابات والمستخدمون)$' 'المستخدم|الصلاحيات|الأدوار'
Visit 'sync' '^(المزامنة والنسخ|المزامنة|المزامنة والنسخ الاحتياطي)$' 'المزامنة|النسخ'
Save
 '^طلب حجز جديد
Visit 'calendar' '^التقويم$' 'التقويم'
Visit 'operations' '^(العمليات|التشغيل|العمليات والتشغيل|مركز العمليات)$' 'العمليات|التشغيل'
Visit 'finance' '^(المالية|الإدارة والمالية|إدارة المالية|الحسابات والمالية)$' 'المالية|الحسابات'
Visit 'organization' '^(المنشأة والفروع|الفروع والمنشأة|المنشأة|الفروع|المؤسسة والفروع|إدارة الفروع)$' 'الفروع|المنشأة|المؤسسة'
Visit 'roles' '^(المستخدمون والصلاحيات|الحسابات والصلاحيات|المستخدمين والصلاحيات|إدارة المستخدمين|المستخدمون|الحسابات والمستخدمون)$' 'المستخدم|الصلاحيات|الأدوار'
Visit 'sync' '^(المزامنة والنسخ|المزامنة|المزامنة والنسخ الاحتياطي)$' 'المزامنة|النسخ'
Save

Visit 'bookings' '^الحجوزات
Visit 'calendar' '^التقويم$' 'التقويم'
Visit 'operations' '^(العمليات|التشغيل|العمليات والتشغيل|مركز العمليات)$' 'العمليات|التشغيل'
Visit 'finance' '^(المالية|الإدارة والمالية|إدارة المالية|الحسابات والمالية)$' 'المالية|الحسابات'
Visit 'organization' '^(المنشأة والفروع|الفروع والمنشأة|المنشأة|الفروع|المؤسسة والفروع|إدارة الفروع)$' 'الفروع|المنشأة|المؤسسة'
Visit 'roles' '^(المستخدمون والصلاحيات|الحسابات والصلاحيات|المستخدمين والصلاحيات|إدارة المستخدمين|المستخدمون|الحسابات والمستخدمون)$' 'المستخدم|الصلاحيات|الأدوار'
Visit 'sync' '^(المزامنة والنسخ|المزامنة|المزامنة والنسخ الاحتياطي)$' 'المزامنة|النسخ'
Save
 'الحجوزات'
Visit 'calendar' '^التقويم$' 'التقويم'
Visit 'operations' '^(العمليات|التشغيل|العمليات والتشغيل|مركز العمليات)$' 'العمليات|التشغيل'
Visit 'finance' '^(المالية|الإدارة والمالية|إدارة المالية|الحسابات والمالية)$' 'المالية|الحسابات'
Visit 'organization' '^(المنشأة والفروع|الفروع والمنشأة|المنشأة|الفروع|المؤسسة والفروع|إدارة الفروع)$' 'الفروع|المنشأة|المؤسسة'
Visit 'roles' '^(المستخدمون والصلاحيات|الحسابات والصلاحيات|المستخدمين والصلاحيات|إدارة المستخدمين|المستخدمون|الحسابات والمستخدمون)$' 'المستخدم|الصلاحيات|الأدوار'
Visit 'sync' '^(المزامنة والنسخ|المزامنة|المزامنة والنسخ الاحتياطي)$' 'المزامنة|النسخ'
Save

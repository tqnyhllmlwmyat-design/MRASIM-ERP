param([Parameter(Mandatory=$true)][string]$Report)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WizardWindow {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int command);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
$phases=New-Object Collections.Generic.List[string]
function Stage([string]$s){
 $phases.Add($s)
 @{phases=@($phases.ToArray())}|ConvertTo-Json|Set-Content -LiteralPath $Report -Encoding UTF8
 Write-Host "Journey: $s"
}
function Apps {
 @(Get-Process -Name 'MRASIM.Desktop' -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Sort-Object -Property @{Expression={if($_.MainWindowHandle -eq [WizardWindow]::GetForegroundWindow()){0}else{1}}},@{Expression={$_.StartTime};Descending=$true})
}
function Find-Control([string]$kind,[string]$pattern){
 foreach($p in (Apps)){
  try{
   $root=[System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
   if(!$root){continue}
   $all=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
   foreach($e in $all){
    try{
     $c=$e.Current
     if($c.ControlType.ProgrammaticName -eq "ControlType.$kind" -and $c.Name.Trim() -match $pattern -and $c.IsEnabled -and !$c.IsOffscreen){return $e}
    }catch [System.Windows.Automation.ElementNotAvailableException]{}
   }
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
 }
}
function Later([string]$kind,[string]$pattern,[int]$seconds=40){
 $until=(Get-Date).AddSeconds($seconds)
 do{
  $el=Find-Control $kind $pattern
  if($el){return $el}
  Start-Sleep -Milliseconds 500
 }while((Get-Date) -lt $until)
 throw "The visible MRASIM window did not expose $kind matching $pattern"
}
function Button([string]$name,[int]$seconds=40) {
 $e=Later 'Button' ('^'+[regex]::Escape($name)+'$') $seconds
 $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
 Start-Sleep -Milliseconds 700
}
function ActivateVisibleLink([string]$pattern,[int]$seconds=15){
 $e=Later 'Hyperlink' $pattern $seconds
 $invoker=$null
 if($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$invoker)){
  $invoker.Invoke()
 }else{
  $e.SetFocus()
  [Windows.Forms.SendKeys]::SendWait('{ENTER}')
 }
 Start-Sleep -Milliseconds 700
}
function TextEntry([string]$name,[string]$value){
 for($attempt=1;$attempt -le 3;$attempt++){
  $el=Later 'Edit' ('^'+[regex]::Escape($name)) 30
  try{
   $el.SetFocus()
   Start-Sleep -Milliseconds 250
   $pattern=$null
   if(!$el.Current.IsPassword -and $el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern)){
    $pattern.SetValue($value);Start-Sleep -Milliseconds 350
    if($pattern.Current.Value -ceq $value){return}
   }
   [Windows.Forms.Clipboard]::SetText($value)
   try{[Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^v');Start-Sleep -Milliseconds 500}
   finally{[Windows.Forms.Clipboard]::Clear()}
   if($el.Current.IsPassword){return} # login/provision outcome is the verification for a masked field
   $pattern=$null
   if($el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern) -and $pattern.Current.Value -ceq $value){return}
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
  Start-Sleep -Milliseconds 600
 }
 throw "UI Automation input could not be verified: $name"
}
function Login([string]$password){
 TextEntry 'اسم المستخدم' 'qaowner'
 TextEntry 'كلمة المرور' $password
 Button 'تسجيل الدخول'
}
$temporary=$env:QA_TEMP_PASSWORD
$new=$env:QA_OWNER_PASSWORD
if(!$temporary -or !$new){throw 'Synthetic test credentials missing'}
$ready=Later 'Button' '^تجهيز التطبيق$' 150
foreach($p in (Apps)){
 [void][WizardWindow]::ShowWindowAsync($p.MainWindowHandle,3)
 [void][WizardWindow]::SetForegroundWindow($p.MainWindowHandle)
 break
}
Stage 'first-run welcome visible in source-staged WebView2'
Start-Sleep -Seconds 2
Button 'تجهيز التطبيق'
foreach($name in @('مؤسسة جديدة','محلي')){
 $e=Later 'RadioButton' ('^'+[regex]::Escape($name)+'(?:\s|$)')
 $pattern=$e.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
 if(!$pattern.Current.IsSelected){$pattern.Select()}
}
Stage 'new institution and local server selected'
if($env:MRASIM_PORTAL_MATRIX -match '^[01]{2}$'){
 foreach($entry in @(@('تفعيل بوابة العملاء',0),@('تفعيل الموردين',1))){
  $desired=if($env:MRASIM_PORTAL_MATRIX[[int]$entry[1]] -eq '1'){[System.Windows.Automation.ToggleState]::On}else{[System.Windows.Automation.ToggleState]::Off}
  $el=Later 'CheckBox' ('^'+[regex]::Escape($entry[0])+'$') 30
  $toggle=$el.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
  if($toggle.Current.ToggleState -ne $desired){$toggle.Toggle();Start-Sleep -Milliseconds 500}
  $el=Later 'CheckBox' ('^'+[regex]::Escape($entry[0])+'$') 30
  if($el.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -ne $desired){throw 'Visible portal option not in requested state'}
 }
 Stage ('visible first-run portal selections '+$env:MRASIM_PORTAL_MATRIX)
}

Start-Sleep -Seconds 2
Button 'متابعة'
$null=Later 'Text' '^اتصال الخادم
TextEntry 'اسم المنشأة' 'مؤسسة مراسيم التجريبية'
TextEntry 'اسم الفرع الأول' 'الفرع الرئيسي'
TextEntry 'المدينة' 'تعز'
TextEntry 'اسم المالك' 'مدير تجريبي'
TextEntry 'اسم المستخدم' 'qaowner'
TextEntry 'كلمة المرور المؤقتة' $temporary
TextEntry 'تأكيد كلمة المرور' $temporary
Stage 'demo institution and owner filled'
Start-Sleep -Seconds 2
Button 'متابعة'
$null=Later 'Button' '^تهيئة النظام$'
Start-Sleep -Seconds 2
Button 'تهيئة النظام'
$null=Later 'Button' '^فتح تسجيل الدخول$' 780
Stage 'real institution provisioning completed'
Start-Sleep -Seconds 3
Button 'فتح تسجيل الدخول'
$null=Later 'Button' '^تسجيل الدخول$' 160
Stage 'real owner login shown'
Start-Sleep -Seconds 2
Login $temporary
$null=Later 'Button' '^تحديث كلمة المرور$' 100
TextEntry 'كلمة المرور الحالية' $temporary
TextEntry 'كلمة المرور الجديدة' $new
TextEntry 'تأكيد كلمة المرور الجديدة' $new
Button 'تحديث كلمة المرور'
$limit=(Get-Date).AddSeconds(45)
while((Get-Date) -lt $limit){
 if(Find-Control 'Text' '^حُفظت كلمة المرور الجديدة\.?$'){Stage 'password-update-confirmed-by-visible-message';break}
 if(Find-Control 'Button' '^تسجيل الدخول$'){break}
 if(Find-Control 'Text' '^نظرة عامة$'){break}
 Start-Sleep -Milliseconds 300
}
if(Find-Control 'Button' '^تسجيل الدخول$'){Login $new}
# The actual product remains on account security after the password action.
# A real user chooses the visible workspace link, and then the admin card if needed.
if(!(Find-Control 'Text' '^نظرة عامة$')){
 if(Find-Control 'Hyperlink' '^مساحة العمل$'){
  ActivateVisibleLink '^مساحة العمل$'
  Stage 'workspace-link-invoked'
 }elseif(Find-Control 'Hyperlink' '^فتح مساحة العمل$'){
  ActivateVisibleLink '^فتح مساحة العمل$'
  Stage 'workspace-link-invoked'
 }
}
$navLimit=(Get-Date).AddSeconds(30)
while((Get-Date) -lt $navLimit -and !(Find-Control 'Text' '^نظرة عامة$')){
 if(Find-Control 'Hyperlink' 'لوحة الإدارة'){
  ActivateVisibleLink 'لوحة الإدارة'
  Stage 'visible-admin-workspace-selected'
  break
 }
 Start-Sleep -Milliseconds 350
}
# Never launch a hidden app URL or bypass the authentication UI.
$null=Later 'Text' '^نظرة عامة$' 65
if(Find-Control 'Button' '^تحديث كلمة المرور$'){
 # Old account window may still be alive. Verify the new active window below.
 Write-Host 'Owner account window is still open in the background.'
}
$p=(Apps | Select-Object -First 1)
if(!$p){throw 'Overview process not available'}
[void][WizardWindow]::ShowWindowAsync($p.MainWindowHandle,3)
[void][WizardWindow]::SetForegroundWindow($p.MainWindowHandle)
Stage 'real administration overview visible'
Start-Sleep -Seconds 5


Start-Sleep -Seconds 2
$address=Later 'ComboBox' '^عنوان هذا الجهاز' 30
function IsPrivateAddress([string]$value){return $value -match '^(127\.0\.0\.1|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2[0-9]|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)
TextEntry 'اسم المنشأة' 'مؤسسة مراسيم التجريبية'
TextEntry 'اسم الفرع الأول' 'الفرع الرئيسي'
TextEntry 'المدينة' 'تعز'
TextEntry 'اسم المالك' 'مدير تجريبي'
TextEntry 'اسم المستخدم' 'qaowner'
TextEntry 'كلمة المرور المؤقتة' $temporary
TextEntry 'تأكيد كلمة المرور' $temporary
Stage 'demo institution and owner filled'
Start-Sleep -Seconds 2
Button 'متابعة'
$null=Later 'Button' '^تهيئة النظام$'
Start-Sleep -Seconds 2
Button 'تهيئة النظام'
$null=Later 'Button' '^فتح تسجيل الدخول$' 780
Stage 'real institution provisioning completed'
Start-Sleep -Seconds 3
Button 'فتح تسجيل الدخول'
$null=Later 'Button' '^تسجيل الدخول$' 160
Stage 'real owner login shown'
Start-Sleep -Seconds 2
Login $temporary
$null=Later 'Button' '^تحديث كلمة المرور$' 100
TextEntry 'كلمة المرور الحالية' $temporary
TextEntry 'كلمة المرور الجديدة' $new
TextEntry 'تأكيد كلمة المرور الجديدة' $new
Button 'تحديث كلمة المرور'
$limit=(Get-Date).AddSeconds(45)
while((Get-Date) -lt $limit){
 if(Find-Control 'Text' '^حُفظت كلمة المرور الجديدة\.?$'){Stage 'password-update-confirmed-by-visible-message';break}
 if(Find-Control 'Button' '^تسجيل الدخول$'){break}
 if(Find-Control 'Text' '^نظرة عامة$'){break}
 Start-Sleep -Milliseconds 300
}
if(Find-Control 'Button' '^تسجيل الدخول$'){Login $new}
# The actual product remains on account security after the password action.
# A real user chooses the visible workspace link, and then the admin card if needed.
if(!(Find-Control 'Text' '^نظرة عامة$')){
 if(Find-Control 'Hyperlink' '^مساحة العمل$'){
  ActivateVisibleLink '^مساحة العمل$'
  Stage 'workspace-link-invoked'
 }elseif(Find-Control 'Hyperlink' '^فتح مساحة العمل$'){
  ActivateVisibleLink '^فتح مساحة العمل$'
  Stage 'workspace-link-invoked'
 }
}
$navLimit=(Get-Date).AddSeconds(30)
while((Get-Date) -lt $navLimit -and !(Find-Control 'Text' '^نظرة عامة$')){
 if(Find-Control 'Hyperlink' 'لوحة الإدارة'){
  ActivateVisibleLink 'لوحة الإدارة'
  Stage 'visible-admin-workspace-selected'
  break
 }
 Start-Sleep -Milliseconds 350
}
# Never launch a hidden app URL or bypass the authentication UI.
$null=Later 'Text' '^نظرة عامة$' 65
if(Find-Control 'Button' '^تحديث كلمة المرور$'){
 # Old account window may still be alive. Verify the new active window below.
 Write-Host 'Owner account window is still open in the background.'
}
$p=(Apps | Select-Object -First 1)
if(!$p){throw 'Overview process not available'}
[void][WizardWindow]::ShowWindowAsync($p.MainWindowHandle,3)
[void][WizardWindow]::SetForegroundWindow($p.MainWindowHandle)
Stage 'real administration overview visible'
Start-Sleep -Seconds 5

}
$selected=$null;$selection=$null
if($address.TryGetCurrentPattern([System.Windows.Automation.SelectionPattern]::Pattern,[ref]$selection)){
 $item=@($selection.Current.GetSelection())|Select-Object -First 1
 if($item){$selected=$item.Current.Name}
}
if(!(IsPrivateAddress $selected)){
 $value=$null
 if($address.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$value)){$selected=$value.Current.Value}
}
if(!(IsPrivateAddress $selected)){
 $expand=$address.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
 $expand.Expand();Start-Sleep -Milliseconds 500
 $item=Later 'ListItem' '^(127\.0\.0\.1|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2[0-9]|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)
TextEntry 'اسم المنشأة' 'مؤسسة مراسيم التجريبية'
TextEntry 'اسم الفرع الأول' 'الفرع الرئيسي'
TextEntry 'المدينة' 'تعز'
TextEntry 'اسم المالك' 'مدير تجريبي'
TextEntry 'اسم المستخدم' 'qaowner'
TextEntry 'كلمة المرور المؤقتة' $temporary
TextEntry 'تأكيد كلمة المرور' $temporary
Stage 'demo institution and owner filled'
Start-Sleep -Seconds 2
Button 'متابعة'
$null=Later 'Button' '^تهيئة النظام$'
Start-Sleep -Seconds 2
Button 'تهيئة النظام'
$null=Later 'Button' '^فتح تسجيل الدخول$' 780
Stage 'real institution provisioning completed'
Start-Sleep -Seconds 3
Button 'فتح تسجيل الدخول'
$null=Later 'Button' '^تسجيل الدخول$' 160
Stage 'real owner login shown'
Start-Sleep -Seconds 2
Login $temporary
$null=Later 'Button' '^تحديث كلمة المرور$' 100
TextEntry 'كلمة المرور الحالية' $temporary
TextEntry 'كلمة المرور الجديدة' $new
TextEntry 'تأكيد كلمة المرور الجديدة' $new
Button 'تحديث كلمة المرور'
$limit=(Get-Date).AddSeconds(45)
while((Get-Date) -lt $limit){
 if(Find-Control 'Text' '^حُفظت كلمة المرور الجديدة\.?$'){Stage 'password-update-confirmed-by-visible-message';break}
 if(Find-Control 'Button' '^تسجيل الدخول$'){break}
 if(Find-Control 'Text' '^نظرة عامة$'){break}
 Start-Sleep -Milliseconds 300
}
if(Find-Control 'Button' '^تسجيل الدخول$'){Login $new}
# The actual product remains on account security after the password action.
# A real user chooses the visible workspace link, and then the admin card if needed.
if(!(Find-Control 'Text' '^نظرة عامة$')){
 if(Find-Control 'Hyperlink' '^مساحة العمل$'){
  ActivateVisibleLink '^مساحة العمل$'
  Stage 'workspace-link-invoked'
 }elseif(Find-Control 'Hyperlink' '^فتح مساحة العمل$'){
  ActivateVisibleLink '^فتح مساحة العمل$'
  Stage 'workspace-link-invoked'
 }
}
$navLimit=(Get-Date).AddSeconds(30)
while((Get-Date) -lt $navLimit -and !(Find-Control 'Text' '^نظرة عامة$')){
 if(Find-Control 'Hyperlink' 'لوحة الإدارة'){
  ActivateVisibleLink 'لوحة الإدارة'
  Stage 'visible-admin-workspace-selected'
  break
 }
 Start-Sleep -Milliseconds 350
}
# Never launch a hidden app URL or bypass the authentication UI.
$null=Later 'Text' '^نظرة عامة$' 65
if(Find-Control 'Button' '^تحديث كلمة المرور$'){
 # Old account window may still be alive. Verify the new active window below.
 Write-Host 'Owner account window is still open in the background.'
}
$p=(Apps | Select-Object -First 1)
if(!$p){throw 'Overview process not available'}
[void][WizardWindow]::ShowWindowAsync($p.MainWindowHandle,3)
[void][WizardWindow]::SetForegroundWindow($p.MainWindowHandle)
Stage 'real administration overview visible'
Start-Sleep -Seconds 5

 15
 $selected=$item.Current.Name
 $item.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
 Start-Sleep -Milliseconds 500
}
if(!(IsPrivateAddress $selected)){throw 'Visible setup did not select a private/loopback address'}
Stage 'visible local private endpoint selected'
Button 'متابعة'
TextEntry 'اسم المنشأة' 'مؤسسة مراسيم التجريبية'
TextEntry 'اسم الفرع الأول' 'الفرع الرئيسي'
TextEntry 'المدينة' 'تعز'
TextEntry 'اسم المالك' 'مدير تجريبي'
TextEntry 'اسم المستخدم' 'qaowner'
TextEntry 'كلمة المرور المؤقتة' $temporary
TextEntry 'تأكيد كلمة المرور' $temporary
Stage 'demo institution and owner filled'
Start-Sleep -Seconds 2
Button 'متابعة'
$null=Later 'Button' '^تهيئة النظام$'
Start-Sleep -Seconds 2
Button 'تهيئة النظام'
$null=Later 'Button' '^فتح تسجيل الدخول$' 780
Stage 'real institution provisioning completed'
Start-Sleep -Seconds 3
Button 'فتح تسجيل الدخول'
$null=Later 'Button' '^تسجيل الدخول$' 160
Stage 'real owner login shown'
Start-Sleep -Seconds 2
Login $temporary
$null=Later 'Button' '^تحديث كلمة المرور$' 100
TextEntry 'كلمة المرور الحالية' $temporary
TextEntry 'كلمة المرور الجديدة' $new
TextEntry 'تأكيد كلمة المرور الجديدة' $new
Button 'تحديث كلمة المرور'
$limit=(Get-Date).AddSeconds(45)
while((Get-Date) -lt $limit){
 if(Find-Control 'Text' '^حُفظت كلمة المرور الجديدة\.?$'){Stage 'password-update-confirmed-by-visible-message';break}
 if(Find-Control 'Button' '^تسجيل الدخول$'){break}
 if(Find-Control 'Text' '^نظرة عامة$'){break}
 Start-Sleep -Milliseconds 300
}
if(Find-Control 'Button' '^تسجيل الدخول$'){Login $new}
# The actual product remains on account security after the password action.
# A real user chooses the visible workspace link, and then the admin card if needed.
if(!(Find-Control 'Text' '^نظرة عامة$')){
 if(Find-Control 'Hyperlink' '^مساحة العمل$'){
  ActivateVisibleLink '^مساحة العمل$'
  Stage 'workspace-link-invoked'
 }elseif(Find-Control 'Hyperlink' '^فتح مساحة العمل$'){
  ActivateVisibleLink '^فتح مساحة العمل$'
  Stage 'workspace-link-invoked'
 }
}
$navLimit=(Get-Date).AddSeconds(30)
while((Get-Date) -lt $navLimit -and !(Find-Control 'Text' '^نظرة عامة$')){
 if(Find-Control 'Hyperlink' 'لوحة الإدارة'){
  ActivateVisibleLink 'لوحة الإدارة'
  Stage 'visible-admin-workspace-selected'
  break
 }
 Start-Sleep -Milliseconds 350
}
# Never launch a hidden app URL or bypass the authentication UI.
$null=Later 'Text' '^نظرة عامة$' 65
if(Find-Control 'Button' '^تحديث كلمة المرور$'){
 # Old account window may still be alive. Verify the new active window below.
 Write-Host 'Owner account window is still open in the background.'
}
$p=(Apps | Select-Object -First 1)
if(!$p){throw 'Overview process not available'}
[void][WizardWindow]::ShowWindowAsync($p.MainWindowHandle,3)
[void][WizardWindow]::SetForegroundWindow($p.MainWindowHandle)
Stage 'real administration overview visible'
Start-Sleep -Seconds 5


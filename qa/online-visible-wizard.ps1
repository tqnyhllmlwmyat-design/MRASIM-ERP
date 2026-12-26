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
Stage 'first-run welcome visible in installed WebView2'
Start-Sleep -Seconds 2
Button 'تجهيز التطبيق'
foreach($name in @('مؤسسة جديدة','محلي')){
 $e=Later 'RadioButton' ('^'+[regex]::Escape($name)+'(?:\s|$)')
 $pattern=$e.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
 if(!$pattern.Current.IsSelected){$pattern.Select()}
}
Stage 'new institution and local server selected'
Start-Sleep -Seconds 2
Button 'متابعة'
$null=Later 'Text' '^اتصال الخادم$'
Start-Sleep -Seconds 2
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
$limit=(Get-Date).AddSeconds(60)
while((Get-Date) -lt $limit){
 if(Find-Control 'Text' '^حُفظت كلمة المرور الجديدة\.?$'){break}
 if(Find-Control 'Button' '^تسجيل الدخول$'){break}
 if(Find-Control 'Text' '^نظرة عامة$'){break}
 Start-Sleep -Milliseconds 350
}
if(Find-Control 'Button' '^تسجيل الدخول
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

){Login $new}
# The actual product intentionally keeps the security page after auth.password.
# The top breadcrumb "مساحة العمل" links directly to staff overview; the
# tab of the same label links to a context menu. Choose the top visible link.
if(!(Find-Control 'Text' '^نظرة عامة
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

)){
 $security=Later 'Text' '^أمان الحساب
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

 20
 $pidOfAccount=$security.Current.ProcessId
 $accountProcess=Get-Process -Id $pidOfAccount -ErrorAction Stop
 $accountRoot=[System.Windows.Automation.AutomationElement]::FromHandle($accountProcess.MainWindowHandle)
 $links=@()
 foreach($el in $accountRoot.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){
  try{
   $c=$el.Current
   if($c.ControlType -eq [System.Windows.Automation.ControlType]::Hyperlink -and $c.Name.Trim() -eq 'مساحة العمل' -and $c.IsEnabled -and !$c.IsOffscreen){
    $links+=@([pscustomobject]@{Element=$el;Top=$c.BoundingRectangle.Top})
   }
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
 }
 if(!$links.Count){throw 'Visible account-security workspace breadcrumb link unavailable'}
 $target=($links|Sort-Object Top|Select-Object -First 1).Element
 $pattern=$null
 if(!$target.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$pattern)){throw 'Visible workspace link cannot be invoked'}
 $pattern.Invoke()
 Stage 'back-link-to-workspace-invoked'
 Start-Sleep -Seconds 2
 # If the account tab was exposed instead of the breadcrumb, follow the
 # explicit staff workspace card, not a hidden route or API.
 if(!(Find-Control 'Text' '^نظرة عامة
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

)){
  $context=Find-Control 'Hyperlink' '^لوحة الإدارة(?:\s|$)'
  if($context){$context.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke();Stage 'visible-admin-workspace-card-invoked'}
 }
}
# No hidden app launch to compensate for an unsuccessful user login.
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


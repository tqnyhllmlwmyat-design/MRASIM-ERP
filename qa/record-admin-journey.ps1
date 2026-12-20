param([Parameter(Mandatory=$true)][string]$Report)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WizardWindow {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int command);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
'@
$phases=New-Object Collections.Generic.List[string]
function Stage([string]$s){
 $phases.Add($s)
 @{phases=@($phases.ToArray())}|ConvertTo-Json|Set-Content -LiteralPath $Report -Encoding UTF8
 Write-Host "Journey: $s"
}
function Apps {
 @(Get-Process -Name 'MRASIM.Desktop' -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Sort-Object StartTime -Descending)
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
     if($c.ControlType.ProgrammaticName -eq "ControlType.$kind" -and $c.Name -match $pattern -and $c.IsEnabled -and !$c.IsOffscreen){$script:controlWindow=$p.MainWindowHandle;return $e}
    }catch [System.Windows.Automation.ElementNotAvailableException]{}
   }
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
 }
}
function Later([string]$kind,[string]$pattern,[int]$seconds=40){
 $until=(Get-Date).AddSeconds($seconds)
 do{
  if(Get-Process -Name 'WerFault' -ErrorAction SilentlyContinue){throw 'A Windows application crash dialog was detected; see the captured failure frame'}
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
 $el=Later 'Edit' ('^'+[regex]::Escape($name)) 20
 [void][WizardWindow]::ShowWindowAsync($script:controlWindow,3)
 [void][WizardWindow]::SetForegroundWindow($script:controlWindow)
 $el.SetFocus()
 Start-Sleep -Milliseconds 250
 $pattern=$null
 $direct=$el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern)
 if($direct){
  $pattern.SetValue($value)
  # WebView2 accessibility updates are asynchronous; do not read back immediately.
  Start-Sleep -Milliseconds 350
 }
 $matched=$false
 if($direct -and !$el.Current.IsPassword){
  $limit=(Get-Date).AddSeconds(2)
  do{
   $fresh=$el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
   if($fresh.Current.Value -ceq $value){$matched=$true;break}
   Start-Sleep -Milliseconds 100
  }while((Get-Date) -lt $limit)
 }elseif($direct){$matched=$true}
 if(!$matched){
  [void][WizardWindow]::SetForegroundWindow($script:controlWindow)
  $el.SetFocus();Start-Sleep -Milliseconds 250
  [Windows.Forms.Clipboard]::SetText($value)
  try{
   [Windows.Forms.SendKeys]::SendWait('^a')
   [Windows.Forms.SendKeys]::SendWait('^v')
   Start-Sleep -Milliseconds 700
  }finally{[Windows.Forms.Clipboard]::Clear()}
  if($direct -and !$el.Current.IsPassword){
   $fresh=$el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
   if($fresh.Current.Value -cne $value){throw "Input verification failed for field: $name (values omitted)"}
  }
 }
 Start-Sleep -Milliseconds 400
}
function Login([string]$password){
 TextEntry 'اسم المستخدم' 'demoowner'
 TextEntry 'كلمة المرور' $password
 Button 'تسجيل الدخول'
}
$temporary='MrasimT7!'+[guid]::NewGuid().ToString('N')
$new='MrasimN8!'+[guid]::NewGuid().ToString('N')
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
TextEntry 'اسم المستخدم' 'demoowner'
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
$loginUntil=(Get-Date).AddSeconds(75)
while((Get-Date) -lt $loginUntil){
 if(Find-Control 'Text' '^اسم المستخدم أو كلمة المرور غير صحيحة'){throw 'The real login rejected the entered credentials; stopped before waiting for password-change UI'}
 if(Find-Control 'Button' '^تحديث كلمة المرور$'){break}
 Start-Sleep -Milliseconds 300
}
$null=Later 'Button' '^تحديث كلمة المرور$' 1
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
if(Find-Control 'Button' '^تسجيل الدخول$'){Login $new}
if(!(Find-Control 'Text' '^نظرة عامة$')){
 # Open the real application overview through its installed DesktopHost and same session.
 $desktop=Join-Path $env:ProgramFiles 'MRASIM\deployment\windows\MRASIM.Desktop.exe'
 Start-Process -FilePath $desktop -ArgumentList @('--app','"http://127.0.0.1:43789/#/overview"')
 Start-Sleep -Seconds 3
 if(Find-Control 'Button' '^تسجيل الدخول$'){Login $new}
}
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
if($env:MRASIM_RECORD_ALL -eq '1'){
 & (Join-Path $PSScriptRoot 'restart-recorded-desktop.ps1') -ReportDirectory (Split-Path -Parent $Report)
 Start-Sleep -Seconds 5
 if(Find-Control 'Button' '^تسجيل الدخول$'){Login $new}
 $null=Later 'Text' '^نظرة عامة$' 65
 Stage 'native app reopened as normal interactive user for recorded operations'
 $env:QA_OWNER_PASSWORD=$new
 $env:MRASIM_QA_INSTALL=Join-Path $env:ProgramFiles 'MRASIM'
 try{
  $offset=([DateTime]::UtcNow-[DateTime]::Parse($env:MRASIM_RECORD_STARTED_UTC).ToUniversalTime()).TotalSeconds
  $env:MRASIM_VIDEO_OFFSET_SECONDS=$offset.ToString("F3",[Globalization.CultureInfo]::InvariantCulture)
  & python (Join-Path $PSScriptRoot 'record-full-operations.py') (Split-Path -Parent $Report)
  if($LASTEXITCODE -ne 0){throw 'The native multi-role operation recording failed'}
  Stage 'all required visible role and management journeys completed'
 }finally{Remove-Item Env:QA_OWNER_PASSWORD,Env:MRASIM_QA_INSTALL -ErrorAction SilentlyContinue}
}

param([Parameter(Mandatory=$true)][string]$Evidence)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms,UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class UiWin {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
'@
$checks=[ordered]@{}
$script:managementPid=$null
function Save { $checks|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $Evidence 'management-ui.json') -Encoding UTF8 }
function Check([string]$name,[scriptblock]$fn) {
 Write-Host "VISIBLE MANAGEMENT START $name"
 $checks[$name]=@{status='STARTED'};Save
 try {& $fn;$checks[$name]=@{status='PASS'}}catch{$checks[$name]=@{status='FAIL';reason=$_.Exception.GetType().Name+': '+$_.Exception.Message.Substring(0,[Math]::Min(170,$_.Exception.Message.Length))}}
 finally{Save;Write-Host "VISIBLE MANAGEMENT $name $($checks[$name].status)"}
}
function Find([string]$kind,[string]$pattern,[switch]$AllowOffscreen) {
 foreach($p in @(Get-Process -Name 'MRASIM.Desktop' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and (!$script:managementPid -or $_.Id -eq $script:managementPid) } | Sort-Object StartTime -Descending)){
  try{
   $root=[System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
   $nodes=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
   foreach($e in $nodes){
    try{$c=$e.Current;if($c.ControlType.ProgrammaticName -eq "ControlType.$kind" -and $c.Name.Trim() -match $pattern -and $c.IsEnabled -and ($AllowOffscreen -or !$c.IsOffscreen)){return $e}}catch [System.Windows.Automation.ElementNotAvailableException]{}
   }
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
 }
}
function Later([string]$kind,[string]$pattern,[int]$seconds=30,[switch]$AllowOffscreen){
 $end=(Get-Date).AddSeconds($seconds)
 do{$e=Find $kind $pattern -AllowOffscreen:$AllowOffscreen;if($e){return $e};Start-Sleep -Milliseconds 300}while((Get-Date) -lt $end)
 throw "Visible UI control unavailable: $kind $pattern"
}
function Reveal($e){
 $p=$null
 if($e.Current.IsOffscreen -and $e.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern,[ref]$p)){$p.ScrollIntoView()}
 $e.SetFocus();Start-Sleep -Milliseconds 250
}
function Button([string]$name) {
 $e=Later 'Button' ('^'+[regex]::Escape($name)+'$') 30 -AllowOffscreen;Reveal $e
 $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
 Start-Sleep -Milliseconds 350
}
function Entry([string]$name,[string]$value){
 $e=Later 'Edit' ('^'+[regex]::Escape($name)) 30 -AllowOffscreen;Reveal $e
 $v=$null
 if(!$e.Current.IsPassword -and $e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$v)){$v.SetValue($value)}
 else{
  [Windows.Forms.Clipboard]::SetText($value)
  try{[Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^v');Start-Sleep -Milliseconds 500}finally{[Windows.Forms.Clipboard]::Clear()}
 }
}
function ScrollStatusIntoView($status){
 if($status -and !$status.Current.IsOffscreen){return}
 if($status){
  $scrollItem=$null
  if($status.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scrollItem)){
   $scrollItem.ScrollIntoView();Start-Sleep -Milliseconds 250
   if(!$status.Current.IsOffscreen){return}
  }
 }
 # The status line is below the controls in the installed WebView; focus the
 # last real form control, then scroll through normal keyboard input.
 $bottom=Find 'Button' '^إيقاف الخادم بأمان$' -AllowOffscreen
 if($bottom){try{Reveal $bottom}catch{}}
 [Windows.Forms.SendKeys]::SendWait('^{END}');Start-Sleep -Milliseconds 400
}
function Status([string]$pattern,[int]$seconds=90){
 $kind='Text';$end=(Get-Date).AddSeconds($seconds);$scrolled=$false
 do{
  $e=Find $kind $pattern -AllowOffscreen
  if(!$e){$e=Find 'Group' $pattern -AllowOffscreen}
  if($e -and !$e.Current.IsOffscreen){return}
  if(!$scrolled -or $e){ScrollStatusIntoView $e;$scrolled=$true}
  $e=Find $kind $pattern
  if(!$e){$e=Find 'Group' $pattern}
  if($e){return}
  Start-Sleep -Milliseconds 350
 }while((Get-Date) -lt $end)
 throw "Control center status not visibly confirmed after scrolling: $pattern"
}
function Passphrase([string]$phrase){Entry 'عبارة الاستعادة' $phrase;Entry 'تأكيد العبارة' $phrase}
$dest=Join-Path $env:RUNNER_TEMP ('ui-backup-'+[guid]::NewGuid().ToString('N'))
$phrase='Synthetic-UI-Recovery-'+[guid]::NewGuid().ToString('N')
$backup=$null
Check 'open_actual_control_center' {
 $locations=@([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('CommonDesktopDirectory'),[Environment]::GetFolderPath('CommonPrograms'))
 $shortcut=$null
 foreach($d in $locations){if($d -and (Test-Path $d)){$shortcut=Get-ChildItem -LiteralPath $d -Filter 'مراسيم.lnk' -File -Recurse -ErrorAction SilentlyContinue|Select-Object -First 1;if($shortcut){break}}}
 if(!$shortcut){throw 'Installed user-facing shortcut not found'}
 Start-Process -FilePath $shortcut.FullName
 $center=Later 'Button' '^إنشاء نسخة احتياطية مشفرة$' 90 -AllowOffscreen
 $script:managementPid=$center.Current.ProcessId
 $p=Get-Process -Id $script:managementPid -ErrorAction Stop
 Write-Host ('Visible maintenance window selected; PID='+$script:managementPid)
 [void][UiWin]::ShowWindowAsync($p.MainWindowHandle,3);[void][UiWin]::SetForegroundWindow($p.MainWindowHandle)
 Status 'جاهز.*النسخ اليومي|النسخ اليومي مفعّل' 60
}
if($checks.open_actual_control_center.status -ne 'PASS'){exit 2}
Check 'reject_short_phrase_via_visible_form' {
 Entry 'مجلد حفظ الملفات' $dest;Passphrase 'short';Button 'إنشاء نسخة احتياطية مشفرة'
 Status 'عبارتا الاستعادة يجب أن تتطابقا|لا تقل عن 16' 45
}
Check 'encrypted_backup_from_visible_button' {
 Entry 'مجلد حفظ الملفات' $dest;Passphrase $phrase;Button 'إنشاء نسخة احتياطية مشفرة'
 Status '^اكتملت العملية بنجاح\.?$' 130
 $file=Get-ChildItem -LiteralPath $dest -Filter '*.mrasim.enc' -File|Sort-Object LastWriteTime -Descending|Select-Object -First 1
 if(!$file -or $file.Length -le 0){throw 'No backup artifact saved by the visible action'}
 $script:backup=$file.FullName
}
if($backup){
 Check 'reject_wrong_password_via_visible_extract' {
  Entry 'مسار ملف النسخة المشفرة للاستعادة' $backup;Passphrase ('wrong-'+[guid]::NewGuid().ToString('N'))
  Button 'التحقق واستخراج النسخة للاستعادة'
  Status 'Encrypted backup operation failed|تعذر|غير صالح|Incorrect passphrase' 80
 }
 Check 'verified_extract_via_visible_button' {
  Entry 'مسار ملف النسخة المشفرة للاستعادة' $backup;Passphrase $phrase
  Button 'التحقق واستخراج النسخة للاستعادة'
  Status 'تم التحقق والاستخراج في مجلد مستقل' 100
  # Read only the output file metadata; do not import into or alter the running database.
  $data=Join-Path $env:LOCALAPPDATA 'MRASIM'
  $restored=Get-ChildItem -LiteralPath $data -Directory -Filter 'restore-ui-*'|Sort-Object CreationTime -Descending|Select-Object -First 1
  if(!$restored -or !(Test-Path (Join-Path $restored.FullName 'database.sql') -PathType Leaf)){throw 'Visible extraction did not produce the isolated database dump'}
 }
}else{$checks['reject_wrong_password_via_visible_extract']=@{status='BLOCKED';reason='No backup'};$checks['verified_extract_via_visible_button']=@{status='BLOCKED';reason='No backup'};Save}
Check 'schedule_via_visible_button' {
 Entry 'مجلد حفظ الملفات' $dest;Passphrase $phrase;Button 'تفعيل النسخ اليومي'
 Status 'تم تفعيل النسخ اليومي' 80
}
Check 'disable_via_visible_button' {
 Button 'تعطيل النسخ اليومي'
 Status 'تم تعطيل النسخ اليومي' 60
}
Check 'reject_unconfirmed_stop_via_visible_button' {
 Button 'إيقاف الخادم بأمان';Status 'أكد إغلاق جلسات العمل' 45
}
$phrase=$null
$checks['live_database_restore']=@{status='NOT_VERIFIED';reason='UI safely extracts an isolated copy; live replacement is not implemented or attempted'}
Save
if(@($checks.Values|Where-Object {$_.status -ne 'PASS'}).Count -gt 0){exit 2}

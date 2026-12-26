param([Parameter(Mandatory=$true)][string]$Evidence,[switch]$MatrixOnly,[switch]$EngineeringSourceExportOnly,[string]$NativeHost)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms,UIAutomationClient,UIAutomationTypes,Microsoft.VisualBasic,System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class UiWin {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
$checks=[ordered]@{}
$script:managementPid=$null
$script:excludedManagerPids=@()
$script:managementHwnd=[IntPtr]::Zero
$script:matchedHostPid=$null
$script:matchedHostHwnd=[IntPtr]::Zero
function Save { $checks|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $Evidence 'management-ui.json') -Encoding UTF8 }
function Check([string]$name,[scriptblock]$fn) {
 Write-Host "VISIBLE MANAGEMENT START $name"
 $started=[DateTime]::UtcNow.ToString('o');CaptureScreen ('management-'+$name+'-before.png')
 $checks[$name]=@{status='STARTED';utc_start=$started};Save
 try {& $fn;$checks[$name]=@{status='PASS'}}catch{$checks[$name]=@{status='FAIL';reason=$_.Exception.GetType().Name+': '+$_.Exception.Message.Substring(0,[Math]::Min(170,$_.Exception.Message.Length));line=$_.InvocationInfo.ScriptLineNumber}}
 finally{$checks[$name]['utc_start']=$started;$checks[$name]['utc_end']=[DateTime]::UtcNow.ToString('o');CaptureScreen ('management-'+$name+'-after.png');if($checks[$name].status -eq 'FAIL'){CaptureManagementFailure $name};Save;Write-Host "VISIBLE MANAGEMENT $name $($checks[$name].status)"}
}
function Find([string]$kind,[string]$pattern,[switch]$AllowOffscreen) {
 foreach($p in @(Get-Process -Name 'MRASIM.Desktop' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and (!$script:managementPid -or $_.Id -eq $script:managementPid) -and $_.Id -notin $script:excludedManagerPids } | Sort-Object StartTime -Descending)){
  try{
   $root=[System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
   if(!$root){continue}
   $nodes=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
   foreach($e in $nodes){
    try{$c=$e.Current;if(($kind -eq "*" -or $c.ControlType.ProgrammaticName -eq "ControlType.$kind") -and ([string]$c.Name).Trim() -match $pattern -and ($kind -eq "*" -or $c.IsEnabled) -and ($AllowOffscreen -or !$c.IsOffscreen)){$script:matchedHostPid=$p.Id;$script:matchedHostHwnd=$p.MainWindowHandle;return $e}}catch [System.Windows.Automation.ElementNotAvailableException]{}
   }
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
 }
}
function Later([string]$kind,[string]$pattern,[int]$seconds=30,[switch]$AllowOffscreen){
 $end=(Get-Date).AddSeconds($seconds)
 do{$e=Find $kind $pattern -AllowOffscreen:$AllowOffscreen;if($e){return $e};Start-Sleep -Milliseconds 300}while((Get-Date) -lt $end)
 throw "Visible UI control unavailable: $kind $pattern"
}
function FocusCenter {
 if($script:managementHwnd -eq [IntPtr]::Zero){throw 'Maintenance window handle not selected'}
 if([UiWin]::GetForegroundWindow() -eq $script:managementHwnd){return}
 [void][UiWin]::ShowWindowAsync($script:managementHwnd,3)
 [void][UiWin]::SetForegroundWindow($script:managementHwnd)
 Start-Sleep -Milliseconds 250
 if([UiWin]::GetForegroundWindow() -ne $script:managementHwnd){
  [Microsoft.VisualBasic.Interaction]::AppActivate([int]$script:managementPid)
  Start-Sleep -Milliseconds 350
 }
 if([UiWin]::GetForegroundWindow() -ne $script:managementHwnd){throw 'Maintenance window is not foreground; refusing to send keyboard input to a different window'}
}
function CaptureScreen([string]$filename) {
 try {
  $bounds=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$bmp=New-Object Drawing.Bitmap($bounds.Width,$bounds.Height);$g=[Drawing.Graphics]::FromImage($bmp)
  try{$g.CopyFromScreen($bounds.Location,[Drawing.Point]::Empty,$bounds.Size);$bmp.Save((Join-Path $Evidence $filename),[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
 }catch{}
}
function CaptureManagementFailure([string]$name) {
 try {
  $bounds=[Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp=New-Object Drawing.Bitmap($bounds.Width,$bounds.Height)
  $g=[Drawing.Graphics]::FromImage($bmp)
  try{$g.CopyFromScreen($bounds.Location,[Drawing.Point]::Empty,$bounds.Size);$bmp.Save((Join-Path $Evidence ('management-'+$name+'-failure.png')),[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
 }catch{}
}
function Reveal($e){
 FocusCenter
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
  # Test phrases contain only ASCII letters, digits and hyphens. Direct
  # visible keystrokes avoid clipboard paste timing/focus races in WebView2.
  if($value -notmatch '^[A-Za-z0-9-]+$'){throw 'Unexpected test password character'}
  $e.SetFocus();Start-Sleep -Milliseconds 350
  if(!$e.Current.HasKeyboardFocus){throw 'Password control does not have keyboard focus'}
  [Windows.Forms.SendKeys]::SendWait('^a')
  [Windows.Forms.SendKeys]::SendWait($value)
  Start-Sleep -Milliseconds 350
 }
}
function ScrollStatusIntoView($status){
 FocusCenter
 if($status -and !$status.Current.IsOffscreen){return}
 if($status){
  $scrollItem=$null
  if($status.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scrollItem)){
   $scrollItem.ScrollIntoView();Start-Sleep -Milliseconds 250
   if(!$status.Current.IsOffscreen){return}
  }
 }
 # Focus the actual bottom form control and scroll using visible keyboard input.
 $bottom=Find 'Button' '^إيقاف الخادم بأمان$' -AllowOffscreen
 if($bottom){try{Reveal $bottom}catch{}}
 FocusCenter
 [Windows.Forms.SendKeys]::SendWait('^{END}');Start-Sleep -Milliseconds 400
}
function Status([string]$pattern,[int]$seconds=90){
 $end=(Get-Date).AddSeconds($seconds)
 do{
  FocusCenter
  # WebView2 may expose role=status as Text, Group, Custom or StatusBar.
  $e=Find '*' $pattern -AllowOffscreen
  if($e -and !$e.Current.IsOffscreen){return}
  ScrollStatusIntoView $e
  $e=Find '*' $pattern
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
 if(!$EngineeringSourceExportOnly -and !$shortcut){throw 'Installed user-facing shortcut not found'}
 if($EngineeringSourceExportOnly){
  if(!$NativeHost -or !(Test-Path -LiteralPath $NativeHost -PathType Leaf)){throw 'Source native host missing'}
  $newCenter=Start-Process -FilePath $NativeHost -ArgumentList '--manage' -PassThru
  $script:managementPid=$newCenter.Id
  Write-Host ('Explicit new native source maintenance PID: '+$newCenter.Id)
 }else{
  $script:excludedManagerPids=@(Get-Process -Name 'MRASIM.Desktop' -ErrorAction SilentlyContinue|ForEach-Object Id)
  Start-Process -FilePath $shortcut.FullName
 }
 $center=Later 'Button' '^إنشاء نسخة احتياطية مشفرة$' 90 -AllowOffscreen
 $script:managementPid=$script:matchedHostPid
 $script:managementHwnd=$script:matchedHostHwnd
 Write-Host ('Visible maintenance host selected; PID='+$script:managementPid+' HWND='+$script:managementHwnd+' content PID='+$center.Current.ProcessId)
 FocusCenter
 Status 'جاهز.*النسخ اليومي|النسخ اليومي مفعّل' 60
}
if($checks.open_actual_control_center.status -ne 'PASS'){exit 2}

function ReadVisibleTarget($e) {
 $values=New-Object System.Collections.Generic.List[string]
 $selection=$null
 try {
  if($e.TryGetCurrentPattern([System.Windows.Automation.SelectionPattern]::Pattern,[ref]$selection)){
   foreach($selected in @($selection.Current.GetSelection())){if($selected -and $selected.Current.Name){$values.Add($selected.Current.Name.Trim())}}
  }
 }catch{}
 $value=$null
 try{if($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$value) -and $value.Current.Value){$values.Add($value.Current.Value.Trim())}}catch{}
 try{
  $id=[System.Windows.Automation.AutomationPattern]::LookupById(10018)
  $legacy=$null
  if($id -and $e.TryGetCurrentPattern($id,[ref]$legacy) -and $legacy.Current.Value){$values.Add(([string]$legacy.Current.Value).Trim())}
 }catch{}
 return @($values | Select-Object -Unique)
}
function SelectTarget([string]$name) {
 # WebView2 native select popup is not reliably a descendant ListItem.
 # Use the visible focused combo's actual keyboard navigation, then verify
 # the exact selected visible text, never an option index or hidden bridge.
 $e=Later 'ComboBox' '^هوية التطبيق' 30 -AllowOffscreen;Reveal $e
 $expanded=$null
 if($e.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern,[ref]$expanded) -and $expanded.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Expanded){$expanded.Collapse()}
 Reveal $e
 if(!$e.Current.HasKeyboardFocus){throw 'Visible target combo does not have keyboard focus'}
 [Windows.Forms.SendKeys]::SendWait('{HOME}');Start-Sleep -Milliseconds 350
 for($i=0;$i -lt 20;$i++){
  $e=Later 'ComboBox' '^هوية التطبيق' 5 -AllowOffscreen
  $selected=@(ReadVisibleTarget $e)
  Write-Host ('Visible target selection '+$i+': '+($selected -join ' | '))
  if($selected -contains $name){CaptureScreen ('selected-target-'+[guid]::NewGuid().ToString('N')+'.png');return}
  if(!$e.Current.HasKeyboardFocus){Reveal $e}
  if(!$e.Current.HasKeyboardFocus){throw 'Target keyboard focus lost'}
  [Windows.Forms.SendKeys]::SendWait('{DOWN}');Start-Sleep -Milliseconds 300
 }
 throw ('Exact visible target name not selected: '+$name)
}
function ExportVisible([string]$name,[string]$label) {
 $apkDest=Join-Path $env:RUNNER_TEMP ('mrasim-final-apk-'+$label+'-'+[guid]::NewGuid().ToString('N'))
 Entry 'مجلد حفظ الملفات' $apkDest;SelectTarget $name
 # Distinct actual pre-submit evidence: selected destination/target, not prior success status.
 $case=@{'venue-a-first'='native_apk_export_first';'venue-a-update'='native_apk_export_update';'venue-b-first'='native_apk_export_second_venue'}[$label]
 if(!$case){throw 'Unknown visible APK export case'}
 CaptureScreen ('management-'+$case+'-before.png')
 Button 'إنشاء تطبيق Android';Status '^اكتملت العملية بنجاح\.?$' 300
 $files=@(Get-ChildItem -LiteralPath $apkDest -Filter '*.apk' -File)
 if($files.Count -ne 1 -or $files[0].Length -le 1024){throw 'Visible operation did not produce exactly one actual APK'}
 $public=Join-Path $Evidence 'apk-exports';New-Item -ItemType Directory -Force $public|Out-Null
 Copy-Item -LiteralPath $files[0].FullName -Destination (Join-Path $public ($label+'.apk'))
 $metadata=$files[0].FullName+'.json'
 if(!(Test-Path $metadata -PathType Leaf)){throw 'Public export receipt missing'}
 Copy-Item -LiteralPath $metadata -Destination (Join-Path $public ($label+'.apk.json'))
}
if(!$MatrixOnly){
 Check 'native_apk_export_first' {ExportVisible 'قاعة الياسمين التجريبية — قاعة' 'venue-a-first'}
 Check 'native_apk_export_update' {ExportVisible 'قاعة الياسمين التجريبية — قاعة' 'venue-a-update'}
 Check 'native_apk_export_second_venue' {ExportVisible 'قاعة الورد التجريبية — قاعة' 'venue-b-first'}
}
if($EngineeringSourceExportOnly){Save;if(@($checks.Values|Where-Object {$_.status -ne 'PASS'}).Count -gt 0){exit 2};exit 0}
if(!$MatrixOnly){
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
}
Check 'confirmed_visible_stop' {
 # Close remaining visible synthetic owner windows, not the maintenance host.
 foreach($p in @(Get-Process -Name 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object {$_.Id -ne $script:managementPid -and $_.MainWindowHandle -ne 0})){
  [void]$p.CloseMainWindow()
 }
 Start-Sleep -Seconds 2
 $box=Later 'CheckBox' '^أغلقت جلسات العمل' 30 -AllowOffscreen;Reveal $box
 $toggle=$box.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
 if($toggle.Current.ToggleState -ne [System.Windows.Automation.ToggleState]::On){$toggle.Toggle()}
 Button 'إيقاف الخادم بأمان';Status 'تم إيقاف الخادم بأمان' 120
}
$phrase=$null
$checks['live_database_restore']=@{status='NOT_APPROVED';reason='Live database replacement not authorized; visible verified extraction only, no overwrite.'}
Save
if(@($checks.Values|Where-Object {$_.status -notin @('PASS','NOT_APPROVED')}).Count -gt 0){exit 2}

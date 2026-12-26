param([Parameter(Mandatory=$true)][string]$Evidence,[string]$NativeHost,[string]$Logo,[string]$Label)
$ErrorActionPreference='Stop'
$EngineeringSourceExportOnly=$true
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms,UIAutomationClient,UIAutomationTypes,Microsoft.VisualBasic,System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class UiWin {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,uint data,UIntPtr info);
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
# Adapt the actual proven native Windows picker helper; file controls may
# be Win32 Pane rather than UIA Edit/Button. Verify exact dialog and host.
function ConfirmLogoDialog([IntPtr]$handle){
 if([UiWin]::GetForegroundWindow() -ne $handle){throw 'Visible logo chooser foreground changed'}
 $el=[System.Windows.Automation.AutomationElement]::FromHandle($handle)
 if(!$el -or $el.Current.Name -notmatch '^(Open|Choose File|فتح|اختيار ملف)' -or $el.Current.ClassName -ne '#32770' -or $el.Current.IsOffscreen){throw 'Unexpected actual native logo dialog'}
 $pidValue=[int]$el.Current.ProcessId;$owned=$false
 for($i=0;$i -lt 10 -and $pidValue -gt 0;$i++){
  if($pidValue -eq $script:managementPid){$owned=$true;break}
  $process=Get-CimInstance Win32_Process -Filter "ProcessId=$pidValue"
  if(!$process){break};$pidValue=[int]$process.ParentProcessId
 }
 if(!$owned){throw 'Actual logo picker is not owned by maintenance host/WebView descendant'}
 return $el
}
function LogoDialogNodes([IntPtr]$handle){
 $end=(Get-Date).AddSeconds(8)
 do{try{$current=ConfirmLogoDialog $handle;return @(foreach($item in $current.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){$item})}
 catch{if($_.Exception -isnot [System.Windows.Automation.ElementNotAvailableException] -and $_.Exception.InnerException -isnot [System.Windows.Automation.ElementNotAvailableException] -and $_.FullyQualifiedErrorId -notmatch 'ElementNotAvailableException'){throw};Start-Sleep -Milliseconds 200}}while((Get-Date) -lt $end)
 throw 'Actual native logo dialog accessibility remained stale'
}
function ClickLogoDialog([IntPtr]$handle,$control){
 $null=ConfirmLogoDialog $handle;$b=$control.Current.BoundingRectangle
 if($control.Current.IsOffscreen -or !$control.Current.IsEnabled -or $b.Width -lt 5 -or $b.Height -lt 5){throw 'Native logo picker control not visible'}
 [void][UiWin]::SetCursorPos([int]($b.X+$b.Width/2),[int]($b.Y+$b.Height/2))
 [UiWin]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[UiWin]::mouse_event(4,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 250
}
function UploadVisibleLogo([string]$path) {
 $logoControl=Later 'Button' '(?i)(Choose File|Choose a file|Browse|اختيار ملف|استعراض|شعار التطبيق)' 40 -AllowOffscreen
 Reveal $logoControl
 $invoke=$null
 if($logoControl.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$invoke)){$invoke.Invoke()}
 else{if(!$logoControl.Current.HasKeyboardFocus){throw 'Logo control lacks visible focus'};[Windows.Forms.SendKeys]::SendWait(' ')}
 $deadline=(Get-Date).AddSeconds(30);$dialog=$null
 do{
  Start-Sleep -Milliseconds 300
  $h=[UiWin]::GetForegroundWindow()
  if($h -ne $script:managementHwnd -and $h -ne [IntPtr]::Zero){
   try{$candidate=[System.Windows.Automation.AutomationElement]::FromHandle($h);if($candidate.Current.Name -match '^(Open|Choose File|فتح|اختيار ملف)'){$dialog=$candidate;break}}catch{}
  }
 }while((Get-Date) -lt $deadline)
 if(!$dialog){throw 'Visible file chooser did not open'}
 CaptureScreen ('logo-file-chooser-'+$Label+'.png')
 $dialogH=[UiWin]::GetForegroundWindow();$null=ConfirmLogoDialog $dialogH
 $deadline=(Get-Date).AddSeconds(20);$edit=@();$all=@()
 do{
  $all=@(LogoDialogNodes $dialogH)
  $edit=@($all|Where-Object {try{$v=$_.Current;!$v.IsOffscreen -and $v.IsEnabled -and $v.AutomationId -eq '1148' -and $v.ClassName -eq 'Edit' -and $v.ControlType -in @([System.Windows.Automation.ControlType]::Pane,[System.Windows.Automation.ControlType]::Edit)}catch{$false}})
  if(!$edit.Count){$edit=@($all|Where-Object {try{$v=$_.Current;!$v.IsOffscreen -and $v.IsEnabled -and $v.AutomationId -eq 'FileNameControlHost' -and $v.ControlType -in @([System.Windows.Automation.ControlType]::Pane,[System.Windows.Automation.ControlType]::Edit)}catch{$false}})}
  if($edit.Count -ne 1){Start-Sleep -Milliseconds 400}
 }while($edit.Count -ne 1 -and (Get-Date) -lt $deadline)
 # In the exact prior evidence the fully painted common dialog was
 # already focused in File name, but UIA did not expose an Edit control.
 # Prefer the proven native Pane locator. If unavailable, use only the
 # ordinary visible file-name mnemonic and exact foreground keyboard.
 if($edit.Count -ne 1){
  $diag=@(foreach($el in $all){try{$v=$el.Current;$b=$v.BoundingRectangle;@{id=$v.AutomationId;type=$v.ControlType.ProgrammaticName;class=$v.ClassName;name=$v.Name;offscreen=$v.IsOffscreen;enabled=$v.IsEnabled;bounds=@($b.X,$b.Y,$b.Width,$b.Height)}}catch{}})
  $diag|ConvertTo-Json -Depth 5|Set-Content -Encoding UTF8 (Join-Path $Evidence ('synthetic-logo-dialog-controls-'+$Label+'.json'))
  $null=ConfirmLogoDialog $dialogH;CaptureScreen ('logo-file-chooser-visible-keyboard-'+$Label+'.png')
  [Windows.Forms.SendKeys]::SendWait('%n');Start-Sleep -Milliseconds 350
 }else{
  CaptureScreen ('logo-file-chooser-ready-'+$Label+'.png')
  ClickLogoDialog $dialogH $edit[0]
 }
 $null=ConfirmLogoDialog $dialogH
 $full=[IO.Path]::GetFullPath($path);if(!(Test-Path -LiteralPath $full -PathType Leaf)){throw 'Synthetic logo fixture missing'}
 [Windows.Forms.Clipboard]::SetText($full)
 try{[Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^v');Start-Sleep -Milliseconds 500;CaptureScreen ('logo-file-chooser-path-'+$Label+'.png')}finally{[Windows.Forms.Clipboard]::Clear()}
 $null=ConfirmLogoDialog $dialogH;$all=@(LogoDialogNodes $dialogH)
 $buttons=@($all|Where-Object {try{$v=$_.Current;$v.AutomationId -eq '1' -and $v.Name.Trim() -match '^&?(Open|فتح)$' -and !$v.IsOffscreen -and $v.IsEnabled}catch{$false}})
 if($buttons.Count -eq 1){ClickLogoDialog $dialogH $buttons[0]}
 else{
  # Enter is the ordinary visible Open dialog confirmation only, not
  # a programmatic picker result. The actual preview and APK pixels
  # must independently match the exact synthetic image.
  $null=ConfirmLogoDialog $dialogH;[Windows.Forms.SendKeys]::SendWait('{ENTER}')
 }
 $deadline=(Get-Date).AddSeconds(20);while([UiWin]::GetForegroundWindow() -eq $dialogH -and (Get-Date) -lt $deadline){Start-Sleep -Milliseconds 250}
 if([UiWin]::GetForegroundWindow() -eq $dialogH){throw 'Native logo dialog did not close after actual Open'}
 Start-Sleep -Seconds 2;FocusCenter
 $preview=Later 'Image' '^معاينة الشعار$' 30 -AllowOffscreen
 $scroll=$null;if($preview.Current.IsOffscreen -and $preview.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scroll)){$scroll.ScrollIntoView()}
 if($preview.Current.IsOffscreen){throw 'Visible uploaded logo preview remains offscreen'}
 CaptureScreen ('logo-preview-'+$Label+'.png')
}
Check 'organization_default_visible' {
 $e=Later 'ComboBox' '^هوية التطبيق' 30 -AllowOffscreen;Reveal $e
 $expected=$env:MRASIM_QA_ORG_NAME+' — المؤسسة — جميع الفروع (موصى به)'
 $visible=@(ReadVisibleTarget $e)
 if($visible -notcontains $expected){throw ('Unexpected default organization selection: '+($visible -join ' | '))}
}
if($checks.organization_default_visible.status -ne 'PASS'){exit 2}
if($Logo){
 Check 'upload_distinct_org_logo_via_visible_file_chooser' {UploadVisibleLogo $Logo}
 if($checks.upload_distinct_org_logo_via_visible_file_chooser.status -ne 'PASS'){exit 2}
}
Check 'native_organization_apk_export' {
 $apkDest=Join-Path $env:RUNNER_TEMP ('mrasim-org-apk-'+$Label+'-'+[guid]::NewGuid().ToString('N'))
 Entry 'مجلد حفظ الملفات' $apkDest
 Button 'إنشاء تطبيق Android';Status '^اكتملت العملية بنجاح\.?$' 300
 $files=@(Get-ChildItem -LiteralPath $apkDest -Filter '*.apk' -File)
 if($files.Count -ne 1 -or $files[0].Length -le 1024){throw 'Visible operation did not produce exactly one actual APK'}
 $public=Join-Path $Evidence 'apk-exports';New-Item -ItemType Directory -Force $public|Out-Null
 Copy-Item -LiteralPath $files[0].FullName -Destination (Join-Path $public ($Label+'.apk'))
 $metadata=$files[0].FullName+'.json'
 if(!(Test-Path $metadata -PathType Leaf)){throw 'Public export receipt missing'}
 Copy-Item -LiteralPath $metadata -Destination (Join-Path $public ($Label+'.apk.json'))
}
# Close this visible maintenance window to discard its file input. A2
# opens a newly rendered management surface with no logo supplied.
if($script:managementPid){$window=Get-Process -Id $script:managementPid -ErrorAction SilentlyContinue;if($window){[void]$window.CloseMainWindow();$window.WaitForExit(10000)|Out-Null}}
Save;if(@($checks.Values|Where-Object {$_.status -ne 'PASS'}).Count -gt 0){exit 2}

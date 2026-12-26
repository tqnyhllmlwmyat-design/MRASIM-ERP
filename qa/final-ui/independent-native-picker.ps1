# Actual visible WinForms CommonDialog input, never a native bridge command.
param([Parameter(Mandatory=$true)][ValidateSet('SeedOpen','StageOpen','Save')][string]$Kind,
 [Parameter(Mandatory=$true)][string]$Path,[Parameter(Mandatory=$true)][string]$InstalledHost,
 [Parameter(Mandatory=$true)][string]$EvidencePrefix,[switch]$DiagnosticFixture)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing,UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class BranchNativePicker {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,uint data,UIntPtr info);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
}
'@
$title=switch($Kind){'SeedOpen'{'اختيار حزمة إعداد الفرع الجديدة'}'StageOpen'{'اختيار حزمة إعداد الفرع الموقعة'}'Save'{'حفظ بيانات الفرع العامة الموقعة'}}
$full=[IO.Path]::GetFullPath($Path)
if($full -notmatch '\A[A-Za-z]:\\' -or ($Kind -eq 'Save' -and (Test-Path -LiteralPath $full)) -or ($Kind -ne 'Save' -and !(Test-Path -LiteralPath $full -PathType Leaf))){throw 'Fresh exact local picker path required'}
$expected=[IO.Path]::GetFullPath($InstalledHost)
function Confirm-Foreground($handle){
 if([BranchNativePicker]::GetForegroundWindow() -ne $handle){throw 'Actual picker foreground changed'}
 $element=[System.Windows.Automation.AutomationElement]::FromHandle($handle)
 if(!$element -or $element.Current.Name -cne $title -or $element.Current.ClassName -ne '#32770' -or $element.Current.IsOffscreen){throw 'Unexpected actual native picker window'}
 $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($element.Current.ProcessId)"
 if(!$proc.ExecutablePath -or [IO.Path]::GetFullPath($proc.ExecutablePath) -ine $expected){throw 'Actual picker not owned by installed DesktopHost'}
 return $element
}
# Dialog accessibility descendants can refresh between foreground verification
# and FindAll. Retry only the observed stale-element provider exception, while
# re-verifying the same exact foreground dialog/owner before every query.
function DialogControls($handle){
 $until=[DateTime]::UtcNow.AddSeconds(8)
 while([DateTime]::UtcNow -lt $until){
  try{$current=Confirm-Foreground $handle;return @(foreach($item in $current.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){$item})}
  catch{
   if($_.FullyQualifiedErrorId -notmatch 'ElementNotAvailableException' -and $_.Exception.InnerException -isnot [System.Windows.Automation.ElementNotAvailableException] -and $_.Exception -isnot [System.Windows.Automation.ElementNotAvailableException]){throw}
   Start-Sleep -Milliseconds 200
  }
 }
 throw 'Actual foreground dialog accessibility remained stale'
}
function Shot([string]$suffix){
 $screen=[Windows.Forms.SystemInformation]::VirtualScreen
 $bmp=[Drawing.Bitmap]::new($screen.Width,$screen.Height)
 $g=[Drawing.Graphics]::FromImage($bmp)
 try{$g.CopyFromScreen($screen.Left,$screen.Top,0,0,$bmp.Size);$bmp.Save($EvidencePrefix+'-'+$suffix+'.png',[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
}
function Click-Control($handle,$element){
 $null=Confirm-Foreground $handle;$r=$element.Current.BoundingRectangle
 if($element.Current.IsOffscreen -or !$element.Current.IsEnabled -or $r.Width -lt 5 -or $r.Height -lt 5){throw 'Picker control not visible'}
 $x=[int]($r.X+$r.Width/2);$y=[int]($r.Y+$r.Height/2)
 [void][BranchNativePicker]::SetCursorPos($x,$y);[BranchNativePicker]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[BranchNativePicker]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
 Start-Sleep -Milliseconds 200
}
$until=[DateTime]::UtcNow.AddSeconds(40);$window=$null;$handle=[IntPtr]::Zero
while([DateTime]::UtcNow -lt $until){
 try{$handle=[BranchNativePicker]::GetForegroundWindow();$window=Confirm-Foreground $handle;break}catch{Start-Sleep -Milliseconds 200}
}
if(!$window){throw 'Expected native Open/Save dialog was never foreground'}
Shot 'dialog-before'
# Some CommonDialogs populate their accessibility descendants asynchronously.
# The exact foreground and owner are rechecked during this bounded wait.
$edit=@();$all=@();$until=[DateTime]::UtcNow.AddSeconds(10)
while([DateTime]::UtcNow -lt $until){
 $window=Confirm-Foreground $handle
 $all=@(DialogControls $handle)
 # Actual Windows CommonDialog may expose the Win32 Edit as Pane.
 # Select the exact proven Edit class and AutomationId, not its surrounding
 # ComboBoxEx/ComboBox panes with the same ID.
 $edit=@($all|Where-Object {try{$v=$_.Current;!$v.IsOffscreen -and $v.IsEnabled -and $v.AutomationId -eq '1148' -and $v.ClassName -eq 'Edit' -and $v.ControlType -in @([System.Windows.Automation.ControlType]::Pane,[System.Windows.Automation.ControlType]::Edit)}catch{$false}})
 if(!$edit.Count){$edit=@($all|Where-Object {try{$v=$_.Current;!$v.IsOffscreen -and $v.IsEnabled -and $v.AutomationId -eq 'FileNameControlHost' -and $v.ControlType -in @([System.Windows.Automation.ControlType]::Pane,[System.Windows.Automation.ControlType]::Edit)}catch{$false}})}

 if($edit.Count -eq 1){break}
 Start-Sleep -Milliseconds 250
}
if($edit.Count -ne 1){
 $diag=@(foreach($el in $all){try{$v=$el.Current;$r=$v.BoundingRectangle;@{id=$v.AutomationId;type=$v.ControlType.ProgrammaticName;class=$v.ClassName;offscreen=$v.IsOffscreen;enabled=$v.IsEnabled;bounds=@($r.X,$r.Y,$r.Width,$r.Height);name=if($DiagnosticFixture){$v.Name}else{''}}}catch{}})
 $diag|ConvertTo-Json -Compress -Depth 5|Set-Content -LiteralPath ($EvidencePrefix+'-controls.json') -Encoding UTF8
 if($DiagnosticFixture){Write-Host ('Synthetic actual dialog control inventory: '+($diag|ConvertTo-Json -Compress -Depth 5))}
 throw 'Native filename control not uniquely visible'
}
Click-Control $handle $edit[0]
$null=Confirm-Foreground $handle
[Windows.Forms.Clipboard]::SetText($full)
try{[Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^v');Start-Sleep -Milliseconds 400;Shot 'dialog-typed'}finally{[Windows.Forms.Clipboard]::Clear()}
$window=Confirm-Foreground $handle
$all=@(DialogControls $handle)
$expectedButton=if($Kind -eq 'Save'){'^&?(Save|حفظ)$'}else{'^&?(Open|فتح)$'}
$buttons=@($all|Where-Object {try{$v=$_.Current;$v.AutomationId -eq '1' -and $v.Name.Trim() -match $expectedButton -and !$v.IsOffscreen -and $v.IsEnabled}catch{$false}})
if($buttons.Count -ne 1){throw 'Native Open/Save confirmation button not uniquely visible'}
Click-Control $handle $buttons[0]
$until=[DateTime]::UtcNow.AddSeconds(20)
while([DateTime]::UtcNow -lt $until){if([BranchNativePicker]::GetForegroundWindow() -ne $handle){break};Start-Sleep -Milliseconds 200}
if([BranchNativePicker]::GetForegroundWindow() -eq $handle){throw 'Native file dialog did not close after real confirmation'}
if($Kind -eq 'Save'){
 $until=[DateTime]::UtcNow.AddSeconds(15);while(!(Test-Path -LiteralPath $full -PathType Leaf) -and [DateTime]::UtcNow -lt $until){Start-Sleep -Milliseconds 200}
 if(!(Test-Path -LiteralPath $full -PathType Leaf)){throw 'Native Save did not create exact output'}
}
Write-Output 'ACTUAL_NATIVE_PICKER_CONFIRMED'

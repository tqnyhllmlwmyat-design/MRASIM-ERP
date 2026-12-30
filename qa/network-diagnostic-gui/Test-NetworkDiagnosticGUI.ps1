param([string]$CmdPath,[string]$EvidenceDir)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing,System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class CaptureNative {
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hwnd,int cmd);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd,IntPtr hdc,uint flags);
}
'@
[void](New-Item -ItemType Directory -Force -Path $EvidenceDir)
$CmdPath=(Resolve-Path -LiteralPath $CmdPath).Path
$EvidenceDir=(Resolve-Path -LiteralPath $EvidenceDir).Path
$checks=New-Object 'System.Collections.Generic.List[string]'
$sha=(Get-FileHash -Algorithm SHA256 -LiteralPath $CmdPath).Hash.ToLowerInvariant()
if($sha -ne '45f3398d5419174c81ca4aa0dbbe590d94755d1223d46c88470e3a3e8d5f280f'){throw "Delivered CMD hash mismatch: $sha"}
$lines=[IO.File]::ReadAllLines($CmdPath,[Text.Encoding]::UTF8)
$g=[Array]::IndexOf($lines,'#==GUI==#');$w=[Array]::IndexOf($lines,'#==WORKER==#')
foreach($part in @(@{Name='GUI';Text=$lines[($g+1)..($w-1)] -join "`n"},@{Name='Worker';Text=$lines[($w+1)..($lines.Length-1)] -join "`n"})){
  $tokens=$null;$errors=$null
  [void][System.Management.Automation.Language.Parser]::ParseInput($part.Text,[ref]$tokens,[ref]$errors)
  if(@($errors).Count){throw ('Parser '+$part.Name+': '+(($errors|ForEach-Object {$_.Message+' at '+$_.Extent.StartLineNumber}) -join '; '))}
  $checks.Add('Windows PowerShell parser: '+$part.Name+' PASS')
}
$desktop=[Environment]::GetFolderPath('DesktopDirectory')
if(!(Test-Path -LiteralPath $desktop)){throw 'Desktop missing'}
$person='اختبار الشبكة QA'
$before=@(Get-ChildItem -LiteralPath $desktop -Filter 'MRASIM_Network_*.txt' | Select-Object -ExpandProperty FullName)
$root=[Windows.Automation.AutomationElement]::RootElement
$desktopBounds=[Windows.Forms.SystemInformation]::VirtualScreen
Write-Host "Desktop bounds $desktopBounds; session $((Get-Process -Id $PID).SessionId); identity $env:USERNAME"
function FindWindow([string]$name,[int]$seconds=30){
 $until=[DateTime]::UtcNow.AddSeconds($seconds)
 $cond=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,$name)
 do {
   $el=$root.FindFirst([Windows.Automation.TreeScope]::Children,$cond)
   if($el){return $el}
   # Modal dialogs can be children of the owner window.
   foreach($top in $root.FindAll([Windows.Automation.TreeScope]::Children,[Windows.Automation.Condition]::TrueCondition)){try{$el=$top.FindFirst([Windows.Automation.TreeScope]::Descendants,$cond);if($el -and $el.Current.ControlType -eq [Windows.Automation.ControlType]::Window){return $el}}catch{}}
   Start-Sleep -Milliseconds 150
 }while([DateTime]::UtcNow -lt $until)
 throw ('Window not found: '+$name+' | visible top-level titles: '+(($root.FindAll([Windows.Automation.TreeScope]::Children,[Windows.Automation.Condition]::TrueCondition)|ForEach-Object {$_.Current.Name}) -join ' / '))
}
function Capture($window,[string]$name){
 $r=$window.Current.BoundingRectangle
 if($r.IsEmpty -or $r.Width -lt 100 -or $r.Height -lt 60){throw "Invalid actual window bounds: $r"}
 $hwnd=[IntPtr]$window.Current.NativeWindowHandle
 if($hwnd -ne [IntPtr]::Zero){[void][CaptureNative]::ShowWindow($hwnd,5);[void][CaptureNative]::SetForegroundWindow($hwnd)}
 Start-Sleep -Milliseconds 350
 $bmp=New-Object Drawing.Bitmap([int]$r.Width,[int]$r.Height)
 $gfx=[Drawing.Graphics]::FromImage($bmp)
 try {
   try{$gfx.CopyFromScreen([int]$r.Left,[int]$r.Top,0,0,$bmp.Size)}catch{
     if($hwnd -eq [IntPtr]::Zero){throw}
     $dc=$gfx.GetHdc();try{if(![CaptureNative]::PrintWindow($hwnd,$dc,2)){throw 'Both screen capture and PrintWindow failed'}}finally{$gfx.ReleaseHdc($dc)}
   }
   $colors=New-Object 'System.Collections.Generic.HashSet[int]'
   for($x=0;$x -lt $bmp.Width;$x+=7){for($y=0;$y -lt $bmp.Height;$y+=7){[void]$colors.Add($bmp.GetPixel($x,$y).ToArgb())}}
   if($colors.Count -lt 5){throw "Screenshot appears blank ($($colors.Count) colors): $name"}
   $file=Join-Path $EvidenceDir ($name+'.png')
   $bmp.Save($file,[Drawing.Imaging.ImageFormat]::Png)
   Write-Host "Captured $file"
 }finally{$gfx.Dispose();$bmp.Dispose()}
}
function ElementByType($window,$type){
 $cond=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty,$type)
 $el=$window.FindFirst([Windows.Automation.TreeScope]::Descendants,$cond)
 if(!$el){throw "Control type not found: $type"}
 return $el
}
function NamedButton($window,[string]$name){
 $cond=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,$name)
 $el=$window.FindFirst([Windows.Automation.TreeScope]::Descendants,$cond)
 if(!$el){throw "Button not found: $name"};return $el
}
try{
 & cmd.exe /d /c ('"'+$CmdPath+'"')
 if($LASTEXITCODE -ne 0){throw "CMD launcher error $LASTEXITCODE"}
 $f=FindWindow 'مراسيم | تشخيص الشبكة والمنافذ' 40
 Capture $f '01-name-entry'
 $edit=ElementByType $f ([Windows.Automation.ControlType]::Edit)
 $value=$edit.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
 $value.SetValue($person)
 if($value.Current.Value -ne $person){throw 'Person name was not entered exactly'}
 Capture $f '02-name-entered'
 $button=NamedButton $f 'متابعة الفحص'
 $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
 $checks.Add('Actual CMD entry point, Arabic name input and Start button PASS')
 $progress=FindWindow 'مراسيم | جاري فحص الجهاز' 30
 Capture $progress '03-scan-progress'
 $complete=FindWindow 'مراسيم | اكتمل الفحص' 240
 Capture $complete '04-completion'
 $files=@(Get-ChildItem -LiteralPath $desktop -Filter 'MRASIM_Network_*.txt' | Where-Object {$_.FullName -notin $before})
 if($files.Count -ne 1){throw "Expected one new report on Desktop, got $($files.Count)"}
 $file=$files[0]
 if(!$file.Name.StartsWith('MRASIM_Network_'+$person+'_')){throw "Report filename did not contain full Arabic name: $($file.Name)"}
 $bytes=[IO.File]::ReadAllBytes($file.FullName)
 if($bytes.Length -lt 500 -or $bytes[0] -ne 239 -or $bytes[1] -ne 187 -or $bytes[2] -ne 191){throw 'Report empty or not UTF8-BOM'}
 $report=[IO.File]::ReadAllText($file.FullName)
 foreach($expected in @(('Person: '+$person),'PORT 43306','PORT 43900','PORT 43789','PORT 43790','PORT 43791','Network available (.NET)','COMMAND ipconfig.exe /all','===== 09 Summary =====')){
   if(!$report.Contains($expected)){throw "Missing evidence: $expected"}
 }
 $ok=ElementByType $complete ([Windows.Automation.ControlType]::Button)
 $ok.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
 Start-Sleep -Seconds 2
 $remaining=@($root.FindAll([Windows.Automation.TreeScope]::Children,[Windows.Automation.Condition]::TrueCondition)|Where-Object {$_.Current.Name -like 'مراسيم | *'})
 if($remaining.Count){throw 'Diagnostic windows still open after OK'}
 $checks.Add('Desktop filename, Unicode content, port evidence and closing all windows PASS')
 $receipt=[ordered]@{status='PASS';cmd_sha256=$sha;report_name=$file.Name;report_bytes=$bytes.Length;report_sha256=(Get-FileHash $file.FullName -Algorithm SHA256).Hash;checks=$checks.ToArray();screenshots=@(Get-ChildItem $EvidenceDir -Filter '*.png'|Select-Object -ExpandProperty Name);note='Hosted Windows runner; UAC prompt is not verified if runner already elevated. Raw report intentionally not published.'}
 $receipt|ConvertTo-Json -Depth 6|Set-Content -LiteralPath (Join-Path $EvidenceDir 'receipt.json') -Encoding UTF8
 Write-Host 'GUI acceptance PASS'
}catch{
 [ordered]@{status='FAIL';error=$_.Exception.Message;checks=$checks.ToArray();cmd_sha256=$sha}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $EvidenceDir 'receipt.json') -Encoding UTF8
 throw
}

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
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint flags,uint dx,uint dy,uint data,UIntPtr extra);
 public delegate bool EnumProc(IntPtr hwnd,IntPtr lParam);
 [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr hwnd,EnumProc cb,IntPtr lParam);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd,System.Text.StringBuilder text,int length);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr hwnd,uint msg,IntPtr wParam,string lParam);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr hwnd,uint msg,IntPtr wParam,System.Text.StringBuilder lParam);
 public static IntPtr FindEdit(IntPtr hwnd){
  IntPtr found=IntPtr.Zero;
  EnumChildWindows(hwnd,delegate(IntPtr h,IntPtr lp){var b=new System.Text.StringBuilder(256);GetClassName(h,b,256);if(b.ToString().IndexOf(".EDIT.",StringComparison.OrdinalIgnoreCase)>=0 || b.ToString().Equals("Edit",StringComparison.OrdinalIgnoreCase)){found=h;return false;}return true;},IntPtr.Zero);
  return found;
 }
 public static string ReadEdit(IntPtr hwnd){var b=new System.Text.StringBuilder(512);SendMessage(hwnd,0xD,(IntPtr)512,b);return b.ToString();}
 public static void WriteEdit(IntPtr hwnd,string name){SendMessage(hwnd,0xC,IntPtr.Zero,name);}

}
'@
[void](New-Item -ItemType Directory -Force -Path $EvidenceDir)
$CmdPath=(Resolve-Path -LiteralPath $CmdPath).Path
$EvidenceDir=(Resolve-Path -LiteralPath $EvidenceDir).Path
$checks=New-Object 'System.Collections.Generic.List[string]'
$sha=(Get-FileHash -Algorithm SHA256 -LiteralPath $CmdPath).Hash.ToLowerInvariant()
if($sha -ne '23426c18e9a0418506c2efc7d8e45be44f3d87aa9f65cc144657cf8f26c31798'){throw "Delivered CMD hash mismatch: $sha"}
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
function ClickAt($window,[double]$rx,[double]$ry){
 $bounds=$window.Current.BoundingRectangle
 $hwnd=[IntPtr]$window.Current.NativeWindowHandle
 [void][CaptureNative]::SetForegroundWindow($hwnd)
 [void][CaptureNative]::SetCursorPos([int]($bounds.Left+$bounds.Width*$rx),[int]($bounds.Top+$bounds.Height*$ry))
 [CaptureNative]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[CaptureNative]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
 Start-Sleep -Milliseconds 250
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
 $editHandle=[CaptureNative]::FindEdit([IntPtr]$f.Current.NativeWindowHandle)
 if($editHandle -eq [IntPtr]::Zero){throw 'Native WinForms edit control not found'}
 ClickAt $f 0.5 0.58
 [Windows.Forms.Clipboard]::SetText($person)
 [Windows.Forms.SendKeys]::SendWait("^v")
 Start-Sleep -Milliseconds 250
 if([CaptureNative]::ReadEdit($editHandle) -ne $person){[CaptureNative]::WriteEdit($editHandle,$person)}
 if([CaptureNative]::ReadEdit($editHandle) -ne $person){throw 'Person name was not entered exactly'}
 Capture $f '02-name-entered'
 ClickAt $f 0.80 0.86
 $checks.Add('Actual CMD entry point, Arabic name input and Start button PASS')
 $progress=FindWindow 'مراسيم | جاري فحص الجهاز' 30
 Capture $progress '03-scan-progress'
 $complete=$null
 $deadline=[DateTime]::UtcNow.AddSeconds(360)
 $lastStage='';$lastLog=[DateTime]::MinValue;$doneSeen=$null
 do {
   try{$complete=FindWindow 'مراسيم | اكتمل الفحص' 1}catch{}
   if($complete){break}
   $work=@(Get-ChildItem -LiteralPath $env:TEMP -Directory -Filter 'MRASIM_Network_GUI_*' -ErrorAction SilentlyContinue|Sort-Object CreationTime -Descending|Select-Object -First 1)
   if($work.Count){
     $progressPath=Join-Path $work[0].FullName 'progress1.txt'
     $partPath=Join-Path $work[0].FullName 'part1.txt'
     $errPath=Join-Path $work[0].FullName 'error1.txt'
     $currentStage=if(Test-Path -LiteralPath $progressPath){try{[IO.File]::ReadAllText($progressPath)}catch{'progress file busy'}}else{'PROGRESS FILE NOT YET PRESENT'}
     $partExists=Test-Path -LiteralPath $partPath
     if($lastStage -ne $currentStage -or ([DateTime]::UtcNow-$lastLog).TotalSeconds -ge 15){
       $lastStage=$currentStage;$lastLog=[DateTime]::UtcNow
       $errSize=if(Test-Path -LiteralPath $errPath){(Get-Item -LiteralPath $errPath).Length}else{-1}
       Write-Host ("Worker stage: "+$currentStage+" | Report part exists: "+$partExists+" | Error bytes: "+$errSize)
       if($errSize -gt 0){
         try {
           $stream=[IO.File]::Open($errPath,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite)
           try {$reader=New-Object IO.StreamReader($stream);try{$err=$reader.ReadToEnd()}finally{$reader.Dispose()}}finally{$stream.Dispose()}
           $err=($err -replace '(?i)(password|secret|token|authorization)[^\r\n]*','[REDACTED]')
           if($err){Write-Host ('Worker error: '+$err.Substring(0,[Math]::Min(350,$err.Length)))}
         } catch {Write-Host 'Worker stderr temporarily locked; continuing observation'}
       }
     }
     if($partExists -and $currentStage -eq 'DONE'){
       if(!$doneSeen){$doneSeen=[DateTime]::UtcNow}
       elseif(([DateTime]::UtcNow-$doneSeen).TotalSeconds -gt 25){throw 'Worker saved report and DONE but completion dialog did not appear; investigate GUI timer/callback'}
     }
   }elseif(([DateTime]::UtcNow-$lastLog).TotalSeconds -ge 15){Write-Host 'No GUI worker folder found yet';$lastLog=[DateTime]::UtcNow}
   try{
     $errorDialog=FindWindow 'مراسيم | تعذر اكتمال الفحص' 1
     if($errorDialog){Capture $errorDialog '04-error-dialog';throw 'GUI displayed an error dialog; see capture and worker stage'}
   }catch{if($_.Exception.Message -like 'GUI displayed*'){throw}}
   Start-Sleep -Milliseconds 500
 }while([DateTime]::UtcNow -lt $deadline)
 if(!$complete){
   try{Capture (FindWindow 'مراسيم | جاري فحص الجهاز' 2) '04-timeout-progress'}catch{}
   throw ('Completion not shown; last worker stage: '+$lastStage)
 }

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
 [void][CaptureNative]::SetForegroundWindow([IntPtr]$complete.Current.NativeWindowHandle)
 [Windows.Forms.SendKeys]::SendWait("{ENTER}")
 Start-Sleep -Seconds 2
 $remaining=@($root.FindAll([Windows.Automation.TreeScope]::Children,[Windows.Automation.Condition]::TrueCondition)|Where-Object {$_.Current.Name -like 'مراسيم | *'})
 if($remaining.Count){throw 'Diagnostic windows still open after OK'}
 $checks.Add('Desktop filename, Unicode content, port evidence and closing all windows PASS')
 # Show real desktop after the application closes, then select the actual report in Desktop.
 $shell=New-Object -ComObject Shell.Application
 $shell.MinimizeAll()
 Start-Sleep -Milliseconds 900
 $screen=[Windows.Forms.SystemInformation]::VirtualScreen
 $desktopImage=New-Object Drawing.Bitmap($screen.Width,$screen.Height)
 $desktopGraphics=[Drawing.Graphics]::FromImage($desktopImage)
 try{
   $desktopGraphics.CopyFromScreen($screen.Left,$screen.Top,0,0,$desktopImage.Size)
   $desktopImage.Save((Join-Path $EvidenceDir '05-desktop.png'),[Drawing.Imaging.ImageFormat]::Png)
 }finally{$desktopGraphics.Dispose();$desktopImage.Dispose()}
 Write-Host 'Captured actual desktop after diagnostic closed'
 Start-Process -FilePath (Join-Path $env:SystemRoot 'explorer.exe') -ArgumentList ('/select,"'+$file.FullName+'"')
 $deadline=[DateTime]::UtcNow.AddSeconds(30);$explorer=$null;$item=$null
 do{
   foreach($win in @($shell.Windows())){
     try{
       $target=$win.Document.Folder.Self.Path
       if($target -eq $desktop){
          $candidate=$win.Document.Folder.ParseName($file.Name)
          if($candidate){$explorer=$win;$item=$candidate;break}
       }
     }catch{}
   }
   if(!$explorer){Start-Sleep -Milliseconds 400}
 }while(!$explorer -and [DateTime]::UtcNow -lt $deadline)
 if(!$explorer){throw 'Actual Desktop Explorer window with saved report not found'}
 try{$explorer.Document.CurrentViewMode=4}catch{}
 $explorer.Document.SelectItem($item,25)
 [void][CaptureNative]::ShowWindow([IntPtr]$explorer.HWND,3)
 Start-Sleep -Milliseconds 650
 $selected=@($explorer.Document.SelectedItems()|ForEach-Object {$_.Path})
 if($file.FullName -notin $selected){throw 'Actual saved Desktop report not selected'}
 $explorerWindow=[Windows.Automation.AutomationElement]::FromHandle([IntPtr]$explorer.HWND)
 Capture $explorerWindow '06-desktop-report-selected'
 $checks.Add('Actual Windows desktop displayed and saved report selected in Explorer PASS')

 $receipt=[ordered]@{status='PASS';cmd_sha256=$sha;report_name=$file.Name;report_bytes=$bytes.Length;report_sha256=(Get-FileHash $file.FullName -Algorithm SHA256).Hash;checks=$checks.ToArray();screenshots=@(Get-ChildItem $EvidenceDir -Filter '*.png'|Select-Object -ExpandProperty Name);note='Hosted Windows runner; UAC prompt is not verified if runner already elevated. Raw report intentionally not published.'}
 $receipt|ConvertTo-Json -Depth 6|Set-Content -LiteralPath (Join-Path $EvidenceDir 'receipt.json') -Encoding UTF8
 Write-Host 'GUI acceptance PASS'
}catch{
 [ordered]@{status='FAIL';error=$_.Exception.Message;checks=$checks.ToArray();cmd_sha256=$sha}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $EvidenceDir 'receipt.json') -Encoding UTF8
 throw
}

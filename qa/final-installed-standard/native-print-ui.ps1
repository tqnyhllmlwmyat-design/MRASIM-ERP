param([Parameter(Mandatory=$true)][string]$OutputFile,[Parameter(Mandatory=$true)][string]$Evidence)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms,System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PrintUI {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int command);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint id);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint flags,uint dx,uint dy,uint data,UIntPtr extra);
}
'@
function Surface([switch]$SaveDialog) {
 $handle=[PrintUI]::GetForegroundWindow()
 if($handle -eq [IntPtr]::Zero){return}
 [uint32]$id=0
 [void][PrintUI]::GetWindowThreadProcessId($handle,[ref]$id)
 $process=Get-Process -Id $id -ErrorAction SilentlyContinue
 # Never send input to another program, or a physical printer.
 if(!$process){return}
 if($process.ProcessName -ne 'msedge'){
  # The Microsoft PDF virtual printer can own its own native file dialog.
  # Accept only the genuine Windows print processes, and only after Print.
  if(!$SaveDialog -or $process.ProcessName -notin @('splwow64','PrintIsolationHost','PrintDialog')){return}
  $path=$process.Path
  if(!$path -or !$path.StartsWith($env:SystemRoot+'\',[StringComparison]::OrdinalIgnoreCase)){return}
 }
 $root=[System.Windows.Automation.AutomationElement]::FromHandle($handle)
 if(!$root){return}
 return $root
}
function Nodes($root){
 if(!$root){return}
 $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
}
function Visible($root,[string]$pattern,[string]$kind='*',[switch]$AllowOffscreen){
 foreach($n in (Nodes $root)){
  try{
   $c=$n.Current
   if(($AllowOffscreen -or !$c.IsOffscreen) -and ($kind -eq '*' -or $c.ControlType.ProgrammaticName -eq "ControlType.$kind") -and ([string]$c.Name).Trim() -match $pattern){return $n}
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
 }
}
function InvokeButton($e){
 if(!$e -or !$e.Current.IsEnabled){throw 'No enabled, matching visible print control'}
 if($e.Current.IsOffscreen){
  $scroll=$null
  if($e.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scroll) -and $scroll){$scroll.ScrollIntoView()}
  $e.SetFocus();Start-Sleep -Milliseconds 250
  if($e.Current.IsOffscreen){throw 'Print action is not visibly reachable'}
 }
 $p=$null
 if(!$e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$p) -or !$p){throw 'UI control has no InvokePattern'}
 $p.Invoke()
}
function ActualDialog($root){
 return $root -and ([string]$root.Current.Name).Trim() -match '^(Save As|Save Print Output As|حفظ باسم)$'
}
function NativePane($root,[string]$id,[string]$label) {
 foreach($n in (Nodes $root)){
  try{
   if($n.Current.AutomationId -eq $id -and ([string]$n.Current.Name).Trim() -eq $label -and !$n.Current.IsOffscreen -and $n.Current.IsEnabled){return $n}
  }catch{}
 }
}
function ClickConfirmedPane($element,$expectedWindow){
 if(!$element -or [PrintUI]::GetForegroundWindow() -ne $expectedWindow -or !(ActualDialog (Surface -SaveDialog))){throw 'Confirmed file dialog lost foreground'}
 $r=$element.Current.BoundingRectangle
 if($r.IsEmpty -or $r.Width -lt 8 -or $r.Height -lt 8){throw 'Native control not visibly reachable'}
 [void][PrintUI]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
 [PrintUI]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
 [PrintUI]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
 Start-Sleep -Milliseconds 350
}
function Snap([string]$name){
 try{
  $bounds=[Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp=[Drawing.Bitmap]::new($bounds.Width,$bounds.Height)
  $g=[Drawing.Graphics]::FromImage($bmp)
  try{$g.CopyFromScreen($bounds.Location,[Drawing.Point]::Empty,$bounds.Size);$bmp.Save((Join-Path $Evidence $name),[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
 }catch{}
}
$stage='wait-print-preview'
try{
 if(Test-Path -LiteralPath $OutputFile){throw 'Print output already exists'}
 $deadline=(Get-Date).AddSeconds(35)
 $save=$null;$pdf=$null;$destinationName=$null
 while((Get-Date) -lt $deadline){
  $save=$null;$pdf=$null;$destinationName=$null
  $root=Surface
  if($root){
   # Maximize the verified foreground browser window and dismiss its
   # optional translation popup, which covered the captured report.
   [void][PrintUI]::ShowWindowAsync([PrintUI]::GetForegroundWindow(),3)
   $dismiss=Visible $root '^Not now$' 'Button'
   if($dismiss -and $dismiss.Current.IsEnabled){try{InvokeButton $dismiss}catch{}}
   $root=Surface
   $preview=Visible $root '^Print$|^طباعة$'
   if(!$preview){Start-Sleep -Milliseconds 250;continue}
   # The evidence from the previous run shows Microsoft's built-in
   # virtual PDF printer selected under Printer (not a physical printer).
   $builtin=Visible $root '^Microsoft Print to PDF$'
   $saveAs=Visible $root '^Save as PDF$|^حفظ كملف PDF$|^حفظ بتنسيق PDF$'
   $printer=Visible $root '^Printer$|^Destination$|^الطابعة$|^الوجهة$' 'ComboBox'
   $collapsed=$true
   if($printer){
    $ep=$null
    if($printer.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern,[ref]$ep) -and $ep){
     $collapsed=$ep.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Collapsed
    }
   }
   if($collapsed -and $builtin -and $builtin.Current.ControlType.ProgrammaticName -ne 'ControlType.ListItem'){
    $pdf=$builtin;$destinationName='Microsoft Print to PDF'
    $save=Visible $root '^Print$|^طباعة$' 'Button' -AllowOffscreen
   }elseif($collapsed -and $saveAs -and $saveAs.Current.ControlType.ProgrammaticName -ne 'ControlType.ListItem'){
    $pdf=$saveAs;$destinationName='Save as PDF'
    $save=Visible $root '^Save$|^حفظ$' 'Button' -AllowOffscreen
   }
   if($pdf -and $save -and $save.Current.IsEnabled){break}
  }
  Start-Sleep -Milliseconds 250
 }
 if(!$pdf -or !$save -or !$save.Current.IsEnabled -or $destinationName -notin @('Microsoft Print to PDF','Save as PDF')){throw 'Confirmed selected virtual PDF printer and action not demonstrated'}
 Snap 'native-print-preview.png'
 $stage='save-dialog'
 InvokeButton $save
 $deadline=(Get-Date).AddSeconds(25)
 $edit=$null;$saveFile=$null;$filenamePane=$null;$savePane=$null;$saveHandle=[IntPtr]::Zero
 while((Get-Date) -lt $deadline){
  $root=Surface -SaveDialog
  if($root -and ([string]$root.Current.Name) -match 'Save As|Save Print Output As|حفظ باسم'){
   # Windows Print Output dialog exposes the label as a ComboBox or Text,
   # while the nested edit may have no accessible name. Bind to that exact
   # visible filename control, never a search field or arbitrary Edit.
   $edit=Visible $root '^File name:?$|^اسم الملف:?$' 'Edit'
   if(!$edit){
    $combo=Visible $root '^File name:?$|^اسم الملف:?$' 'ComboBox'
    if($combo){
     foreach($candidate in (Nodes $combo)){
      try{if($candidate.Current.ControlType.ProgrammaticName -eq 'ControlType.Edit' -and !$candidate.Current.IsOffscreen -and $candidate.Current.IsEnabled){$edit=$candidate;break}}catch{}
     }
     if(!$edit){$pattern=$null;if($combo.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern) -and $pattern){$edit=$combo}}
    }
   }
   # Classic common dialog identifies the filename combo by stable automation
   # ID 1148, associated with the label; verify PDF type first, then use the
   # nested editor. This cannot select the unrelated Search box.
   $pdfType=Visible $root 'PDF Document.*[.]pdf|PDF.*[.]pdf'
   if(!$edit -and $pdfType){
    foreach($candidate in (Nodes $root)){
     try{
      if($candidate.Current.AutomationId -eq '1148' -and $candidate.Current.ControlType.ProgrammaticName -eq 'ControlType.ComboBox' -and !$candidate.Current.IsOffscreen){
       foreach($nested in (Nodes $candidate)){if($nested.Current.ControlType.ProgrammaticName -eq 'ControlType.Edit' -and !$nested.Current.IsOffscreen){$edit=$nested;break}}
       if(!$edit){$pattern=$null;if($candidate.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern) -and $pattern){$edit=$candidate}}
       break
      }
     }catch{}
    }
   }
   $saveFile=Visible $root '^Save$|^حفظ$' 'Button'
   if($edit -and $saveFile){break}
   $filenamePane=NativePane $root 'FileNameControlHost' 'File name:'
   $savePane=NativePane $root '1' 'Save'
   if($filenamePane -and $savePane -and (ActualDialog $root)){
    $saveHandle=[PrintUI]::GetForegroundWindow();break
   }
  }
  Start-Sleep -Milliseconds 250
 }
 if($edit -and $saveFile){
  $value=$null
  if(!$edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$value) -or !$value){throw 'File name field unavailable'}
  $value.SetValue($OutputFile)
  if($value.Current.Value -cne $OutputFile){throw 'Filename field did not retain requested path'}
  Snap 'native-print-save-dialog.png'
  InvokeButton $saveFile
 }elseif($filenamePane -and $savePane -and $saveHandle -ne [IntPtr]::Zero){
  # Verified Win32 Save Print Output As dialog exposes both controls as
  # panes on this runner. The screenshot shows the actual filename editor.
  ClickConfirmedPane $filenamePane $saveHandle
  if([PrintUI]::GetForegroundWindow() -ne $saveHandle){throw 'File dialog lost focus'}
  $focus=[System.Windows.Automation.AutomationElement]::FocusedElement
  if(!$focus){throw 'File name focus not exposed'}
  $fr=$focus.Current.BoundingRectangle;$pr=$filenamePane.Current.BoundingRectangle
  if(!$pr.IntersectsWith($fr) -or $fr.IsEmpty){throw 'Focus did not land in filename pane'}
  [Windows.Forms.Clipboard]::SetText($OutputFile)
  try{[Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^v');Start-Sleep -Milliseconds 350}
  finally{[Windows.Forms.Clipboard]::Clear()}
  Snap 'native-print-save-dialog.png'
  ClickConfirmedPane $savePane $saveHandle
 }else{throw 'Actual foreground Save As dialog unavailable'}
 $stage='pdf-output'
 $deadline=(Get-Date).AddSeconds(25)
 do{
  if(Test-Path -LiteralPath $OutputFile -PathType Leaf){
   $f=Get-Item -LiteralPath $OutputFile
   if($f.Length -gt 1000){break}
  }
  Start-Sleep -Milliseconds 250
 }while((Get-Date) -lt $deadline)
 if(!(Test-Path -LiteralPath $OutputFile -PathType Leaf) -or (Get-Item $OutputFile).Length -le 1000){throw 'PDF file was not produced through the Save dialog'}
 [Console]::WriteLine('NATIVE_PDF_DIALOG_OUTPUT_CONFIRMED '+$destinationName)
 exit 0
}catch{
 Snap 'native-print-failure.png'
 $r=Surface -SaveDialog
 $names=@(Nodes $r|ForEach-Object{try{if(!$_.Current.IsOffscreen){[string]$_.Current.Name}}catch{}}|Where-Object{$_}|Select-Object -Unique -First 40)
 $controls=@(Nodes $r|ForEach-Object{try{if(!$_.Current.IsOffscreen){@{name=[string]$_.Current.Name;automationId=[string]$_.Current.AutomationId;kind=[string]$_.Current.ControlType.ProgrammaticName}}}catch{}}|Select-Object -First 100)
 @{stage=$stage;reason=$_.Exception.Message;visibleControlNames=$names;visibleControls=$controls;window=if($r){[string]$r.Current.Name}else{''}}|ConvertTo-Json -Depth 3|Set-Content -Encoding UTF8 (Join-Path $Evidence 'native-print-failure.json')
 # Only escape a browser print or save dialog that we can positively identify.
 if($r -and (([string]$r.Current.Name) -match 'Save As|Print|حفظ باسم|طباعة' -or (Visible $r '^Save as PDF$'))){[Windows.Forms.SendKeys]::SendWait('{ESC}')}
 exit 2
}

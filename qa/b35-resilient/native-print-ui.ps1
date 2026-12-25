param([Parameter(Mandatory=$true)][string]$OutputFile,[Parameter(Mandatory=$true)][string]$Evidence)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms,System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PrintUI {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint id);
}
'@
function Surface {
 $handle=[PrintUI]::GetForegroundWindow()
 if($handle -eq [IntPtr]::Zero){return}
 [uint32]$id=0
 [void][PrintUI]::GetWindowThreadProcessId($handle,[ref]$id)
 $process=Get-Process -Id $id -ErrorAction SilentlyContinue
 # Never send input to another program, or a physical printer.
 if(!$process -or $process.ProcessName -ne 'msedge'){return}
 $root=[System.Windows.Automation.AutomationElement]::FromHandle($handle)
 if(!$root){return}
 return $root
}
function Nodes($root){
 if(!$root){return}
 $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
}
function Visible($root,[string]$pattern,[string]$kind='*'){
 foreach($n in (Nodes $root)){
  try{
   $c=$n.Current
   if(!$c.IsOffscreen -and ($kind -eq '*' -or $c.ControlType.ProgrammaticName -eq "ControlType.$kind") -and ([string]$c.Name).Trim() -match $pattern){return $n}
  }catch [System.Windows.Automation.ElementNotAvailableException]{}
 }
}
function InvokeButton($e){
 if(!$e -or !$e.Current.IsEnabled){throw 'No enabled, matching visible print control'}
 $p=$null
 if(!$e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$p) -or !$p){throw 'UI control has no InvokePattern'}
 $p.Invoke()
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
 $save=$null
 while((Get-Date) -lt $deadline){
  $root=Surface
  if($root){
   # The action must be the browser's PDF export, never Print to physical device.
   $pdf=Visible $root '^Save as PDF$|^حفظ كملف PDF$|^حفظ بتنسيق PDF$'
   $save=Visible $root '^Save$|^حفظ$' 'Button'
   if($pdf -and $save -and $save.Current.IsEnabled){break}
   # If destination is a combo box, expand just that UI control and select the
   # exact built-in PDF entry. Never click a generic Print button.
   $destination=Visible $root '^Destination$|^الوجهة$' 'ComboBox'
   if($destination -and $destination.Current.IsEnabled){
    $expand=$null
    if($destination.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern,[ref]$expand) -and $expand){
     if($expand.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Collapsed){$expand.Expand();Start-Sleep -Milliseconds 350}
     $root=Surface;$choice=Visible $root '^Save as PDF$|^حفظ كملف PDF$|^حفظ بتنسيق PDF$' 'ListItem'
     if($choice){
      $select=$null
      if($choice.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$select) -and $select){$select.Select()}
     }
    }
   }
  }
  Start-Sleep -Milliseconds 250
 }
 if(!$pdf -or !$save -or !$save.Current.IsEnabled){throw 'Visible Save as PDF destination and Save button not demonstrated'}
 Snap 'native-print-preview.png'
 $stage='save-dialog'
 InvokeButton $save
 $deadline=(Get-Date).AddSeconds(25)
 $edit=$null;$saveFile=$null
 while((Get-Date) -lt $deadline){
  $root=Surface
  if($root -and ([string]$root.Current.Name) -match 'Save As|Save Print Output As|حفظ باسم'){
   $edit=Visible $root '^File name:?$|^اسم الملف:?$' 'Edit'
   $saveFile=Visible $root '^Save$|^حفظ$' 'Button'
   if($edit -and $saveFile){break}
  }
  Start-Sleep -Milliseconds 250
 }
 if(!$edit -or !$saveFile){throw 'Actual foreground Save As dialog unavailable'}
 $value=$null
 if(!$edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$value) -or !$value){throw 'File name field unavailable'}
 $value.SetValue($OutputFile)
 Snap 'native-print-save-dialog.png'
 InvokeButton $saveFile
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
 [Console]::WriteLine('NATIVE_PDF_DIALOG_OUTPUT_CONFIRMED')
 exit 0
}catch{
 Snap 'native-print-failure.png'
 $r=Surface
 $names=@(Nodes $r|ForEach-Object{try{if(!$_.Current.IsOffscreen){[string]$_.Current.Name}}catch{}}|Where-Object{$_}|Select-Object -Unique -First 40)
 @{stage=$stage;reason=$_.Exception.Message;visibleControlNames=$names}|ConvertTo-Json -Depth 3|Set-Content -Encoding UTF8 (Join-Path $Evidence 'native-print-failure.json')
 # Only escape a browser print or save dialog that we can positively identify.
 if($r -and (([string]$r.Current.Name) -match 'Save As|Print|حفظ باسم|طباعة' -or (Visible $r '^Save as PDF$'))){[Windows.Forms.SendKeys]::SendWait('{ESC}')}
 exit 2
}

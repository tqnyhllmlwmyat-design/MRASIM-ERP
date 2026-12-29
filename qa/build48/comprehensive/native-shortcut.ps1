param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$DataRoot,[Parameter(Mandatory=$true)][string]$Report)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
$expectedData=Join-Path $env:LOCALAPPDATA 'MRASIM'
if([IO.Path]::GetFullPath($DataRoot) -ine [IO.Path]::GetFullPath($expectedData)){throw 'Normal shortcut must use the real per-user QA data root'}
if((Get-Item -LiteralPath $DataRoot -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Normal shortcut test cannot use a junction'}
$link=Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'مراسيم.lnk'
# Verify the actual MS-SHLLINK argument data. COM can return a short path,
# unresolved target, or normalized argument string on a hosted runner.
$bytes=[IO.File]::ReadAllBytes($link)
if($bytes.Length -lt 76 -or [BitConverter]::ToUInt32($bytes,0) -ne 76){throw 'Invalid installed shell link'}
$flags=[BitConverter]::ToUInt32($bytes,20);$offset=76
if($flags -band 1){$offset+=2+[BitConverter]::ToUInt16($bytes,$offset)}
$basePath='';$suffix=''
if($flags -band 2){
 $size=[BitConverter]::ToUInt32($bytes,$offset)
 $header=[BitConverter]::ToUInt32($bytes,$offset+4)
 function LinkString([int]$position,[bool]$unicode){
  if($position -le 0 -or $position -ge $size){return ''}
  $start=$offset+$position;$finish=$start;$width=if($unicode){2}else{1}
  while($finish+$width -le $offset+$size -and ($bytes[$finish] -ne 0 -or ($unicode -and $bytes[$finish+1] -ne 0))){$finish+=$width}
  $enc=if($unicode){[Text.Encoding]::Unicode}else{[Text.Encoding]::Default}
  return $enc.GetString($bytes,$start,$finish-$start)
 }
 $basePath=LinkString ([BitConverter]::ToUInt32($bytes,$offset+16)) $false
 $suffix=LinkString ([BitConverter]::ToUInt32($bytes,$offset+24)) $false
 if($header -ge 36){
  $u=LinkString ([BitConverter]::ToUInt32($bytes,$offset+28)) $true;if($u){$basePath=$u}
  $u=LinkString ([BitConverter]::ToUInt32($bytes,$offset+32)) $true;if($u){$suffix=$u}
 }
 $offset+=$size
}
$enc=[Text.Encoding]::Default;$width=1
if($flags -band 128){$enc=[Text.Encoding]::Unicode;$width=2}
$fields=@{}
foreach($flag in @(4,8,16,32,64)){
 if($flags -band $flag){
  $count=[BitConverter]::ToUInt16($bytes,$offset)*$width;$offset+=2
  $fields[$flag]=$enc.GetString($bytes,$offset,$count).Trim([char]0);$offset+=$count
 }
}
if($fields[32].Trim() -cne '--launch'){throw "Unexpected installed shortcut arguments: [$($fields[32])]"}
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class B48ShortcutNative {
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]public static extern uint GetLongPathName(string path,StringBuilder output,uint length);
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr hwnd,int mode);
}
"@
function LongPath([string]$path){
 if(!$path){return ''}
 try{
  $expanded=[Environment]::ExpandEnvironmentVariables($path.Trim('"'))
  if(![IO.Path]::IsPathRooted($expanded)){return ''}
  $buffer=[Text.StringBuilder]::new(32768)
  $n=[B48ShortcutNative]::GetLongPathName($expanded,$buffer,32768)
  if($n -gt 0 -and $n -lt 32768){return [IO.Path]::GetFullPath($buffer.ToString())}
 }catch{}
 return ''
}
$shell=New-Object -ComObject WScript.Shell
$shortcut=$shell.CreateShortcut($link)
$expected=Join-Path $InstallRoot 'deployment\windows\MRASIM.Desktop.exe'
$canonical=LongPath $expected
if(!$canonical){throw 'Installed desktop executable missing'}
$candidates=@($shortcut.TargetPath,$basePath)
if($basePath -and $suffix){$candidates+=Join-Path $basePath $suffix}
if($fields[8]){
 $candidates+=Join-Path (Split-Path $link) $fields[8]
 if($fields[16]){$candidates+=Join-Path $fields[16] $fields[8]}
}
$resolved=@($candidates|ForEach-Object {LongPath $_}|Where-Object {$_})
Write-Host ("Shortcut target COM=[{0}], arguments COM=[{1}], raw args=[{2}], raw base=[{3}], expected=[{4}]" -f $shortcut.TargetPath,$shortcut.Arguments,$fields[32],$basePath,$canonical)
if($canonical -notin $resolved){throw 'Installed shell link target does not resolve to the expected executable'}
function Nodes{
 foreach($p in @(Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0})){
  try{$root=[Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle);foreach($e in $root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)){$e}}catch{}
 }
}
function Later([string]$kind,[string]$pattern,[string]$id='',[int]$seconds=90){
 $end=[DateTime]::UtcNow.AddSeconds($seconds)
 do{foreach($e in @(Nodes)){
  try{$c=$e.Current;if(($kind -eq '*' -or $c.ControlType.ProgrammaticName -eq ('ControlType.'+$kind)) -and !$c.IsOffscreen -and $c.IsEnabled -and (($id -and $c.AutomationId -eq $id) -or ($pattern -and $c.Name.Trim() -match $pattern))){return $e}}catch{}
 };Start-Sleep -Milliseconds 500}while([DateTime]::UtcNow -lt $end)
 throw "Visible shortcut control not found: $kind $pattern $id"
}
function Entry([string]$label,[string]$val){
 $e=Later 'Edit' $label '' 120
 $p=Get-Process -Id $e.Current.ProcessId -ErrorAction SilentlyContinue
 if($p -and $p.MainWindowHandle){[void][B48ShortcutNative]::ShowWindowAsync($p.MainWindowHandle,3);[void][B48ShortcutNative]::SetForegroundWindow($p.MainWindowHandle)}
 $e.SetFocus()
 if(!$e.Current.IsPassword){$e.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($val)}
 else{[Windows.Forms.Clipboard]::SetText($val);try{[Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^v')}finally{[Windows.Forms.Clipboard]::Clear()}}
}
function Click($e){$e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()}
try {
 # Invoke the actual installed shortcut, not a reconstructed launch command.
 Invoke-Item -LiteralPath $link
 $null=Later 'Edit' '^اسم المستخدم' '' 180
 $visible=@(Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0})
 if($visible.Count -ne 1){throw 'Multiple visible application windows on normal startup'}
 if((LongPath $visible[0].Path) -ine $canonical){throw 'The visible program was not started from the installed executable'}
 Entry '^اسم المستخدم' 'qaowner'
 Entry '^كلمة المرور' $env:QA_OWNER_PASSWORD
 Click (Later 'Button' '^تسجيل الدخول$')
 $null=Later 'Button' '^دليل كل الشاشات$' 'allScreensBtn' 120
 $m=Later 'Button' '^مركز التشغيل والصيانة' 'nativeManagementLaunch' 60
 Click $m
 $null=Later 'Button' '^إنشاء نسخة احتياطية مشفرة$' '' 90
 @{shortcutTargetVerified=$true;oneWindowAtStartup=$true;visibleLogin=$true;modularWorkspaceFromNormalShortcut=$true;maintenanceLaunch=$true;video=$false}|ConvertTo-Json|Set-Content -Encoding UTF8 $Report
}finally{
 Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Stop-Process -Force -ErrorAction SilentlyContinue
 & "$InstallRoot\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $InstallRoot -DataRoot $DataRoot
}

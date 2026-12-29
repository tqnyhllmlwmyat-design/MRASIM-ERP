param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$DataRoot,[Parameter(Mandatory=$true)][string]$Report)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
$expectedData=Join-Path $env:LOCALAPPDATA 'MRASIM'
if([IO.Path]::GetFullPath($DataRoot) -ine [IO.Path]::GetFullPath($expectedData)){throw 'Normal shortcut must use the real per-user QA data root'}
if((Get-Item -LiteralPath $DataRoot -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Normal shortcut test cannot use a junction'}
$link=Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'مراسيم.lnk'
$shell=New-Object -ComObject WScript.Shell
$shortcut=$shell.CreateShortcut($link)
$expected=Join-Path $InstallRoot 'deployment\windows\MRASIM.Desktop.exe'
if($shortcut.TargetPath -ne $expected -or $shortcut.Arguments -ne '--launch'){throw 'Unexpected installed shortcut target or arguments'}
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
 $e.SetFocus()
 if(!$e.Current.IsPassword){$e.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($val)}
 else{[Windows.Forms.Clipboard]::SetText($val);try{[Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^v')}finally{[Windows.Forms.Clipboard]::Clear()}}
}
function Click($e){$e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()}
try {
 Start-Process -FilePath $shortcut.TargetPath -ArgumentList $shortcut.Arguments
 $null=Later 'Edit' '^اسم المستخدم' '' 180
 if(@(Get-Process 'MRASIM.Desktop' -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0}).Count -ne 1){throw 'Multiple visible application windows on normal startup'}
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

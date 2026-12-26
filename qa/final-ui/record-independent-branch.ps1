# Exact final candidate, visible real installer and native branch supplement.
param([Parameter(Mandatory=$true)][string]$VerifiedDirectory,[Parameter(Mandatory=$true)][string]$Pin,
 [Parameter(Mandatory=$true)][string]$Evidence,[Parameter(Mandatory=$true)][string]$Work,[int]$Port=9222)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms,System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class FinalBranchRecordingWindow {
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 delegate bool Visitor(IntPtr h,IntPtr a);
 [DllImport("user32.dll")] static extern bool EnumWindows(Visitor v,IntPtr a);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 public static void MinimizeConsoles(){EnumWindows(delegate(IntPtr h,IntPtr a){if(!IsWindowVisible(h))return true;uint p;GetWindowThreadProcessId(h,out p);try{string n=System.Diagnostics.Process.GetProcessById((int)p).ProcessName.ToLowerInvariant();if(n=="windowsterminal"||n=="openconsole"||n=="conhost"||n=="powershell"||n=="pwsh"||n=="cmd")ShowWindowAsync(h,6);}catch(ArgumentException){}return true;},IntPtr.Zero);}
}
'@
$verified=(Resolve-Path $VerifiedDirectory).Path;$pinValue=Get-Content -LiteralPath $Pin -Raw -Encoding UTF8|ConvertFrom-Json
$source=Join-Path $verified 'source-identity.json';$id=Get-Content -LiteralPath $source -Raw -Encoding UTF8|ConvertFrom-Json
$exe=Get-Item -LiteralPath (Join-Path $verified 'MRASIM_Setup_Offline_QA.exe')
if(!$id.verified -or $id.scope -cne 'FINAL_INSTALLER_UI' -or $id.candidate.exe_sha256 -cne $pinValue.candidate.exe_sha256 -or (Get-FileHash $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant() -cne $id.candidate.exe_sha256 -or $exe.Length -ne $id.candidate.exe_bytes -or $id.recorder_commit -cne ((& git rev-parse HEAD).Trim())){throw 'Exact final installer source identity missing or altered'}
$install=Join-Path $env:ProgramFiles 'MRASIM';$data=Join-Path $env:LOCALAPPDATA 'MRASIM'
if((Test-Path $install) -or (Test-Path $data) -or (Test-Path (Join-Path $env:LOCALAPPDATA 'MRASIM-BranchIdentity')) -or (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)){throw 'Actual fresh isolated runner required'}
if((Test-Path $Evidence) -or (Test-Path $Work)){throw 'Fresh evidence and synthetic external owner work directories required'}
[void](New-Item -ItemType Directory -Path $Evidence);$e=(Resolve-Path $Evidence).Path
$workFull=[IO.Path]::GetFullPath($Work);$temp=[IO.Path]::GetFullPath($env:RUNNER_TEMP).TrimEnd('\')+'\'
if(!$workFull.StartsWith($temp,[StringComparison]::OrdinalIgnoreCase)){throw 'Synthetic external owner files must stay outside evidence under runner temp'}
$acl=[Security.AccessControl.DirectorySecurity]::new();$acl.SetAccessRuleProtection($true,$false)
foreach($sid in @([Security.Principal.WindowsIdentity]::GetCurrent().User,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'),[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))){$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,[Security.AccessControl.FileSystemRights]::FullControl,[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit',[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow))}
[void][IO.Directory]::CreateDirectory($workFull,$acl)
Copy-Item -LiteralPath $source -Destination (Join-Path $e 'source-identity.json')
$python=(Get-Command python.exe).Source;$capture=(Resolve-Path "$PSScriptRoot\..\b35-resilient\capture.py").Path;$runner=Join-Path $PSScriptRoot 'record-independent-branch.py'
$env:MRASIM_VIDEO_NAME='MRASIM_Independent_Branch_Local_UI_Supplement.mp4'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$Port --remote-debugging-address=127.0.0.1 --force-renderer-accessibility"
function Shot([string]$name){
 $p=Join-Path $e ($name+'.png');$screen=[Windows.Forms.SystemInformation]::VirtualScreen;$bmp=[Drawing.Bitmap]::new($screen.Width,$screen.Height);$g=[Drawing.Graphics]::FromImage($bmp)
 try{$g.CopyFromScreen($screen.Left,$screen.Top,0,0,$bmp.Size);$bmp.Save($p,[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
 return @{path=[IO.Path]::GetFileName($p);sha256=(Get-FileHash $p -Algorithm SHA256).Hash.ToLowerInvariant();bytes=(Get-Item $p).Length}
}
function Find-Button($app,[string]$title){
 $app.Refresh();if($app.HasExited -or $app.MainWindowHandle -eq [IntPtr]::Zero){return $null}
 try{$root=[System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle);foreach($el in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){try{$v=$el.Current;if($v.ControlType -eq [System.Windows.Automation.ControlType]::Button -and $v.Name.Trim() -eq $title -and $v.IsEnabled -and !$v.IsOffscreen){return $el}}catch [System.Windows.Automation.ElementNotAvailableException]{}}}catch [System.Windows.Automation.ElementNotAvailableException]{}
}
function Wait-Button($app,[string]$title,[int]$seconds){$end=[DateTime]::UtcNow.AddSeconds($seconds);while([DateTime]::UtcNow -lt $end){if($app.HasExited){throw 'Actual final installer exited before visible stage'};$b=Find-Button $app $title;if($b){return $b};Start-Sleep -Milliseconds 500};throw 'Actual installer button not visible'}
$start=[DateTime]::UtcNow;$env:MRASIM_CAPTURE_STARTED_UTC=$start.ToString('o')
$record=Start-Process -FilePath $python -ArgumentList @('"'+$capture+'"','record','"'+$e+'"') -WindowStyle Hidden -PassThru
$failure=$null;$captureError=$null;$case=$null
try{
 $until=[DateTime]::UtcNow.AddSeconds(45);while(!(Test-Path (Join-Path $e 'capture-ready.json')) -and [DateTime]::UtcNow -lt $until){if($record.HasExited){break};Start-Sleep -Milliseconds 400}
 if(!(Test-Path (Join-Path $e 'capture-ready.json'))){throw 'Actual desktop frame capture not confirmed before installer launch'}
 [FinalBranchRecordingWindow]::MinimizeConsoles()
 $app=Start-Process -FilePath $exe.FullName -PassThru
 $button=Wait-Button $app 'تثبيت مراسيم' 180
 [void][FinalBranchRecordingWindow]::ShowWindowAsync($app.MainWindowHandle,3);[void][FinalBranchRecordingWindow]::SetForegroundWindow($app.MainWindowHandle);Start-Sleep -Seconds 1
 $case=@{case_id='local:installed-exe';status='FAIL';mutation_origin='visible_ui';actions=@();video_start_seconds=([DateTime]::UtcNow-$start).TotalSeconds;before=(Shot 'installer-before')}
 $button=Wait-Button $app 'تثبيت مراسيم' 30;$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke();$case.actions+=@(@{method='uia_click';visible_control='Actual Install button'})
 $open=Wait-Button $app 'فتح معالج المؤسسة' 950
 if(!(Test-Path (Join-Path $install 'runtime\ready.json')) -or !(Test-Path (Join-Path $install 'deployment\windows\MRASIM.Desktop.exe'))){throw 'Actual installed runtime/native host missing'}
 $open.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke();$case.actions+=@(@{method='uia_click';visible_control='Actual Open Institution Wizard button'})
 Start-Sleep -Seconds 3;$case.after=Shot 'installer-after';$case.status='PASS';$case.visible_result='Actual exact pinned final installer completed and native wizard launched';$case.video_end_seconds=([DateTime]::UtcNow-$start).TotalSeconds
 @{cases=@($case)}|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $e 'installer-actions.json') -Encoding UTF8
 & $python $runner --evidence $e --work $workFull --install $install --port $Port
 if($LASTEXITCODE -ne 0){throw 'Actual local visible branch workflow stopped; see local case evidence'}
}catch{$failure=$_;if($case -and $case.status -ne 'PASS'){$case.reason='Actual installer visible stage failed';$case.after=Shot 'installer-failure';$case.video_end_seconds=([DateTime]::UtcNow-$start).TotalSeconds;@{cases=@($case)}|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $e 'installer-actions.json') -Encoding UTF8}}
finally{
 Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
 try{& $python $capture finalize $e;if($LASTEXITCODE -ne 0){throw 'Capture finalization failed'}}catch{$captureError=$_}
 if(Test-Path $workFull){Remove-Item -LiteralPath $workFull -Recurse -Force -ErrorAction SilentlyContinue}
}
& $python $runner --finalize --evidence $e --pin $Pin --source (Join-Path $e 'source-identity.json') --run-id $env:GITHUB_RUN_ID
if($LASTEXITCODE -ne 0 -or $failure -or $captureError){throw 'Exact local branch recording supplement incomplete; retain actual evidence only'}

$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
Add-Type -AssemblyName System.Windows.Forms;Add-Type -AssemblyName System.Drawing;Add-Type -AssemblyName Microsoft.VisualBasic
$root=(Resolve-Path "$PSScriptRoot\..\..").Path;$data=Join-Path $env:LOCALAPPDATA 'MRASIM';$settings="$data\installation.json"

function Open-StartupSplash {
    $scriptPath = Join-Path $PSScriptRoot 'Startup-Splash.ps1'
    if (!(Test-Path -LiteralPath $scriptPath -PathType Leaf)) { return }

    $eventName = 'Local\MRASIM-Splash-' + [Guid]::NewGuid().ToString('N')
    $signal = [Threading.EventWaitHandle]::new($false, [Threading.EventResetMode]::ManualReset, $eventName)
    try {
        $shell = Join-Path $PSHOME 'powershell.exe'
        $process = Start-Process -FilePath $shell -ArgumentList @(
            '-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'RemoteSigned',
            '-File', ('"{0}"' -f $scriptPath), '-CloseEvent', $eventName
        ) -WindowStyle Hidden -PassThru
        return @{Signal=$signal; Process=$process}
    } catch {
        $signal.Dispose()
        Write-Warning 'تعذر إظهار شاشة بدء التشغيل.'
    }
}

function Close-StartupSplash($splash) {
    if (!$splash -or !$splash.Signal) { return }
    try {
        [void]$splash.Signal.Set()
        if (!$splash.Process.WaitForExit(3500)) { $splash.Process.Kill() }
    } catch {
        Write-Warning 'تعذر إغلاق شاشة بدء التشغيل.'
    } finally {
        $splash.Process.Dispose()
        $splash.Signal.Dispose()
        $splash.Signal = $null
    }
}

$splash = $null
function Open-MrasimWindow([string]$Url) {
 $hostFile=Join-Path $PSScriptRoot 'MRASIM.Desktop.exe'
 if(Test-Path $hostFile -PathType Leaf){
  Start-Process -FilePath $hostFile -ArgumentList @('--app',('"'+$Url+'"'))
 }else{Start-Process $Url}
}

try{
 $splash = Open-StartupSplash
 if(!(Test-Path "$root\runtime\ready.json") -or !(Test-Path "$root\runtime\php\php.exe") -or !(Test-Path "$root\runtime\mysql\bin\mysqld.exe")){throw 'Runtime not prepared. Run MRASIM setup again and complete the prerequisite wizard.'}
 $releaseIncomplete=(Test-Path -LiteralPath "$data\storage\branch-release.json" -PathType Leaf) -and !(Test-Path -LiteralPath "$data\storage\branch-release-complete.json" -PathType Leaf)
 if((Test-Path "$data\branch-seed.pending") -or $releaseIncomplete){
  # Staged or interrupted release remains quarantined even if a crash removed both markers. Reopen the setup view for verified repair.
  Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:MRASIM_APP_KEY -ErrorAction SilentlyContinue
  $desktopHost=Join-Path $PSScriptRoot 'MRASIM.Desktop.exe'
  if(!(Test-Path $desktopHost -PathType Leaf)){throw 'Staged branch must remain offline. Native setup status is unavailable.'}
  Close-StartupSplash $splash
  $desktop=Start-Process -FilePath $desktopHost -PassThru -Wait
  if($desktop.ExitCode -ne 0){throw 'Staged branch setup status unavailable.'}
  return
 }
 if(Test-Path "$data\recovery.pending"){throw 'Recovery incomplete. Preserve data and use recovery instructions.'}
 . "$PSScriptRoot\First-Run.ps1"
 $remoteFile="$data\connected-workstation.json";$journal="$data\first-run.pending.json"
 if(Test-Path $remoteFile){
  $remote=Get-Content -Raw -Encoding UTF8 $remoteFile|ConvertFrom-Json
  $url=Normalize-SetupUrl $remote.endpoint
  $s=Invoke-RestMethod ($url+'api.php?r=session') -TimeoutSec 20 -MaximumRedirection 0
  if(!$s.ok -or $s.data.org.id -ne $remote.orgId){throw 'هوية الخادم غير مطابقة لإعدادات الربط.'}
  Close-StartupSplash $splash
  Open-MrasimWindow $url
  return
 }
 if(!(Test-Path $settings)){
  $desktopHost=Join-Path $PSScriptRoot 'MRASIM.Desktop.exe'
  if(Test-Path $desktopHost -PathType Leaf){
   Close-StartupSplash $splash
   $desktop=Start-Process -FilePath $desktopHost -PassThru -Wait
   if($desktop.ExitCode -ne 0){throw 'تعذر تشغيل معالج تهيئة مراسيم.'}
   return
  }
  $prior=$null;if(Test-Path $journal){$prior=Get-Content -Raw -Encoding UTF8 $journal|ConvertFrom-Json}
  Close-StartupSplash $splash
  $result=Show-FirstRun -prior $prior -SetupScript "$PSScriptRoot\Complete-Setup.ps1" -InstallRoot $root -DataRoot $data
  if(!$result){return}
  if(!$result.remote){
   try{& "$PSScriptRoot\Discovery.ps1" -Settings $settings}catch{Write-Warning 'تعذر بدء الاكتشاف المحلي.'}
  }
  Open-MrasimWindow ([string]$result.login_url)
  return
 }else{Remove-Item Env:MRASIM_APP_KEY -ErrorAction SilentlyContinue;& "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data}
 # Do not inherit the database password into the visible app/WebView process.
 Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
 $profile=Get-Content -Raw -Encoding UTF8 $settings|ConvertFrom-Json
 $distributedRuntime=($profile.independentBranch -is [bool] -and $profile.independentBranch) -or (Test-Path -LiteralPath "$data\storage\branch-runtime.json")
 if($distributedRuntime){
  $verified=$false
  try{
   $health=Invoke-RestMethod 'http://127.0.0.1:43789/api.php?r=session' -TimeoutSec 12 -MaximumRedirection 0
   $verified=[bool]($health.ok -and $health.data.org.id -ceq $profile.orgId)
  }catch{$verified=$false}
  if(!$verified){
   Close-StartupSplash $splash
   if($profile.independentBranch -is [bool] -and $profile.independentBranch -and (Test-Path "$PSScriptRoot\Renew-BranchLease.ps1" -PathType Leaf)){
    $answer=[Windows.Forms.MessageBox]::Show('تعذر التحقق من تفويض تشغيل الفرع. هل تريد فتح إدارة التفويض المحلية؟','مراسيم',[Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Warning)
    if($answer -eq [Windows.Forms.DialogResult]::Yes){& "$PSScriptRoot\Renew-BranchLease.ps1"}
    return
   }
   throw 'تعذر التحقق من مرجعية الخادم المستقل. لم تُفتح واجهة العمليات.'
  }
 }
 Close-StartupSplash $splash
 try{& "$PSScriptRoot\Discovery.ps1" -Settings $settings}catch{[Windows.Forms.MessageBox]::Show('Local discovery unavailable: '+$_.Exception.Message)|Out-Null}
 # Start the configured standby worker only after the managed server is available.
 $worker="$data\storage\standby-worker.json"
 if(!$distributedRuntime -and (Test-Path $worker -PathType Leaf) -and !(Test-Path "$data\storage\.migration-quarantine") -and !(Test-Path "$data\storage\.standby-worker-stop")){
  Start-Process "$root\runtime\php\php.exe" -ArgumentList @('"'+"$root\bin\standby-worker.php"+'"','loop','"'+$worker+'"') -WindowStyle Hidden
 }
 Open-MrasimWindow 'http://127.0.0.1:43789/'
 $control=Join-Path $PSScriptRoot 'MRASIM.Desktop.exe'
 if(!(Test-Path $control -PathType Leaf)){throw 'مكوّن مركز التشغيل غير موجود. أعد تثبيت مراسيم.'}
 Start-Process -FilePath $control -ArgumentList '--manage' -Wait

 }catch{
 Close-StartupSplash $splash
 [Windows.Forms.MessageBox]::Show($_.Exception.Message,'مراسيم')|Out-Null
 exit 1
}finally{
 Close-StartupSplash $splash
}

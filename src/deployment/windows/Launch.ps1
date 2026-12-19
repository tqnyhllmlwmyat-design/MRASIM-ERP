$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Windows.Forms;Add-Type -AssemblyName System.Drawing;Add-Type -AssemblyName Microsoft.VisualBasic
$root=(Resolve-Path "$PSScriptRoot\..\..").Path;$data=Join-Path $env:LOCALAPPDATA 'MRASIM';$settings="$data\installation.json"
function Ask($label,$default=''){[Microsoft.VisualBasic.Interaction]::InputBox($label,'MRASIM',$default)}
function PasswordPrompt{$f=New-Object Windows.Forms.Form;$f.Text='MRASIM - Owner password';$f.Width=380;$f.Height=170;$f.StartPosition='CenterScreen';$l=New-Object Windows.Forms.Label;$l.Text='Password (12+ characters)';$l.SetBounds(15,15,330,22);$t=New-Object Windows.Forms.TextBox;$t.UseSystemPasswordChar=$true;$t.SetBounds(15,42,330,25);$b=New-Object Windows.Forms.Button;$b.Text='OK';$b.SetBounds(245,78,100,30);$b.DialogResult='OK';$f.Controls.AddRange(@($l,$t,$b));$f.AcceptButton=$b;if($f.ShowDialog() -ne 'OK'){throw 'Cancelled'};return $t.Text}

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
 }else{& "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data}
 Close-StartupSplash $splash
 try{& "$PSScriptRoot\Discovery.ps1" -Settings $settings}catch{[Windows.Forms.MessageBox]::Show('Local discovery unavailable: '+$_.Exception.Message)|Out-Null}
 # Start the configured standby worker only after the managed server is available.
 $worker="$data\storage\standby-worker.json"
 if((Test-Path $worker -PathType Leaf) -and !(Test-Path "$data\storage\.migration-quarantine") -and !(Test-Path "$data\storage\.standby-worker-stop")){
  Start-Process "$root\runtime\php\php.exe" -ArgumentList @('"'+"$root\bin\standby-worker.php"+'"','loop','"'+$worker+'"') -WindowStyle Hidden
 }
 Open-MrasimWindow 'http://127.0.0.1:43789/'
 $form=New-Object Windows.Forms.Form;$form.Text='مراسيم';$form.Width=460;$form.Height=415;$form.StartPosition='CenterScreen';$label=New-Object Windows.Forms.Label;$label.Text='MRASIM server is running. Export an Android APK when needed.';$label.SetBounds(20,20,410,45);$form.Controls.Add($label)
 $button=New-Object Windows.Forms.Button;$button.Text='Export Android APK';$button.SetBounds(20,85,200,35);$button.Add_Click({try{$save=New-Object Windows.Forms.SaveFileDialog;$save.Filter='Android application (*.apk)|*.apk';$save.FileName='MRASIM.apk';$save.InitialDirectory=[Environment]::GetFolderPath('MyDocuments');if($save.ShowDialog() -eq 'OK'){$button.Enabled=$false;& "$PSScriptRoot\Export-Android.ps1" -InstallRoot $root -Settings $settings -Destination $save.FileName;[Windows.Forms.MessageBox]::Show('APK exported successfully.')|Out-Null}}catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message)|Out-Null}finally{$button.Enabled=$true}});$form.Controls.Add($button)
 $backupButton=New-Object Windows.Forms.Button;$backupButton.Text='Encrypted backup';$backupButton.SetBounds(20,130,200,35)
 $backupButton.Add_Click({try{
  $save=New-Object Windows.Forms.SaveFileDialog;$save.Filter='MRASIM encrypted backup (*.mrasim.enc)|*.mrasim.enc';$save.FileName=('MRASIM-'+[DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss')+'.mrasim.enc')
  if($save.ShowDialog() -eq 'OK'){
   $phrase=PasswordPrompt;$confirmation=PasswordPrompt
   if([Text.Encoding]::UTF8.GetByteCount($phrase) -lt 16 -or $phrase -cne $confirmation){throw 'Backup recovery passphrases must match and contain at least 16 bytes'}
   $secure=ConvertTo-SecureString $phrase -AsPlainText -Force;$phrase=$null;$confirmation=$null
   & "$PSScriptRoot\Local-Backup.ps1" -InstallRoot $root -DataRoot $data -Action Create -BackupFile $save.FileName -Passphrase $secure|Out-Null
   [Windows.Forms.MessageBox]::Show('Encrypted backup created. Preserve the recovery passphrase separately.')|Out-Null
  }
 }catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message)|Out-Null}finally{$phrase=$null;$confirmation=$null;$secure=$null}})
 $form.Controls.Add($backupButton)
 $scheduleButton=New-Object Windows.Forms.Button;$scheduleButton.Text='Schedule encrypted backup';$scheduleButton.SetBounds(20,175,240,35)
 $scheduleButton.Add_Click({try{
  $folder=New-Object Windows.Forms.FolderBrowserDialog
  if($folder.ShowDialog() -ne 'OK'){return}
  $when=Ask 'Daily local backup time (HH:mm)' '02:00'
  if(!$when){return}
  $phrase=PasswordPrompt;$confirmation=PasswordPrompt
  if([Text.Encoding]::UTF8.GetByteCount($phrase) -lt 16 -or $phrase -cne $confirmation){throw 'Recovery passphrases must match and contain at least 16 bytes'}
  $secure=ConvertTo-SecureString $phrase -AsPlainText -Force;$phrase=$null;$confirmation=$null
  & "$PSScriptRoot\Scheduled-Backup.ps1" -InstallRoot $root -DataRoot $data -Mode Configure -Destination $folder.SelectedPath -DailyAt $when -Passphrase $secure
  [Windows.Forms.MessageBox]::Show('Daily backup scheduled while Windows account is signed in and server is running. Keep recovery passphrase separately.')|Out-Null
 }catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message)|Out-Null}finally{$phrase=$null;$confirmation=$null;$secure=$null}})
 $form.Controls.Add($scheduleButton)
 $disableButton=New-Object Windows.Forms.Button;$disableButton.Text='Disable scheduled backup';$disableButton.SetBounds(20,220,240,35)
 $disableButton.Add_Click({try{if([Windows.Forms.MessageBox]::Show('Disable scheduled backups? Existing backups will be kept.','MRASIM','YesNo') -eq 'Yes'){& "$PSScriptRoot\Scheduled-Backup.ps1" -InstallRoot $root -DataRoot $data -Mode Disable}}catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message)|Out-Null}})
 $form.Controls.Add($disableButton)
 $stopButton=New-Object Windows.Forms.Button;$stopButton.Text='إيقاف الخادم بأمان للتحديث';$stopButton.SetBounds(20,265,300,35)
 $stopButton.Add_Click({try{
  if([Windows.Forms.MessageBox]::Show('أغلق جلسات العمل أولاً. هل تريد إيقاف الخدمات للتحديث؟','مراسيم','YesNo') -ne 'Yes'){return}
  # Prevent the standby worker from launching more refreshes during shutdown.
  if(Test-Path "$data\storage\standby-worker.json"){[IO.File]::WriteAllText("$data\storage\.standby-worker-stop",'Stopped for maintenance')}
  & "$PSScriptRoot\Stop-ManagedServer.ps1" -InstallRoot $root -DataRoot $data
  [void][Windows.Forms.MessageBox]::Show('تم إيقاف الخادم. يمكنك تشغيل المثبّت الجديد.')
  $form.Close()
 }catch{[void][Windows.Forms.MessageBox]::Show($_.Exception.Message,'مراسيم')}})
 $form.Controls.Add($stopButton);$form.ShowDialog()|Out-Null
 }catch{
 Close-StartupSplash $splash
 [Windows.Forms.MessageBox]::Show($_.Exception.Message,'مراسيم')|Out-Null
 exit 1
}finally{
 Close-StartupSplash $splash
}

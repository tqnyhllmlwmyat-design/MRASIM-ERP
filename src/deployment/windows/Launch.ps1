$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Windows.Forms;Add-Type -AssemblyName System.Drawing;Add-Type -AssemblyName Microsoft.VisualBasic
$root=(Resolve-Path "$PSScriptRoot\..\..").Path;$data=Join-Path $env:LOCALAPPDATA 'MRASIM';$settings="$data\installation.json"
function Ask($label,$default=''){[Microsoft.VisualBasic.Interaction]::InputBox($label,'MRASIM',$default)}
function PasswordPrompt{$f=New-Object Windows.Forms.Form;$f.Text='MRASIM - Owner password';$f.Width=380;$f.Height=170;$f.StartPosition='CenterScreen';$l=New-Object Windows.Forms.Label;$l.Text='Password (12+ characters)';$l.SetBounds(15,15,330,22);$t=New-Object Windows.Forms.TextBox;$t.UseSystemPasswordChar=$true;$t.SetBounds(15,42,330,25);$b=New-Object Windows.Forms.Button;$b.Text='OK';$b.SetBounds(245,78,100,30);$b.DialogResult='OK';$f.Controls.AddRange(@($l,$t,$b));$f.AcceptButton=$b;if($f.ShowDialog() -ne 'OK'){throw 'Cancelled'};return $t.Text}
try{
 if(!(Test-Path "$root\runtime\ready.json") -or !(Test-Path "$root\runtime\php\php.exe") -or !(Test-Path "$root\runtime\mysql\bin\mysqld.exe")){throw 'Runtime not prepared. Run MRASIM setup again and complete the prerequisite wizard.'}
 if(Test-Path "$data\recovery.pending"){throw 'Recovery incomplete. Preserve data and use recovery instructions.'}
 . "$PSScriptRoot\First-Run.ps1"
 $remoteFile="$data\connected-workstation.json";$journal="$data\first-run.pending.json"
 if(Test-Path $remoteFile){
  $remote=Get-Content -Raw -Encoding UTF8 $remoteFile|ConvertFrom-Json
  $url=Normalize-SetupUrl $remote.endpoint
  $s=Invoke-RestMethod ($url+'api.php?r=session') -TimeoutSec 20 -MaximumRedirection 0
  if(!$s.ok -or $s.data.org.id -ne $remote.orgId){throw 'هوية الخادم غير مطابقة لإعدادات الربط.'}
  Start-Process $url
  return
 }
 if(!(Test-Path $settings)){
  $prior=$null;if(Test-Path $journal){$prior=Get-Content -Raw -Encoding UTF8 $journal|ConvertFrom-Json}
  if(!$prior -and ((Test-Path "$data\database.dpapi") -or (Test-Path "$data\mysql-data"))){throw 'توجد قاعدة بيانات دون سجل إعداد. لن تُستبدل؛ استخدم الاستعادة.'}
  $v=Show-FirstRun $prior;if(!$v){return}
  New-Item -ItemType Directory -Force $data|Out-Null
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;& icacls $data /inheritance:r /grant:r "*$($sid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'|Out-Null;if($LASTEXITCODE -ne 0){throw 'فشل تأمين مجلد البيانات'}
  if($v.remote){
   if($prior -and (!$prior.remote -or $prior.endpoint -ne $v.endpoint)){throw 'لا تغيّر هوية عملية الربط غير المكتملة.'}
   $request=if($prior){[string]$prior.request_id}else{[guid]::NewGuid().ToString('N')}
   Write-SetupState $journal @{kind=$v.kind;mode=$v.mode;remote=$true;cloudNew=$v.cloudNew;endpoint=$v.endpoint;request_id=$request;name=$v.name;branch=$v.branch;owner=$v.owner;username=$v.username}
   [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
   $route='enroll.php';$requestBody=@{key=$v.key;request_id=$request}
   if($v.cloudNew){$route='cloud-setup.php';$requestBody.endpoint=$v.endpoint;$requestBody.name=$v.name;$requestBody.branch=$v.branch;$requestBody.owner=$v.owner;$requestBody.username=$v.username;$requestBody.password=$v.password}
   $body=$requestBody|ConvertTo-Json -Compress
   try{$r=Invoke-RestMethod ($v.endpoint+$route) -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 20 -MaximumRedirection 0}catch{throw 'تعذر استيراد إعدادات الربط. تحقق من الرابط والمفتاح وشهادة HTTPS. يمكنك إعادة المحاولة دون إنشاء مؤسسة أخرى.'}finally{$body=$null;$requestBody=$null;$v.key=$null;$v.password=$null;$v.confirm=$null}
   $p=$r.data;$expected=if($v.kind -eq 'BRANCH'){'BRANCH'}else{'ORG'}
   if(!$r.ok -or $p.unit_kind -ne $expected -or $p.org_id -notmatch '^[a-f0-9]{32}$' -or $p.unit_id -notmatch '^[a-f0-9]{32}$' -or $p.scope -ne 'CONNECTED_WORKSTATION' -or !$p.login_required){throw 'استجابة الربط غير مطابقة؛ لا توجد صلاحية دخول تلقائية.'}
   Write-SetupState $remoteFile @{endpoint=$v.endpoint;orgId=$p.org_id;orgName=$p.org_name;unitId=$p.unit_id;unitName=$p.unit_name;serverMode=$p.mode;requestedMode=$v.mode;kind=$p.unit_kind;scope=$p.scope}
   Remove-Item $journal -Force
   Start-Process $v.endpoint;return
  }
  $logo="$data\logo.png"
  if(!$prior){
   $im=[Drawing.Image]::FromFile($v.logo);try{$im.Save($logo,[Drawing.Imaging.ImageFormat]::Png)}finally{$im.Dispose()}
   Write-SetupState $journal @{kind=$v.kind;mode=$v.mode;remote=$false;name=$v.name;branch=$v.branch;owner=$v.owner;username=$v.username;endpoint=$v.endpoint;ip=$v.ip;logo=$logo;phase='PREPARED'}
  }elseif($prior.remote -or $prior.name -ne $v.name -or $prior.branch -ne $v.branch -or $prior.username -ne $v.username -or $prior.mode -ne $v.mode){throw 'بيانات الاستئناف لا تطابق سجل الإعداد.'}
  $init=!(Test-Path "$data\database.dpapi") -and !(Test-Path "$data\mysql-data")
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -Initialize:$init -DatabaseOnly
  $payload=@{name=$v.name;branch=$v.branch;owner=$v.owner;username=$v.username;password=$v.password;resume=[bool]$prior;mode=$v.mode;cloud_url=$v.endpoint}|ConvertTo-Json -Compress
  try{$result=& "$PSScriptRoot\Invoke-Provision.ps1" -InstallRoot $root -Payload $payload}finally{$v.password=$null;$v.confirm=$null;$payload=$null}
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data
  $org=($result|ConvertFrom-Json).id;$crt=[Security.Cryptography.X509Certificates.X509Certificate2]::new("$data\server.crt");$sha=[Security.Cryptography.SHA256]::Create();$pin=[Convert]::ToBase64String($sha.ComputeHash($crt.RawData))
  Write-SetupState $settings @{orgId=$org;name=$v.name;logo=$logo;endpoint="https://$($v.ip):43790/";pin=$pin;nextVersion=1;requestedMode=$v.mode;activeMode='LOCAL'}
  Remove-Item $journal -Force
 }else{& "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data}
 try{& "$PSScriptRoot\Discovery.ps1" -Settings $settings}catch{[Windows.Forms.MessageBox]::Show('Local discovery unavailable: '+$_.Exception.Message)|Out-Null}
 # Start the configured standby worker only after the managed server is available.
 $worker="$data\storage\standby-worker.json"
 if((Test-Path $worker -PathType Leaf) -and !(Test-Path "$data\storage\.migration-quarantine") -and !(Test-Path "$data\storage\.standby-worker-stop")){
  Start-Process "$root\runtime\php\php.exe" -ArgumentList @('"'+"$root\bin\standby-worker.php"+'"','loop','"'+$worker+'"') -WindowStyle Hidden
 }
 Start-Process 'http://127.0.0.1:43789/'
 $form=New-Object Windows.Forms.Form;$form.Text='MRASIM';$form.Width=460;$form.Height=415;$form.StartPosition='CenterScreen';$label=New-Object Windows.Forms.Label;$label.Text='MRASIM server is running. Export an Android APK when needed.';$label.SetBounds(20,20,410,45);$form.Controls.Add($label)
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
}catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message,'MRASIM error')|Out-Null;exit 1}

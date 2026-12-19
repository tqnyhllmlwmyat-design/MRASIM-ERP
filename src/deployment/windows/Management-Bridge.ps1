param([ValidateSet('status','export','backup','schedule','disable','stop')][string]$Action='status',[string]$DataRoot)
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class MrasimManagementHandles {
 [DllImport("kernel32.dll")] public static extern IntPtr GetStdHandle(int id);
 [DllImport("kernel32.dll")] public static extern bool SetHandleInformation(IntPtr handle,uint mask,uint flags);
}
'@
foreach($streamId in @(-10,-11,-12)){
 $handle=[MrasimManagementHandles]::GetStdHandle($streamId)
 if($handle -ne [IntPtr]::Zero -and $handle -ne [IntPtr]::new(-1)){[void][MrasimManagementHandles]::SetHandleInformation($handle,1,0)}
}
$root=(Resolve-Path "$PSScriptRoot\..\..").Path
$data=if($DataRoot){[IO.Path]::GetFullPath($DataRoot)}else{Join-Path $env:LOCALAPPDATA 'MRASIM'}
function Send($v){[Console]::WriteLine(($v|ConvertTo-Json -Depth 8 -Compress))}
try {
 $reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.UTF8Encoding]::new($false),$true)
 try{$raw=$reader.ReadToEnd().Trim([char]0xFEFF)}finally{$reader.Dispose()}
 if([Text.Encoding]::UTF8.GetByteCount($raw) -gt 16384){throw 'بيانات الطلب أكبر من الحد المسموح.'}
 $p=if($raw){$raw|ConvertFrom-Json}else{@{}}
 $settings=Join-Path $data 'installation.json'
 if(!(Test-Path $settings -PathType Leaf)){throw 'أكمل تهيئة المؤسسة أولاً.'}
 $desktop=[Environment]::GetFolderPath('Desktop')
 if($Action -eq 'status'){
  $c=Get-Content -Raw -Encoding UTF8 $settings|ConvertFrom-Json
  Send @{kind='result';data=@{name=$c.name;destination=(Join-Path $desktop 'MRASIM_Exports');scheduled=(Test-Path (Join-Path $data 'backup-schedule.json'));endpoint=$c.endpoint}}
  exit 0
 }
 if($Action -in @('export','backup','schedule')){
  if(!$p.destination -or ![IO.Path]::IsPathRooted([string]$p.destination)){throw 'أدخل مسار مجلد كامل لحفظ الملفات.'}
  $dest=[IO.Path]::GetFullPath([string]$p.destination)
  foreach($forbidden in @($root,$data)){
   if($dest.Equals($forbidden,[StringComparison]::OrdinalIgnoreCase) -or $dest.StartsWith($forbidden+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'اختر مجلداً خارج ملفات البرنامج والبيانات الحية.'}
  }
  New-Item -ItemType Directory -Force $dest|Out-Null
 }
 if($Action -in @('backup','schedule')){
  if([string]$p.passphrase -cne [string]$p.confirm -or [Text.Encoding]::UTF8.GetByteCount([string]$p.passphrase) -lt 16){throw 'عبارتا الاستعادة يجب أن تتطابقا وألا تقل عن 16 بايت.'}
  $secure=ConvertTo-SecureString ([string]$p.passphrase) -AsPlainText -Force
 }
 Send @{kind='progress';message='بدأت العملية الفعلية. لا تغلق نافذة مراسيم.'}
 switch($Action){
  'export' {
   $file=Join-Path $dest ('MRASIM-'+[DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss')+'.apk')
   & "$PSScriptRoot\Export-Android.ps1" -InstallRoot $root -Settings $settings -Destination $file | Out-Null
   if(!(Test-Path $file -PathType Leaf)){throw 'لم ينتج ملف التطبيق.'}
  }
  'backup' {
   $file=Join-Path $dest ('MRASIM-'+[DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss')+'.mrasim.enc')
   & "$PSScriptRoot\Local-Backup.ps1" -InstallRoot $root -DataRoot $data -Action Create -BackupFile $file -Passphrase $secure | Out-Null
  }
  'schedule' {& "$PSScriptRoot\Scheduled-Backup.ps1" -InstallRoot $root -DataRoot $data -Mode Configure -Destination $dest -DailyAt ([string]$p.time) -Passphrase $secure | Out-Null}
  'disable' {& "$PSScriptRoot\Scheduled-Backup.ps1" -InstallRoot $root -DataRoot $data -Mode Disable | Out-Null}
  'stop' {
   if(!$p.confirmStop){throw 'أكد إغلاق جلسات العمل أولاً.'}
   if(Test-Path "$data\storage\standby-worker.json"){[IO.File]::WriteAllText("$data\storage\.standby-worker-stop",'Stopped for maintenance')}
   & "$PSScriptRoot\Stop-ManagedServer.ps1" -InstallRoot $root -DataRoot $data | Out-Null
  }
 }
 $hash=if($file){(Get-FileHash $file -Algorithm SHA256).Hash}else{$null}
 Send @{kind='result';data=@{completed=$true;file=$file;sha256=$hash;action=$Action}}
}catch{Send @{kind='error';message=$_.Exception.Message};exit 1}
finally{$raw=$null;$p=$null;if($secure){$secure.Dispose()}}

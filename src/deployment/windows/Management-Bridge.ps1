param([ValidateSet('status','export','backup','extract','schedule','disable','stop','renew-branch')][string]$Action='status',[string]$DataRoot)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
. "$PSScriptRoot\Runtime-FileSha256.ps1"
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
function Convert-MrasimExportTargets([string]$json) {
 $parsedTargets=ConvertFrom-Json -InputObject $json
 $targets=@(foreach($entry in $parsedTargets){
  if(!$entry.id -or !$entry.kind -or !$entry.name -or $entry.id -is [Array] -or $entry.kind -is [Array]){throw "Invalid Android export target record"}
  [pscustomobject]@{id=[string]$entry.id;kind=[string]$entry.kind;name=[string]$entry.name;unitId=[string]$entry.unitId}
 })
 return ,$targets
}

try {
 $reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.UTF8Encoding]::new($false),$true)
 try{$raw=$reader.ReadToEnd().Trim([char]0xFEFF)}finally{$reader.Dispose()}
 if([Text.Encoding]::UTF8.GetByteCount($raw) -gt 786432){throw 'بيانات الطلب أكبر من الحد المسموح.'}
 $p=if($raw){$raw|ConvertFrom-Json}else{@{}}
 $settings=Join-Path $data 'installation.json'
 if(!(Test-Path $settings -PathType Leaf)){throw 'أكمل تهيئة المؤسسة أولاً.'}
 $profile=Get-Content -Raw -Encoding UTF8 $settings|ConvertFrom-Json
 $independentBranch=($profile.independentBranch -is [bool] -and $profile.independentBranch)
 $distributedRuntime=$independentBranch -or (Test-Path -LiteralPath "$data\storage\branch-runtime.json")
 $branchRuntimeReady=$true
 if($Action -eq 'renew-branch'){
  if(!$independentBranch -or !$distributedRuntime -or !(Test-Path -LiteralPath "$data\storage\branch-release-complete.json" -PathType Leaf) -or ![string]::Equals([IO.Path]::GetFullPath($data),(Join-Path $env:LOCALAPPDATA 'MRASIM'),[StringComparison]::OrdinalIgnoreCase) -or (Test-Path "$data\branch-seed.pending") -or (Test-Path "$data\recovery.pending") -or @($p.PSObject.Properties).Count -ne 0){throw 'إدارة التفويض متاحة للفرع المستقل المنشور فقط.'}
  $tool=Join-Path $PSScriptRoot 'Renew-BranchLease.ps1'
  if(!(Test-Path -LiteralPath $tool -PathType Leaf)){throw 'تعذر العثور على معالج تجديد تفويض الفرع.'}
  Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
  Start-Process "$PSHOME\powershell.exe" -ArgumentList @('-NoProfile','-STA','-WindowStyle','Hidden','-ExecutionPolicy','RemoteSigned','-File',('"'+$tool+'"')) -WindowStyle Hidden
  Send @{kind='result';data=@{action='renew-branch';opened=$true}};exit 0
 }
 if($distributedRuntime -and $Action -in @('backup','schedule')){throw 'لا يمكن استخدام النسخ التقليدي لخادم مستقل قبل اعتماد مسار استعادة مرجعية آمن.'}

 $desktop=[Environment]::GetFolderPath('Desktop')
 $targets=@();$file=$null;$restoreFolder=$null;$secure=$null;$temporaryLogo=$null
 if($Action -in @('status','export')){
  Remove-Item Env:MRASIM_APP_KEY -ErrorAction SilentlyContinue
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -DatabaseOnly | Out-Null
  $c=Get-Content -Raw -Encoding UTF8 $settings|ConvertFrom-Json
  $targetJson=& "$root\runtime\php\php.exe" "$root\bin\android-targets.php" ([string]$c.orgId)
  if($LASTEXITCODE -ne 0){
   if($Action -eq 'status' -and $distributedRuntime){$branchRuntimeReady=$false;$targets=@()}
   else{throw 'تعذر قراءة القاعات والفروع للتصدير؛ تحقق من مرجعية الخادم.'}
  }else{$targets=Convert-MrasimExportTargets ($targetJson -join "`n")}
 }
 if($Action -eq 'status'){
  $c=Get-Content -Raw -Encoding UTF8 $settings|ConvertFrom-Json
  Send @{kind='result';data=@{name=$c.name;targets=$targets;destination=(Join-Path $desktop 'MRASIM_Exports');scheduled=(Test-Path (Join-Path $data 'backup-schedule.json'));endpoint=$c.endpoint;independentBranch=$independentBranch;distributedRuntime=[bool]$distributedRuntime;branchRuntimeReady=[bool]$branchRuntimeReady}}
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
 if($Action -in @('backup','extract','schedule')){
  if([string]$p.passphrase -cne [string]$p.confirm -or [Text.Encoding]::UTF8.GetByteCount([string]$p.passphrase) -lt 16){throw 'عبارتا الاستعادة يجب أن تتطابقا وألا تقل عن 16 بايت.'}
  $secure=ConvertTo-SecureString ([string]$p.passphrase) -AsPlainText -Force
 }
 Send @{kind='progress';message='بدأت العملية الفعلية. لا تغلق نافذة مراسيم.'}
 switch($Action){
  'export' {
   $targetKind=if($p.targetKind){[string]$p.targetKind}else{'ORG'}
   $targetId=if($p.targetId){[string]$p.targetId}else{[string]$c.orgId}
   $target=@($targets|Where-Object {$_.id -ceq $targetId -and $_.kind -ceq $targetKind})
   if($target.Count -ne 1){throw 'اختر مركزاً أو فرعاً أو قاعة نشطة صالحة.'}
   $logo=$null
   if($p.logoData){
    if([string]$p.logoData -notmatch '^data:image/png;base64,([A-Za-z0-9+/=]+)$'){throw 'صيغة الشعار غير صالحة.'}
    $bytes=[Convert]::FromBase64String($Matches[1]);if($bytes.Length -gt 524288){throw 'الشعار المعالج أكبر من الحد المسموح.'}
    $temporaryLogo=Join-Path $data ('android-logo-'+[guid]::NewGuid().ToString('N')+'.png')
    [IO.File]::WriteAllBytes($temporaryLogo,$bytes);$logo=$temporaryLogo
   }
   $safeName=[regex]::Replace([string]$target[0].name,'[<>:"/\\|?*\x00-\x1f]','_').Trim().TrimEnd('.')
   if(!$safeName){$safeName='MRASIM'};if($safeName.Length -gt 70){$safeName=$safeName.Substring(0,70)}
   $file=Join-Path $dest ($safeName+'-'+$targetId.Substring(0,8)+'-'+[guid]::NewGuid().ToString('N').Substring(0,8)+'.apk')
   & "$PSScriptRoot\Export-Android.ps1" -InstallRoot $root -Settings $settings -Destination $file -TargetKind $targetKind -TargetId $targetId -TargetName ([string]$target[0].name) -Logo $logo | Out-Null
   if(!(Test-Path $file -PathType Leaf)){throw 'لم ينتج ملف التطبيق.'}
  }
  'backup' {
   $file=Join-Path $dest ('MRASIM-'+[DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss')+'.mrasim.enc')
   & "$PSScriptRoot\Local-Backup.ps1" -InstallRoot $root -DataRoot $data -Action Create -BackupFile $file -Passphrase $secure | Out-Null
  }
  'extract' {
   if(!$p.backupSource -or ![IO.Path]::IsPathRooted([string]$p.backupSource)){throw 'أدخل المسار المطلق للنسخة المشفرة.'}
   $source=[IO.Path]::GetFullPath([string]$p.backupSource)
   $item=Get-Item -LiteralPath $source -ErrorAction Stop
   if($item.PSIsContainer -or $source -notmatch '\.mrasim\.enc$' -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'اختر ملف نسخة مراسيم مشفرة صالحاً.'}
   $restoreName='restore-ui-'+[guid]::NewGuid().ToString('N')
   & "$PSScriptRoot\Local-Backup.ps1" -InstallRoot $root -DataRoot $data -Action Extract -BackupFile $source -RestoreName $restoreName -Passphrase $secure | Out-Null
   $restoreFolder=Join-Path $data $restoreName
   if(!(Test-Path (Join-Path $restoreFolder 'database.sql') -PathType Leaf)){throw 'لم تكتمل عملية استخراج بيانات الاستعادة.'}
  }
  'schedule' {& "$PSScriptRoot\Scheduled-Backup.ps1" -InstallRoot $root -DataRoot $data -Mode Configure -Destination $dest -DailyAt ([string]$p.time) -Passphrase $secure | Out-Null}
  'disable' {& "$PSScriptRoot\Scheduled-Backup.ps1" -InstallRoot $root -DataRoot $data -Mode Disable | Out-Null}
  'stop' {
   if(!$p.confirmStop){throw 'أكد إغلاق جلسات العمل أولاً.'}
   if(Test-Path "$data\storage\standby-worker.json"){[IO.File]::WriteAllText("$data\storage\.standby-worker-stop",'Stopped for maintenance')}
   & "$PSScriptRoot\Stop-ManagedServer.ps1" -InstallRoot $root -DataRoot $data | Out-Null
  }
 }
 $hash=if($file){(Get-MrasimRuntimeFileSha256 -LiteralPath $file)}else{$null}
 Send @{kind='result';data=@{completed=$true;file=$file;restoreFolder=$restoreFolder;sha256=$hash;action=$Action}}
}catch{Send @{kind='error';message=$_.Exception.Message};exit 1}
finally{if($temporaryLogo){Remove-Item -LiteralPath $temporaryLogo -ErrorAction SilentlyContinue};$raw=$null;$p=$null;if($secure){$secure.Dispose()}}

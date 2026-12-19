param([ValidateSet('status','provision')][string]$Action='status',[string]$DataRoot)
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$root=(Resolve-Path "$PSScriptRoot\..\..").Path
$data=if($DataRoot){[IO.Path]::GetFullPath($DataRoot)}else{Join-Path $env:LOCALAPPDATA 'MRASIM'}
. "$PSScriptRoot\First-Run.ps1"
# Long-lived server children must not inherit the RPC transport handles.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class MrasimPipeHandles {
 [DllImport("kernel32.dll")] public static extern IntPtr GetStdHandle(int id);
 [DllImport("kernel32.dll")] public static extern bool SetHandleInformation(IntPtr handle,uint mask,uint flags);
}
'@
foreach($streamId in @(-10,-11,-12)){
 $handle=[MrasimPipeHandles]::GetStdHandle($streamId)
 if($handle -ne [IntPtr]::Zero -and $handle -ne [IntPtr]::new(-1)){[void][MrasimPipeHandles]::SetHandleInformation($handle,1,0)}
}
function Send-Bridge($value) { [Console]::WriteLine(($value|ConvertTo-Json -Compress -Depth 12)) }
try {
 if($Action -eq 'status') {
  $prior=$null
  if(Test-Path "$data\first-run.pending.json"){$prior=Get-Content -Raw -Encoding UTF8 "$data\first-run.pending.json"|ConvertFrom-Json}
  $ready=Test-Path "$root\runtime\ready.json" -PathType Leaf
  $disk=Get-PSDrive -Name ([IO.Path]::GetPathRoot($data).Substring(0,1))
  Send-Bridge @{kind='result';data=@{runtimeReady=$ready;addresses=@(Get-SetupAddresses);configured=(Test-Path "$data\installation.json");prior=$prior;windows=[Environment]::OSVersion.VersionString;powershell=$PSVersionTable.PSVersion.ToString();freeBytes=$disk.Free}}
  exit 0
 }
 $reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.UTF8Encoding]::new($false),$true)
 try{$raw=$reader.ReadToEnd().Trim([char]0xFEFF)}finally{$reader.Dispose()}
 if([Text.Encoding]::UTF8.GetByteCount($raw) -gt 1000000){throw 'حجم بيانات الإعداد يتجاوز الحد المسموح.'}
 $p=$raw|ConvertFrom-Json
 $v=@{kind=[string]$p.kind;mode=[string]$p.mode;remote=([string]$p.kind -eq 'BRANCH' -or [string]$p.mode -eq 'CLOUD');cloudNew=[bool]$p.cloudNew;ip=[string]$p.ip;endpoint=[string]$p.endpoint;key=[string]$p.key;name=[string]$p.name;branch=[string]$p.branch;owner=[string]$p.owner;username=[string]$p.username;password=[string]$p.password;confirm=[string]$p.confirm;logo='';modules=@{customers=[bool]$p.customers;suppliers=[bool]$p.suppliers}}
 Confirm-SetupData $v
 $v.city=[string]$p.city
 if($v.city.Length -gt 250){throw 'اسم المدينة أطول من الحد المسموح.'}
 if($p.logo) {
  if([string]$p.logo -notmatch '^data:image/(png|jpeg|webp);base64,([a-zA-Z0-9+/=]+)$'){throw 'صيغة الشعار غير صالحة.'}
  $bytes=[Convert]::FromBase64String($Matches[2])
  if($bytes.Length -gt 500000){throw 'حجم الشعار يتجاوز 500 كيلوبايت.'}
  New-Item -ItemType Directory -Force $data|Out-Null
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  & icacls $data /inheritance:r /grant:r "*$($sid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'|Out-Null
  if($LASTEXITCODE -ne 0){throw 'تعذر حماية مجلد إعداد مراسيم.'}
  $stream=[IO.MemoryStream]::new($bytes,$false)
  try {
   $image=[Drawing.Image]::FromStream($stream)
   try {
    if($image.Width -gt 4096 -or $image.Height -gt 4096){throw 'أبعاد الشعار أكبر من الحد المسموح.'}
    $v.logo=Join-Path $data 'setup-logo.png'
    $image.Save($v.logo,[Drawing.Imaging.ImageFormat]::Png)
   }finally{$image.Dispose()}
  }finally{$stream.Dispose()}
 }
 & "$PSScriptRoot\Complete-Setup.ps1" -InstallRoot $root -DataRoot $data -Setup $v | ForEach-Object {
  if($_.Kind -eq 'Progress'){Send-Bridge @{kind='progress';stage=$_.Stage;message=$_.Message}}
  elseif($_.Kind -eq 'Complete'){Send-Bridge @{kind='result';data=$_.Result}}
 }
}catch {
 Send-Bridge @{kind='error';message=$_.Exception.Message}
 exit 1
}finally {
 $raw=$null;$p=$null
 if($v){$v.password=$null;$v.confirm=$null;$v.key=$null}
}

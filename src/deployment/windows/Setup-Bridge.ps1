param([ValidateSet('status','provision','prepare-branch','preflight-branch-seed','import-branch-seed','staged-branch-status','credential-prepare','credential-inspect','credential-stage','binding-stage','grant-stage','physical-binding-request','acceptance-stage','acceptance-current','activation-preflight','activation-commit','activation-status','release-preflight','release-commit')][string]$Action='status',[string]$DataRoot)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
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
# The staged node identity is separate from the database and setup WebView profile.
$defaultData=[IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'MRASIM'))
$identityDir=Join-Path $env:LOCALAPPDATA 'MRASIM-BranchIdentity'
$publicFile=Join-Path $identityDir 'public-identity.json'
$mutex=$null;$locked=$false
function NodeId($value){return ($value -is [string] -and $value -cmatch '\A[a-f0-9]{32}\z')}
function PublicBytes($value,[int]$length){
 if($value -isnot [string]){return $false}
 try{$bytes=[Convert]::FromBase64String($value);return ($bytes.Length -eq $length -and [Convert]::ToBase64String($bytes) -ceq $value)}catch{return $false}
}
function Confirm-PublicIdentity($identity){
 $fields=@($identity.PSObject.Properties.Name|Sort-Object)
 if(($fields -join ',') -cne 'branch,node,org,proof,public_key' -or !(NodeId $identity.org) -or !(NodeId $identity.branch) -or !(NodeId $identity.node) -or !(PublicBytes $identity.public_key 32) -or !(PublicBytes $identity.proof 64)){throw 'Invalid public identity'}
 return @{org=$identity.org;branch=$identity.branch;node=$identity.node;public_key=$identity.public_key;proof=$identity.proof}
}
function Get-PublicIdentity {
 if(!(Test-Path -LiteralPath $identityDir -PathType Container) -or ((Get-Item -LiteralPath $identityDir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){return $null}
 if(!(Test-Path -LiteralPath $publicFile -PathType Leaf) -or ((Get-Item -LiteralPath $publicFile -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-Item -LiteralPath $publicFile).Length -gt 4096){return $null}
 try{return Confirm-PublicIdentity (Get-Content -LiteralPath $publicFile -Raw -Encoding UTF8|ConvertFrom-Json)}catch{return $null}
}
function ExistingPath([string]$path) {
 try{[void](Get-Item -LiteralPath $path -Force -ErrorAction Stop);return $true}
 catch [System.Management.Automation.ItemNotFoundException]{return $false}
}
function IdentityExists {return (ExistingPath $identityDir)}
function FreshEligible {return ($data -ieq $defaultData -and (Test-Path "$root\runtime\ready.json" -PathType Leaf) -and !(ExistingPath $data) -and !(IdentityExists))}
function Prepare-BranchIdentity($payload){
 if((@($payload.PSObject.Properties.Name|Sort-Object) -join ',') -cne 'branchId,orgId' -or !(NodeId $payload.orgId) -or !(NodeId $payload.branchId)){throw 'Invalid pairing identifiers'}
 if(!(FreshEligible)){throw 'Fresh eligible profile required'}
 $parent=Get-Item -LiteralPath $env:LOCALAPPDATA -Force
 if($parent.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse profile rejected'}
 # Build the protected directory DACL at creation time, before writing any secret.
 $acl=[Security.AccessControl.DirectorySecurity]::new()
 $acl.SetAccessRuleProtection($true,$false)
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
 foreach($identity in @($sid,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'),[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))){
  $rule=[Security.AccessControl.FileSystemAccessRule]::new($identity,[Security.AccessControl.FileSystemRights]::FullControl,[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit',[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow)
  $acl.AddAccessRule($rule)
 }
 [void][IO.Directory]::CreateDirectory($identityDir,$acl)
 $actual=Get-Acl -LiteralPath $identityDir
 if(!$actual.AreAccessRulesProtected -or ((Get-Item -LiteralPath $identityDir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Private directory protection failed'}
 $allowed=@($sid.Value,'S-1-5-18','S-1-5-32-544')
 if(@($actual.Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed}).Count){throw 'Unexpected private directory access'}
 # Existing CLI exclusively creates the private file. It prints only the signed public proof.
 $output=& "$root\runtime\php\php.exe" "$root\bin\prepare-branch-node.php" $payload.orgId $payload.branchId $identityDir 2>$null
 if($LASTEXITCODE -ne 0){throw 'Identity generation failed'}
 $public=($output -join '')|ConvertFrom-Json
 if((@($public.PSObject.Properties.Name|Sort-Object) -join ',') -cne 'branch,node,proof,public_key' -or $public.branch -cne $payload.branchId){throw 'Identity response mismatch'}
 $public|Add-Member -NotePropertyName org -NotePropertyValue $payload.orgId
 $safe=Confirm-PublicIdentity $public
 # Atomic public proof publication, no overwrite even after a partial failure.
 $temp=Join-Path $identityDir ([guid]::NewGuid().ToString('N')+'.tmp')
 [IO.File]::WriteAllText($temp,($safe|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
 [IO.File]::Move($temp,$publicFile)
 return $safe
}

. "$PSScriptRoot\Branch-Seed-Stage.ps1"
. "$PSScriptRoot\Branch-Staged-Actions.ps1"
. "$PSScriptRoot\Branch-Local-Activation.ps1"
. "$PSScriptRoot\Branch-Release.ps1"
try {
 if($Action -eq 'status') {
  $prior=$null
  if(Test-Path "$data\first-run.pending.json"){$prior=Get-Content -Raw -Encoding UTF8 "$data\first-run.pending.json"|ConvertFrom-Json}
  $ready=Test-Path "$root\runtime\ready.json" -PathType Leaf
  $disk=Get-PSDrive -Name ([IO.Path]::GetPathRoot($data).Substring(0,1))
  $prepared=Get-PublicIdentity
  $branchSeed=Get-SeedStatus $prepared
  $repair=Get-ReleaseRepairStatus $prepared
  if($repair){$branchSeed=@{state='IMPORTED';result=$repair.summary}}
  $branchPending=(Test-Path "$data\branch-seed.pending") -or ((ExistingPath "$data\storage\branch-release.json") -and !(ExistingPath "$data\storage\branch-release-complete.json"))
  Send-Bridge @{kind='result';data=@{runtimeReady=$ready;addresses=@(Get-SetupAddresses);branchReleaseAddresses=@(Get-BranchReleaseAddresses);branchReleaseRepair=[bool]$repair;branchReleaseIp=if($repair){$repair.localIp}else{''};configured=(!$branchPending -and ((Test-Path "$data\installation.json") -or (Test-Path "$data\connected-workstation.json")));branchSeedState=$branchSeed.state;branchSeedResult=$branchSeed.result;branchPreparationEligible=(FreshEligible);preparedBranchIdentity=$prepared;branchPreparationBlocked=(((IdentityExists) -or $branchPending) -and !$prepared);prior=$prior;windows=[Environment]::OSVersion.VersionString;powershell=$PSVersionTable.PSVersion.ToString();freeBytes=$disk.Free}}
  exit 0
 }
 $reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.UTF8Encoding]::new($false),$true)
 try{$raw=$reader.ReadToEnd().Trim([char]0xFEFF)}finally{$reader.Dispose()}
 if([Text.Encoding]::UTF8.GetByteCount($raw) -gt 1000000){throw 'حجم بيانات الإعداد يتجاوز الحد المسموح.'}
 $p=$raw|ConvertFrom-Json
 # Serialize first-run operations across windows for this Windows user.
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 $mutex=[Threading.Mutex]::new($false,('Global\MRASIM-FirstRun-'+$sid))
 try{$locked=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$locked=$true}
 if(!$locked){throw 'توجد عملية إعداد قيد التنفيذ.'}
 if($Action -eq 'prepare-branch'){
  try{$safe=Prepare-BranchIdentity $p;Send-Bridge @{kind='result';data=$safe}}
  catch{Send-Bridge @{kind='error';message='تعذر إعداد هوية الفرع. تحقق من المعرّفين ومن كون الجهاز جديدًا. لم تستبدل أي هوية محفوظة.'};exit 1}
  exit 0
 }
 if($Action -eq 'preflight-branch-seed' -or $Action -eq 'import-branch-seed'){
  $script:seedStage='preflight'
  try{
   if($Action -eq 'preflight-branch-seed'){
    $payload=Confirm-SeedRequest $p
    $safe=Confirm-SeedSummary (Invoke-SeedPhp preflight $payload) (Get-PublicIdentity) $payload.seedSha256
   }else{$safe=Import-BranchSeed $p}
   Send-Bridge @{kind='result';data=$safe}
  }catch{
   Send-Bridge @{kind='error';message=('تعذر التحقق أو الاستيراد الآمن للحزمة ('+$script:seedStage+'). لا تستبدل أي بيانات محفوظة.')}
   exit 1
  }
  exit 0
 }
 if($Action -in @('staged-branch-status','credential-prepare','credential-inspect','credential-stage','binding-stage','grant-stage','physical-binding-request','acceptance-stage','acceptance-current')){
  try{$safe=Invoke-StagedBranchAction $Action $p;Send-Bridge @{kind='result';data=$safe}}
  catch{Send-Bridge @{kind='error';message='تعذر إتمام إعداد الفرع المحجوز. تحقق من الهوية والتوقيع والبصمة والصلاحيات المعلقة. لم تُفعّل خدمات النظام.'};exit 1}
  exit 0
 }
 if($Action -in @('activation-preflight','activation-commit','activation-status')){
  try{$safe=Invoke-LocalActivationAction $Action $p;Send-Bridge @{kind='result';data=$safe}}
  catch{
   $diagnostic='ACTIVATION_STAGE '+$script:activationStep
   if($_.Exception.Message -match '\AACTIVATION_REJECTED [a-z-]+ [A-Za-z0-9_.-]+:[0-9]+ [A-Za-z_]+\z'){$diagnostic=$_.Exception.Message}
   Send-Bridge @{kind='error';message='تعذر إتمام تحقق أو تسجيل التفعيل المحلي. ما زال الخادم محجوزًا؛ لا تستبدل الهوية أو الملفات المحفوظة.';diagnostic=$diagnostic};exit 1
  }
  exit 0
 }
 if($Action -in @('release-preflight','release-commit')){
  try{$safe=Invoke-BranchReleaseAction $Action $p;Send-Bridge @{kind='result';data=$safe}}
  catch{
   $diagnostic='RELEASE_STAGE '+$script:releaseStep
   if($_.Exception.Message -match '\AACTIVATION_REJECTED [a-z-]+ [A-Za-z0-9_.-]+:[0-9]+ [A-Za-z_]+\z'){$diagnostic=$_.Exception.Message}
   Send-Bridge @{kind='error';message='تعذر نشر الفرع وتشغيله بشكل آمن. احتفظ بملفات الهوية؛ أعد التحقق من نفس الترخيص والعنوان لإكمال العملية المحجوزة.';diagnostic=$diagnostic};exit 1
  }
  exit 0
 }
 if((IdentityExists) -or (Test-Path "$data\branch-seed.pending")){throw 'هوية فرع محفوظة. لا يمكن تهيئة مؤسسة أخرى على هذا الجهاز.'}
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
 if($mutex){if($locked){$mutex.ReleaseMutex()};$mutex.Dispose()}
 $raw=$null;$p=$null
 if($v){$v.password=$null;$v.confirm=$null;$v.key=$null}
}

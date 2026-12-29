param(
    [Parameter(Mandatory=$true)][string]$InstallRoot,
    [Parameter(Mandatory=$true)][string]$DataRoot,
    [Parameter(Mandatory=$true)][hashtable]$Setup,
    [string]$OutputDirectory
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
. "$PSScriptRoot\First-Run.ps1"
$root=$InstallRoot
$data=$DataRoot
$v=$Setup
$settings=Join-Path $data 'installation.json'
$remoteFile=Join-Path $data 'connected-workstation.json'
$journal=Join-Path $data 'first-run.pending.json'
$prior=if(Test-Path $journal){Get-Content -Raw -Encoding UTF8 $journal | ConvertFrom-Json}else{$null}
if(!$prior -and !(Test-Path $settings) -and !$v.remote -and ((Test-Path "$data\database.dpapi") -or (Test-Path "$data\mysql-data"))){throw 'توجد قاعدة بيانات دون سجل إعداد. استخدم مسار الاستعادة.'}

function Write-SetupProgress([string]$Stage,[string]$Message) {
    [pscustomobject]@{Kind='Progress';Stage=$Stage;Message=$Message}
}

function Complete-Installation {
  Write-SetupProgress 'prepare' 'تجهيز مجلد بيانات المؤسسة وتأمينه…'
  New-Item -ItemType Directory -Force $data|Out-Null
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;& icacls $data /inheritance:r /grant:r "*$($sid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'|Out-Null;if($LASTEXITCODE -ne 0){throw 'فشل تأمين مجلد البيانات'}
  if($v.remote){
   if($prior -and (!$prior.remote -or $prior.endpoint -ne $v.endpoint)){throw 'لا تغيّر هوية عملية الربط غير المكتملة.'}
   $request=if($prior){[string]$prior.request_id}else{[guid]::NewGuid().ToString('N')}
   Write-SetupState $journal @{kind=$v.kind;mode=$v.mode;remote=$true;cloudNew=$v.cloudNew;endpoint=$v.endpoint;request_id=$request;name=$v.name;branch=$v.branch;owner=$v.owner;username=$v.username;customers=[bool]$v.modules.customers;suppliers=[bool]$v.modules.suppliers}
   [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
   $route='enroll.php';$requestBody=@{key=$v.key;request_id=$request}
   if($v.cloudNew){
    $route='cloud-setup.php'
    $requestBody+=@{endpoint=$v.endpoint;name=$v.name;branch=$v.branch;owner=$v.owner;username=$v.username;password=$v.password;modules=$v.modules;force_password=$true}
   }
   Write-SetupProgress 'link' 'التحقق من مفتاح الربط وهوية الخادم…'
   $body=$requestBody|ConvertTo-Json -Compress
   try{$r=Invoke-RestMethod ($v.endpoint+$route) -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 20 -MaximumRedirection 0}catch{throw 'تعذر استيراد إعدادات الربط. تحقق من الرابط والمفتاح وشهادة HTTPS. يمكنك إعادة المحاولة دون إنشاء مؤسسة أخرى.'}finally{$body=$null;$requestBody=$null;$v.key=$null;$v.password=$null;$v.confirm=$null}
   $p=$r.data;$expected=if($v.kind -eq 'BRANCH'){'BRANCH'}else{'ORG'}
   if(!$r.ok -or $p.unit_kind -ne $expected -or $p.org_id -notmatch '^[a-f0-9]{32}$' -or $p.unit_id -notmatch '^[a-f0-9]{32}$' -or $p.scope -ne 'CONNECTED_WORKSTATION' -or !$p.login_required){throw 'استجابة الربط غير مطابقة؛ لا توجد صلاحية دخول تلقائية.'}
   Write-SetupProgress 'save-link' 'حفظ إعدادات الاتصال بالخادم…'
   Write-SetupState $remoteFile @{endpoint=$v.endpoint;orgId=$p.org_id;orgName=$p.org_name;unitId=$p.unit_id;unitName=$p.unit_name;serverMode=$p.mode;requestedMode=$v.mode;kind=$p.unit_kind;scope=$p.scope}
   Remove-Item $journal -Force
   return @{login_url=($v.endpoint+'#/login?mode=staff');apk='';mode=$p.mode;remote=$true;name=$p.org_name;branch=$p.unit_name}
  }
  if(!(Test-Path $settings)){
  $logo="$data\logo.png"
  if(!$prior){
   $image=if($v.logo){$v.logo}else{"$root\public\icons\icon-512.png"}
   $im=[Drawing.Image]::FromFile($image);try{$im.Save($logo,[Drawing.Imaging.ImageFormat]::Png)}finally{$im.Dispose()}
   Write-SetupState $journal @{kind=$v.kind;mode=$v.mode;remote=$false;name=$v.name;branch=$v.branch;city=[string]$v.city;owner=$v.owner;username=$v.username;endpoint=$v.endpoint;ip=$v.ip;logo=$logo;customers=[bool]$v.modules.customers;suppliers=[bool]$v.modules.suppliers;phase='PREPARED'}
  }elseif($prior.remote -or $prior.name -ne $v.name -or $prior.branch -ne $v.branch -or $prior.username -ne $v.username -or $prior.mode -ne $v.mode){throw 'بيانات الاستئناف لا تطابق سجل الإعداد.'}
  $init=!(Test-Path "$data\database.dpapi") -and !(Test-Path "$data\mysql-data")
  Write-SetupProgress 'database' 'تهيئة قاعدة البيانات المحلية…'
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -Initialize:$init -DatabaseOnly | Out-Null
  Write-SetupProgress 'identity' 'إنشاء الجداول وهوية المنشأة وحساب المالك…'
  $payload=@{name=$v.name;branch=$v.branch;city=[string]$v.city;owner=$v.owner;username=$v.username;password=$v.password;resume=[bool]$prior;mode=$v.mode;cloud_url=$v.endpoint;modules=$v.modules;force_password=$true}|ConvertTo-Json -Compress
  try{$result=& "$PSScriptRoot\Invoke-Provision.ps1" -InstallRoot $root -Payload $payload}finally{$v.password=$null;$v.confirm=$null;$payload=$null}
  $org=($result|ConvertFrom-Json).id
  if($org -cnotmatch '^[a-f0-9]{32}$'){throw 'هوية المؤسسة المهيأة غير صالحة.'}
  Write-SetupProgress 'server' 'تشغيل خادم مراسيم…'
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -FreshOrgId $org | Out-Null
  $crt=[Security.Cryptography.X509Certificates.X509Certificate2]::new("$data\server.crt");$sha=[Security.Cryptography.SHA256]::Create();$pin=[Convert]::ToBase64String($sha.ComputeHash($crt.RawData))
  Write-SetupState $settings @{orgId=$org;name=$v.name;logo=$logo;endpoint="https://$($v.ip):43790/";pin=$pin;nextVersion=1;requestedMode=$v.mode;activeMode='LOCAL'}
  Remove-Item $journal -Force
  }

    $identity=Get-Content -Raw -Encoding UTF8 $settings | ConvertFrom-Json
    $directory=$OutputDirectory
    if(!$directory){
        $desktop=[Environment]::GetFolderPath('DesktopDirectory')
        if(!$desktop){throw 'تعذر تحديد مجلد سطح المكتب لحساب Windows الحالي.'}
        $directory=Join-Path $desktop 'MRASIM-Android'
    }
    New-Item -ItemType Directory -Force $directory | Out-Null
    $name=($identity.name -replace '[<>:"/\\|?*\x00-\x1f]','-').Trim(' ','.')
    if(!$name){$name='MRASIM'}
    if($name.Length -gt 70){$name=$name.Substring(0,70)}
    $apk=Join-Path $directory ($name+'-'+$identity.orgId.Substring(0,8)+'.apk')
    Write-SetupProgress 'android' 'إنشاء تطبيق Android وتوقيعه دون تنزيل أدوات…'
    if(!(Test-Path $apk -PathType Leaf)){
        & "$PSScriptRoot\Export-Android.ps1" -InstallRoot $root -Settings $settings -Destination $apk | Out-Null
    }
    if(!(Test-Path $apk -PathType Leaf)){throw 'لم يتم إنشاء ملف تطبيق Android.'}
    return @{login_url='http://127.0.0.1:43789/#/login?mode=staff&next=modular';apk=$apk;mode=$identity.activeMode;remote=$false}
}

try {
    if(!$v.remote -and !(Test-Path "$root\runtime\ready.json" -PathType Leaf)){throw 'مكونات التشغيل المحلية غير جاهزة. أعد تشغيل مثبّت مراسيم.'}
    if((Test-Path "$data\recovery.pending") -or (Test-Path "$data\branch-seed.pending")){throw 'استعادة البيانات قيد التنفيذ. أكملها قبل متابعة التهيئة.'}
    Complete-Installation | ForEach-Object {
        if($_.Kind -eq 'Progress'){Write-Output $_}
        elseif($_ -is [hashtable] -and $_.login_url){$script:setupResult=$_}
    }
    if(!$script:setupResult.login_url){throw 'لم تُرجع التهيئة رابط دخول صالحًا.'}
    [pscustomobject]@{Kind='Complete';Result=$script:setupResult}
} finally {
    $v.password=$null
    $v.confirm=$null
    $v.key=$null
}

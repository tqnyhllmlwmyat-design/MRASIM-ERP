param([Parameter(Mandatory=$true)][string]$InstallRoot,[Parameter(Mandatory=$true)][string]$DataRoot,[switch]$Initialize,[switch]$DatabaseOnly,[switch]$CompleteBranchRelease,[string]$FreshOrgId='')
$ErrorActionPreference='Stop'
if($FreshOrgId -and ($FreshOrgId -cnotmatch '^[a-f0-9]{32}$' -or $Initialize -or $DatabaseOnly -or $CompleteBranchRelease)){throw 'Invalid fresh organization startup request'}
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
if(!$DatabaseOnly -and (Test-Path "$DataRoot\branch-seed.pending")){throw 'Staged branch seed remains quarantined; web services must not start.'}
if(!$DatabaseOnly){
 . "$PSScriptRoot\Branch-Release-Guard.ps1"
 $release=Get-BranchReleaseJournal $DataRoot
 if($CompleteBranchRelease){
  $fixed=[IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'MRASIM'))
  if([IO.Path]::GetFullPath($DataRoot) -ine $fixed -or !$release -or $release.complete -or !$release.profileExists -or (Test-Path "$DataRoot\recovery.pending")){throw 'Explicit branch release journal/profile not verified'}
 }elseif($release -and !$release.complete){throw 'Branch release incomplete; resume the native setup wizard'}
}

$rt="$InstallRoot\runtime";$php="$rt\php\php.exe";$mysql="$rt\mysql\bin\mysql.exe";$mysqld="$rt\mysql\bin\mysqld.exe"
$env:PHPRC="$rt\php";$env:MRASIM_STORAGE="$DataRoot\storage";$env:MRASIM_DB_DSN='mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4';$env:MRASIM_DB_USER='mrasim_app';$env:MRASIM_MAIL_ENABLED='0';$env:MRASIM_PUBLIC_SLUG='mrasim';$env:MRASIM_DEMO='0';$env:MRASIM_TRUST_PROXY='1'
function RandomHex{ $b=New-Object byte[] 32;[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b);return ([BitConverter]::ToString($b)).Replace('-','').ToLowerInvariant() }
function Run([string]$exe,[string[]]$argv){& $exe @argv;if($LASTEXITCODE -ne 0){throw "Failed: $exe ($LASTEXITCODE)"}}
function WriteUtf8([string]$path,[string]$text){[IO.File]::WriteAllText($path,$text,[Text.UTF8Encoding]::new($false))}
function PortOpen([int]$port){$t=New-Object Net.Sockets.TcpClient;try{$t.Connect('127.0.0.1',$port);return $true}catch{return $false}finally{$t.Dispose()}}
function AssertPortOwner([int]$port,[string]$expected){
 $listeners=@(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
 if(!$listeners.Count){throw "Cannot verify port $port"}
 foreach($l in $listeners){
  $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
  if(!$proc.ExecutablePath -or ![string]::Equals([IO.Path]::GetFullPath($proc.ExecutablePath),[IO.Path]::GetFullPath($expected),[StringComparison]::OrdinalIgnoreCase)){throw "Port $port belongs to an unexpected process"}
 }
}
function WaitPort([int]$port,$process){for($i=0;$i -lt 100;$i++){if($process.HasExited){throw "Server process exited on port $port"};if(PortOpen $port){return};Start-Sleep -Milliseconds 300};throw "Port $port not ready"}
New-Item -ItemType Directory -Force $DataRoot,"$DataRoot\storage"|Out-Null
. "$PSScriptRoot\Branch-Sync-Lifecycle.ps1"
$branchLifecycle=Open-BranchSyncLifecycle $DataRoot
try {

$secretFile="$DataRoot\database.dpapi";$ini="$DataRoot\mysql.ini";$db="$DataRoot\mysql-data"
if($Initialize){
 if((Test-Path $secretFile) -or (Test-Path $db)){throw 'Existing database; refusing to overwrite'}
 if(PortOpen 43306){throw 'Database port already occupied'}
 $pass=RandomHex;$rootpass=RandomHex;$pass|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString|Set-Content $secretFile
 $rootpass|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString|Set-Content "$DataRoot\root.dpapi"
 $base=("$rt\mysql").Replace('\','/');$data=$db.Replace('\','/');WriteUtf8 $ini "[mysqld]`nbasedir=$base`ndatadir=$data`nbind-address=127.0.0.1`nport=43306`nmysqlx=0`ncharacter-set-server=utf8mb4`ncollation-server=utf8mb4_0900_ai_ci`nlocal-infile=0`n"
 Run $mysqld @("--defaults-file=$ini",'--initialize-insecure','--console')
 $init="$DataRoot\mysql-init.sql";WriteUtf8 $init "ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootpass';`nCREATE DATABASE mrasim CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`nCREATE USER 'mrasim_app'@'localhost' IDENTIFIED BY '$pass';`nGRANT SELECT,INSERT,UPDATE,DELETE,CREATE,ALTER,INDEX,REFERENCES ON mrasim.* TO 'mrasim_app'@'localhost';`n"
 $p=Start-Process $mysqld -ArgumentList @("--defaults-file=`"$ini`"","--init-file=`"$init`"",'--console') -WindowStyle Hidden -PassThru -RedirectStandardError "$DataRoot\mysql-start.log" -RedirectStandardOutput "$DataRoot\mysql-output.log"
 WaitPort 43306 $p
 # Confirm the app credential works before deleting initialization data.
 AssertPortOwner 43306 $mysqld
 $env:MYSQL_PWD=$pass;try{Run $mysql @('--protocol=TCP','-h','127.0.0.1','-P','43306','-u','mrasim_app','-D','mrasim','-e','SELECT 1')}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue};Remove-Item $init -Force
}else{
 if(!(Test-Path $secretFile) -or !(Test-Path $ini)){throw 'Installation has not been initialized'}
 if(!(PortOpen 43306)){$p=Start-Process $mysqld -ArgumentList @("--defaults-file=`"$ini`"",'--console') -WindowStyle Hidden -PassThru -RedirectStandardError "$DataRoot\mysql-start.log" -RedirectStandardOutput "$DataRoot\mysql-output.log";WaitPort 43306 $p}
}
AssertPortOwner 43306 $mysqld
$env:MRASIM_DB_PASSWORD=[Net.NetworkCredential]::new('',(Get-Content $secretFile|ConvertTo-SecureString)).Password
if($DatabaseOnly){return}
if(Test-Path "$DataRoot\recovery.pending"){throw 'Recovery not validated; web services must remain stopped'}
. "$PSScriptRoot\Invoke-IntentSchemaMaintenance.ps1"
Ensure-IntentJournalSchema -InstallRoot $InstallRoot -DataRoot $DataRoot -NoUpgrade:$CompleteBranchRelease -FreshOrgId $FreshOrgId
if($CompleteBranchRelease){
 $proof=& $php "$InstallRoot\bin\branch-release-start-check.php" 2>$null
 if($LASTEXITCODE -ne 0 -or $proof -cne 'BRANCH_RELEASE_START_VERIFIED'){throw 'Independent branch guarded runtime not verified for release startup'}
}

# Pin the local server certificate to each exported APK. Loopback browser uses HTTP only.
$cert="$DataRoot\server.crt"
& "$PSScriptRoot\Ensure-LocalCertificate.ps1" -Php $php -DataRoot $DataRoot -CertificateScript "$InstallRoot\bin\local-certificate.php" | Out-Null
$env:MRASIM_BASE_URL='';$public=("$InstallRoot\public").Replace('\','/');$cert=$cert.Replace('\','/');$key=("$DataRoot\server.key").Replace('\','/');$cfg="$DataRoot\Caddyfile"
WriteUtf8 $cfg @"
{
  auto_https off
  admin off
}
http://127.0.0.1:43789 {
  bind 127.0.0.1
  root * "$public"
  @branchHttpBlocked path /branch-attachment /branch-attachment/* /branch-sync.php/* /branch-policy /branch-policy/* /branch-policy.php /branch-policy.php/*
  respond @branchHttpBlocked 404
  php_fastcgi 127.0.0.1:43900
  file_server
}
https://:43790 {
  tls "$cert" "$key"
  root * "$public"
  @branchTransfer path /branch-sync.php /branch-policy.php /branch-attachment/begin /branch-attachment/chunk /branch-attachment/publish
  handle @branchTransfer {
    rewrite * /branch-sync.php
    php_fastcgi 127.0.0.1:43900 {
      env MRASIM_BRANCH_TLS 1
      env MRASIM_BRANCH_PATH {http.request.orig_uri}
    }
  }
  @branchUnknown path /branch-attachment /branch-attachment/* /branch-sync.php/* /branch-policy /branch-policy/* /branch-policy.php/*
  handle @branchUnknown {
    respond 404
  }
  handle {
    php_fastcgi 127.0.0.1:43900
    file_server
  }
}
"@
# PHP CGI defaults to retiring after 500 requests, but this standalone
# local listener is not supervised by IIS/FPM. Keep it alive until the
# explicit managed-server stop, rather than leaving Caddy with a dead upstream.
$env:PHP_FCGI_MAX_REQUESTS='0'
if(!(PortOpen 43900)){$cgi=Start-Process "$rt\php\php-cgi.exe" -ArgumentList @('-b','127.0.0.1:43900') -WindowStyle Hidden -PassThru -RedirectStandardError "$DataRoot\php-cgi.log" -RedirectStandardOutput "$DataRoot\php-cgi-output.log";WaitPort 43900 $cgi}
AssertPortOwner 43900 "$rt\php\php-cgi.exe"
if(!(PortOpen 43789)){$caddy=Start-Process "$rt\caddy\caddy.exe" -ArgumentList @('run','--config',"`"$cfg`"",'--adapter','caddyfile') -WindowStyle Hidden -PassThru -RedirectStandardError "$DataRoot\caddy.log" -RedirectStandardOutput "$DataRoot\caddy-output.log";WaitPort 43789 $caddy}

AssertPortOwner 43789 "$rt\caddy\caddy.exe"
# Background peer delivery works only after an active branch bootstrap probe.
# The child supervisor must not inherit the already-unlocked MySQL password;
# preserve the caller's environment for setup/backup workflows.
$branchSavedPassword=$env:MRASIM_DB_PASSWORD
try{
 Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue
 & "$PSHOME\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "$PSScriptRoot\Branch-Sync-Worker.ps1" -InstallRoot $InstallRoot -DataRoot $DataRoot -Mode Start *> $null
 if($LASTEXITCODE -ne 0){Write-Warning 'Automatic branch synchronization could not start; the local outbox remains durable.'}
}finally{
 if($null -ne $branchSavedPassword){$env:MRASIM_DB_PASSWORD=$branchSavedPassword}
 $branchSavedPassword=$null
}
}finally{$branchLifecycle.Dispose()}

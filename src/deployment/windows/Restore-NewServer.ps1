param(
 [Parameter(Mandatory=$true)][string]$InstallRoot,
 [Parameter(Mandatory=$true)][string]$DataRoot,
 [Parameter(Mandatory=$true)][string]$BackupFile,
 [Parameter(Mandatory=$true)][string]$LanIPv4,
 [Security.SecureString]$Passphrase,
 [switch]$OriginalServerRetired
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
if(!$OriginalServerRetired){throw 'Retire or isolate the original server first. Never run two authorities for the same organization.'}
$addr=$null
if(![Net.IPAddress]::TryParse($LanIPv4,[ref]$addr) -or $addr.AddressFamily -ne 'InterNetwork'){throw 'Invalid IPv4 address'}
if(!(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue|Where-Object IPAddress -eq $LanIPv4)){throw 'Use an IPv4 address assigned to this server'}
$root=[IO.Path]::GetFullPath($DataRoot)
if(Test-Path $root){throw 'Recovery requires a completely new data directory; no overwrite'}
if(!(Test-Path (Split-Path $root))){throw 'Parent directory must exist'}
foreach($port in @(43306,43900,43789,43790)){
 if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw "Port $port is already in use"}
}
New-Item -ItemType Directory -Path $root|Out-Null
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls $root /inheritance:r /grant:r "*$($sid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'|Out-Null
if($LASTEXITCODE -ne 0){throw 'Data ACL failed'}
$marker=Join-Path $root 'recovery.pending'
[IO.File]::WriteAllText($marker,[DateTime]::UtcNow.ToString('o'))
$stage=Join-Path $root 'restore-import'
$mysql="$InstallRoot\runtime\mysql\bin\mysql.exe"
$completed=$false
try{
 & "$PSScriptRoot\Server.ps1" -InstallRoot $InstallRoot -DataRoot $root -Initialize -DatabaseOnly
 & "$PSScriptRoot\Local-Backup.ps1" -InstallRoot $InstallRoot -DataRoot $root -Action Extract -BackupFile $BackupFile -RestoreName 'restore-import' -Passphrase $Passphrase|Out-Null
 foreach($required in @('database.sql','storage\app.key','server.crt','server.key','logo.png','installation.json')){
  if(!(Test-Path (Join-Path $stage $required) -PathType Leaf)){throw "Backup lacks $required; cannot restore complete installation"}
 }
 $settings=Get-Content -Raw -Encoding UTF8 "$stage\installation.json"|ConvertFrom-Json
 if($settings.orgId -notmatch '^[a-f0-9]{32}$' -or [int]$settings.nextVersion -lt 1){throw 'Invalid restored identity'}
 $cert=[Security.Cryptography.X509Certificates.X509Certificate2]::new("$stage\server.crt")
 $pin=[Convert]::ToBase64String([Security.Cryptography.SHA256]::Create().ComputeHash($cert.RawData))
 if($pin -cne $settings.pin -or $cert.NotAfter -le [DateTime]::Now){throw 'Invalid restored certificate or pin'}
 # Verify the original key/leaf and optional issuing CA before any DB import.
 & "$PSScriptRoot\Ensure-LocalCertificate.ps1" -Php "$InstallRoot\runtime\php\php.exe" -DataRoot $stage -CertificateScript "$InstallRoot\bin\local-certificate.php" | Out-Null
 # Compatibility with existing mysqldump snapshots that include LOCK TABLES.
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$root\root.dpapi"|ConvertTo-SecureString)).Password
 try{
  & $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -e "GRANT LOCK TABLES ON mrasim.* TO 'mrasim_app'@'localhost';"
  if($LASTEXITCODE -ne 0){throw 'Could not grant schema-only restore privilege'}
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 $env:MYSQL_PWD=$env:MRASIM_DB_PASSWORD
 try{
  # Import as the schema-scoped installation account, not root. No local infile or client commands.
  $p=Start-Process $mysql -ArgumentList '--protocol=TCP -h 127.0.0.1 -P 43306 -u mrasim_app --binary-mode --local-infile=0 --default-character-set=utf8mb4 mrasim' -RedirectStandardInput "$stage\database.sql" -RedirectStandardOutput "$root\restore-out.log" -RedirectStandardError "$root\restore-error.log" -Wait -PassThru
  if($p.ExitCode -ne 0){
   $detail=Get-Content -Raw "$root\restore-error.log"
   $codes=@([regex]::Matches($detail,'ERROR [0-9]+ \([A-Z0-9]+\) at line [0-9]+')|ForEach-Object Value)
   throw ('Database import failed; recovery directory quarantined. '+($codes -join '; '))
  }
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 Copy-Item "$stage\storage\*" "$root\storage" -Recurse
 foreach($name in @('server.crt','server.key','logo.png')){Copy-Item (Join-Path $stage $name) (Join-Path $root $name)}
 if(Test-Path -LiteralPath "$stage\server-ca.crt" -PathType Leaf){Copy-Item -LiteralPath "$stage\server-ca.crt" -Destination "$root\server-ca.crt"}
 if(Test-Path "$stage\signing"){Copy-Item "$stage\signing" "$root\signing" -Recurse}
 $settings.logo="$root\logo.png";$settings.endpoint="https://$($addr.IPAddressToString):43790/"
 $settings|ConvertTo-Json -Depth 10|Set-Content -Encoding UTF8 "$root\installation.json.pending"
 $validateArgs=@("$InstallRoot\bin\validate-recovery.php","$root\installation.json.pending")
 if(Test-Path -LiteralPath "$stage\intent-journal.json" -PathType Leaf){$validateArgs+=@("$stage\intent-journal.json")}
 & "$InstallRoot\runtime\php\php.exe" @validateArgs
 if($LASTEXITCODE -ne 0){throw 'Restored database or identity failed validation'}
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$root\root.dpapi"|ConvertTo-SecureString)).Password
 try{
  & $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -e "REVOKE CREATE, ALTER, INDEX, REFERENCES, LOCK TABLES ON mrasim.* FROM 'mrasim_app'@'localhost';"
  if($LASTEXITCODE -ne 0){throw 'Could not finalize recovered database permissions'}
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 Move-Item "$root\installation.json.pending" "$root\installation.json"
 Remove-Item $stage -Recurse -Force
 Remove-Item "$root\restore-out.log","$root\restore-error.log" -ErrorAction SilentlyContinue
 Remove-Item $marker
 $completed=$true
 Write-Host 'Recovery validated. Start MRASIM on the replacement server only.'
}finally{
 Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
 if(!$completed){
  Write-Warning 'Recovery failed: preserve the original encrypted backup. New directory remains quarantined; do not start it.'
 }
}

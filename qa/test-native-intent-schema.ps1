$ErrorActionPreference='Stop'
$root=(Resolve-Path '.\src').Path
$win="$root\deployment\windows"
$data=Join-Path $env:RUNNER_TEMP ('intent-schema-'+[guid]::NewGuid().ToString('N'))
$mysql="$root\runtime\mysql\bin\mysql.exe"
$php="$root\runtime\php\php.exe"
function Check([bool]$ok,[string]$name){if(!$ok){throw $name};Write-Host ("PASS "+$name)}
function RootSql([string]$sql){
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content -LiteralPath "$data\root.dpapi"|ConvertTo-SecureString)).Password
 try{$v=@(& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D mrasim -N -B -e $sql);if($LASTEXITCODE){throw 'Fixture root query failed'};return $v}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
}
function AppSql([string]$sql){
 $env:MYSQL_PWD=$env:MRASIM_DB_PASSWORD
 try{$v=@(& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u mrasim_app -D mrasim -N -B -e $sql);if($LASTEXITCODE){throw 'Fixture application query failed'};return $v}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
}
try{
 if(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue){throw 'Isolated fixture port occupied'}
 & "$win\Server.ps1" -InstallRoot $root -DataRoot $data -Initialize -DatabaseOnly
 # Actual fresh provisioning and existing installation-only privilege finalization.
 $input=@{name='Intent schema fixture';branch='Main';owner='Synthetic owner';username='intent-owner';password='Synthetic-Owner-Password-2026!';mode='LOCAL';modules=@{customers=$true;suppliers=$true}}|ConvertTo-Json -Compress
 $provisioned=(& "$win\Invoke-Provision.ps1" -InstallRoot $root -Payload $input|Select-Object -Last 1)|ConvertFrom-Json
 $org=[string]$provisioned.id
 Check ($org -match '^[a-f0-9]{32}$') 'actual fresh provisioning owner identity'
 @{orgId=$org;activeMode='LOCAL';nextVersion=1}|ConvertTo-Json|Set-Content -LiteralPath "$data\installation.json" -Encoding UTF8
 . "$win\Branch-Sync-Lifecycle.ps1"
 . "$win\Invoke-IntentSchemaMaintenance.ps1"
 $status=Invoke-IntentSchemaPhp $root $data 'inspect'
 Check ($status -ceq 'INTENT_SCHEMA_CURRENT') 'fresh provision exact technical schema under restricted app'
 $grantsBefore=(RootSql "SHOW GRANTS FOR 'mrasim_app'@'localhost';") -join "`n"
 Check ($grantsBefore -notmatch '\b(CREATE|ALTER|INDEX|REFERENCES|LOCK TABLES|ALL PRIVILEGES)\b') 'actual runtime application DDL revoked'
 $ownerBefore=(AppSql "SELECT HEX(id),row_version FROM users ORDER BY id;") -join "`n"
 $null=RootSql 'DROP TABLE mrasim_booking_intents_v1,mrasim_booking_intent_receipts_v1,mrasim_booking_peer_heartbeat_v1;' # isolated legacy fixture only
 Check ((Invoke-IntentSchemaPhp $root $data 'inspect') -ceq 'INTENT_SCHEMA_MIGRATION_REQUIRED') 'legacy 21 app read-only probe'
 $denied=$false;try{Ensure-IntentJournalSchema -InstallRoot $root -DataRoot $data -NoUpgrade}catch{$denied=$true}
 Check $denied 'staged release cannot run privileged upgrade'
 Ensure-IntentJournalSchema -InstallRoot $root -DataRoot $data
 Check ((Invoke-IntentSchemaPhp $root $data 'inspect') -ceq 'INTENT_SCHEMA_CURRENT') 'actual DPAPI root fixed additive upgrade succeeds'
 Check (((RootSql "SHOW GRANTS FOR 'mrasim_app'@'localhost';") -join "`n") -ceq $grantsBefore) 'least-privilege application unchanged'
 Check (((AppSql "SELECT HEX(id),row_version FROM users ORDER BY id;") -join "`n") -ceq $ownerBefore) 'business owner bytes and row version unchanged'
 Check ($env:MRASIM_DB_USER -ceq 'mrasim_app') 'privileged child did not change caller application user'
 $null=AppSql "INSERT INTO mrasim_booking_peer_heartbeat_v1(org_id,unit_id,node_id,scope_sha256,request_sha256,pull_wire,reply_wire,issued_at,seen_at) VALUES(REPEAT('1',32),REPEAT('2',32),REPEAT('3',32),REPEAT('4',64),REPEAT('5',64),'synthetic-pull','synthetic-reply',100,101);"
 # Actual encrypted backup/restore-extraction engineering CLI (no hidden UI acceptance claim).
 $backup=Join-Path $data 'fixture-journal.mrasim.enc'
 $env:MRASIM_BACKUP_PASSPHRASE_B64=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('Synthetic-backup-passphrase-2026!'))
 try{
   & $php "$root\bin\mysql-backup.php" create $backup $data | Out-Null
   if($LASTEXITCODE){throw 'Actual encrypted backup failed'}
   & $php "$root\bin\mysql-backup.php" extract $backup 'restore-intent-fixture' | Out-Null
   if($LASTEXITCODE){throw 'Actual encrypted backup extraction failed'}
 }finally{Remove-Item Env:MRASIM_BACKUP_PASSPHRASE_B64 -ErrorAction SilentlyContinue}
 $evidence=Get-Content -Raw -Encoding UTF8 "$data\restore-intent-fixture\intent-journal.json"|ConvertFrom-Json
 Check ($evidence.state -ceq 'CURRENT' -and $evidence.tables.mrasim_booking_peer_heartbeat_v1.rows -eq 1 -and $evidence.tables.mrasim_booking_peer_heartbeat_v1.sha256 -match '^[a-f0-9]{64}$') 'actual encrypted archive contains exact journal row-count and SHA metadata'
 $dump=Get-Content -Raw -Encoding UTF8 "$data\restore-intent-fixture\database.sql"
 Check ($dump.Contains('mrasim_booking_intents_v1') -and $dump.Contains('mrasim_booking_intent_receipts_v1') -and $dump.Contains('mrasim_booking_peer_heartbeat_v1') -and $dump.Contains('synthetic-pull')) 'actual full SQL dump retains all three technical tables and row'
 $null=RootSql 'DROP TABLE mrasim_booking_intent_receipts_v1,mrasim_booking_peer_heartbeat_v1; ALTER TABLE mrasim_booking_intents_v1 ADD COLUMN invalid_shape INT;'
 $denied=$false;try{Ensure-IntentJournalSchema -InstallRoot $root -DataRoot $data}catch{$denied=$true}
 Check $denied 'malformed partial schema fails closed before root migration'
 Check (((RootSql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='mrasim' AND table_name='mrasim_booking_intent_receipts_v1';") -join '') -eq '0') 'malformed partial migration creates no missing tables'
}finally{
 # Discard only our temporary isolated runner process; never use broad process kill.
 foreach($p in Get-CimInstance Win32_Process -Filter "Name='mysqld.exe'" -ErrorAction SilentlyContinue){
  if($p.ExecutablePath -eq $mysql.Replace('mysql.exe','mysqld.exe') -and $p.CommandLine -like "*$data*"){Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue}
 }
 Remove-Item Env:MRASIM_DB_PASSWORD,Env:MYSQL_PWD -ErrorAction SilentlyContinue
}

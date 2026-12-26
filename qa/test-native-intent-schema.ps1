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
# Import only the actual packaging harness's pure read-only function, never its installer entry point.
$install=$root
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $win 'Test-Windows.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Installer acceptance source parse failure'}
$probeFunction=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -ceq 'Assert-InstalledIntentSchema'},$true)
if(!$probeFunction){throw 'Actual installer schema acceptance probe missing'}
. ([scriptblock]::Create($probeFunction.Extent.Text))
function ProbeRejects([string]$schema,[string]$journal=''){
 try{Assert-InstalledIntentSchema $schema $journal|Out-Null;return $false}catch{return $true}
}
try{
 if(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue){throw 'Isolated fixture port occupied'}
 & "$win\Server.ps1" -InstallRoot $root -DataRoot $data -Initialize -DatabaseOnly
 # Actual fresh provisioning and existing installation-only privilege finalization.
 $input=@{name='Intent schema fixture';branch='Main';owner='Synthetic owner';username='intent-owner';password='Synthetic-Owner-Password-2026!';mode='LOCAL';force_password=$true;modules=@{customers=$true;suppliers=$true}}|ConvertTo-Json -Compress
 $provisioned=(& "$win\Invoke-Provision.ps1" -InstallRoot $root -Payload $input|Select-Object -Last 1)|ConvertFrom-Json
 $org=[string]$provisioned.id
 Check ($org -match '^[a-f0-9]{32}$') 'actual fresh provisioning owner identity'
 . "$win\Branch-Sync-Lifecycle.ps1"
 . "$win\Invoke-IntentSchemaMaintenance.ps1"
 # Exact fresh journal format/security of the real visible Complete-Setup path.
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 & icacls $data /inheritance:r /grant:r "*$($sid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'|Out-Null
 if($LASTEXITCODE){throw 'Fixture protected root ACL failed'}
 Copy-Item -LiteralPath "$root\public\icons\icon-512.png" -Destination "$data\logo.png"
 $pendingPath=Join-Path $data 'first-run.pending.json'
 $prepared=@{kind='INSTITUTION';mode='LOCAL';remote=$false;name='Intent schema fixture';branch='Main';city='';owner='Synthetic owner';username='intent-owner';endpoint='';ip='127.0.0.1';logo="$data\logo.png";customers=$true;suppliers=$true;phase='PREPARED'}
 function WritePending($value){[IO.File]::WriteAllText($pendingPath,($value|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))}
 function FreshDenied([string]$id){try{Ensure-IntentJournalSchema -InstallRoot $root -DataRoot $data -FreshOrgId $id;return $false}catch{return $true}}
 WritePending $prepared
 Ensure-IntentJournalSchema -InstallRoot $root -DataRoot $data -FreshOrgId $org
 Check (!(Test-Path "$data\installation.json")) 'fresh protected exact PREPARED inspect with CURRENT 24 allowed without publishing profile'
 $denied=$false;try{Ensure-IntentJournalSchema -InstallRoot $root -DataRoot $data}catch{$denied=$true}
 Check $denied 'normal startup schema probe without published profile still denied'
 $denied=$false;try{& "$win\Server.ps1" -InstallRoot $root -DataRoot $data|Out-Null}catch{$denied=$true}
 Check ($denied -and !(@(Get-NetTCPConnection -State Listen -LocalPort 43900,43789,43790 -ErrorAction SilentlyContinue).Count)) 'actual normal server startup cannot open web services without published profile'
 Check (FreshDenied ('f'*32)) 'fresh wrong expected organization refused'
 $bad=$prepared.Clone();$bad.phase='OTHER';WritePending $bad
 Check (FreshDenied $org) 'fresh invalid pending phase refused'
 $bad=$prepared.Clone();$bad.name='Wrong identity';WritePending $bad
 Check (FreshDenied $org) 'fresh pending organization mismatch refused'
 WritePending $prepared
 $pendingCopy=Join-Path $data 'first-run.pending-fixture-copy'
 Move-Item -LiteralPath $pendingPath -Destination $pendingCopy
 try{
  New-Item -ItemType SymbolicLink -Path $pendingPath -Target $pendingCopy|Out-Null
  Check (FreshDenied $org) 'fresh redirected pending journal refused'
 }finally{if(Test-Path -LiteralPath $pendingPath){Remove-Item -LiteralPath $pendingPath -Force};Move-Item -LiteralPath $pendingCopy -Destination $pendingPath}
 $oldUser=$env:MRASIM_DB_USER;$env:MRASIM_DB_USER='root'
 try{Check (FreshDenied $org) 'fresh inspection cannot run under root privilege'}finally{$env:MRASIM_DB_USER=$oldUser}
 $null=AppSql "INSERT INTO mrasim_booking_peer_heartbeat_v1(org_id,unit_id,node_id,scope_sha256,request_sha256,pull_wire,reply_wire,issued_at,seen_at) VALUES(REPEAT('1',32),REPEAT('2',32),REPEAT('3',32),REPEAT('4',64),REPEAT('5',64),'synthetic-pull','synthetic-reply',100,101)"
 Check (FreshDenied $org) 'fresh nonempty technical journal refused'
 $null=AppSql 'DELETE FROM mrasim_booking_peer_heartbeat_v1'
 $null=RootSql 'DROP TABLE mrasim_booking_intents_v1,mrasim_booking_intent_receipts_v1,mrasim_booking_peer_heartbeat_v1;'
 Check (FreshDenied $org) 'fresh legacy noncurrent technical schema refused without upgrade'
 Check (((RootSql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='mrasim' AND table_name LIKE 'mrasim_booking_%_v1'") -join '') -eq '0') 'fresh denied inspection added no physical tables'
 # Explicit published-profile synthetic fixture only: the existing privileged
 # additive migration must still work after the new inspect-only denial.
 @{orgId=$org;activeMode='LOCAL';nextVersion=1}|ConvertTo-Json|Set-Content -LiteralPath "$data\installation.json" -Encoding UTF8
 Remove-Item -LiteralPath $pendingPath -Force
 Ensure-IntentJournalSchema -InstallRoot $root -DataRoot $data
 $status=Invoke-IntentSchemaPhp $root $data 'inspect'
 Check ($status -ceq 'INTENT_SCHEMA_CURRENT') 'fresh provision exact technical schema under restricted app'
 $probe=Assert-InstalledIntentSchema 'mrasim'
 Check ($probe.business -eq 21 -and $probe.physical -eq 24 -and $probe.technicalSchemaVerified -eq $true) 'actual packaging probe accepts exact business21 and technical3 with restricted DML login'
 $grantsBefore=(RootSql "SHOW GRANTS FOR 'mrasim_app'@'localhost';") -join "`n"
 Check ($grantsBefore -notmatch '\b(CREATE|ALTER|INDEX|REFERENCES|LOCK TABLES|ALL PRIVILEGES)\b') 'actual runtime application DDL revoked'
 $ownerBefore=(AppSql "SELECT HEX(id),row_version FROM users ORDER BY id;") -join "`n"
 $null=RootSql 'DROP TABLE mrasim_booking_intents_v1,mrasim_booking_intent_receipts_v1,mrasim_booking_peer_heartbeat_v1;' # isolated legacy fixture only
 Check ((Invoke-IntentSchemaPhp $root $data 'inspect') -ceq 'INTENT_SCHEMA_MIGRATION_REQUIRED') 'legacy 21 app read-only probe'
 Check (ProbeRejects 'mrasim') 'actual package gate rejects legacy21 without exact technical3'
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
 $journal=Join-Path $data 'restore-intent-fixture\intent-journal.json'
 $probe=Assert-InstalledIntentSchema 'mrasim' $journal
 Check ($probe.physical -eq 24) 'actual package gate validates authenticated encrypted backup journal'
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content -LiteralPath "$data\root.dpapi"|ConvertTo-SecureString)).Password
 try{
  & $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -e 'CREATE DATABASE mrasim_qa_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci'
  if($LASTEXITCODE){throw 'QA isolated import database failed'}
  $p=Start-Process $mysql -ArgumentList '--protocol=TCP -h 127.0.0.1 -P 43306 -u root --binary-mode --local-infile=0 mrasim_qa_restore' -RedirectStandardInput "$data\restore-intent-fixture\database.sql" -RedirectStandardOutput "$data\roundtrip-out.txt" -RedirectStandardError "$data\roundtrip-err.txt" -Wait -PassThru
  if($p.ExitCode){throw 'QA isolated full import failed'}
  $probe=Assert-InstalledIntentSchema 'mrasim_qa_restore' $journal
  Check ($probe.business -eq 21 -and $probe.physical -eq 24) 'actual packaging restore root probe exact row-count digest matches'
  & $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D mrasim_qa_restore -e 'UPDATE mrasim_booking_peer_heartbeat_v1 SET seen_at=102'
  if($LASTEXITCODE){throw 'QA altered journal fixture failed'}
  Check (ProbeRejects 'mrasim_qa_restore' $journal) 'actual packaging gate rejects changed journal with same count and shape'
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 $null=RootSql 'CREATE TABLE unexpected_qa_gate (id INT PRIMARY KEY) ENGINE=InnoDB'
 Check (ProbeRejects 'mrasim') 'actual package gate rejects unexpected physical table'
 $null=RootSql 'DROP TABLE unexpected_qa_gate'
 $null=RootSql 'DROP TABLE mrasim_booking_intent_receipts_v1,mrasim_booking_peer_heartbeat_v1; ALTER TABLE mrasim_booking_intents_v1 ADD COLUMN invalid_shape INT;' 
 Check (ProbeRejects 'mrasim') 'actual package gate rejects malformed technical schema'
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

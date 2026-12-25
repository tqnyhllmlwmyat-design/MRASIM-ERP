param([Parameter(Mandatory=$true)][string]$Evidence)
$ErrorActionPreference='Stop'
$root=Join-Path $env:ProgramFiles 'MRASIM';$data=Join-Path $env:LOCALAPPDATA 'MRASIM'
$mysql=Join-Path $root 'runtime\mysql\bin\mysql.exe'
$backup=Join-Path $env:RUNNER_TEMP ('b35-restore-'+[guid]::NewGuid().ToString('N')+'.enc')
$restoreName='restore-b35-'+[guid]::NewGuid().ToString('N').Substring(0,12)
$schema='mrasim_b35_restore'
$pass=('B35-Recovery-'+[guid]::NewGuid().ToString('N'))|ConvertTo-SecureString -AsPlainText -Force
$checks=[ordered]@{}
function Save { $checks|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $Evidence 'db-recovery.json') -Encoding UTF8 }
function Check([string]$name,[scriptblock]$test){try{& $test;$checks[$name]=@{status='PASS'}}catch{$checks[$name]=@{status='FAIL';reason=$_.Exception.Message.Substring(0,[Math]::Min(180,$_.Exception.Message.Length))}}finally{Save}}
function Query([string]$db,[string]$sql){
 $result=& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D $db -N -B -e $sql
 if($LASTEXITCODE -ne 0){throw 'MySQL verification query failed'}
 return $result
}
try{
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
 $script:count=0;$script:bookings=0;$script:org=''
 Check 'actual_mysql_21_tables' {
  $script:count=[int](Query 'mrasim' 'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()')
  if($script:count -ne 21){throw 'Unexpected table count'}
  $script:bookings=[int](Query 'mrasim' 'SELECT COUNT(*) FROM bookings')
  $script:org=[string](Query 'mrasim' "SELECT LOWER(HEX(id)) FROM org_units WHERE unit_kind='ORG'")
  if(!$script:org){throw 'Missing organization'}
 }
 Check 'encrypted_backup_created' {
  & "$root\deployment\windows\Local-Backup.ps1" -InstallRoot $root -DataRoot $data -Action Create -BackupFile $backup -Passphrase $pass|Out-Null
  if(!(Test-Path $backup -PathType Leaf)){throw 'Missing encrypted backup'}
 }
 if(Test-Path $backup){
  Check 'wrong_recovery_phrase_rejected' {
   $bad=('wrong-'+[guid]::NewGuid().ToString('N'))|ConvertTo-SecureString -AsPlainText -Force;$rejected=$false
   try { & "$root\deployment\windows\Local-Backup.ps1" -InstallRoot $root -DataRoot $data -Action Extract -BackupFile $backup -RestoreName ($restoreName+'-wrong') -Passphrase $bad|Out-Null } catch {$rejected=$true}
   if(!$rejected -or (Test-Path "$data\$restoreName-wrong")){throw 'Wrong phrase not rejected'}
  }
  Check 'extract_and_recovery_identity' {
   & "$root\deployment\windows\Local-Backup.ps1" -InstallRoot $root -DataRoot $data -Action Extract -BackupFile $backup -RestoreName $restoreName -Passphrase $pass|Out-Null
   if(!(Test-Path "$data\$restoreName\database.sql")){throw 'Restore inventory missing'}
   $keys=@(Get-ChildItem "$data\signing" -Filter release.p12 -Recurse -File)
   if(!$keys.Count){throw 'No live signing identities to compare'}
   foreach($key in $keys){
     $relative=$key.FullName.Substring(("$data\signing").Length).TrimStart('\')
     $restored=Join-Path "$data\$restoreName\signing" $relative
     if(!(Test-Path $restored) -or (Get-FileHash $key.FullName).Hash -ne (Get-FileHash $restored).Hash){throw 'Restored signing identity mismatch'}
   }
  }
  if(Test-Path "$data\$restoreName\database.sql"){
   Check 'isolated_schema_restore' {
    if(Select-String -LiteralPath "$data\$restoreName\database.sql" -Pattern "^\s*(USE|CREATE\s+DATABASE|DROP\s+DATABASE)\s" -Quiet){throw "Dump contains database-selection DDL: refusing live import"}
    & $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -e "CREATE DATABASE $schema CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
    if($LASTEXITCODE -ne 0){throw 'Could not create isolated schema'}
    $p=Start-Process $mysql -ArgumentList "--protocol=TCP -h 127.0.0.1 -P 43306 -u root --binary-mode --local-infile=0 $schema" -RedirectStandardInput "$data\$restoreName\database.sql" -RedirectStandardOutput "$env:RUNNER_TEMP\b35-sql-restore-out.txt" -RedirectStandardError "$env:RUNNER_TEMP\b35-sql-restore-err.txt" -Wait -PassThru
    if($p.ExitCode -ne 0){throw 'Isolated import failed'}
    $c=[int](Query $schema 'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()')
    $b=[int](Query $schema 'SELECT COUNT(*) FROM bookings')
    $o=[string](Query $schema "SELECT LOWER(HEX(id)) FROM org_units WHERE unit_kind='ORG'")
    if($script:count -ne 21 -or $c -ne 21 -or $b -ne $script:bookings -or $o -ne $script:org){throw 'Restored schema or data mismatch'}
   }
  }else{$checks['isolated_schema_restore']=@{status='BLOCKED';reason='No restored SQL'};Save}
 }else{$checks['extract_and_recovery_identity']=@{status='BLOCKED';reason='No backup'};Save}
}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue;$pass.Dispose();Save}
if(@($checks.Values|Where-Object status -ne PASS).Count -gt 0){exit 2}

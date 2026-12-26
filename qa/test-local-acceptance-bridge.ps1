# Synthetic isolated Windows/MySQL staged credential and authority evidence contract.
$ErrorActionPreference='Stop'
$src=(Resolve-Path "$PSScriptRoot\..\src").Path
$oldLocal=$env:LOCALAPPDATA;$scope=Join-Path $env:RUNNER_TEMP ('local-acceptance-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $scope|Out-Null;$env:LOCALAPPDATA=$scope
$bridge="$src\deployment\windows\Setup-Bridge.ps1";$ps=Join-Path $PSHOME 'powershell.exe'
$php="$src\runtime\php\php.exe";$mysqladmin="$src\runtime\mysql\bin\mysqladmin.exe"
$data=Join-Path $scope 'MRASIM';$identity=Join-Path $scope 'MRASIM-BranchIdentity'
$wire=Join-Path $scope 'branch.seed.json';$wrong=Join-Path $scope 'wrong.seed.json';$signer=Join-Path $scope 'synthetic-root-key'
function CallBridge([string]$action,$payload=@{}) {
 $psi=[Diagnostics.ProcessStartInfo]::new($ps)
 $psi.Arguments="-NoProfile -STA -ExecutionPolicy Bypass -File `"$bridge`" -Action $action"
 $psi.UseShellExecute=$false;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 $psi.StandardOutputEncoding=[Text.Encoding]::UTF8;$psi.StandardErrorEncoding=[Text.Encoding]::UTF8
 $p=[Diagnostics.Process]::Start($psi)
 try{
  $p.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress -Depth 12));$p.StandardInput.Close()
  $out=$p.StandardOutput.ReadToEndAsync();$err=$p.StandardError.ReadToEndAsync()
  if(!$p.WaitForExit(180000)){throw 'Staged bridge timed out; quarantine preserved'}
  $lines=@($out.Result -split '\r?\n'|Where-Object {$_ -ne ''})
  if(!$lines.Count){throw ('No response from '+$action+', exit '+$p.ExitCode)}
  return @{exit=$p.ExitCode;raw=$out.Result;error=$err.Result;body=($lines[-1]|ConvertFrom-Json)}
 }finally{$p.Dispose()}
}
function Check($ok,[string]$name){if(!$ok){throw "FAIL $name"};Write-Host "PASS $name"}
function PortsFree{return (!(@(43306,43900,43789,43790)|Where-Object {Get-NetTCPConnection -LocalPort $_ -State Listen -ErrorAction SilentlyContinue}).Count)}
function WriteJson([string]$file,$value){[IO.File]::WriteAllText($file,($value|ConvertTo-Json -Depth 20 -Compress),[Text.UTF8Encoding]::new($false))}
# Mutate only this disposable source-engineering fixture under its DPAPI root.
# The actual staged UI bridge must reject pre-activation activity and foreign shape.
function Probe-StagedSchemaSql([string]$sql) {
 Check (PortsFree) 'isolated schema fixture ports free'
 & "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data -DatabaseOnly|Out-Null
 try{
  $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
  & "$src\runtime\mysql\bin\mysql.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D mrasim -e $sql|Out-Null
  if($LASTEXITCODE){throw 'Synthetic staged schema mutation failed'}
 }finally{
  try{& $mysqladmin --protocol=TCP -h 127.0.0.1 -P 43306 -u root shutdown|Out-Null;if($LASTEXITCODE){throw 'Fixture shutdown failed'}}finally{Remove-Item Env:MYSQL_PWD,Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue}
 }
 Check (PortsFree) 'isolated schema fixture database closed'
}
try{
 $prepared=CallBridge prepare-branch @{orgId=('a'*32);branchId=('b'*32)}
 Check ($prepared.exit -eq 0) 'real prepared branch identity'
 $f=& $php "$PSScriptRoot\branch-seed-windows-fixture.php" make "$identity\public-identity.json" $wire $wrong $signer
 if($LASTEXITCODE -ne 0){throw 'Synthetic seed signing failed'};$f=$f|ConvertFrom-Json
 $seed=CallBridge import-branch-seed @{seedPath=$wire;rootPublicKey=$f.rootPublicKey;rootFingerprint=$f.rootFingerprint;seedSha256=$f.seedSha256;confirmed=$true}
 Check ($seed.exit -eq 0 -and $seed.body.data.state -eq 'IMPORTED' -and (PortsFree)) 'seed imported and database closed'
 $request=@{rootPublicKey=$f.rootPublicKey}
 $bad=CallBridge staged-branch-status @{rootPublicKey=$prepared.body.data.public_key}
 Check ($bad.exit -ne 0 -and (PortsFree)) 'wrong root signer rejected and database stopped'
 $ini="$data\mysql.ini";$original=[IO.File]::ReadAllBytes($ini)
 try{
  [IO.File]::AppendAllText($ini,"`nskip-grant-tables`n")
  Check ((CallBridge staged-branch-status $request).exit -ne 0 -and (PortsFree)) 'untrusted MySQL config rejected before bootstrap'
 }finally{[IO.File]::WriteAllBytes($ini,$original)}
 $status=CallBridge staged-branch-status $request
 Check ($status.exit -eq 0 -and $status.body.data.staff.Count -eq 1 -and $status.body.data.staff[0].grants.Count -eq 1 -and $status.body.data.physical.database_name -eq 'mrasim' -and (PortsFree)) 'verified marker, physical identity and scoped staff read'
 if($env:MRASIM_TEST_STAGED_SCHEMA_NEGATIVE -ceq '1'){
 Probe-StagedSchemaSql "INSERT INTO mrasim_booking_peer_heartbeat_v1(org_id,unit_id,node_id,scope_sha256,request_sha256,pull_wire,reply_wire,issued_at,seen_at) VALUES(REPEAT('1',32),REPEAT('2',32),REPEAT('3',32),REPEAT('4',64),REPEAT('5',64),'synthetic-pull','synthetic-reply',100,101)"
 Check ((CallBridge staged-branch-status $request).exit -ne 0 -and (PortsFree)) 'nonempty preactivation technical journal rejected'
 Probe-StagedSchemaSql 'DELETE FROM mrasim_booking_peer_heartbeat_v1'
 Check ((CallBridge staged-branch-status $request).exit -eq 0 -and (PortsFree)) 'empty exact technical schema remains accepted'
 Probe-StagedSchemaSql 'CREATE TABLE staged_unexpected_qa (id INT PRIMARY KEY) ENGINE=InnoDB'
 Check ((CallBridge staged-branch-status $request).exit -ne 0 -and (PortsFree)) 'unknown physical table rejected before staff read'
 Probe-StagedSchemaSql 'DROP TABLE staged_unexpected_qa; ALTER TABLE mrasim_booking_intents_v1 ADD COLUMN invalid_shape INT'
 Check ((CallBridge staged-branch-status $request).exit -ne 0 -and (PortsFree)) 'malformed known technical table rejected'
 Probe-StagedSchemaSql 'ALTER TABLE mrasim_booking_intents_v1 DROP COLUMN invalid_shape'
 $status=CallBridge staged-branch-status $request
 Check ($status.exit -eq 0 -and $status.body.data.staff.Count -eq 1 -and $status.body.data.staff[0].grants.Count -eq 1 -and $status.body.data.physical.database_name -eq 'mrasim' -and (PortsFree)) 'exact restored shape and scoped staff after negative fixtures'

 }
 $staff=$status.body.data.staff[0];$grantIds=@($staff.grants[0].grant_id);$roleIds=@($staff.grants[0].role_id)
 $bad=@{rootPublicKey=$f.rootPublicKey;user=$staff.id;roleIds=$roleIds;grantIds=@('0'*32);username='localqa'}
 Check ((CallBridge credential-prepare $bad).exit -ne 0 -and (PortsFree)) 'wrong delegated grant rejected'
 $challenge=CallBridge credential-prepare @{rootPublicKey=$f.rootPublicKey;user=$staff.id;roleIds=$roleIds;grantIds=$grantIds;username='localqa'}
 Check ($challenge.exit -eq 0 -and $challenge.body.data.request.user -eq $staff.id -and (PortsFree)) 'local node authorization challenge created'
 $challengeFile=Join-Path $scope 'challenge.json'
 [IO.File]::WriteAllText($challengeFile,$challenge.body.data.requestWire,[Text.UTF8Encoding]::new($false))
 $credentialFile=Join-Path $scope 'staff.mrasimcred'
 $credentialSha=& $php "$PSScriptRoot\staged-branch-signing-fixture.php" credential $signer $challengeFile "$identity\public-identity.json" $credentialFile
 if($LASTEXITCODE -ne 0){throw 'Node signature/central fixture authorization failed'}
 $auth=@{rootPublicKey=$f.rootPublicKey;packagePath=$credentialFile;packageSha256=$credentialSha}
 $preview=CallBridge credential-inspect $auth
 Check ($preview.exit -eq 0 -and $preview.body.data.user -eq $staff.id -and $preview.body.data.state -eq 'AUTHORIZATION_READY' -and !$preview.body.data.login_enabled -and (PortsFree)) 'signed credential preflight exact staff, no login'
 $pw='Synthetic-Branch-Password-987!'
 $c=$auth.Clone();$c.password=$pw;$c.confirmPassword='mismatch';$c.confirmed=$true
 Check ((CallBridge credential-stage $c).exit -ne 0 -and (PortsFree)) 'password mismatch rejected'
 $c.confirmPassword=$pw
 $stage=CallBridge credential-stage $c
 Check ($stage.exit -eq 0 -and $stage.body.data.state -eq 'CREDENTIAL_STAGED' -and $stage.body.data.login_enabled -eq $false -and !$stage.raw.Contains($pw) -and !$stage.error.Contains($pw) -and (PortsFree)) 'local password prepared without login or plaintext exposure'
 Check ((CallBridge credential-stage $c).exit -ne 0 -and (PortsFree)) 'credential authorization cannot be replayed/reset'
 $statusFile=Join-Path $scope 'physical.json';WriteJson $statusFile $status.body.data
 $physical=CallBridge physical-binding-request $request
 Check ($physical.exit -eq 0 -and $physical.body.data.summary.server_uuid -eq $status.body.data.physical.server_uuid -and (PortsFree)) 'actual physical binding request signed locally without enabling service'
 $physicalFile=Join-Path $scope 'physical.mrasimbindrequest'
 [IO.File]::WriteAllText($physicalFile,$physical.body.data.wire,[Text.UTF8Encoding]::new($false))
 & $php "$PSScriptRoot\local-acceptance-public-verify.php" physical $physicalFile "$identity\public-identity.json" $statusFile $physical.body.data.sha256
 if($LASTEXITCODE -ne 0){throw 'Physical binding public proof rejected'}
 $bindingFile=Join-Path $scope 'branch.mrasimbinding'
 $bindingSha=& $php "$PSScriptRoot\staged-branch-signing-fixture.php" binding $signer $statusFile $bindingFile
 if($LASTEXITCODE -ne 0){throw 'Root binding fixture failed'}
 $bind=@{rootPublicKey=$f.rootPublicKey;packagePath=$bindingFile;packageSha256=$bindingSha;confirmed=$true}
 $bad=$bind.Clone();$bad.packageSha256='9'*64
 Check ((CallBridge binding-stage $bad).exit -ne 0 -and (PortsFree)) 'binding digest mismatch denied'
 $binding=CallBridge binding-stage $bind
 Check ($binding.exit -eq 0 -and $binding.body.data.summary.state -eq 'STAGED' -and !$binding.body.data.summary.write_authority -and !$binding.body.data.summary.replication_enabled -and $binding.body.data.bindingWire -and (PortsFree)) 'root authorized local node-signed physical binding staged'
 $bindingResult=Join-Path $scope 'binding-result.json';WriteJson $bindingResult $binding.body.data
 $bindingProof=Join-Path $scope 'proof.mrasimbindproof'
 [IO.File]::WriteAllText($bindingProof,$binding.body.data.proofWire,[Text.UTF8Encoding]::new($false))
 & $php "$PSScriptRoot\local-acceptance-public-verify.php" binding $bindingProof "$identity\public-identity.json" $statusFile $binding.body.data.proofSha256 $f.rootPublicKey
 if($LASTEXITCODE -ne 0){throw 'Dual-signed binding public proof rejected'}
 $grantFile=Join-Path $scope 'branch.mrasimgrant'
 $g=& $php "$PSScriptRoot\staged-branch-signing-fixture.php" grant $signer $bindingResult $bindingFile $f.seedSha256 $grantFile
 if($LASTEXITCODE -ne 0){throw 'Synthetic signed center declaration fixture failed'};$g=$g|ConvertFrom-Json
 $grant=@{rootPublicKey=$f.rootPublicKey;packagePath=$grantFile;packageSha256=$g.sha256;centralPublicKey=$g.centralPublicKey;centralFingerprint=$g.centralFingerprint;confirmed=$true}
 $bad=$grant.Clone();$bad.centralFingerprint='9'*64
 Check ((CallBridge grant-stage $bad).exit -ne 0 -and (PortsFree)) 'wrong independent center pin rejected'
 $result=CallBridge grant-stage $grant
 Check ($result.exit -eq 0 -and $result.body.data.state -eq 'GRANT_STAGED' -and $result.body.data.write_authority -eq $false -and $result.body.data.replication_enabled -eq $false -and (PortsFree)) 'signed grant staged only, database shutdown'
 $pins=@{rootPublicKey=$f.rootPublicKey;centralPublicKey=$g.centralPublicKey;centralFingerprint=$g.centralFingerprint}
 $empty=CallBridge acceptance-current $pins
 Check ($empty.exit -eq 0 -and $empty.body.data.state -eq 'NO_ACCEPTANCE' -and (PortsFree)) 'no receipt before explicit local acceptance'
 $accept=$pins.Clone();$accept.packagePath=$credentialFile;$accept.packageSha256=$credentialSha;$accept.confirmed=$true
 $bad=$accept.Clone();$bad.packageSha256='5'*64
 Check ((CallBridge acceptance-stage $bad).exit -ne 0 -and (PortsFree)) 'wrong original authorization digest rejected'
 $bad=$accept.Clone();$bad.centralFingerprint='9'*64
 Check ((CallBridge acceptance-stage $bad).exit -ne 0 -and (PortsFree)) 'wrong center pin denied in acceptance'
 $receipt=CallBridge acceptance-stage $accept
 Check ($receipt.exit -eq 0 -and $receipt.body.data.summary.state -eq 'ACTIVATION_RECORDED' -and !$receipt.body.data.summary.login_enabled -and !$receipt.body.data.summary.write_authority -and !$receipt.body.data.summary.replication_enabled -and (PortsFree)) 'actual local acceptance recorded only'
 $receiptFile=Join-Path $scope 'receipt.mrasimaccept'
 [IO.File]::WriteAllText($receiptFile,$receipt.body.data.receiptWire,[Text.UTF8Encoding]::new($false))
 & $php "$PSScriptRoot\local-acceptance-public-verify.php" receipt $receiptFile "$identity\public-identity.json" $statusFile $receipt.body.data.receiptSha256
 if($LASTEXITCODE -ne 0){throw 'Local acceptance public proof rejected'}
 $private=(Get-Content "$identity\branch-node.json" -Raw|ConvertFrom-Json).secret
 Check (!$receipt.raw.Contains($pw) -and !$receipt.raw.Contains($private) -and !$receipt.error.Contains($private) -and !$receipt.raw.Contains('localqa')) 'acceptance exports no password, alias or node secret'
 $copy=CallBridge acceptance-current $pins
 Check ($copy.exit -eq 0 -and $copy.body.data.receiptWire -ceq $receipt.body.data.receiptWire -and $copy.body.data.receiptSha256 -ceq $receipt.body.data.receiptSha256 -and (PortsFree)) 'verified receipt re-export exact after restart'
 $same=CallBridge acceptance-stage $accept
 Check ($same.exit -eq 0 -and $same.body.data.receiptWire -ceq $receipt.body.data.receiptWire -and (PortsFree)) 'exact acceptance replay yields same immutable receipt'
 $after=CallBridge status
 Check ($after.body.data.branchSeedState -eq 'IMPORTED' -and !$after.body.data.configured -and !(Test-Path "$data\installation.json") -and !(Test-Path "$data\storage\app.key") -and (PortsFree)) 'profile remains unconfigured and quarantined'
 $blocked=$false
 try{& "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data|Out-Null}catch{$blocked=$true}
 Check ($blocked -and (PortsFree)) 'normal web server startup explicitly refused'
 # Engineering readback of the actual isolated database; never login or open web services.
 & "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data -DatabaseOnly|Out-Null
 try{
  $env:SYNTHETIC_QA_PASSWORD=$pw
  & $php "$PSScriptRoot\staged-branch-readback.php" accepted
  if($LASTEXITCODE -ne 0){throw 'Staged readback failed'}
 }finally{
  Remove-Item Env:SYNTHETIC_QA_PASSWORD -ErrorAction SilentlyContinue
  $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
  try{& $mysqladmin --protocol=TCP -h 127.0.0.1 -P 43306 -u root shutdown|Out-Null;if($LASTEXITCODE -ne 0){throw 'Fixture shutdown failed'}}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 }
}finally{
 $env:LOCALAPPDATA=$oldLocal
 if(!(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue)){Remove-Item -LiteralPath $scope -Recurse -Force -ErrorAction SilentlyContinue}
}

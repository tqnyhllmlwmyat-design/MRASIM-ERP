# Synthetic isolated Windows/MySQL staged credential and authority evidence contract.
param([switch]$ExternalAnchorRepair)
$ErrorActionPreference='Stop'
$src=(Resolve-Path "$PSScriptRoot\..\src").Path
$oldLocal=$env:LOCALAPPDATA;$scope=Join-Path $env:RUNNER_TEMP ('native-local-active-'+[guid]::NewGuid().ToString('N'))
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
  $err=$p.StandardError.ReadToEndAsync();$lines=@();$body=$null
  # Match actual DesktopHost: stop reading at terminal result, do not wait
  # for unrelated long-lived managed worker descendants' pipe EOF.
  $deadline=[DateTime]::UtcNow.AddSeconds(180)
  while(!$body){
   $task=$p.StandardOutput.ReadLineAsync()
   $remaining=[Math]::Max(1,[int]($deadline-[DateTime]::UtcNow).TotalMilliseconds)
   if(!$task.Wait($remaining)){throw ('Native bridge response timed out: '+$action)}
   $line=$task.Result;if($null -eq $line){break};$lines+=@($line)
   try{$parsed=$line|ConvertFrom-Json;if($parsed.kind -in @('result','error')){$body=$parsed}}catch{}
  }
  if(!$p.WaitForExit(15000)){throw ('Native bridge process did not exit: '+$action)}
  if(!$body){throw ('No terminal response from '+$action+', exit '+$p.ExitCode)}
  return @{exit=$p.ExitCode;raw=($lines-join "`n");error=if($err.IsCompleted){$err.Result}else{''};body=$body}
 }finally{$p.Dispose()}
}
function Check($ok,[string]$name){if(!$ok){throw "FAIL $name"};Write-Host "PASS $name"}
function PortsFree{return (!(@(43306,43900,43789,43790)|Where-Object {Get-NetTCPConnection -LocalPort $_ -State Listen -ErrorAction SilentlyContinue}).Count)}
function WriteJson([string]$file,$value){[IO.File]::WriteAllText($file,($value|ConvertTo-Json -Depth 20 -Compress),[Text.UTF8Encoding]::new($false))}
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

 $fActivation=& $php "$PSScriptRoot\local-activation-signing-fixture.php" $signer $bindingFile $receiptFile "$identity\public-identity.json" $g.centralPublicKey $scope
 if($LASTEXITCODE -ne 0){throw 'Synthetic topology and lease signing failed'};$fActivation=$fActivation|ConvertFrom-Json
 $activation=@{rootPublicKey=$f.rootPublicKey;centralPublicKey=$g.centralPublicKey;centralFingerprint=$g.centralFingerprint;topologyPath=(Join-Path $scope 'branch.mrasimtopology');topologySha256=$fActivation.topologySha256;leasePath=(Join-Path $scope 'branch.mrasimlease');leaseSha256=$fActivation.leaseSha256}
 $keyPath="$data\storage\app.key";$runtimePath="$data\storage\branch-runtime.json";$journalPath="$data\storage\branch-activation-preparation.json"
 function NoNativePreparation {return (!(Test-Path $keyPath) -and !(Test-Path $runtimePath) -and !(Test-Path $journalPath))}
 $bad=$activation.Clone();$bad.topologySha256='0'*64
 Check ((CallBridge activation-preflight $bad).exit -ne 0 -and (NoNativePreparation) -and (PortsFree)) 'wrong public topology file digest denied without runtime key'
 $bad=$activation.Clone();$bad.topologyPath=Join-Path $scope 'bad.mrasimtopology';$bad.topologySha256=$fActivation.badTopologySha256
 Check ((CallBridge activation-preflight $bad).exit -ne 0 -and (NoNativePreparation) -and (PortsFree)) 'invalid signed profile certificate refused without runtime key'
 $bad=$activation.Clone();$bad.leasePath=Join-Path $scope 'wrong.mrasimlease';$bad.leaseSha256=$fActivation.wrongLeaseSha256
 Check ((CallBridge activation-preflight $bad).exit -ne 0 -and (NoNativePreparation) -and (PortsFree)) 'wrong root signed lease refused without runtime key'
 $bad=$activation.Clone();$bad.leasePath=Join-Path $scope 'expired.mrasimlease';$bad.leaseSha256=$fActivation.expiredLeaseSha256
 Check ((CallBridge activation-preflight $bad).exit -ne 0 -and (NoNativePreparation) -and (PortsFree)) 'expired lease refused without runtime key'
 $review=CallBridge activation-preflight $activation
 if($review.exit -ne 0 -or $review.body.data.state -ne 'LEASE_VERIFIED_FOR_ACTIVATION'){Write-Host ('Preview result exit='+$review.exit+' state='+$review.body.data.state+' diagnostic='+$review.body.diagnostic+' noPreparation='+(NoNativePreparation)+' portsFree='+(PortsFree))}
 Check ($review.exit -eq 0 -and $review.body.data.state -eq 'LEASE_VERIFIED_FOR_ACTIVATION' -and !$review.body.data.write_authority -and !$review.body.data.login_enabled -and (NoNativePreparation) -and (PortsFree)) 'pure verified lease/certificate preview no local runtime persistence'
 $commit=$activation.Clone();$commit.confirmed=$false
 Check ((CallBridge activation-commit $commit).exit -ne 0 -and (NoNativePreparation) -and (PortsFree)) 'activation denied without explicit confirmation'
 $commit.confirmed=$true
 [IO.File]::WriteAllText($keyPath,'untrusted-synthetic-key',[Text.UTF8Encoding]::new($false))
 Check ((CallBridge activation-commit $commit).exit -ne 0 -and (Get-Content -LiteralPath $keyPath -Raw) -ceq 'untrusted-synthetic-key' -and !(Test-Path $runtimePath) -and (PortsFree)) 'orphan preexisting local key denied without overwrite'
 Remove-Item -LiteralPath $keyPath -Force # only this synthetic fixture key
 $active=CallBridge activation-commit $commit
 if($active.exit -ne 0 -or $active.body.data.state -ne 'LOCAL_ACTIVE'){Write-Host ('Activation result exit='+$active.exit+' state='+$active.body.data.state+' diagnostic='+$active.body.diagnostic+' portsFree='+(PortsFree))}
 Check ($active.exit -eq 0 -and $active.body.data.state -eq 'LOCAL_ACTIVE' -and $active.body.data.write_authority -eq $true -and $active.body.data.replication_enabled -eq $false -and $active.body.data.session_created -eq $false -and $active.body.data.quarantine_retained -eq $true -and $active.body.data.service_started -eq $false -and $active.body.data.bootstrap_verified -eq $true -and $active.body.data.sender_bound -eq $true -and (PortsFree)) 'exact selected local activation and fresh connection verified sender bound, no web/worker launch'
 Check ((Test-Path "$data\branch-seed.pending") -and (Test-Path "$data\recovery.pending") -and !(Test-Path "$data\installation.json") -and (Test-Path $keyPath) -and (Test-Path $runtimePath) -and (Test-Path $journalPath)) 'both original markers retained and activation preparation durable'
 $localKey=Get-Content -LiteralPath $keyPath -Raw;$nodePrivate=(Get-Content "$identity\branch-node.json" -Raw|ConvertFrom-Json).secret
 $frame=Get-Content -LiteralPath $runtimePath -Raw
 Check ($localKey -cmatch '^[a-f0-9]{64}$' -and !$frame.Contains($nodePrivate) -and !$active.raw.Contains($localKey) -and !$active.raw.Contains($nodePrivate)) 'independent key protected, runtime encrypted, no plaintext key exposed'
 $kh=(Get-FileHash $keyPath).Hash;$rh=(Get-FileHash $runtimePath).Hash
 $verified=CallBridge activation-status $pins
 Check ($verified.exit -eq 0 -and $verified.body.data.state -eq 'LOCAL_ACTIVE' -and $verified.body.data.service_started -eq $false -and $verified.body.data.sender_bound -eq $true -and (PortsFree)) 'activation status safely verifies persisted evidence after restart'
 $same=CallBridge activation-commit $commit
 Check ($same.exit -eq 0 -and $same.body.data.activated_at -eq $active.body.data.activated_at -and (Get-FileHash $keyPath).Hash -eq $kh -and (Get-FileHash $runtimePath).Hash -eq $rh -and (PortsFree)) 'same signed lease retry idempotent and keys unchanged'
 $other=$commit.Clone();$other.leasePath=Join-Path $scope 'other.mrasimlease';$other.leaseSha256=$fActivation.otherLeaseSha256
 Check ((CallBridge activation-commit $other).exit -ne 0 -and (Get-FileHash $keyPath).Hash -eq $kh -and (Get-FileHash $runtimePath).Hash -eq $rh -and (PortsFree)) 'different lease cannot replace durable preparation'
 $blocked=$false;try{& "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data|Out-Null}catch{$blocked=$true}
 Check ($blocked -and (PortsFree)) 'ordinary web startup still blocked by quarantine after local activation'
 & "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data -DatabaseOnly|Out-Null
 try{
  & $php "$PSScriptRoot\local-activation-readback.php" $data
  if($LASTEXITCODE -ne 0){throw 'Local activation readback failed'}
 }finally{
  $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
  try{& $mysqladmin --protocol=TCP -h 127.0.0.1 -P 43306 -u root shutdown|Out-Null;if($LASTEXITCODE -ne 0){throw 'Fixture shutdown failed'}}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 }

 # Actual native release using the integrated managed server, certificate,
 # worker and browser. All data is synthetic under this fresh runner scope.
 for($i=0;$i -lt 30 -and !(PortsFree);$i++){Start-Sleep -Milliseconds 200}
 $status=CallBridge status
 $ip=@($status.body.data.branchReleaseAddresses)[0]
 Check ([bool]$ip -and $ip -match '^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)') 'operating system assigned private LAN address available'
 $release=$pins.Clone();$release.localIp=$ip
 $bad=$release.Clone();$bad.localIp='8.8.8.8'
 Check ((CallBridge release-preflight $bad).exit -ne 0 -and (PortsFree) -and !(Test-Path "$data\installation.json")) 'unassigned public address refused'
 $r=CallBridge release-preflight $release
 if($r.exit -ne 0){Write-Host ('Release review diagnostic='+$r.body.diagnostic)}
 Check ($r.exit -eq 0 -and $r.body.data.state -eq 'RELEASE_READY' -and $r.body.data.lease_sha256 -eq $fActivation.leaseSha256 -and $r.body.data.org -eq ('a'*32) -and (PortsFree) -and !(Test-Path "$data\server.crt") -and !(Test-Path "$data\storage\branch-release.json") -and !(Test-Path "$data\installation.json")) 'verified release review without profile/certificate or service mutation'
 $commitRelease=$release.Clone();$commitRelease.expectedLeaseSha256=$fActivation.leaseSha256;$commitRelease.confirmed=$false
 Check ((CallBridge release-commit $commitRelease).exit -ne 0 -and (PortsFree)) 'release without explicit confirmation refused'
 $commitRelease.confirmed=$true;$bad=$commitRelease.Clone();$bad.expectedLeaseSha256='0'*64
 Check ((CallBridge release-commit $bad).exit -ne 0 -and (PortsFree) -and !(Test-Path "$data\server.crt")) 'changed reviewed lease refused before certificate'
 $released=CallBridge release-commit $commitRelease
 if($released.exit -ne 0){Write-Host ('Release diagnostic='+$released.body.diagnostic)}
 Check ($released.exit -eq 0 -and $released.body.data.state -eq 'RELEASED' -and $released.body.data.service_started -and $released.body.data.worker_started -and !$released.body.data.quarantine_retained -and !$released.body.data.session_created) 'actual managed branch released and service/worker verified'
 $profile="$data\installation.json";$jPath="$data\storage\branch-release.json";$done="$data\storage\branch-release-complete.json"
 $j=Get-Content -LiteralPath $jPath -Raw -Encoding UTF8|ConvertFrom-Json;$p=Get-Content -LiteralPath $profile -Raw -Encoding UTF8|ConvertFrom-Json
 Check ($p.independentBranch -eq $true -and $p.orgId -eq ('a'*32) -and $p.branchId -eq ('b'*32) -and $p.requestedMode -eq 'LOCAL' -and $p.activeMode -eq 'LOCAL' -and $p.endpoint -eq ('https://'+$ip+':43790/') -and $p.pin -ceq $released.body.data.pin -and $j.lease_sha256 -eq $fActivation.leaseSha256 -and (Get-FileHash $profile -Algorithm SHA256).Hash.ToLowerInvariant() -ceq $j.profile_sha256 -and (Get-Content -LiteralPath $done -Raw) -ceq (Get-FileHash $jPath -Algorithm SHA256).Hash.ToLowerInvariant() -and !(Test-Path "$data\branch-seed.pending") -and !(Test-Path "$data\recovery.pending")) 'exact initial profile, independent branch scope, certificate pin and immutable release completion'
 Check (!$released.raw.Contains($pw) -and !$released.raw.Contains($localKey) -and !$released.raw.Contains($nodePrivate)) 'release exports no staff password or private key'
 $jHash=(Get-FileHash $jPath).Hash;$pHash=(Get-FileHash $profile).Hash;$certHash=(Get-FileHash "$data\server.crt").Hash
 & "$src\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $src -DataRoot $data|Out-Null
 Check (PortsFree) 'managed services and worker quiesced'
 # Simulate a crash before final completion publication only, in the isolated
 # fixture. Both quarantine markers are absent but the immutable journal exists.
 Remove-Item -LiteralPath $done
 $env:MRASIM_STORAGE="$data\storage"
 & $php "$src\bin\branch-release-lan-check.php" 2>$null
 Check ($LASTEXITCODE -ne 0 -and (PortsFree)) 'LAN TLS health refuses valid pending profile without live managed server'
 $blocked=$false;try{& "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data|Out-Null}catch{$blocked=$true}
 Check ($blocked -and (PortsFree)) 'normal startup blocked after interrupted release even with both original markers absent'
 $status=CallBridge status
 Check (!$status.body.data.configured -and $status.body.data.branchReleaseRepair -and $status.body.data.branchReleaseIp -eq $ip) 'native startup identifies interrupted release for explicit repair'
 $r=CallBridge release-preflight $release
 if($r.exit -ne 0){Write-Host ('Repair review diagnostic='+$r.body.diagnostic)}
 Check ($r.exit -eq 0 -and $r.body.data.state -eq 'RELEASE_READY' -and (Test-Path "$data\branch-seed.pending") -and (Test-Path "$data\recovery.pending") -and (PortsFree)) 'repair restores exact quarantine and re-verifies signed activation without publication overwrite'
 $released=CallBridge release-commit $commitRelease
 if($released.exit -ne 0){Write-Host ('Repair commit diagnostic='+$released.body.diagnostic)}
 Check ($released.exit -eq 0 -and $released.body.data.state -eq 'RELEASED' -and (Get-FileHash $jPath).Hash -ceq $jHash -and (Get-FileHash $profile).Hash -ceq $pHash -and (Get-FileHash "$data\server.crt").Hash -ceq $certHash -and (Get-FileHash $keyPath).Hash -ceq $kh -and (Get-FileHash $runtimePath).Hash -ceq $rh) 'exact repaired release same profile, certificate, private runtime and journal'
 # Real browser user-visible form (not an auth API shortcut). It observes
 # responses only to verify the exact user, branch and lack of foreign scope.
 & python "$PSScriptRoot\native-branch-release-login.py" $ip "$data\server-ca.crt" $staff.id ('a'*32) ('b'*32)
 if($LASTEXITCODE -ne 0){throw 'Visible released local staff login failed'}
 & "$src\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $src -DataRoot $data|Out-Null
 Check (PortsFree) 'actual released session and service stopped cleanly'
 if($ExternalAnchorRepair){
  & "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data -DatabaseOnly|Out-Null
  $fixture=& $php "$PSScriptRoot\external-anchor-prepare.php" prepare $signer
  if($LASTEXITCODE -ne 0){throw 'Synthetic external anchor preparation failed'}
  $fixture=$fixture|ConvertFrom-Json
  & "$src\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $src -DataRoot $data|Out-Null
  Check (PortsFree) 'synthetic partial anchor fixture prepared with services stopped'
  & "$PSScriptRoot\test-native-external-anchor-ui.ps1" -InstallRoot $src -DataRoot $data -User $fixture.user -Digest $fixture.anchor_sha256 -AnchorPrefix $fixture.prefix
  if(!(PortsFree)){throw 'Native external maintenance unexpectedly restarted services'}
  & "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data -DatabaseOnly|Out-Null
  & $php "$PSScriptRoot\external-anchor-prepare.php" verify $fixture.user
  if($LASTEXITCODE -ne 0){throw 'Exact repaired external runtime verification failed'}
  & "$src\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $src -DataRoot $data|Out-Null
  Check (PortsFree) 'native anchor repair verification leaves managed services stopped'
 }

}finally{
 if((Test-Path "$data\installation.json") -and !(PortsFree)){try{& "$src\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $src -DataRoot $data|Out-Null}catch{}}
 $env:LOCALAPPDATA=$oldLocal
 if(!(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue)){Remove-Item -LiteralPath $scope -Recurse -Force -ErrorAction SilentlyContinue}
}

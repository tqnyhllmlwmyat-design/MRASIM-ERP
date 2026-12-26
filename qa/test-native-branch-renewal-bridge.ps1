# Actual Windows isolated native post-release maintenance. Initial release publication below is a synthetic QA fixture, not production release UI.
$ErrorActionPreference='Stop'
$src=(Resolve-Path "$PSScriptRoot\..\src").Path
$oldLocal=$env:LOCALAPPDATA;$scope=Join-Path $env:RUNNER_TEMP ('native-renewal-'+[guid]::NewGuid().ToString('N'))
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
  $err=$p.StandardError.ReadToEndAsync();$lines=@();$body=$null;$deadline=[DateTime]::UtcNow.AddSeconds(180)
  while(!$body){
   $task=$p.StandardOutput.ReadLineAsync();$remaining=[Math]::Max(1,[int]($deadline-[DateTime]::UtcNow).TotalMilliseconds)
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
 Check ($seed.exit -eq 0 -and $seed.body.data.state -eq 'IMPORTED' -and (PortsFree)) 'actual signed local seed imported and database closed'
 $request=@{rootPublicKey=$f.rootPublicKey}
 $status=CallBridge staged-branch-status $request
 Check ($status.exit -eq 0 -and $status.body.data.staff.Count -eq 1 -and (PortsFree)) 'actual restricted physical identity and selected staff'
 $staff=$status.body.data.staff[0];$grantIds=@($staff.grants[0].grant_id);$roleIds=@($staff.grants[0].role_id)
 $challenge=CallBridge credential-prepare @{rootPublicKey=$f.rootPublicKey;user=$staff.id;roleIds=$roleIds;grantIds=$grantIds;username='localqa'}
 Check ($challenge.exit -eq 0 -and (PortsFree)) 'local one-use authorization challenge'
 $challengeFile=Join-Path $scope 'challenge.json'
 [IO.File]::WriteAllText($challengeFile,$challenge.body.data.requestWire,[Text.UTF8Encoding]::new($false))
 $credentialFile=Join-Path $scope 'staff.mrasimcred'
 $credentialSha=& $php "$PSScriptRoot\staged-branch-signing-fixture.php" credential $signer $challengeFile "$identity\public-identity.json" $credentialFile
 if($LASTEXITCODE -ne 0){throw 'Synthetic credential signing failed'}
 $pw='Synthetic-Branch-Password-987!'
 $stage=CallBridge credential-stage @{rootPublicKey=$f.rootPublicKey;packagePath=$credentialFile;packageSha256=$credentialSha;password=$pw;confirmPassword=$pw;confirmed=$true}
 Check ($stage.exit -eq 0 -and $stage.body.data.state -eq 'CREDENTIAL_STAGED' -and !$stage.body.data.login_enabled -and (PortsFree)) 'native credential staged only'
 $statusFile=Join-Path $scope 'physical.json';WriteJson $statusFile $status.body.data
 $bindingFile=Join-Path $scope 'branch.mrasimbinding'
 $bindingSha=& $php "$PSScriptRoot\staged-branch-signing-fixture.php" binding $signer $statusFile $bindingFile
 if($LASTEXITCODE -ne 0){throw 'Root binding fixture failed'}
 $binding=CallBridge binding-stage @{rootPublicKey=$f.rootPublicKey;packagePath=$bindingFile;packageSha256=$bindingSha;confirmed=$true}
 Check ($binding.exit -eq 0 -and $binding.body.data.summary.state -eq 'STAGED' -and (PortsFree)) 'native exact local physical binding staged'
 $bindingResult=Join-Path $scope 'binding-result.json';WriteJson $bindingResult $binding.body.data
 $grantFile=Join-Path $scope 'branch.mrasimgrant'
 $g=& $php "$PSScriptRoot\staged-branch-signing-fixture.php" grant $signer $bindingResult $bindingFile $f.seedSha256 $grantFile
 if($LASTEXITCODE -ne 0){throw 'Synthetic signed center declaration fixture failed'};$g=$g|ConvertFrom-Json
 $grant=CallBridge grant-stage @{rootPublicKey=$f.rootPublicKey;packagePath=$grantFile;packageSha256=$g.sha256;centralPublicKey=$g.centralPublicKey;centralFingerprint=$g.centralFingerprint;confirmed=$true}
 Check ($grant.exit -eq 0 -and $grant.body.data.state -eq 'GRANT_STAGED' -and (PortsFree)) 'native signed grant staged only'
 $receipt=CallBridge acceptance-stage @{rootPublicKey=$f.rootPublicKey;centralPublicKey=$g.centralPublicKey;centralFingerprint=$g.centralFingerprint;packagePath=$credentialFile;packageSha256=$credentialSha;confirmed=$true}
 Check ($receipt.exit -eq 0 -and $receipt.body.data.summary.state -eq 'ACTIVATION_RECORDED' -and !$receipt.body.data.summary.write_authority -and (PortsFree)) 'actual signed local acceptance recorded'
 $receiptFile=Join-Path $scope 'receipt.mrasimaccept';[IO.File]::WriteAllText($receiptFile,$receipt.body.data.receiptWire,[Text.UTF8Encoding]::new($false))
 & $php "$PSScriptRoot\local-acceptance-public-verify.php" receipt $receiptFile "$identity\public-identity.json" $statusFile $receipt.body.data.receiptSha256
 if($LASTEXITCODE -ne 0){throw 'Local receipt signature check failed'}
 # QA-only signed topology/short initial lease. Actual PHP activation and
 # guard/source preflight; no installer or normal web services.
 $fActivation=& $php "$PSScriptRoot\renewal-activation-signing-fixture.php" $signer $bindingFile $receiptFile "$identity\public-identity.json" $g.centralPublicKey $scope
 if($LASTEXITCODE -ne 0){throw 'Synthetic topology and short lease signing failed'};$fActivation=$fActivation|ConvertFrom-Json
 & "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data -DatabaseOnly|Out-Null
 try{
  $raw=& $php "$PSScriptRoot\native-renewal-prepare-active.php" $data (Join-Path $scope 'branch.mrasimtopology') (Join-Path $scope 'branch.mrasimlease') "$identity\branch-node.json" $f.seedSha256
  if($LASTEXITCODE -ne 0){throw 'Actual fixture activation failed'};$active=$raw|ConvertFrom-Json
  Check ($active.state -eq 'LOCAL_ACTIVE' -and $active.bootstrap_verified -eq $true -and !$active.session_created) 'real initial local activation and guarded sender preflight'
 }finally{& "$src\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $src -DataRoot $data|Out-Null;Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue}
 $pin=& "$src\deployment\windows\Ensure-LocalCertificate.ps1" -Php $php -DataRoot $data -CertificateScript "$src\bin\local-certificate.php"
 if($pin -isnot [string] -or !$pin){throw 'Fixture local TLS public pin unavailable'}
 # Synthetic release publication in this isolated QA only, AFTER actual guard
 # preflight and protected local cert; production native release is separate.
 $ip=@(Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred -Type Unicast -ErrorAction Stop|Where-Object { !$_.SkipAsSource -and $_.IPAddress -match '^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)' }|Select-Object -ExpandProperty IPAddress|Sort-Object -Unique)[0]
 if(!$ip){throw 'No actual private LAN IPv4 available for isolated publication fixture'}
 [IO.File]::WriteAllBytes("$data\logo.png",[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS7sAAAAASUVORK5CYII='))
 $profile=[ordered]@{orgId=('a'*32);branchId=('b'*32);independentBranch=$true;name='QA branch';logo="$data\logo.png";endpoint="https://${ip}:43790/";pin=$pin;nextVersion=1;requestedMode='LOCAL';activeMode='LOCAL'}
 $profileJson=$profile|ConvertTo-Json -Compress -Depth 8
 [IO.File]::WriteAllText("$data\installation.json",$profileJson,[Text.UTF8Encoding]::new($false))
 $prep=Get-Content "$data\storage\branch-activation-preparation.json" -Raw|ConvertFrom-Json
 $journal=[ordered]@{v=1;org=$prep.org;branch=$prep.branch;node=$prep.node;seed_sha256=$prep.seed_sha256;topology_sha256=$prep.topology_sha256;lease_sha256=$prep.lease_sha256;app_key_sha256=$prep.app_key_sha256;local_ip=$ip;pin=$pin;logo_sha256=(Get-FileHash "$data\logo.png" -Algorithm SHA256).Hash.ToLowerInvariant();profile_sha256=(Get-FileHash "$data\installation.json" -Algorithm SHA256).Hash.ToLowerInvariant();profile_json=$profileJson}
 [IO.File]::WriteAllText("$data\storage\branch-release.json",($journal|ConvertTo-Json -Compress -Depth 8),[Text.UTF8Encoding]::new($false))
 $releaseDigest=(Get-FileHash "$data\storage\branch-release.json" -Algorithm SHA256).Hash.ToLowerInvariant()
 [IO.File]::WriteAllText("$data\storage\branch-release-complete.json",$releaseDigest,[Text.UTF8Encoding]::new($false))
 Remove-Item -LiteralPath "$data\branch-seed.pending","$data\recovery.pending" -Force
 Check ((Test-Path "$data\installation.json") -and !(Test-Path "$data\branch-seed.pending") -and (PortsFree)) 'isolated synthetic publication matches released branch profile'
 $renewBridge="$src\deployment\windows\Branch-Renewal-Actions.ps1"
 function CallRenew([string]$action,$payload=@{}){
  $psi=[Diagnostics.ProcessStartInfo]::new($ps)
  $psi.Arguments=('-NoProfile -STA -ExecutionPolicy Bypass -File "'+$renewBridge+'" -Action '+$action)
  $psi.UseShellExecute=$false;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
  $psi.StandardOutputEncoding=[Text.Encoding]::UTF8;$psi.StandardErrorEncoding=[Text.Encoding]::UTF8
  $p=[Diagnostics.Process]::Start($psi)
  try{
   $p.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress -Depth 12));$p.StandardInput.Close()
   $err=$p.StandardError.ReadToEndAsync();$lines=@();$body=$null;$deadline=[DateTime]::UtcNow.AddSeconds(180)
   while(!$body){
    $task=$p.StandardOutput.ReadLineAsync();$remaining=[Math]::Max(1,[int]($deadline-[DateTime]::UtcNow).TotalMilliseconds)
    if(!$task.Wait($remaining)){throw ('Native renewal terminal response timeout: '+$action)}
    $line=$task.Result;if($null -eq $line){break};$lines+=@($line)
    try{$parsed=$line|ConvertFrom-Json;if($parsed.ok -is [bool]){$body=$parsed}}catch{}
   }
   if(!$p.WaitForExit(15000)){throw ('Native renewal process did not exit: '+$action)}
   if(!$body){throw ('No native renewal terminal result: '+$action)}
   # Native maintenance CLI excludes inheritance of pipe handles. Still
   # verify stderr within its own bounded deadline, never unbounded EOF.
   if(!$err.Wait(5000)){throw ('Native renewal stderr did not close: '+$action)}
   return @{exit=$p.ExitCode;raw=($lines-join "`n");err=$err.Result;body=$body}
  }finally{$p.Dispose()}
 }
 $status=CallRenew renewal-status
 if($status.exit -ne 0){Write-Host ("Native predecessor diagnostic phase="+$status.body.phase+" exit="+$status.exit)}
 Check ($status.exit -eq 0 -and $status.body.data.lease_sequence -eq 1 -and $status.body.data.current_predecessor_sha256 -eq $fActivation.leaseSha256 -and !$status.body.data.write_authority -and (PortsFree)) 'read-only native predecessor status; no service started'
 # Synthetic publication faults are denied before any web or worker starts.
 Remove-Item -LiteralPath "$data\storage\branch-release-complete.json" -Force
 Check ((CallRenew renewal-status).exit -ne 0 -and (PortsFree)) 'incomplete native release journal rejected'
 [IO.File]::WriteAllText("$data\storage\branch-release-complete.json",('0'*64),[Text.UTF8Encoding]::new($false))
 Check ((CallRenew renewal-status).exit -ne 0 -and (PortsFree)) 'wrong release completion fingerprint rejected'
 [IO.File]::WriteAllText("$data\storage\branch-release-complete.json",$releaseDigest,[Text.UTF8Encoding]::new($false))
 $profile.name='Changed fixture'
 [IO.File]::WriteAllText("$data\installation.json",($profile|ConvertTo-Json -Compress -Depth 8),[Text.UTF8Encoding]::new($false))
 Check ((CallRenew renewal-status).exit -ne 0 -and (PortsFree)) 'changed released profile rejected'
 $profile.name='QA branch';$profile.nextVersion=2
 [IO.File]::WriteAllText("$data\installation.json",($profile|ConvertTo-Json -Compress -Depth 8),[Text.UTF8Encoding]::new($false))
 Check ((CallRenew renewal-status).exit -eq 0 -and (PortsFree)) 'legitimate APK version increment does not invalidate release'
 $expire=[DateTimeOffset]::FromUnixTimeSeconds($active.expires_at)
 while([DateTimeOffset]::UtcNow -lt $expire.AddSeconds(1)){Start-Sleep -Milliseconds 400}
 $expired=CallRenew renewal-status
 Check ($expired.exit -eq 0 -and $expired.body.data.state -eq 'LEASE_EXPIRED' -and !$expired.body.data.lease_live -and (PortsFree)) 'expired ordinary branch still exposes verified native predecessor'
 $renewFiles=& $php "$PSScriptRoot\native-renewal-signing-fixture.php" $signer (Join-Path $scope 'branch.mrasimlease') $scope
 if($LASTEXITCODE -ne 0){throw 'Synthetic successor signing failed'};$rf=$renewFiles|ConvertFrom-Json
 $lease=@{leasePath=(Join-Path $scope 'renewed.mrasimlease');leaseSha256=$rf.sha256}
 $bad=$lease.Clone();$bad.leaseSha256='0'*64
 Check ((CallRenew renewal-inspect $bad).exit -ne 0 -and (PortsFree)) 'mistyped successor digest rejected before service restart'
 $bad=@{leasePath=(Join-Path $scope 'wrong-renewal.mrasimlease');leaseSha256=$rf.wrongSha256}
 Check ((CallRenew renewal-inspect $bad).exit -ne 0 -and (PortsFree)) 'wrong root signed successor rejected'
 $bad=@{leasePath=(Join-Path $scope 'scope-renewal.mrasimlease');leaseSha256=$rf.scopeSha256}
 Check ((CallRenew renewal-inspect $bad).exit -ne 0 -and (PortsFree)) 'wrong signed successor scope rejected'
 $review=CallRenew renewal-inspect $lease
 Check ($review.exit -eq 0 -and $review.body.data.state -eq 'RENEWAL_VERIFIED' -and $review.body.data.lease_sequence -eq 2 -and !$review.body.data.write_authority -and (PortsFree)) 'actual native bridge pure signed successor review'
 $commit=$lease.Clone();$commit.confirmed=$false
 Check ((CallRenew renewal-commit $commit).exit -ne 0 -and (PortsFree)) 'renewal without explicit confirmation denied'
 $commit.confirmed=$true
 $result=CallRenew renewal-commit $commit
 if($result.exit -ne 0){Write-Host ("Native renewal diagnostic phase="+$result.body.phase+" exit="+$result.exit)}
 Check ($result.exit -eq 0 -and $result.body.data.state -eq 'LEASE_RENEWED' -and $result.body.data.lease_sequence -eq 2 -and $result.body.data.bootstrap_verified -eq $true -and $result.body.data.sender_bound -eq $true -and $result.body.data.worker_started -eq $true -and !$result.body.data.session_created) 'root-signed renewal committed and actual guarded managed worker restarted'
 Check ((Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue) -and !(@(43900,43789,43790)|Where-Object {Get-NetTCPConnection -LocalPort $_ -State Listen -ErrorAction SilentlyContinue}) -and !(Test-Path "$data\.branch-sync-stop")) 'DB-only worker running; no web service started'
 $localKey=Get-Content -LiteralPath "$data\storage\app.key" -Raw;$nodePrivate=(Get-Content "$identity\branch-node.json" -Raw|ConvertFrom-Json).secret
 Check (!$result.raw.Contains($localKey) -and !$result.raw.Contains($nodePrivate) -and !$result.raw.Contains($pw) -and !$result.err.Contains($nodePrivate)) 'maintenance result exposes no private key/password/alias'
 $after=CallRenew renewal-status
 Check ($after.exit -eq 0 -and $after.body.data.lease_sequence -eq 2 -and $after.body.data.current_predecessor_sha256 -eq $rf.sha256 -and (PortsFree)) 'native status reloads exact successor and cooperatively stops worker'
 Check ((CallRenew renewal-commit $commit).exit -ne 0 -and (PortsFree)) 'exact successor replay denied'
 $anchor="$data\storage\branch-lease-renewals-v1\0000000002.receipt";$receiptBytes=[IO.File]::ReadAllBytes($anchor);$receiptHash=(Get-FileHash $anchor -Algorithm SHA256).Hash.ToLowerInvariant()
 Remove-Item -LiteralPath $anchor -Force # synthetic missing-anchor fault injection
 Check ((CallRenew renewal-status).exit -ne 0 -and (PortsFree)) 'missing committed private anchor fails closed'
 $repair=CallRenew repair-inspect
 Check ($repair.exit -eq 0 -and $repair.body.data.state -eq 'LEASE_ANCHOR_REPAIR_VERIFIED' -and $repair.body.data.renewal_receipt_sha256 -eq $receiptHash -and !$repair.body.data.write_authority -and (PortsFree)) 'explicit native repair preview exposes exact signed receipt digest'
 $rp=@{sequence=2;receiptSha256=$receiptHash;confirmed=$false}
 Check ((CallRenew repair-commit $rp).exit -ne 0 -and !(Test-Path $anchor) -and (PortsFree)) 'repair requires actual explicit confirmation'
 $rp.confirmed=$true;$rp.receiptSha256='5'*64
 Check ((CallRenew repair-commit $rp).exit -ne 0 -and !(Test-Path $anchor) -and (PortsFree)) 'wrong approved repair digest denied'
 $rp.receiptSha256=$receiptHash
 $fixed=CallRenew repair-commit $rp
 Check ($fixed.exit -eq 0 -and $fixed.body.data.state -eq 'LEASE_ANCHOR_REPAIRED' -and !$fixed.body.data.worker_started -and (Get-FileHash $anchor -Algorithm SHA256).Hash.ToLowerInvariant() -eq $receiptHash -and (PortsFree)) 'explicit exact signed repair recreates anchor and does not start worker'
 $badBytes=[byte[]]$receiptBytes.Clone();$badBytes[0]=$badBytes[0]-bxor 1;[IO.File]::WriteAllBytes($anchor,$badBytes)
 Check ((CallRenew repair-inspect).exit -ne 0 -and (PortsFree)) 'changed anchor cannot be overwritten by repair'
 [IO.File]::WriteAllBytes($anchor,$receiptBytes) # synthetic fixture restore
 $last=CallRenew renewal-status
 Check ($last.exit -eq 0 -and $last.body.data.lease_sequence -eq 2 -and (PortsFree)) 'verified maintenance status after fault fixture restore'
}finally{
 try{if(Test-Path "$data\installation.json"){& "$src\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $src -DataRoot $data *> $null}}catch{}
 $env:LOCALAPPDATA=$oldLocal
 if(!(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue)){Remove-Item -LiteralPath $scope -Recurse -Force -ErrorAction SilentlyContinue}
}

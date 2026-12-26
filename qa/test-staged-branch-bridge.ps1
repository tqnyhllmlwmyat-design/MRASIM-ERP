# Synthetic isolated Windows/MySQL staged credential and authority evidence contract.
$ErrorActionPreference='Stop'
$src=(Resolve-Path "$PSScriptRoot\..\src").Path
$oldLocal=$env:LOCALAPPDATA;$scope=Join-Path $env:RUNNER_TEMP ('staged-branch-'+[guid]::NewGuid().ToString('N'))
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
 $bindingFile=Join-Path $scope 'branch.mrasimbinding'
 $bindingSha=& $php "$PSScriptRoot\staged-branch-signing-fixture.php" binding $signer $statusFile $bindingFile
 if($LASTEXITCODE -ne 0){throw 'Root binding fixture failed'}
 $bind=@{rootPublicKey=$f.rootPublicKey;packagePath=$bindingFile;packageSha256=$bindingSha;confirmed=$true}
 $bad=$bind.Clone();$bad.packageSha256='9'*64
 Check ((CallBridge binding-stage $bad).exit -ne 0 -and (PortsFree)) 'binding digest mismatch denied'
 $binding=CallBridge binding-stage $bind
 Check ($binding.exit -eq 0 -and $binding.body.data.summary.state -eq 'STAGED' -and !$binding.body.data.summary.write_authority -and !$binding.body.data.summary.replication_enabled -and $binding.body.data.bindingWire -and (PortsFree)) 'root authorized local node-signed physical binding staged'
 $bindingResult=Join-Path $scope 'binding-result.json';WriteJson $bindingResult $binding.body.data
 $grantFile=Join-Path $scope 'branch.mrasimgrant'
 $g=& $php "$PSScriptRoot\staged-branch-signing-fixture.php" grant $signer $bindingResult $bindingFile $f.seedSha256 $grantFile
 if($LASTEXITCODE -ne 0){throw 'Synthetic signed center declaration fixture failed'};$g=$g|ConvertFrom-Json
 $grant=@{rootPublicKey=$f.rootPublicKey;packagePath=$grantFile;packageSha256=$g.sha256;centralPublicKey=$g.centralPublicKey;centralFingerprint=$g.centralFingerprint;confirmed=$true}
 $bad=$grant.Clone();$bad.centralFingerprint='9'*64
 Check ((CallBridge grant-stage $bad).exit -ne 0 -and (PortsFree)) 'wrong independent center pin rejected'
 $result=CallBridge grant-stage $grant
 Check ($result.exit -eq 0 -and $result.body.data.state -eq 'GRANT_STAGED' -and $result.body.data.write_authority -eq $false -and $result.body.data.replication_enabled -eq $false -and (PortsFree)) 'signed grant staged only, database shutdown'
 $after=CallBridge status
 Check ($after.body.data.branchSeedState -eq 'IMPORTED' -and !$after.body.data.configured -and !(Test-Path "$data\installation.json") -and !(Test-Path "$data\storage\app.key") -and (PortsFree)) 'profile remains unconfigured and quarantined'
 $blocked=$false
 try{& "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data|Out-Null}catch{$blocked=$true}
 Check ($blocked -and (PortsFree)) 'normal web server startup explicitly refused'
 # Engineering readback of the actual isolated database; never login or open web services.
 & "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data -DatabaseOnly|Out-Null
 try{
  $env:SYNTHETIC_QA_PASSWORD=$pw
  & $php "$PSScriptRoot\staged-branch-readback.php"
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

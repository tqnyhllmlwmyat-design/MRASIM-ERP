# Actual Windows bridge plus isolated MySQL 8.4, not installed GUI acceptance.
$ErrorActionPreference='Stop'
$src=(Resolve-Path "$PSScriptRoot\..\src").Path
$oldLocal=$env:LOCALAPPDATA
$scope=Join-Path $env:RUNNER_TEMP ('branch-seed-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $scope|Out-Null
$env:LOCALAPPDATA=$scope
$bridge="$src\deployment\windows\Setup-Bridge.ps1"
$ps=Join-Path $PSHOME 'powershell.exe';$php="$src\runtime\php\php.exe";$mysqladmin="$src\runtime\mysql\bin\mysqladmin.exe"
$data=Join-Path $scope 'MRASIM';$identity=Join-Path $scope 'MRASIM-BranchIdentity'
$wire=Join-Path $scope 'branch.seed.json';$wrong=Join-Path $scope 'wrong.seed.json'
function CallBridge([string]$action,$payload=@{}) {
 $psi=[Diagnostics.ProcessStartInfo]::new($ps)
 $psi.Arguments="-NoProfile -STA -ExecutionPolicy Bypass -File `"$bridge`" -Action $action"
 $psi.UseShellExecute=$false;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 $psi.StandardOutputEncoding=[Text.Encoding]::UTF8;$psi.StandardErrorEncoding=[Text.Encoding]::UTF8
 $p=[Diagnostics.Process]::Start($psi)
 try {
  $p.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress));$p.StandardInput.Close()
  $out=$p.StandardOutput.ReadToEndAsync();$err=$p.StandardError.ReadToEndAsync()
  if(!$p.WaitForExit(180000)){throw 'Bridge test timed out; quarantine preserved'}
  $lines=@($out.Result -split '\r?\n'|Where-Object {$_ -ne ''})
  if(!$lines.Count){throw ('Bridge '+$action+' returned no JSON, exit '+$p.ExitCode+': '+($err.Result -replace '[A-Za-z0-9+/]{48,}={0,2}','[redacted]'))}
  return @{exit=$p.ExitCode;raw=$out.Result;error=$err.Result;body=($lines[-1]|ConvertFrom-Json)}
 }finally{$p.Dispose()}
}
function Check($ok,[string]$name){if(!$ok){throw "FAIL $name"};Write-Host "PASS $name"}
function PortUsed([int]$port){return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)}
try{
 $prepared=CallBridge prepare-branch @{orgId=('a'*32);branchId=('b'*32)}
 Check ($prepared.exit -eq 0) 'real staged recipient identity prepared'
 $f=& $php "$PSScriptRoot\branch-seed-windows-fixture.php" make "$identity\public-identity.json" $wire $wrong
 if($LASTEXITCODE -ne 0){throw 'Fixture generation failed'}
 $f=$f|ConvertFrom-Json
 $request=@{seedPath=$wire;rootPublicKey=$f.rootPublicKey;rootFingerprint=$f.rootFingerprint;seedSha256=$f.seedSha256}
 $status=CallBridge status
 Check ($status.body.data.branchSeedState -eq 'READY' -and !$status.body.data.configured) 'prepared node eligible for fresh seed'
 $bad=$request.Clone();$bad.seedSha256='a'*64
 Check ((CallBridge preflight-branch-seed $bad).exit -ne 0 -and !(Test-Path $data)) 'wrong seed digest rejected without DB'
 $bad=$request.Clone();$bad.rootFingerprint='a'*64
 Check ((CallBridge preflight-branch-seed $bad).exit -ne 0 -and !(Test-Path $data)) 'wrong out-of-band root fingerprint rejected without DB'
 $bad=$request.Clone();$bad.rootPublicKey=$prepared.body.data.public_key
 $bad.rootFingerprint=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Convert]::FromBase64String($bad.rootPublicKey))).Replace('-','').ToLowerInvariant()
 Check ((CallBridge preflight-branch-seed $bad).exit -ne 0 -and !(Test-Path $data)) 'wrong root signer rejected without DB'
 $bad=$request.Clone();$bad.seedPath=$wrong;$bad.seedSha256=$f.wrongSha256
 Check ((CallBridge preflight-branch-seed $bad).exit -ne 0 -and !(Test-Path $data)) 'validly signed wrong node rejected without DB'
 $valid=CallBridge preflight-branch-seed $request
 Check ($valid.exit -eq 0 -and $valid.body.data.sha256 -ceq $f.seedSha256 -and $valid.body.data.counts.org_units -eq 2 -and !(Test-Path $data)) 'real verified preflight no DB mutation'
 $import=$request.Clone();$import.confirmed=$true
 $bad=$request.Clone();$bad.confirmed='true'
 Check ((CallBridge import-branch-seed $bad).exit -ne 0 -and !(Test-Path $data)) 'nonboolean confirmation denied'
 New-Item -ItemType Directory $data|Out-Null
 'sentinel'|Set-Content "$data\existing.txt"
 Check ((CallBridge import-branch-seed $import).exit -ne 0 -and (Get-Content "$data\existing.txt") -eq 'sentinel') 'existing root unchanged'
 'pending'|Set-Content "$data\branch-seed.pending"
 Check ((CallBridge status).body.data.branchSeedState -eq 'QUARANTINED' -and (CallBridge import-branch-seed $import).exit -ne 0) 'interrupted staging not automatically retried'
 Remove-Item -LiteralPath $data -Force -Recurse
 $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,43306)
 $listener.Start()
 try{Check ((CallBridge import-branch-seed $import).exit -ne 0 -and !(Test-Path $data)) 'occupied DB port denied without touching listener'}finally{$listener.Stop()}
 $result=CallBridge import-branch-seed $import
 Check ($result.exit -eq 0 -and $result.body.data.state -ceq 'IMPORTED' -and $result.body.data.write_authority -eq $false -and $result.body.data.replication_enabled -eq $false) 'actual import succeeded staged only'
 Check ((Test-Path "$data\branch-seed.pending") -and (Test-Path "$data\recovery.pending") -and !(Test-Path "$data\installation.json") -and !(Test-Path "$data\connected-workstation.json") -and !(Test-Path "$data\storage\app.key")) 'persistent quarantine and no configured/owner identity'
 Check (!(@(43306,43900,43789,43790)|Where-Object {PortUsed $_}).Count) 'fresh database stopped and public service ports never opened'
 $status=CallBridge status
 Check ($status.body.data.branchSeedState -eq 'IMPORTED' -and !$status.body.data.configured -and $status.body.data.branchSeedResult.sha256 -ceq $f.seedSha256) 'restart staged completion visible but not configured'
 Check ((CallBridge import-branch-seed $import).exit -ne 0) 'repeat seed blocked'
 $private=(Get-Content "$identity\branch-node.json" -Raw|ConvertFrom-Json).secret
 Check (!$result.raw.Contains($private) -and !$result.error.Contains($private) -and !$status.raw.Contains($private)) 'recipient secret never exposed'
 # Engineering-only read-back of the quarantined DB. Never run ordinary web/server/login.
 & "$src\deployment\windows\Server.ps1" -InstallRoot $src -DataRoot $data -DatabaseOnly|Out-Null
 try{
  & $php "$PSScriptRoot\branch-seed-windows-fixture.php" check
  if($LASTEXITCODE -ne 0){throw 'Read-back failed'}
 }finally{
  $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
  try{& $mysqladmin --protocol=TCP -h 127.0.0.1 -P 43306 -u root shutdown|Out-Null;if($LASTEXITCODE -ne 0){throw 'Fixture shutdown failed'}}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 }
}finally{
 $env:LOCALAPPDATA=$oldLocal
 # Only remove the dedicated synthetic directory if database listener is confirmed stopped.
 if(!(PortUsed 43306)){Remove-Item -LiteralPath $scope -Force -Recurse -ErrorAction SilentlyContinue}
}

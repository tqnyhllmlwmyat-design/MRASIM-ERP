# Isolated Windows engineering contract; no installed system or live data.
$ErrorActionPreference='Stop'
$src=(Resolve-Path "$PSScriptRoot\..\src").Path
$oldLocal=$env:LOCALAPPDATA
$scope=Join-Path $env:RUNNER_TEMP ('branch-identity-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $scope | Out-Null
$env:LOCALAPPDATA=$scope
$phpSource=(Get-Command php.exe).Source
$phpDir=Split-Path $phpSource
New-Item -ItemType Directory -Force "$src\runtime\php"|Out-Null
Copy-Item "$phpDir\*" "$src\runtime\php" -Recurse -Force
'{}'|Set-Content "$src\runtime\ready.json"
& "$src\runtime\php\php.exe" -r "exit(extension_loaded('sodium')?0:1);"
if($LASTEXITCODE -ne 0){throw 'Sodium unavailable in fixture runtime'}
$bridge="$src\deployment\windows\Setup-Bridge.ps1"
$ps=Join-Path $PSHOME 'powershell.exe'
$private=Join-Path $scope 'MRASIM-BranchIdentity'
$data=Join-Path $scope 'MRASIM'
$org='a'*32;$branch='b'*32
function RunBridge([string]$action,[string]$json='{}') {
  $psi=[Diagnostics.ProcessStartInfo]::new($ps)
  $psi.Arguments="-NoProfile -STA -ExecutionPolicy Bypass -File `"$bridge`" -Action $action"
  $psi.UseShellExecute=$false;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
  $psi.StandardOutputEncoding=[Text.Encoding]::UTF8;$psi.StandardErrorEncoding=[Text.Encoding]::UTF8
  $p=[Diagnostics.Process]::Start($psi)
  try {
    $p.StandardInput.WriteLine($json);$p.StandardInput.Close()
    $out=$p.StandardOutput.ReadToEnd();$err=$p.StandardError.ReadToEnd()
    $p.WaitForExit()
    return @{exit=$p.ExitCode;raw=$out;error=$err;body=($out|ConvertFrom-Json)}
  }finally{$p.Dispose()}
}
function Check($ok,[string]$message){if(!$ok){throw "FAIL $message"};Write-Host "PASS $message"}
try{
  $status=RunBridge status
  Check ($status.exit -eq 0 -and $status.body.data.branchPreparationEligible -eq $true -and !$status.body.data.configured) 'fresh setup eligible'
  $bad=RunBridge prepare-branch '{"orgId":"wrong","branchId":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}'
  Check ($bad.exit -ne 0 -and !(Test-Path $private)) 'invalid IDs rejected without files'
  New-Item -ItemType Directory $data|Out-Null
  'sentinel'|Set-Content "$data\working.txt"
  $request=@{orgId=$org;branchId=$branch}|ConvertTo-Json -Compress
  $bad=RunBridge prepare-branch $request
  Check ($bad.exit -ne 0 -and !(Test-Path $private) -and (Get-Content "$data\working.txt") -eq 'sentinel') 'existing data root denied and untouched'
  Remove-Item -LiteralPath $data -Recurse -Force
  $result=RunBridge prepare-branch $request
  Check ($result.exit -eq 0 -and $result.body.kind -eq 'result') 'real bridge prepared identity'
  $pub=$result.body.data
  $keys=@($pub.PSObject.Properties.Name|Sort-Object)
  Check (($keys -join ',') -eq 'branch,node,org,proof,public_key' -and $pub.org -ceq $org -and $pub.branch -ceq $branch) 'public-only response with exact IDs'
  & "$src\runtime\php\php.exe" "$PSScriptRoot\test-branch-identity-proof.php" "$private\public-identity.json"
  if($LASTEXITCODE -ne 0){throw 'Actual public proof rejected'}
  Check (!(Test-Path $data)) 'no database root created'
  $secretPath=Join-Path $private 'branch-node.json'
  $saved=Get-Content -LiteralPath $secretPath -Raw|ConvertFrom-Json
  Check ($saved.state -ceq 'STAGED' -and $saved.write_authority -eq $false -and $saved.node -ceq $pub.node -and $saved.public_key -ceq $pub.public_key) 'staged private identity matches public proof'
  Check (!$result.raw.Contains([string]$saved.secret) -and !$result.error.Contains([string]$saved.secret)) 'secret absent from response and stderr'
  $identityHash=(Get-FileHash $secretPath).Hash
  $acl=Get-Acl -LiteralPath $private
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $allowed=@($sid,'S-1-5-18','S-1-5-32-544')
  Check ($acl.AreAccessRulesProtected -and @($acl.Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed}).Count -eq 0) 'protected private ACL'
  $duplicate=RunBridge prepare-branch $request
  Check ($duplicate.exit -ne 0 -and (Get-FileHash $secretPath).Hash -eq $identityHash) 'duplicate cannot overwrite'
  $status=RunBridge status
  Check ($status.exit -eq 0 -and !$status.body.data.branchPreparationEligible -and !$status.body.data.configured -and $status.body.data.preparedBranchIdentity.node -ceq $pub.node -and !$status.raw.Contains([string]$saved.secret)) 'restart public-only, remains unconfigured'
  $blocked=RunBridge provision '{}'
  Check ($blocked.exit -ne 0 -and !(Test-Path $data)) 'no alternate provision after staged node'
}finally{$env:LOCALAPPDATA=$oldLocal;Remove-Item -LiteralPath $scope -Force -Recurse}

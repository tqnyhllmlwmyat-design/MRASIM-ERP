# One-time release of an already cryptographically accepted fresh branch only.
. "$PSScriptRoot\Runtime-FileSha256.ps1"
. "$PSScriptRoot\Branch-Release-Guard.ps1"
function Get-BranchReleaseAddresses {
 return @(Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred -Type Unicast -ErrorAction SilentlyContinue|Where-Object {!$_.SkipAsSource -and $_.IPAddress -match '^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)'}|Select-Object -ExpandProperty IPAddress|Sort-Object -Unique)
}
function Write-BranchReleaseExclusive([string]$Path,[string]$Value){
 $b=[Text.UTF8Encoding]::new($false).GetBytes($Value)
 $f=[IO.File]::Open($Path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 try{$f.Write($b,0,$b.Length);$f.Flush($true)}finally{$f.Dispose()}
}
function Confirm-ReleasePortsFree {
 foreach($port in @(43306,43900,43789,43790)){if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw 'Release requires stopped managed services'}}
}
function Restore-ReleaseMarkers {
 # Do not remove any files or repair mismatched marker bytes.
 foreach($pair in @(@('branch-seed.pending','STAGED'),@('recovery.pending','BRANCH_SEED_STAGED'))){
  $p=Join-Path $data $pair[0]
  if(ExistingPath $p){if((Read-BranchReleaseFile $p 64) -cne $pair[1]){throw 'Conflicting quarantine marker'}}else{Write-BranchReleaseExclusive $p $pair[1]}
 }
}
function Get-ReleaseRepairStatus($public) {
 try{
  if(!$public -or $data -ine $defaultData){return $null}
  Assert-SeedDirectory $data;Assert-SeedDirectory $identityDir
  $j=Get-BranchReleaseJournal $data
  if(!$j -or $j.complete -or $j.value.org -cne $public.org -or $j.value.branch -cne $public.branch -or $j.value.node -cne $public.node){return $null}
  # The durable seed summary remains public only. Cryptographic verification
  # is repeated by release-verify before any profile/marker publication.
  $f=Read-BranchReleaseFile "$data\branch-seed-result.json" 8192|ConvertFrom-Json
  $summary=Confirm-SeedSummary $f $public $f.sha256 -Imported
  if($summary.sha256 -cne $j.value.seed_sha256){return $null}
  return @{summary=$summary;localIp=$j.value.local_ip}
 }catch{return $null}
}
function Invoke-ReleaseVerification($request,[bool]$cert,[bool]$repair){
 $context=Confirm-ActivationStore -AllowReleaseProfile:$repair
 $payload=@{rootPublicKey=$request.rootPublicKey;centralPublicKey=$request.centralPublicKey;centralFingerprint=$request.centralFingerprint;org=$context.public.org;branch=$context.public.branch;node=$context.public.node;nodePublicKey=$context.public.public_key;seedSha256=$context.seed.sha256;dataRoot=$data;localIp=$request.localIp;certificateRequired=$cert}
 Confirm-ReleasePortsFree
 try{
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -DatabaseOnly|Out-Null
  if(!(Assert-SeedDatabaseProcess)){throw 'Could not prove isolated database process'}
  return (Invoke-ActivationPhp 'release-verify' $payload)
 }finally{try{Stop-SeedDatabase}finally{Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue}}
}
function Confirm-ReleaseProfile($verified,$existing){
 $prep=Read-BranchReleaseFile "$data\storage\branch-activation-preparation.json" 8192|ConvertFrom-Json
 if($prep.org -cne $verified.org -or $prep.branch -cne $verified.partition -or $prep.node -cne $verified.node -or $prep.seed_sha256 -cne $verified.seed_sha256 -or $prep.topology_sha256 -cne $verified.topology_sha256 -or $prep.lease_sha256 -cne $verified.lease_sha256){throw 'Release preparation mismatch'}
 $logo=Join-Path $data 'logo.png';$default=Join-Path $root 'public\icons\icon-512.png'
 $logoSha=(Get-MrasimRuntimeFileSha256 -LiteralPath $default).ToLowerInvariant()
 if(!(ExistingPath $logo)){
  if($existing){throw 'Release logo missing'}
  $f=[IO.File]::Open($logo,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try{$bytes=[IO.File]::ReadAllBytes($default);$f.Write($bytes,0,$bytes.Length);$f.Flush($true)}finally{$f.Dispose()}
 }
 $logoItem=Get-Item -LiteralPath $logo -Force
 if($logoItem.PSIsContainer -or ($logoItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-MrasimRuntimeFileSha256 -LiteralPath $logo).ToLowerInvariant() -cne $logoSha){throw 'Unexpected release logo'}
 $profile=[ordered]@{orgId=$verified.org;branchId=$verified.partition;independentBranch=$true;name=$verified.org_name;logo=$logo;endpoint=('https://'+$verified.local_ip+':43790/');pin=$verified.pin;nextVersion=1;requestedMode='LOCAL';activeMode='LOCAL'}
 $profileJson=$profile|ConvertTo-Json -Compress
 $j=[ordered]@{v=1;org=$verified.org;branch=$verified.partition;node=$verified.node;seed_sha256=$verified.seed_sha256;topology_sha256=$verified.topology_sha256;lease_sha256=$verified.lease_sha256;app_key_sha256=$prep.app_key_sha256;local_ip=$verified.local_ip;pin=$verified.pin;logo_sha256=$logoSha;profile_sha256=(BranchReleaseHash $profileJson);profile_json=$profileJson}
 $jpath="$data\storage\branch-release.json"
 if(!$existing){Write-BranchReleaseExclusive $jpath ($j|ConvertTo-Json -Compress)}
 else{foreach($key in $j.Keys){if($existing.value.$key -cne $j[$key]){throw 'Immutable release journal mismatch'}}}
 $guard=Get-BranchReleaseJournal $data
 if(!$guard -or $guard.complete){throw 'Invalid pending release journal'}
 return $guard
}
function Confirm-ReleaseLan($verified){
 if($verified.local_ip -cnotin @(Get-BranchReleaseAddresses)){throw 'Selected local LAN address changed'}
 $listeners=@(Get-NetTCPConnection -LocalPort 43790 -State Listen -ErrorAction SilentlyContinue)
 if(!$listeners.Count){throw 'HTTPS listener absent'}
 foreach($listener in $listeners){
  $process=Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
  if(!$process.ExecutablePath -or [IO.Path]::GetFullPath($process.ExecutablePath) -ine [IO.Path]::GetFullPath("$root\runtime\caddy\caddy.exe")){throw 'Unexpected HTTPS listener ownership'}
 }
 $response=& "$root\runtime\php\php.exe" "$root\bin\branch-release-lan-check.php" 2>$null
 if($LASTEXITCODE -ne 0 -or $response -cne 'BRANCH_RELEASE_LAN_VERIFIED'){throw 'Exact pinned LAN HTTPS session could not be verified'}
}
function Confirm-ReleaseWorker {
 . "$PSScriptRoot\Branch-Sync-Lifecycle.ps1"
 for($i=0;$i -lt 40;$i++){
  $lock=Open-BranchSyncFileLock $data '.branch-sync-worker.lock'
  if($lock){$lock.Dispose()}else{
   $procs=@(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'"|Where-Object {$_.CommandLine -and $_.CommandLine.Contains("$PSScriptRoot\Branch-Sync-Worker.ps1") -and $_.CommandLine.Contains(' -Mode Run') -and $_.CommandLine.Contains($data)})
   if($procs.Count -eq 1){return}
  }
  Start-Sleep -Milliseconds 250
 }
 throw 'Managed branch synchronization worker not confirmed'
}
function Invoke-BranchReleaseAction([string]$action,$request){
 $script:releaseStep='request'
 $expected=if($action -eq 'release-commit'){'centralFingerprint,centralPublicKey,confirmed,expectedLeaseSha256,localIp,rootPublicKey'}else{'centralFingerprint,centralPublicKey,localIp,rootPublicKey'}
 if((@($request.PSObject.Properties.Name|Sort-Object)-join ',') -cne $expected -or !(PublicBytes $request.rootPublicKey 32) -or !(PublicBytes $request.centralPublicKey 32) -or !(SeedDigest $request.centralFingerprint) -or $request.localIp -isnot [string] -or $request.localIp -cnotin @(Get-BranchReleaseAddresses)){throw 'Invalid release request or unassigned LAN address'}
 if($action -eq 'release-commit' -and ($request.confirmed -isnot [bool] -or !$request.confirmed -or !(SeedDigest $request.expectedLeaseSha256))){throw 'Explicit release confirmation and reviewed lease required'}
 $script:releaseStep='quarantine';if($data -ine $defaultData){throw 'Fixed local profile required'}
 Assert-SeedDirectory $data;Assert-SeedDirectory $identityDir;Confirm-ReleasePortsFree
 if((ExistingPath "$data\connected-workstation.json") -or (ExistingPath "$data\installation.json.pending") -or (ExistingPath "$data\storage\.migration-quarantine")){throw 'Conflicting profile or quarantine'}
 $existing=Get-BranchReleaseJournal $data
 if($existing){
  $public=Get-PublicIdentity
  if(!$public -or $existing.complete -or $existing.value.org -cne $public.org -or $existing.value.branch -cne $public.branch -or $existing.value.node -cne $public.node -or $existing.value.local_ip -cne $request.localIp){throw 'Immutable release scope or address differs'}
  if($action -eq 'release-commit' -and $existing.value.lease_sha256 -cne $request.expectedLeaseSha256){throw 'Reviewed release lease changed'}
  # Safe recovery of interrupted publication, not activation. Only exact
  # private pending journal/profile can restore missing protective markers.
  Restore-ReleaseMarkers
 }elseif((ExistingPath "$data\installation.json") -or !(ExistingPath "$data\branch-seed.pending") -or !(ExistingPath "$data\recovery.pending")){throw 'Fresh quarantined branch required'}
 $script:releaseStep='proof';Send-Bridge @{kind='progress';stage='release-proof';message='إعادة التحقق من الهوية والترخيص المحلي وقاعدة البيانات المحجوزة…'}
 $verified=Invoke-ReleaseVerification $request $false ([bool]$existing)
 if($verified.state -cne 'LOCAL_ACTIVE' -or !$verified.bootstrap_verified -or !$verified.sender_bound -or $verified.service_started -or !$verified.quarantine_retained){throw 'Local branch activation not verified'}
 if($existing -and ($existing.value.lease_sha256 -cne $verified.lease_sha256 -or $existing.value.topology_sha256 -cne $verified.topology_sha256 -or $existing.value.seed_sha256 -cne $verified.seed_sha256)){throw 'Pending release evidence differs'}
 if($action -eq 'release-preflight'){$verified.state='RELEASE_READY';return $verified}
 if($request.expectedLeaseSha256 -cne $verified.lease_sha256){throw 'Verified lease differs from explicit confirmation'}
 $script:releaseStep='certificate';Send-Bridge @{kind='progress';stage='release-certificate';message='إنشاء شهادة الشبكة الخاصة والتحقق من عنوان الجهاز…'}
 & "$PSScriptRoot\Ensure-LocalCertificate.ps1" -Php "$root\runtime\php\php.exe" -DataRoot $data -CertificateScript "$root\bin\local-certificate.php"|Out-Null
 $verified=Invoke-ReleaseVerification $request $true ([bool]$existing)
 if($verified.lease_sha256 -cne $request.expectedLeaseSha256 -or !(PublicBytes $verified.pin 32) -or $request.localIp -cnotin @(Get-BranchReleaseAddresses)){throw 'Release certificate or lease changed'}
 $script:releaseStep='profile';$guard=Confirm-ReleaseProfile $verified $existing
 if(!$guard.profileExists){
  $tmp=Join-Path $data ('installation-release-'+[guid]::NewGuid().ToString('N')+'.tmp')
  Write-BranchReleaseExclusive $tmp $guard.value.profile_json
  [IO.File]::Move($tmp,"$data\installation.json")
 }
 $guard=Get-BranchReleaseJournal $data
 if(!$guard.profileExists -or $guard.complete -or $request.localIp -cnotin @(Get-BranchReleaseAddresses)){throw 'Release profile not verified'}
 $started=$false
 try{
  $script:releaseStep='release';Confirm-ReleasePortsFree
  # Branch marker last. Normal start is also guarded by pending journal.
  Remove-Item -LiteralPath "$data\recovery.pending"
  Remove-Item -LiteralPath "$data\branch-seed.pending"
  $script:releaseStep='server';$started=$true
  Send-Bridge @{kind='progress';stage='release-server';message='تشغيل خادم الفرع المحلي والتحقق من واجهة الدخول…'}
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -CompleteBranchRelease|Out-Null
  $session=$null
  for($i=0;$i -lt 30;$i++){
   try{$session=Invoke-RestMethod 'http://127.0.0.1:43789/api.php?r=session' -TimeoutSec 5 -MaximumRedirection 0;if($session.ok){break}}catch{}
   Start-Sleep -Milliseconds 250
  }
  if(!$session.ok -or $session.data.org.id -cne $verified.org -or $session.data.user){throw 'Verified unauthenticated local session route not available'}
  $script:releaseStep='lan-tls';Confirm-ReleaseLan $verified
  $script:releaseStep='worker';Confirm-ReleaseWorker
  $script:releaseStep='complete';Write-BranchReleaseExclusive "$data\storage\branch-release-complete.json" $guard.hash
  $finished=Get-BranchReleaseJournal $data
  if(!$finished.complete){throw 'Release completion not verified'}
  $verified.state='RELEASED';$verified.quarantine_retained=$false;$verified.service_started=$true
  $verified|Add-Member -NotePropertyName worker_started -NotePropertyValue $true
  $verified|Add-Member -NotePropertyName endpoint -NotePropertyValue ('https://'+$verified.local_ip+':43790/')
  $verified|Add-Member -NotePropertyName login_url -NotePropertyValue 'http://127.0.0.1:43789/#/login?mode=staff'
  return $verified
 }catch{
  # Keep startup blocked even if crash occurs here; journal lacks completion.
  try{Restore-ReleaseMarkers}finally{if($started){& "$PSScriptRoot\Stop-ManagedServer.ps1" -InstallRoot $root -DataRoot $data|Out-Null}}
  throw
 }finally{Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue}
}

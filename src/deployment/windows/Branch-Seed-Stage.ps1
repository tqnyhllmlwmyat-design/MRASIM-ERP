# Private first-run bridge helpers. Caller holds the common first-run mutex.
. "$PSScriptRoot\Runtime-FileSha256.ps1"
function SeedDigest($value){return ($value -is [string] -and $value -cmatch '\A[a-f0-9]{64}\z')}
function Assert-SeedDirectory([string]$path){
 $item=Get-Item -LiteralPath $path -Force
 if(!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Private directory invalid'}
 $acl=Get-Acl -LiteralPath $path
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 $allowed=@($sid,'S-1-5-18','S-1-5-32-544')
 if(!$acl.AreAccessRulesProtected -or @($acl.Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed}).Count){throw 'Private directory protection invalid'}
}
function New-SeedDataRoot {
 if(ExistingPath $data){throw 'Existing data root'}
 $parent=Get-Item -LiteralPath $env:LOCALAPPDATA -Force
 if($parent.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse profile rejected'}
 $acl=[Security.AccessControl.DirectorySecurity]::new()
 $acl.SetAccessRuleProtection($true,$false)
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
 foreach($identity in @($sid,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'),[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))){
  $rule=[Security.AccessControl.FileSystemAccessRule]::new($identity,[Security.AccessControl.FileSystemRights]::FullControl,[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit',[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow)
  $acl.AddAccessRule($rule)
 }
 [void][IO.Directory]::CreateDirectory($data,$acl)
 Assert-SeedDirectory $data
 # Durable permanent quarantine. Never remove these during import.
 [IO.File]::WriteAllText((Join-Path $data 'branch-seed.pending'),'STAGED',[Text.UTF8Encoding]::new($false))
 [IO.File]::WriteAllText((Join-Path $data 'recovery.pending'),'BRANCH_SEED_STAGED',[Text.UTF8Encoding]::new($false))
}
function SeedReady {
 return ($data -ieq $defaultData -and (Test-Path "$root\runtime\ready.json" -PathType Leaf) -and !(ExistingPath $data) -and $null -ne (Get-PublicIdentity))
}
function Confirm-SeedSummary($value,$public,[string]$sha,[switch]$Imported){
 $expected='branch,counts,expires_at,org,recipient_node,sha256'
 if($Imported){$expected='branch,counts,expires_at,org,recipient_node,replication_enabled,sha256,state,write_authority'}
 if((@($value.PSObject.Properties.Name|Sort-Object) -join ',') -cne $expected -or $value.org -cne $public.org -or $value.branch -cne $public.branch -or $value.recipient_node -cne $public.node -or $value.sha256 -cne $sha -or !(SeedDigest $sha)){throw 'Invalid seed result'}
 $tables=@('org_units','users','roles','role_permissions','role_grants')
 if((@($value.counts.PSObject.Properties.Name|Sort-Object) -join ',') -cne 'org_units,role_grants,role_permissions,roles,users'){throw 'Invalid seed counts'}
 $counts=@{}
 foreach($table in $tables){$n=$value.counts.$table;if(($n -isnot [int] -and $n -isnot [long]) -or $n -lt 0 -or $n -gt 512){throw 'Invalid seed count'};$counts[$table]=$n}
 if($counts.org_units -ne 2 -or ($value.expires_at -isnot [int] -and $value.expires_at -isnot [long])){throw 'Invalid seed scope'}
 $safe=@{org=$public.org;branch=$public.branch;recipient_node=$public.node;sha256=$sha;expires_at=$value.expires_at;counts=$counts}
 if($Imported){
  if($value.state -cne 'IMPORTED' -or $value.write_authority -isnot [bool] -or $value.write_authority -or $value.replication_enabled -isnot [bool] -or $value.replication_enabled){throw 'Activation forbidden'}
  $safe.state='IMPORTED';$safe.write_authority=$false;$safe.replication_enabled=$false
 }
 return $safe
}
function Get-SeedStatus($public,[switch]$ReleaseRepair){
 if(!$public){return @{state='UNAVAILABLE';result=$null}}
 if(SeedReady){return @{state='READY';result=$null}}
 if($data -ine $defaultData -or !(ExistingPath $data)){return @{state='UNAVAILABLE';result=$null}}
 if(!(Test-Path -LiteralPath "$data\branch-seed.pending" -PathType Leaf)){return @{state='UNAVAILABLE';result=$null}}
 try{
  Assert-SeedDirectory $data
  $file=Get-Item -LiteralPath "$data\branch-seed-result.json" -Force
  if($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.Length -gt 8192 -or (!$ReleaseRepair -and (!(Test-Path "$data\recovery.pending") -or (Test-Path "$data\installation.json"))) -or (Test-Path "$data\connected-workstation.json")){throw 'Quarantine incomplete'}
  $value=Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8|ConvertFrom-Json
  return @{state='IMPORTED';result=(Confirm-SeedSummary $value $public $value.sha256 -Imported)}
 }catch{return @{state='QUARANTINED';result=$null}}
}
function Confirm-SeedRequest($request,[switch]$Import){
 $expected=if($Import){'confirmed,rootFingerprint,rootPublicKey,seedPath,seedSha256'}else{'rootFingerprint,rootPublicKey,seedPath,seedSha256'}
 if((@($request.PSObject.Properties.Name|Sort-Object) -join ',') -cne $expected -or !(PublicBytes $request.rootPublicKey 32) -or !(SeedDigest $request.rootFingerprint) -or !(SeedDigest $request.seedSha256) -or $request.seedPath -isnot [string]){throw 'Invalid seed request'}
 if($Import -and ($request.confirmed -isnot [bool] -or !$request.confirmed)){throw 'Explicit import confirmation required'}
 if(!(SeedReady)){throw 'Fresh stage required'}
 Assert-SeedDirectory $identityDir
 $private=Get-Item -LiteralPath (Join-Path $identityDir 'branch-node.json') -Force
 if($private.PSIsContainer -or ($private.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $private.Length -gt 4096){throw 'Recipient identity unavailable'}
 $path=[IO.Path]::GetFullPath($request.seedPath)
 if($path -notmatch '^[a-zA-Z]:\\' -or $path.Substring(2).Contains(':') -or $path -notmatch '(?i)(\.seed\.json|\.mrasimseed|\.mrasim-seed)$'){throw 'Only a local seed file is accepted'}
 $file=Get-Item -LiteralPath $path -Force
 if($file.PSIsContainer -or $file.Length -gt 524288 -or $file.Length -le 0 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Seed file invalid'}
 $ancestor=$file.Directory
 while($ancestor){if($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse seed path rejected'};$ancestor=$ancestor.Parent}
 if((Get-MrasimRuntimeFileSha256 -LiteralPath $path).ToLowerInvariant() -cne $request.seedSha256){throw 'Seed digest mismatch'}
 $public=Get-PublicIdentity
 return @{seedPath=$path;rootPublicKey=$request.rootPublicKey;rootFingerprint=$request.rootFingerprint;seedSha256=$request.seedSha256;org=$public.org;branch=$public.branch;node=$public.node;publicKey=$public.public_key}
}
function Invoke-SeedPhp([string]$action,[hashtable]$payload){
 $psi=[Diagnostics.ProcessStartInfo]::new("$root\runtime\php\php.exe")
 $psi.Arguments='"'+$root+'\bin\windows-branch-seed.php" '+$action
 $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 $psi.StandardOutputEncoding=[Text.Encoding]::UTF8;$psi.StandardErrorEncoding=[Text.Encoding]::UTF8
 $psi.EnvironmentVariables['PHPRC']="$root\runtime\php"
 $worker=[Diagnostics.Process]::Start($psi)
 try{
  $out=$worker.StandardOutput.ReadToEndAsync();$err=$worker.StandardError.ReadToEndAsync()
  $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($payload|ConvertTo-Json -Compress))
  $worker.StandardInput.BaseStream.Write($bytes,0,$bytes.Length);$worker.StandardInput.BaseStream.Close()
  if(!$worker.WaitForExit(120000)){$worker.Kill();throw 'Seed verifier timeout'}
  if($worker.ExitCode -ne 0 -or $out.Result.Length -gt 8192){throw 'Seed verification or import rejected'}
  return ($out.Result|ConvertFrom-Json)
 }finally{if($bytes){[Array]::Clear($bytes,0,$bytes.Length)};$worker.Dispose()}
}
function Assert-SeedDatabaseProcess {
 $listeners=@(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue)
 if(!$listeners.Count){return $false}
 $ids=@($listeners|Select-Object -ExpandProperty OwningProcess -Unique)
 if($ids.Count -ne 1){throw 'Unexpected database listener'}
 $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])"
 $exe=[IO.Path]::GetFullPath("$root\runtime\mysql\bin\mysqld.exe")
 $ini=[regex]::Escape([IO.Path]::GetFullPath("$data\mysql.ini"))
 if(!$proc.ExecutablePath -or ![string]::Equals([IO.Path]::GetFullPath($proc.ExecutablePath),$exe,[StringComparison]::OrdinalIgnoreCase) -or $proc.CommandLine -notmatch ('(?i)(?:^|\s)--defaults-file=(?:"'+$ini+'"|'+$ini+')(?:\s|$)')){throw 'Cannot prove database belongs to fresh root'}
 return $true
}
function Stop-SeedDatabase {
 if(!(Assert-SeedDatabaseProcess)){return}
 $rootPassword=Join-Path $data 'root.dpapi'
 if(!(Test-Path -LiteralPath $rootPassword -PathType Leaf)){throw 'Cannot authenticate database shutdown'}
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content -LiteralPath $rootPassword|ConvertTo-SecureString)).Password
 try{
  & "$root\runtime\mysql\bin\mysqladmin.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u root shutdown 2>$null|Out-Null
  if($LASTEXITCODE -ne 0){throw 'Authenticated database shutdown failed'}
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 for($i=0;$i -lt 50;$i++){if(!(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue)){return};Start-Sleep -Milliseconds 200}
 throw 'Fresh database did not stop'
}
function Import-BranchSeed($request){
 $script:seedStage='preflight'
 $payload=Confirm-SeedRequest $request -Import
 $public=Get-PublicIdentity
 $verified=Confirm-SeedSummary (Invoke-SeedPhp preflight $payload) $public $payload.seedSha256
 foreach($port in @(43306,43900,43789,43790)){if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw 'A required port is occupied'}}
 if(!(SeedReady)){throw 'Fresh profile changed'}
 $script:seedStage='database';Send-Bridge @{kind='progress';stage='database';message='تهيئة قاعدة بيانات الفرع المعزولة…'}
 New-SeedDataRoot
 try{
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -Initialize -DatabaseOnly|Out-Null
  if(!(Assert-SeedDatabaseProcess)){throw 'Fresh database not available'}
  $script:seedStage='import';Send-Bridge @{kind='progress';stage='import';message='التحقق وإدخال بيانات الفرع الأولية دون تفعيل…'}
  $payload.dataRoot=$data
  $result=Confirm-SeedSummary (Invoke-SeedPhp import $payload) $public $payload.seedSha256 -Imported
  # Remove setup-only schema DDL privileges before stopping the isolated database.
  $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
  try{
   & "$root\runtime\mysql\bin\mysql.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u root -e "REVOKE CREATE, ALTER, INDEX, REFERENCES ON mrasim.* FROM 'mrasim_app'@'localhost';" 2>$null|Out-Null
   if($LASTEXITCODE -ne 0){throw 'DDL privilege removal failed'}
  }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 }finally{
  $script:seedStage='shutdown';Send-Bridge @{kind='progress';stage='shutdown';message='إيقاف قاعدة الفرع وحفظ الحجز…'}
  try{Stop-SeedDatabase}finally{Remove-Item Env:MRASIM_DB_PASSWORD -ErrorAction SilentlyContinue}
 }
 $script:seedStage='publish'
 $temp=Join-Path $data ([guid]::NewGuid().ToString('N')+'.tmp')
 [IO.File]::WriteAllText($temp,($result|ConvertTo-Json -Compress -Depth 8),[Text.UTF8Encoding]::new($false))
 [IO.File]::Move($temp,(Join-Path $data 'branch-seed-result.json'))
 return $result
}

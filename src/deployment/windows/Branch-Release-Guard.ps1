# Native independent release journal: protected immutable file/profile binding.
. "$PSScriptRoot\Runtime-FileSha256.ps1"
function Read-BranchReleaseFile([string]$Path,[int]$Max=32768){
 $f=Get-Item -LiteralPath $Path -Force -ErrorAction Stop
 if($f.PSIsContainer -or ($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $f.Length -le 0 -or $f.Length -gt $Max){throw 'Unsafe branch release file'}
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 $allowed=@($sid,'S-1-5-18','S-1-5-32-544')
 if(@((Get-Acl -LiteralPath $f.FullName).Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed}).Count){throw 'Unsafe branch release file permissions'}
 $raw=[IO.File]::ReadAllBytes($f.FullName)
 if($raw.Length -ge 3 -and $raw[0] -eq 239 -and $raw[1] -eq 187 -and $raw[2] -eq 191){throw 'Unexpected release file encoding'}
 return [Text.UTF8Encoding]::new($false,$true).GetString($raw)
}
function BranchReleaseHash([string]$value){
 $sha=[Security.Cryptography.SHA256]::Create();try{return ([BitConverter]::ToString($sha.ComputeHash([Text.UTF8Encoding]::new($false).GetBytes($value)))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
}
function Get-BranchReleaseJournal([string]$DataRoot){
 $path=Join-Path $DataRoot 'storage\branch-release.json'
 $done=Join-Path $DataRoot 'storage\branch-release-complete.json'
 $j=Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
 $d=Get-Item -LiteralPath $done -Force -ErrorAction SilentlyContinue
 if(!$j){if($d){throw 'Branch release completion without journal'};return $null}
 foreach($dir in @($DataRoot,(Join-Path $DataRoot 'storage'))){$item=Get-Item -LiteralPath $dir -Force;if(!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe branch release directory'}}
 $raw=Read-BranchReleaseFile $path;$v=$raw|ConvertFrom-Json
 if((@($v.PSObject.Properties.Name|Sort-Object)-join ',') -cne 'app_key_sha256,branch,lease_sha256,local_ip,logo_sha256,node,org,pin,profile_json,profile_sha256,seed_sha256,topology_sha256,v' -or $v.v -isnot [int] -or $v.v -ne 1){throw 'Invalid branch release journal'}
 foreach($k in @('org','branch','node')){if($v.$k -isnot [string] -or $v.$k -cnotmatch '\A[a-f0-9]{32}\z'){throw 'Branch release scope invalid'}}
 foreach($k in @('app_key_sha256','lease_sha256','logo_sha256','profile_sha256','seed_sha256','topology_sha256')){if($v.$k -isnot [string] -or $v.$k -cnotmatch '\A[a-f0-9]{64}\z'){throw 'Branch release digest invalid'}}
 if($v.local_ip -isnot [string] -or $v.local_ip -notmatch '^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)' -or $v.profile_json -isnot [string] -or $v.pin -isnot [string] -or [Convert]::FromBase64String($v.pin).Length -ne 32 -or [Convert]::ToBase64String([Convert]::FromBase64String($v.pin)) -cne $v.pin -or (BranchReleaseHash $v.profile_json) -cne $v.profile_sha256){throw 'Branch release profile invalid'}
 $p=$v.profile_json|ConvertFrom-Json
 if((@($p.PSObject.Properties.Name|Sort-Object)-join ',') -cne 'activeMode,branchId,endpoint,independentBranch,logo,name,nextVersion,orgId,pin,requestedMode' -or $p.independentBranch -isnot [bool] -or !$p.independentBranch -or $p.orgId -cne $v.org -or $p.branchId -cne $v.branch -or $p.activeMode -cne 'LOCAL' -or $p.requestedMode -cne 'LOCAL' -or $p.nextVersion -isnot [int] -or $p.nextVersion -ne 1 -or $p.pin -cne $v.pin -or $p.endpoint -cne ('https://'+$v.local_ip+':43790/') -or $p.logo -ine (Join-Path $DataRoot 'logo.png') -or $p.name -isnot [string] -or [string]::IsNullOrWhiteSpace($p.name)){throw 'Branch release profile scope mismatch'}
 $profile=Join-Path $DataRoot 'installation.json';$existing=Get-Item -LiteralPath $profile -Force -ErrorAction SilentlyContinue
 if($d -and (!$existing -or (Read-BranchReleaseFile $done 64) -cne (BranchReleaseHash $raw))){throw 'Invalid branch release completion'}
 if($existing){
  $current=Read-BranchReleaseFile $profile
  if($current -cne $v.profile_json){
   if(!$d){throw 'Published profile differs from incomplete release journal'}
   # Legacy organization APK export may advance only nextVersion. All other
   # installation scope/endpoint/identity fields remain immutable.
   $changed=$current|ConvertFrom-Json
   if((@($changed.PSObject.Properties.Name|Sort-Object)-join ',') -cne (@($p.PSObject.Properties.Name|Sort-Object)-join ',') -or $changed.nextVersion -isnot [int] -or $changed.nextVersion -lt 1){throw 'Published branch profile invalid'}
   foreach($field in $p.PSObject.Properties.Name){if($field -ne 'nextVersion' -and $changed.$field -cne $p.$field){throw 'Published branch profile identity changed'}}
  }
 }
 if($d){
  # Completed profile must still refer to the original protected private
  # application key, logo and actual local leaf certificate.
  foreach($spec in @(@('storage\app.key',$v.app_key_sha256,64),@('logo.png',$v.logo_sha256,1048576))){
   $item=Get-Item -LiteralPath (Join-Path $DataRoot $spec[0]) -Force
   if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -le 0 -or $item.Length -gt $spec[2] -or (Get-MrasimRuntimeFileSha256 -LiteralPath $item.FullName).ToLowerInvariant() -cne $spec[1]){throw 'Published branch file identity changed'}
   $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;$allowed=@($sid,'S-1-5-18','S-1-5-32-544')
   if(@((Get-Acl -LiteralPath $item.FullName).Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed}).Count){throw 'Published branch file permissions changed'}
  }
  [void](Read-BranchReleaseFile (Join-Path $DataRoot 'server.crt'))
  $cert=[Security.Cryptography.X509Certificates.X509Certificate2]::new((Join-Path $DataRoot 'server.crt'))
  $sha=[Security.Cryptography.SHA256]::Create();try{if([Convert]::ToBase64String($sha.ComputeHash($cert.RawData)) -cne $v.pin){throw 'Published TLS identity changed'}}finally{$sha.Dispose();$cert.Dispose()}
 }
 return @{value=$v;hash=(BranchReleaseHash $raw);complete=[bool]$d;profileExists=[bool]$existing}
}

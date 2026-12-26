param([Parameter(Mandatory=$true)][string]$Php,[Parameter(Mandatory=$true)][string]$DataRoot,[Parameter(Mandatory=$true)][string]$CertificateScript)
$ErrorActionPreference='Stop'
# Complete-Setup already protects DataRoot with its restrictive Windows ACL.
# Reject junctions/reparse points so a certificate cannot be redirected.
$root=Get-Item -LiteralPath $DataRoot -Force
if(!$root.PSIsContainer -or ($root.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Invalid TLS data root'}
$existing=$false
foreach($name in @('server.crt','server.key','server-ca.crt','server-cert.pending')){
 $item=Get-Item -LiteralPath (Join-Path $DataRoot $name) -Force -ErrorAction SilentlyContinue
 if($item){
  if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe TLS identity path'}
  $existing=$true
 }
}
$ips=@()
if(!$existing){
 # The managed installer restricts DataRoot before calling us. Do not
 # generate any private key if this guarantee is absent or unexpectedly broad.
 $acl=Get-Acl -LiteralPath $DataRoot
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 if(!$acl.AreAccessRulesProtected){throw 'Fresh TLS identity requires a protected DataRoot ACL'}
 $allowed=@($sid,'S-1-5-18','S-1-5-32-544')
 foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
  if($rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and $rule.IdentityReference.Value -notin $allowed){throw 'Unexpected DataRoot access grant'}
 }
 # Only locally assigned, preferred, unicast RFC1918 IPv4 addresses.
 # The PHP issuer strictly re-checks the whitelist and canonical spelling.
 $ips=@(Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred -Type Unicast -ErrorAction Stop |
  Where-Object { !$_.SkipAsSource -and ($_.IPAddress -match '^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)') } |
  Select-Object -ExpandProperty IPAddress | Sort-Object -Unique)
 if($ips.Count -gt 16){throw 'Too many private network interfaces for a fresh TLS identity'}
}
& $Php $CertificateScript $DataRoot @ips
if($LASTEXITCODE -ne 0){throw 'Local TLS identity verification failed; the server remains stopped'}

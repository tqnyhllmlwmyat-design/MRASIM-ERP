param([Parameter(Mandatory=$true)][string]$Settings,[switch]$Listen)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
if(!(Test-Path $Settings)){throw 'Installation settings missing'}
if(!$Listen){
 $existing=@(Get-NetUDPEndpoint -LocalPort 43791 -ErrorAction SilentlyContinue)
 if($existing.Count){
  foreach($e in $existing){
   $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($e.OwningProcess)"
   if(!$proc.CommandLine -or $proc.CommandLine.IndexOf($PSCommandPath,[StringComparison]::OrdinalIgnoreCase) -lt 0 -or $proc.CommandLine.IndexOf($Settings,[StringComparison]::OrdinalIgnoreCase) -lt 0){throw 'Discovery port is occupied by another process'}
  }
  return
 }
 $psi=New-Object Diagnostics.ProcessStartInfo
 $psi.FileName="$PSHOME\powershell.exe";$psi.Arguments='-NoProfile -ExecutionPolicy RemoteSigned -File "'+$PSCommandPath+'" -Settings "'+$Settings+'" -Listen'
 $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true
 foreach($key in @('MRASIM_DB_PASSWORD','MRASIM_PROVISION_B64','MYSQL_PWD','MRASIM_BACKUP_PASSPHRASE_B64','MRASIM_BACKUP_SIGNING_B64')){$psi.EnvironmentVariables.Remove($key)}
 $child=[Diagnostics.Process]::Start($psi)
 for($i=0;$i -lt 20;$i++){
  if($child.HasExited){throw 'Discovery process stopped'}
  if(Get-NetUDPEndpoint -LocalPort 43791 -ErrorAction SilentlyContinue|Where-Object OwningProcess -eq $child.Id){return}
  Start-Sleep -Milliseconds 150
 }
 throw 'Discovery listener did not start'
}
$socket=[Net.Sockets.UdpClient]::new(43791)
try{
 while($true){
  $remote=[Net.IPEndPoint]::new([Net.IPAddress]::Any,0)
  $bytes=$socket.Receive([ref]$remote)
  if($bytes.Length -ne 74){continue}
  $a=$remote.Address.GetAddressBytes()
  if($a.Length -ne 4 -or !($a[0] -eq 10 -or $a[0] -eq 127 -or ($a[0] -eq 172 -and $a[1] -ge 16 -and $a[1] -le 31) -or ($a[0] -eq 192 -and $a[1] -eq 168) -or ($a[0] -eq 169 -and $a[1] -eq 254))){continue}
  $msg=[Text.Encoding]::ASCII.GetString($bytes)
  if($msg -notmatch '^MRASIM/1 ([a-f0-9]{32}) ([a-f0-9]{32})$'){continue}
  $org=$Matches[1]
  try{$c=Get-Content -Raw -Encoding UTF8 $Settings|ConvertFrom-Json;if($c.orgId -ceq $org){[void]$socket.Send($bytes,$bytes.Length,$remote)}}catch{}
 }
}finally{$socket.Close()}

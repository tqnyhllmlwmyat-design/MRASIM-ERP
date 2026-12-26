param(
 [Parameter(Mandatory=$true)][string]$InstallRoot,
 [Parameter(Mandatory=$true)][string]$DataRoot,
 [Parameter(Mandatory=$true)][ValidateSet('Configure','Run','Disable')][string]$Mode,
 [string]$Destination,
 [string]$DailyAt='02:00',
 [Security.SecureString]$Passphrase
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
$root=[IO.Path]::GetFullPath($DataRoot)
$install=[IO.Path]::GetFullPath($InstallRoot)
if(!(Test-Path "$root\installation.json") -or (Test-Path "$root\recovery.pending")){throw 'A validated MRASIM installation is required'}
$conf=Join-Path $root 'backup-schedule.json'
$hash=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToLowerInvariant()))).Replace('-','').Substring(0,24)
$task="MRASIM-EncryptedBackup-$hash"
if($Mode -eq 'Disable'){
 if(Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue){Unregister-ScheduledTask -TaskName $task -Confirm:$false}
 if(Test-Path $conf){Remove-Item $conf -Force}
 return
}
if($Mode -eq 'Configure'){
 if($DailyAt -notmatch '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'){throw 'Use HH:mm local time'}
 if(!$Passphrase){$Passphrase=Read-Host 'Backup recovery passphrase (at least 16 bytes)' -AsSecureString}
 $plain=[Net.NetworkCredential]::new('',$Passphrase).Password
 try{if([Text.Encoding]::UTF8.GetByteCount($plain) -lt 16){throw 'Recovery passphrase too short'}}finally{$plain=$null}
 if(!(Test-Path $Destination -PathType Container)){throw 'Select an existing backup directory'}
 $dest=(Resolve-Path $Destination).Path
 if($dest.StartsWith($install+'\',[StringComparison]::OrdinalIgnoreCase) -or $dest.Equals($install,[StringComparison]::OrdinalIgnoreCase)){throw 'Backup directory must be outside the application installation'}
 if($dest.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase) -or $dest.Equals($root,[StringComparison]::OrdinalIgnoreCase)){throw 'Choose a separate backup directory, outside live data'}
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 $settings=@{destination=$dest;time=$DailyAt;passphraseDpapi=($Passphrase|ConvertFrom-SecureString);ownerSid=$sid}
 $pending=$conf+'.'+[guid]::NewGuid().ToString('N')
 try{
  $settings|ConvertTo-Json|Set-Content -Encoding UTF8 $pending
  $arg='-NoProfile -ExecutionPolicy RemoteSigned -File "'+$PSCommandPath+'" -InstallRoot "'+$install+'" -DataRoot "'+$root+'" -Mode Run'
  $action=New-ScheduledTaskAction -Execute "$PSHOME\powershell.exe" -Argument $arg
  $time=[DateTime]::ParseExact($DailyAt,'HH:mm',[Globalization.CultureInfo]::InvariantCulture)
  $trigger=New-ScheduledTaskTrigger -Daily -At $time
  $principal=New-ScheduledTaskPrincipal -UserId $sid -LogonType Interactive -RunLevel Limited
  $options=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Principal $principal -Settings $options -Description 'Encrypted MRASIM backup, current Windows account only' -Force|Out-Null
  Move-Item $pending $conf -Force
 }finally{if(Test-Path $pending){Remove-Item $pending -Force}}
 return
}
# Run: no credentials on command line; DPAPI can only open this under the configured account.
if(!(Test-Path $conf)){throw 'Scheduled backup not configured'}
$config=Get-Content -Raw -Encoding UTF8 $conf|ConvertFrom-Json
if($config.ownerSid -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value){throw 'Scheduled backup must run under its original Windows account'}
if(!(Test-Path $config.destination -PathType Container)){throw 'Backup destination unavailable'}
if(!(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue)){throw 'Database not running; backup skipped without starting the server'}
$secure=$config.passphraseDpapi|ConvertTo-SecureString
$backup=Join-Path $config.destination ('MRASIM-'+[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')+'-'+[guid]::NewGuid().ToString('N')+'.mrasim.enc')
try{
 & "$PSScriptRoot\Local-Backup.ps1" -InstallRoot $install -DataRoot $root -Action Create -BackupFile $backup -Passphrase $secure
 if(!(Test-Path $backup)){throw 'Scheduled backup not created'}
 [IO.File]::AppendAllText("$root\backup-schedule.log",([DateTime]::UtcNow.ToString('o')+" OK "+[IO.Path]::GetFileName($backup)+[Environment]::NewLine))
}catch{
 [IO.File]::AppendAllText("$root\backup-schedule.log",([DateTime]::UtcNow.ToString('o')+" FAILED"+[Environment]::NewLine))
 throw
}finally{$secure=$null}

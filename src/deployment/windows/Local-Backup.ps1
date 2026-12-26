param(
 [Parameter(Mandatory=$true)][string]$InstallRoot,
 [Parameter(Mandatory=$true)][string]$DataRoot,
 [Parameter(Mandatory=$true)][ValidateSet('Create','Extract')][string]$Action,
 [Parameter(Mandatory=$true)][string]$BackupFile,
 [string]$RestoreName,
 [Security.SecureString]$Passphrase
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
if(!$Passphrase){$Passphrase=Read-Host 'Recovery passphrase (at least 16 characters; keep it safely)' -AsSecureString}
$pass=[Net.NetworkCredential]::new('',$Passphrase).Password
$target=$null;$success=$false
try{
 if([Text.Encoding]::UTF8.GetByteCount($pass) -lt 16){throw 'Recovery passphrase too short'}
 $env:PHPRC="$InstallRoot\runtime\php"
 $env:MRASIM_STORAGE="$DataRoot\storage"
 if($Action -eq 'Create'){
  $signingRoot=Join-Path $DataRoot 'signing';New-Item -ItemType Directory -Force $signingRoot|Out-Null
  $exportGuard=[IO.File]::Open((Join-Path $signingRoot '.android-export.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
  & "$InstallRoot\deployment\windows\Server.ps1" -InstallRoot $InstallRoot -DataRoot $DataRoot
  if(Test-Path "$DataRoot\signing\release.p12"){
   $sp=[Net.NetworkCredential]::new('',(Get-Content "$DataRoot\signing\password.dpapi"|ConvertTo-SecureString)).Password
   $env:MRASIM_BACKUP_SIGNING_B64=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($sp));$sp=$null
  }
  $mobilePasswords=@{}
  $profiles=Join-Path $DataRoot 'signing\targets'
  if(Test-Path $profiles){foreach($identity in Get-ChildItem $profiles -Filter identity.json -Recurse -File){
   $folder=$identity.DirectoryName
   if(!(Test-Path "$folder\release.p12") -or !(Test-Path "$folder\password.dpapi")){throw 'Mobile signing identity incomplete; restore its original key'}
   $mobilePasswords[$identity.Directory.Name]=[Net.NetworkCredential]::new('',(Get-Content "$folder\password.dpapi"|ConvertTo-SecureString)).Password
  }}
  $env:MRASIM_BACKUP_MOBILE_KEYS_B64=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($mobilePasswords|ConvertTo-Json -Compress)))
  $mobilePasswords=$null
  $destination=$DataRoot
 }else{
  if($RestoreName -notmatch '^restore-[a-zA-Z0-9_-]{1,64}$'){throw 'Specify a new restore-* folder name'}
  $target=Join-Path $DataRoot $RestoreName
  if(Test-Path $target){$target=$null;throw 'Restore directory already exists'}
  $destination=$RestoreName
 }
 $env:MRASIM_BACKUP_PASSPHRASE_B64=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($pass));$pass=$null
 & "$InstallRoot\runtime\php\php.exe" "$InstallRoot\bin\mysql-backup.php" ($Action.ToLowerInvariant()) $BackupFile $destination
 if($LASTEXITCODE -ne 0){throw 'Encrypted backup operation failed'}
 if($Action -eq 'Extract'){
  $recoveries=@(Get-ChildItem (Join-Path $target 'signing') -Filter recovery.txt -Recurse -File -ErrorAction SilentlyContinue)
  foreach($recovery in $recoveries){
   $recover=$recovery.FullName
  if(Test-Path $recover){
   $sp=Get-Content -Raw -Encoding UTF8 $recover
   try{$sp|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString|Set-Content (Join-Path (Split-Path $recover) 'password.dpapi')}finally{$sp=$null;Remove-Item $recover -Force}
  }}
 }
 $success=$true
}finally{
 if($exportGuard){$exportGuard.Dispose()}
 $pass=$null;Remove-Item Env:MRASIM_BACKUP_PASSPHRASE_B64,Env:MRASIM_BACKUP_SIGNING_B64,Env:MRASIM_BACKUP_MOBILE_KEYS_B64 -ErrorAction SilentlyContinue
 if(!$success -and $target -and (Test-Path $target)){Remove-Item $target -Recurse -Force}
}

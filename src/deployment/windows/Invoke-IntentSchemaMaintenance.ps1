# Fixed native intent journal migration. No application privilege grant.
function Invoke-IntentSchemaPhp([string]$InstallRoot,[string]$DataRoot,[string]$Mode,[string]$RootPassword='',[string]$FreshOrgId=''){
 if($Mode -notin @('inspect','ensure') -or ($FreshOrgId -and ($Mode -ne 'inspect' -or $FreshOrgId -cnotmatch '^[a-f0-9]{32}$'))){throw 'Invalid intent schema maintenance mode'}
 $psi=[Diagnostics.ProcessStartInfo]::new("$InstallRoot\runtime\php\php.exe")
 $psi.Arguments='"'+$InstallRoot+'\bin\windows-intent-schema.php" '+$Mode+' "'+$DataRoot+'"'
 if($FreshOrgId){$psi.Arguments+=' '+$FreshOrgId}
 $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 if($Mode -eq 'ensure'){
  if(!$RootPassword){throw 'Protected schema maintenance credential absent'}
  $psi.EnvironmentVariables['MRASIM_DB_USER']='root'
  $psi.EnvironmentVariables['MRASIM_DB_PASSWORD']=$RootPassword
 }
 $psi.EnvironmentVariables.Remove('MYSQL_PWD')
 $p=[Diagnostics.Process]::new();$p.StartInfo=$psi
 try{
  if(!$p.Start()){throw 'Could not start intent schema maintenance'}
  $out=$p.StandardOutput.ReadToEndAsync();$err=$p.StandardError.ReadToEndAsync()
  $psi.EnvironmentVariables.Remove('MRASIM_DB_PASSWORD');$RootPassword=$null
  if(!$p.WaitForExit(90000)){$p.Kill();throw 'Intent schema maintenance timed out'}
  $output=$out.GetAwaiter().GetResult().Trim();$null=$err.GetAwaiter().GetResult()
  if($p.ExitCode -ne 0 -or $output -cnotin @('INTENT_SCHEMA_CURRENT','INTENT_SCHEMA_MIGRATION_REQUIRED')){throw 'Intent schema verification failed; server remains stopped'}
  return $output
 }finally{$psi.EnvironmentVariables.Remove('MRASIM_DB_PASSWORD');$RootPassword=$null;$p.Dispose()}
}
function Ensure-IntentJournalSchema([string]$InstallRoot,[string]$DataRoot,[switch]$NoUpgrade,[string]$FreshOrgId=''){
 $DataRoot=Resolve-BranchSyncRoot $DataRoot
 $InstallRoot=[IO.Path]::GetFullPath($InstallRoot)
 if($FreshOrgId){
  if($FreshOrgId -cnotmatch '^[a-f0-9]{32}$' -or (Get-BranchSyncSafeItem (Join-Path $DataRoot 'installation.json'))){throw 'Fresh organization inspect requires an unpublished profile'}
  $pending=Get-BranchSyncSafeItem (Join-Path $DataRoot 'first-run.pending.json')
  if(!$pending -or $pending.Length -gt 8192){throw 'Protected fresh setup journal missing'}
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $allowed=@($sid,'S-1-5-18','S-1-5-32-544')
  $acl=Get-Acl -LiteralPath $DataRoot
  if(!$acl.AreAccessRulesProtected){throw 'Fresh setup root permissions are not protected'}
  foreach($path in @($DataRoot,$pending.FullName)){
   if(@((Get-Acl -LiteralPath $path).Access|Where-Object {$_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed}).Count){throw 'Unsafe fresh setup file permissions'}
  }
  # No root credential is read, even when current verification fails.
  if((Invoke-IntentSchemaPhp $InstallRoot $DataRoot 'inspect' -FreshOrgId $FreshOrgId) -cne 'INTENT_SCHEMA_CURRENT'){throw 'Fresh schema incomplete; server remains stopped'}
  return
 }
 $status=Invoke-IntentSchemaPhp $InstallRoot $DataRoot 'inspect'
 if($status -ceq 'INTENT_SCHEMA_CURRENT'){return}
 if($NoUpgrade){throw 'Incomplete intent schema after staged activation; server remains stopped'}
 if(@(Get-NetTCPConnection -State Listen -LocalPort 43900,43789,43790 -ErrorAction SilentlyContinue).Count){throw 'Stop the managed web server before additive schema maintenance'}
 $listeners=@(Get-NetTCPConnection -State Listen -LocalPort 43306 -ErrorAction SilentlyContinue)
 if(!$listeners.Count){throw 'Managed MySQL listener required'}
 foreach($l in $listeners){
  $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
  if(!$p.ExecutablePath -or [IO.Path]::GetFullPath($p.ExecutablePath) -ine [IO.Path]::GetFullPath("$InstallRoot\runtime\mysql\bin\mysqld.exe")){throw 'Unexpected managed database listener'}
 }
 $secret=Get-BranchSyncSafeItem (Join-Path $DataRoot 'root.dpapi')
 if(!$secret){throw 'Protected maintenance credential missing'}
 $pass=[Net.NetworkCredential]::new('',(Get-Content -LiteralPath $secret.FullName|ConvertTo-SecureString)).Password
 try{
  if((Invoke-IntentSchemaPhp $InstallRoot $DataRoot 'ensure' $pass) -cne 'INTENT_SCHEMA_CURRENT'){throw 'Additive schema maintenance incomplete'}
 }finally{$pass=$null}
 if((Invoke-IntentSchemaPhp $InstallRoot $DataRoot 'inspect') -cne 'INTENT_SCHEMA_CURRENT'){throw 'Restricted application schema verification incomplete'}
}

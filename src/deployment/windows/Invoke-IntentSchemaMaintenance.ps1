# Fixed native intent journal migration. No application privilege grant.
function Invoke-IntentSchemaPhp([string]$InstallRoot,[string]$DataRoot,[string]$Mode,[string]$RootPassword=''){
 if($Mode -notin @('inspect','ensure')){throw 'Invalid intent schema maintenance mode'}
 $psi=[Diagnostics.ProcessStartInfo]::new("$InstallRoot\runtime\php\php.exe")
 $psi.Arguments='"'+$InstallRoot+'\bin\windows-intent-schema.php" '+$Mode+' "'+$DataRoot+'"'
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
function Ensure-IntentJournalSchema([string]$InstallRoot,[string]$DataRoot,[switch]$NoUpgrade){
 $DataRoot=Resolve-BranchSyncRoot $DataRoot
 $InstallRoot=[IO.Path]::GetFullPath($InstallRoot)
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

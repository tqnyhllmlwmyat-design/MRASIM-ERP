# Engineering-only native source overlay on exact official Build42 runtime; never final installed evidence.
param([Parameter(Mandatory=$true)][string]$Installer,[Parameter(Mandatory=$true)][string]$Evidence)
$ErrorActionPreference='Stop'
$sha='eeaabe91e5d565f07b6287a329223d03f477f72c74d7b276419f78febf94743a'
if((Get-Item -LiteralPath $Installer).Length -ne 1149457408 -or (Get-FileHash -LiteralPath $Installer -Algorithm SHA256).Hash.ToLowerInvariant() -cne $sha){throw 'Unpinned Build42 source-overlay runtime'}
$root=Join-Path $env:ProgramFiles 'MRASIM'
$data=Join-Path $env:LOCALAPPDATA 'MRASIM'
if((Test-Path -LiteralPath $root) -or (Test-Path -LiteralPath $data)){throw 'Fresh disposable source-overlay runner required'}
New-Item -ItemType Directory -Path $Evidence -Force|Out-Null
$evidencePath=(Resolve-Path $Evidence).Path
$native=Join-Path $root 'deployment\windows'
$src=(Resolve-Path "$PSScriptRoot\..\src\deployment\windows").Path
$old=$env:PSModulePath
$ps7=[IO.Path]::Combine($PSHOME,'Modules')
$nativePowerShell=[IO.Path]::Combine([Environment]::SystemDirectory,'WindowsPowerShell','v1.0','powershell.exe')
$nativeModules=[IO.Path]::Combine([IO.Path]::GetDirectoryName($nativePowerShell),'Modules')
function Start-Child([string]$Executable,[string[]]$Arguments,[string]$Modules,[switch]$Redirect){
 $s=[Diagnostics.ProcessStartInfo]::new($Executable);$s.UseShellExecute=$false
 $s.EnvironmentVariables['PSModulePath']=$Modules
 foreach($a in $Arguments){[void]$s.ArgumentList.Add($a)}
 if($Redirect){$s.CreateNoWindow=$true;$s.RedirectStandardOutput=$true;$s.RedirectStandardError=$true}
 return [Diagnostics.Process]::Start($s)
}
try{
 # Use immutable original installer only to obtain exact runtime in disposable
 # engineering runner. This is NOT a claim of corrected installer acceptance.
 $engineLog=Join-Path $env:RUNNER_TEMP 'mrasim-build42-overlay-engine.log'
 $p=Start-Process -FilePath $Installer -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="'+$root+'"'),('/LOG="'+$engineLog+'"')) -PassThru
 if(!$p.WaitForExit(540000) -or $p.ExitCode -notin @(0,3010)){throw 'Exact Build42 runtime preparation failed'}
 $ready=Get-Content -LiteralPath (Join-Path $root 'runtime\ready.json') -Raw -Encoding UTF8|ConvertFrom-Json
 if($ready.source -cne 'bundled offline QA runtime' -or $ready.networkDownload -ne $false -or $ready.attemptId -cnotmatch '^[a-f0-9]{32}$'){throw 'Exact Build42 runtime ready marker invalid'}
 Write-Host 'PASS immutable Build42 original runtime installed for engineering source overlay'
 # Overlay the complete reviewed offline product inventory, not a stale list of
 # Windows scripts paired with older PHP/JS. Runtime and SDK remain immutable
 # Build42 components; no installer construction and no customer data.
 $sourceRoot=(Resolve-Path (Join-Path $PSScriptRoot '..\src')).Path
 . (Join-Path $sourceRoot 'deployment\windows\Stage-InstallerSource.ps1')
 $inventory=Read-MrasimInstallerInventory $sourceRoot
 Assert-MrasimInstallerSourceCoverage $sourceRoot $inventory
 $paths=@($inventory.common)+@($inventory.offline)
 $overlayRecords=@()
 foreach($relative in $paths){
  Assert-MrasimProductSourcePath $relative
  $from=Get-MrasimInventoryFile $sourceRoot $relative
  $to=Join-Path $root $relative.Replace('/','\')
  $parent=Split-Path -Parent $to
  if(!(Test-Path -LiteralPath $parent)){New-Item -ItemType Directory -Path $parent -Force|Out-Null}
  Assert-MrasimUnredirected $parent
  if(Test-Path -LiteralPath $to){Assert-MrasimUnredirected $to}
  Copy-Item -LiteralPath $from -Destination $to -Force
  $digest=(Get-FileHash -LiteralPath $from -Algorithm SHA256).Hash.ToLowerInvariant()
  if((Get-FileHash -LiteralPath $to -Algorithm SHA256).Hash.ToLowerInvariant() -cne $digest){throw 'Source-overlay file bytes differ'}
  $overlayRecords+=@{path=$relative;sha256=$digest}
 }
 foreach($required in @('deployment/windows/Invoke-IntentSchemaMaintenance.ps1','bin/windows-intent-schema.php','bin/windows-provision.php','sync/BranchIntentSchema.php','sync/BranchIntentStore.php','sync/BranchIntentCodec.php')){
  if($required -cnotin @($overlayRecords.path)){throw "Required current provision dependency missing from source overlay: $required"}
 }
 Write-Host ("PASS exact complete offline product source inventory overlay: "+$overlayRecords.Count+" files")
 $compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
 $hostFile=Join-Path $native 'MRASIM.Desktop.exe'
 $sourceHost=Join-Path $env:RUNNER_TEMP 'MRASIM.Desktop.SourceQA.exe'
 & $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/out:$sourceHost" "/win32icon:$native\MRASIM.ico" /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.Web.Extensions.dll "/reference:$native\Microsoft.Web.WebView2.Core.dll" "/reference:$native\Microsoft.Web.WebView2.WinForms.dll" "$src\DesktopHost.cs"
 if($LASTEXITCODE -ne 0){throw 'Corrected actual source DesktopHost compile failed'}
 Copy-Item -LiteralPath $sourceHost -Destination $hostFile -Force
 $overlayRecords+=@{path='MRASIM.Desktop.exe (source overlay engineering compile)';sha256=(Get-FileHash -LiteralPath $hostFile -Algorithm SHA256).Hash.ToLowerInvariant()}
 @{scope='ENGINEERING_NATIVE_SOURCE_OVERLAY_NOT_FINAL_INSTALLER_UI';originalBuild42ExeSha256=$sha;overlayCommit=(git rev-parse HEAD);overlayTree=(git rev-parse 'HEAD^{tree}');overlayFiles=$overlayRecords;noUserData=$true;noAdditionalInstallerBuilt=$true}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $evidencePath 'source-overlay-identity.json') -Encoding UTF8
 # Negative engineering guard: preexisting synthetic partial credential must
 # never be overwritten or trigger database initialization.
 $sentinel=Join-Path $env:RUNNER_TEMP ('mrasim-recovery-sentinel-'+[Guid]::NewGuid().ToString('N'))
 New-Item -ItemType Directory -Path $sentinel|Out-Null
 $marker=Join-Path $sentinel 'database.dpapi';[IO.File]::WriteAllText($marker,'synthetic partial state must stay intact')
 $before=(Get-FileHash -LiteralPath $marker -Algorithm SHA256).Hash
 $modulePath=$ps7+';'+$nativeModules
 $negative=Start-Child $nativePowerShell @('-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',(Join-Path $native 'Server.ps1'),'-InstallRoot',$root,'-DataRoot',$sentinel,'-Initialize','-DatabaseOnly') $modulePath -Redirect
 $o=$negative.StandardOutput.ReadToEndAsync();$e=$negative.StandardError.ReadToEndAsync()
 if(!$negative.WaitForExit(60000)){$negative.Kill();throw 'Existing DB guard regression timed out'}
 $negativeText=$o.GetAwaiter().GetResult()+$e.GetAwaiter().GetResult()
 if($negative.ExitCode -eq 0 -or $negativeText -notmatch 'Existing database; refusing to overwrite' -or (Get-FileHash -LiteralPath $marker -Algorithm SHA256).Hash -cne $before -or (Test-Path -LiteralPath (Join-Path $sentinel 'mysql-data'))){throw 'Existing database/partial credential refusal or preservation regressed'}
 Write-Host 'PASS real corrected Server.ps1 refuses existing synthetic partial credential without overwrite/database initialization'
 # Launch real compiled native host with PS7-contaminated inherited process
 # environment. All business setup/login operations below are visible UI only.
 $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility'
 $env:MRASIM_PORTAL_MATRIX='00';$env:MRASIM_REQUIRE_NON_LOOPBACK='1'
 $env:QA_TEMP_PASSWORD='Qa!TEMP_'+[Guid]::NewGuid().ToString('N')
 $env:QA_OWNER_PASSWORD='Qa!OWNER_'+[Guid]::NewGuid().ToString('N')
 $shell=Start-Child $hostFile @('--launch') $modulePath
 if(!$shell.WaitForExit(30000) -or $shell.ExitCode -ne 0){throw 'Corrected actual native launch boundary failed'}
 $wizard=Start-Child $nativePowerShell @('-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',(Join-Path $PSScriptRoot 'test-native-source-wizard.ps1'),'-Report',(Join-Path $evidencePath 'wizard-phases.json')) $nativeModules
 if(!$wizard.WaitForExit(1200000)){$wizard.Kill();throw 'Visible native wizard source-overlay timeout'}
 if($wizard.ExitCode -ne 0){throw 'Visible native wizard source-overlay failed; recorded phases/screens retained'}
 $phases=(Get-Content -LiteralPath (Join-Path $evidencePath 'wizard-phases.json') -Raw -Encoding UTF8|ConvertFrom-Json).phases
 if('real institution provisioning completed' -cnotin $phases -or 'real owner login shown' -cnotin $phases -or 'real administration overview visible' -cnotin $phases){throw 'Visible actual setup/login milestones missing'}
 $dpapi=Get-Item -LiteralPath (Join-Path $data 'database.dpapi')
 $rootDpapi=Get-Item -LiteralPath (Join-Path $data 'root.dpapi')
 if($dpapi.PSIsContainer -or $dpapi.Length -le 0 -or $rootDpapi.PSIsContainer -or $rootDpapi.Length -le 0 -or (Test-Path -LiteralPath (Join-Path $data 'first-run.pending.json'))){throw 'Read-only actual wizard completion metadata invalid'}
 @{scope='ENGINEERING_NATIVE_SOURCE_OVERLAY_NOT_FINAL_INSTALLER_UI';visibleProvisioningCompleted=$true;visibleOwnerLogin=$true;visibleAdministrationOverview=$true;existingPartialStateDeniedAndPreserved=$true;dpapiFilesNonempty=$true;firstRunPendingAbsent=$true;parentPS7Contaminated=$true;noUserData=$true}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $evidencePath 'wizard-result.json') -Encoding UTF8
 Write-Host 'PASS actual corrected engineering source native wizard local database startup, owner login/password change and administration overview'
}finally{$env:PSModulePath=$old;$env:QA_TEMP_PASSWORD=$null;$env:QA_OWNER_PASSWORD=$null}

param([Parameter(Mandatory=$true)][string]$Installer,[string]$Runtime,[Parameter(Mandatory=$true)][string]$Report,[switch]$BundledRuntime,[string]$TestSuffix='')
$ErrorActionPreference='Stop'
$install=Join-Path $env:RUNNER_TEMP ('mrasim-clean-install'+$TestSuffix)
$data=Join-Path $env:RUNNER_TEMP ('mrasim-clean-data'+$TestSuffix)
$checks=[ordered]@{syntheticData=$true;installer=$false;mysqlProvision=$false;tableCount=0;guestSession=$false;ownerLogin=$false;unauthorizedActionRejected=$false;organizationVerified=$false;installedApkExport=$false;localDraftIdempotency=$false;requestMismatchRejected=$false;encryptedBackup=$false;wrongPassphraseRejected=$false;restoreIsolatedSchema=$false;signingKeyRecovered=$false;sharedServerBranchIsolation=$false;overlapRejected=$false;mixedBranchRejected=$false;localDiscovery=$false;ddlRejected=$false;replacementServerRecovery=$false;replacementOwnerLogin=$false;replacementApkSigning=$false;scheduledBackupRegistration=$false;scheduledBackupRun=$false}
# Microsoft MS-SHLLINK StringData and IconEnvironmentDataBlock.
function Get-ShellLinkIconPath([string]$Path) {
 $data = [IO.File]::ReadAllBytes($Path)
 if ($data.Length -lt 76 -or [BitConverter]::ToUInt32($data, 0) -ne 76) {
  throw "Invalid Windows shortcut: $Path"
 }
 $flags = [BitConverter]::ToUInt32($data, 20)
 $offset = 76
 if ($flags -band 1) { $offset += 2 + [BitConverter]::ToUInt16($data, $offset) }
 if ($flags -band 2) { $offset += [BitConverter]::ToUInt32($data, $offset) }
 $encoding = [Text.Encoding]::Default
 $width = 1
 if ($flags -band 128) {
  $encoding = [Text.Encoding]::Unicode
  $width = 2
 }
 $iconPath = ''
 foreach ($flag in 4, 8, 16, 32, 64) {
  if (!($flags -band $flag)) { continue }
  $count = [BitConverter]::ToUInt16($data, $offset) * $width
  $offset += 2
  if ($flag -eq 64) { $iconPath = $encoding.GetString($data, $offset, $count).Trim([char]0) }
  $offset += $count
 }
 # Windows can also save an expandable path in the icon environment block.
 while (!$iconPath -and $offset + 8 -le $data.Length) {
  $size = [BitConverter]::ToUInt32($data, $offset)
  if ($size -lt 8 -or $offset + $size -gt $data.Length) { break }
  if ([BitConverter]::ToUInt32($data, $offset + 4) -eq 2684354567 -and $size -eq 788) {
   $iconPath = ([Text.Encoding]::Unicode.GetString($data, $offset + 268, 520) -split [char]0, 2)[0]
  }
  $offset += $size
 }
 if (!$iconPath) { throw "Shortcut stores no icon path: $Path (link flags $flags)" }
 return $iconPath
}
try {
 $setupLog=Join-Path (Split-Path $Report) ('installer'+$TestSuffix+'.log')
 $p=Start-Process $Installer -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',"/DIR=`"$install`"","/LOG=`"$setupLog`"") -PassThru -Wait
 if($p.ExitCode -ne 0 -or !(Test-Path "$install\deployment\windows\Launch.ps1")){throw "Installer failed: $($p.ExitCode)"}
 $checks.installer=$true
 & "$install\deployment\windows\First-Run.ps1" -SelfTest
 $checks.firstRunValidation=$true
 if($BundledRuntime){
  if(!(Test-Path "$install\runtime\ready.json") -or !(Test-Path "$install\runtime\php\php.exe")){throw 'Offline installer did not provision bundled runtime'}
  $brandingScript = Join-Path $install 'deployment\windows\Startup-Splash.ps1'
  & (Join-Path $PSHOME 'powershell.exe') -NoProfile -STA -ExecutionPolicy RemoteSigned -File $brandingScript -SelfTest
  if($LASTEXITCODE -ne 0){throw 'Installed startup branding check failed'}
  $checks.brandingSplash = $true
  $icon = Join-Path $install 'deployment\windows\MRASIM.ico'
  $expectedIconHash = (Get-FileHash -LiteralPath $icon -Algorithm SHA256).Hash
  $shortcutPaths = @(
   (Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'مراسيم.lnk')
   (Join-Path ([Environment]::GetFolderPath('CommonPrograms')) 'مراسيم\مراسيم.lnk')
  )
  foreach ($shortcutPath in $shortcutPaths) {
   if (!(Test-Path -LiteralPath $shortcutPath -PathType Leaf)) { throw "Shortcut missing: $shortcutPath" }
   $location = Get-ShellLinkIconPath -Path $shortcutPath
   $iconPath = [Environment]::ExpandEnvironmentVariables($location.Trim('"'))
   Write-Output "Shortcut icon: [$location] ($shortcutPath)"
   if (![IO.Path]::IsPathRooted($iconPath)) { $iconPath = Join-Path $install $iconPath }
   if (!(Test-Path -LiteralPath $iconPath -PathType Leaf) -or
       (Get-FileHash -LiteralPath $iconPath -Algorithm SHA256).Hash -ne $expectedIconHash) {
    throw "Shortcut icon does not match the bundled MRASIM icon: $shortcutPath"
   }
  }
  $checks.brandedShortcut = $true

 }else{
 if(!$Runtime){throw 'Online test requires prepared runtime'}
 Copy-Item $Runtime "$install\runtime" -Recurse
 $ini=[IO.File]::ReadAllText("$install\deployment\windows\php.ini.template").Replace('extension_dir="ext"','extension_dir="'+("$install\runtime\php\ext").Replace('\','/')+'"')
 [IO.File]::WriteAllText("$install\runtime\php\php.ini",$ini,[Text.UTF8Encoding]::new($false))
 }
 $pass='QA-'+[guid]::NewGuid().ToString('N')+'!'
 $preparedSetup=$null
 if($BundledRuntime){
  $input=@{kind='INSTITUTION';mode='LOCAL';remote=$false;cloudNew=$false;ip='127.0.0.1';endpoint='';name=([string][char]0x0645+[char]0x0631+[char]0x0627+[char]0x0633+[char]0x064A+[char]0x0645+' QA');branch='QA Branch';owner='QA Owner';username='qaowner';password=$pass;confirm=$pass;logo='';modules=@{customers=$false;suppliers=$false}}
  if(Test-Path "$install\deployment\windows\Setup-Bridge.ps1"){
   $bridgeInput=$input.Clone();$bridgeInput.customers=$false;$bridgeInput.suppliers=$false;$bridgeInput.city='تعز'
   $pi=[Diagnostics.ProcessStartInfo]::new()
   $pi.FileName=Join-Path $PSHOME 'powershell.exe'
   $pi.Arguments='-NoProfile -STA -ExecutionPolicy RemoteSigned -File "'+$install+'\deployment\windows\Setup-Bridge.ps1" -Action provision -DataRoot "'+$data+'"'
   $pi.UseShellExecute=$false;$pi.CreateNoWindow=$true;$pi.RedirectStandardInput=$true;$pi.RedirectStandardOutput=$true;$pi.RedirectStandardError=$true
   $pi.StandardOutputEncoding=[Text.Encoding]::UTF8;$pi.StandardErrorEncoding=[Text.Encoding]::UTF8
   $bridgeProcess=[Diagnostics.Process]::Start($pi)
   $errTask=$bridgeProcess.StandardError.ReadToEndAsync()
   $bytes=[Text.Encoding]::UTF8.GetBytes(($bridgeInput|ConvertTo-Json -Depth 8 -Compress))
   $bridgeProcess.StandardInput.BaseStream.Write($bytes,0,$bytes.Length);$bridgeProcess.StandardInput.BaseStream.Flush();$bridgeProcess.StandardInput.BaseStream.Close()
   $messages=@();$terminal=$false;$watch=[Diagnostics.Stopwatch]::StartNew()
   while(!$terminal){
    $lineTask=$bridgeProcess.StandardOutput.ReadLineAsync()
    $remaining=[int][Math]::Max(1,360000-$watch.ElapsedMilliseconds)
    if(!$lineTask.Wait($remaining)){$bridgeProcess.Kill();throw 'Native provisioning bridge timed out'}
    $line=$lineTask.GetAwaiter().GetResult()
    if($null -eq $line){break}
    if($line -notmatch '^\{'){continue}
    $message=$line|ConvertFrom-Json
    $messages+=@($message)
    if($message.kind -in @('result','error')){$terminal=$true}
   }
   if(!$bridgeProcess.WaitForExit(15000)){$bridgeProcess.Kill();throw 'Native provisioning did not exit after its result'}
   if(!$terminal){throw 'Native provisioning returned no completion message'}
   $bridgeErrors=if($errTask.IsCompleted){$errTask.GetAwaiter().GetResult()}else{''}
   if($bridgeProcess.ExitCode -ne 0){throw ('Native provisioning bridge failed: '+(($messages|Where-Object kind -eq error).message -join ' '))}
   $preparedSetup=($messages|Where-Object kind -eq result|Select-Object -Last 1).data
   $checks.nativeProvisionBridge=$true
   & "$install\deployment\windows\Server.ps1" -InstallRoot $install -DataRoot $data|Out-Null
  }else{
   $preparedSetup=@(& "$install\deployment\windows\Complete-Setup.ps1" -InstallRoot $install -DataRoot $data -Setup $input -OutputDirectory (Split-Path $Report) | Where-Object {$_.Kind -eq 'Complete'})[0].Result
  }
  if(!$preparedSetup.login_url -or !(Test-Path $preparedSetup.apk -PathType Leaf)){throw 'First run did not produce the automatic Android APK'}
  $id=(Get-Content -Raw (Join-Path $data 'installation.json')|ConvertFrom-Json).orgId
  $checks.singlePageSetupEngine=$true
 }else{
 & "$install\deployment\windows\Server.ps1" -InstallRoot $install -DataRoot $data -Initialize
 $payload=@{name=([string][char]0x0645+[char]0x0631+[char]0x0627+[char]0x0633+[char]0x064A+[char]0x0645+' QA');branch='QA Branch';owner='QA Owner';username='qaowner';password=$pass}|ConvertTo-Json -Compress
 try{$result=& "$install\deployment\windows\Invoke-Provision.ps1" -InstallRoot $install -Payload $payload}finally{$payload=$null}
 $id=($result|ConvertFrom-Json).id
 }
 if($id -notmatch '^[a-f0-9]{32}$'){throw 'No organization ID'}
 $checks.mysqlProvision=$true
 # Retry after the seed transaction committed, without rewriting the institution.
 $retry=@{name=([string][char]0x0645+[char]0x0631+[char]0x0627+[char]0x0633+[char]0x064A+[char]0x0645+' QA');branch='QA Branch';owner='QA Owner';username='qaowner';password=$pass;resume=$true}
 if($checks.nativeProvisionBridge){$retry.city=$bridgeInput.city}
 $resume=& "$install\deployment\windows\Invoke-Provision.ps1" -InstallRoot $install -Payload ($retry|ConvertTo-Json -Compress)
 if(($resume|ConvertFrom-Json).id -ne $id -or !($resume|ConvertFrom-Json).resumed){throw 'Resume created or changed identity'}
 $checks.provisionResume=$true
 $retry.password='wrong-QA-password';$rejected=$false
 try{& "$install\deployment\windows\Invoke-Provision.ps1" -InstallRoot $install -Payload ($retry|ConvertTo-Json -Compress)|Out-Null}catch{$rejected=$true}
 if(!$rejected){throw 'Resume accepted wrong credentials'};$checks.resumeCredentialRejected=$true
 $retry=$null
 $env:MYSQL_PWD=$env:MRASIM_DB_PASSWORD
 try{
 $count=& "$install\runtime\mysql\bin\mysql.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u mrasim_app -D mrasim -N -B -e 'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()'
 if($LASTEXITCODE -ne 0 -or [int]$count -ne 21){throw "Unexpected table count: $count"}
 $checks.tableCount=[int]$count
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 $sessionUrl='http://127.0.0.1:43789/api.php?r=session'
 $actionUrl='http://127.0.0.1:43789/api.php?r=action'
 $session=Invoke-RestMethod $sessionUrl -SessionVariable cookie
 if(!$session.ok -or $session.data.user -or !$session.data.csrf){throw 'Unexpected guest session'}
 $checks.guestSession=$true
 try{
  Invoke-RestMethod $actionUrl -Method Post -WebSession $cookie -Headers @{'X-CSRF-Token'=$session.data.csrf} -ContentType 'application/json' -Body '{"action":"branch.create","data":{}}'|Out-Null
  throw 'Guest action unexpectedly succeeded'
 }catch{if(!$_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 401){throw}}
 $checks.unauthorizedActionRejected=$true
 $login=@{action='auth.login';data=@{email='qaowner';password=$pass}}|ConvertTo-Json -Depth 5
 $r=Invoke-RestMethod $actionUrl -Method Post -WebSession $cookie -Headers @{'X-CSRF-Token'=$session.data.csrf} -ContentType 'application/json' -Body $login
 $owner=Invoke-RestMethod $sessionUrl -WebSession $cookie
 if(!$r.ok -or !$owner.data.staff -or $owner.data.roles -notcontains 'OWNER'){throw 'Owner login failed'}
 $checks.ownerLogin=$true
 if($owner.data.org.id -ne $id -or @($owner.data.units).Count -ne 2){throw 'Organization or first branch not visible to owner'}
 $checks.organizationVerified=$true
 if($checks.nativeProvisionBridge -and $owner.data.org.display_name -cne $input.name){throw 'Arabic organization name did not survive native provisioning'}
 if($checks.nativeProvisionBridge){$checks.setupIdentityUtf8=$true}
 if($checks.nativeProvisionBridge){
  $env:MYSQL_PWD=$env:MRASIM_DB_PASSWORD
  try{
   $storedCity=& "$install\runtime\mysql\bin\mysql.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u mrasim_app -D mrasim -N -e "SELECT HEX(JSON_UNQUOTE(JSON_EXTRACT(public_contact,'$.address_text'))) FROM org_units WHERE unit_kind='BRANCH' AND unit_code='MAIN'"
   $expectedCity=([BitConverter]::ToString([Text.Encoding]::UTF8.GetBytes('تعز'))).Replace('-','')
   if($LASTEXITCODE -ne 0 -or [string]$storedCity -cne $expectedCity){throw 'Setup city not persisted to MySQL'}
   $checks.setupCityPersisted=$true
  }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 }
 if($preparedSetup){
  if(!$owner.data.mustChangePassword -or $owner.data.modules.customers -or $owner.data.modules.suppliers){throw 'First-run settings not persisted'}
  try{
   Invoke-RestMethod 'http://127.0.0.1:43789/api.php?r=state' -WebSession $cookie | Out-Null
   throw 'Owner data opened before changing temporary password'
  }catch{if(!$_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 403){throw}}
  $newPass='QA-'+[guid]::NewGuid().ToString('N')+'!'
  $body=@{action='auth.password';data=@{current_password=$pass;password=$newPass}} | ConvertTo-Json -Compress
  Invoke-RestMethod $actionUrl -Method Post -WebSession $cookie -Headers @{'X-CSRF-Token'=$owner.data.csrf} -ContentType 'application/json' -Body $body|Out-Null
  $pass=$newPass
  $login=@{action='auth.login';data=@{email='qaowner';password=$pass}}|ConvertTo-Json -Depth 5
  $owner=Invoke-RestMethod $sessionUrl -WebSession $cookie
  if($owner.data.mustChangePassword){throw 'Temporary password flag was not cleared'}
  $checks.firstPasswordChange=$true
  $checks.optionalModulesPersisted=$true
  $settings=Join-Path $data 'installation.json'
  $apk=$preparedSetup.apk
  $pin=(Get-Content -Raw $settings | ConvertFrom-Json).pin
 }else{
 $logo=Join-Path $data 'logo.png';Copy-Item "$install\public\icons\icon-512.png" $logo
 $cert=[Security.Cryptography.X509Certificates.X509Certificate2]::new("$data\server.crt")
 $pin=[Convert]::ToBase64String([Security.Cryptography.SHA256]::Create().ComputeHash($cert.RawData))
 $settings=Join-Path $data 'installation.json'
 @{orgId=$id;name=$owner.data.org.display_name;logo=$logo;endpoint='https://127.0.0.1:43790/';pin=$pin;nextVersion=1}|ConvertTo-Json|Set-Content -Encoding UTF8 $settings
 $apk=Join-Path (Split-Path $Report) 'MRASIM-Installed-QA.apk'
 & "$install\deployment\windows\Export-Android.ps1" -InstallRoot $install -Settings $settings -Destination $apk
 if(!(Test-Path $apk) -or (Get-Content -Raw $settings|ConvertFrom-Json).nextVersion -ne 2){throw 'Installed APK export failed'}
 }
 $checks.installedApkExport=$true
 $env:MYSQL_PWD=$env:MRASIM_DB_PASSWORD
 try{
  & "$install\runtime\mysql\bin\mysql.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u mrasim_app -D mrasim -e 'SHOW GRANTS'
  if($LASTEXITCODE -ne 0){throw 'Could not inspect application DB grants'}
  # Attempt a harmless DDL action; must be denied after setup.
  $ddl=[Diagnostics.ProcessStartInfo]::new();$ddl.FileName="$install\runtime\mysql\bin\mysql.exe";$ddl.Arguments='--protocol=TCP -h 127.0.0.1 -P 43306 -u mrasim_app -D mrasim -e "CREATE TABLE qa_forbidden (id INT)"';$ddl.UseShellExecute=$false;$ddl.RedirectStandardError=$true;$ddl.CreateNoWindow=$true
  $dp=[Diagnostics.Process]::Start($ddl);$derr=$dp.StandardError.ReadToEnd();$dp.WaitForExit()
  if($dp.ExitCode -eq 0 -or $derr -notmatch 'denied'){throw 'Application account was not restricted'}
  $checks.ddlRejected=$true
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
 & "$install\deployment\windows\Discovery.ps1" -Settings $settings
 $sock=[Net.Sockets.UdpClient]::new();$sock.Client.ReceiveTimeout=3000
 try{
  $msg="MRASIM/1 $id $([guid]::NewGuid().ToString('N'))"
  $wire=[Text.Encoding]::ASCII.GetBytes($msg)
  [void]$sock.Send($wire,$wire.Length,'127.0.0.1',43791)
  $remote=[Net.IPEndPoint]::new([Net.IPAddress]::Any,0)
  $reply=[Text.Encoding]::ASCII.GetString($sock.Receive([ref]$remote))
  if($reply -cne $msg -or $remote.Port -ne 43791){throw 'Local discovery handshake failed'}
  $checks.localDiscovery=$true
 }finally{$sock.Close()}

 # Local-sync requests must be idempotent; a reused request key with altered content must fail.
 $branch=@($owner.data.units|Where-Object {$_ -ne $id})[0]
 $command=@{action='booking.create';requestId=[guid]::NewGuid().ToString();scope=@{account=$owner.data.user.id;org=$id};data=@{unit_id=$branch;draft=$true;source_channel='LOCAL_SYNC';note='QA offline draft'}}
 $json=$command|ConvertTo-Json -Depth 8 -Compress
 $hdr=@{'X-CSRF-Token'=$owner.data.csrf}
 $first=Invoke-RestMethod $actionUrl -Method Post -WebSession $cookie -Headers $hdr -ContentType 'application/json' -Body $json
 $again=Invoke-RestMethod $actionUrl -Method Post -WebSession $cookie -Headers $hdr -ContentType 'application/json' -Body $json
 if(!$first.ok -or !$again.ok -or $first.data.id -ne $again.data.id){throw 'Local sync idempotency failed'}
 $checks.localDraftIdempotency=$true
 $command.data.note='Different payload'
 try{Invoke-RestMethod $actionUrl -Method Post -WebSession $cookie -Headers $hdr -ContentType 'application/json' -Body ($command|ConvertTo-Json -Depth 8 -Compress)|Out-Null;throw 'Reused request accepted different payload'}catch{if(!$_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 409){throw}}
 $checks.requestMismatchRejected=$true
 # Two branches sharing one authoritative server: independent resources, common transaction lock.
 function QaAction($action,$payload,$record='',$version=$null){
  $body=@{action=$action;requestId=[guid]::NewGuid().ToString();data=$payload}
  if($record){$body.id=$record};if($null -ne $version){$body.version=$version}
  $response=Invoke-RestMethod $actionUrl -Method Post -WebSession $cookie -Headers $hdr -ContentType 'application/json' -Body ($body|ConvertTo-Json -Depth 12 -Compress)
  if(!$response.ok){throw "QA action failed: $action"};return $response.data
 }
 $second=QaAction 'branch.save' @{display_name='QA Branch 2';unit_code='QA2'}
 $h1=QaAction 'catalog.save' @{unit_id=$branch;name='QA Hall 1';item_code='QH1';item_kind='HALL';capacity=100;base_price=100}
 $h2=QaAction 'catalog.save' @{unit_id=$second.id;name='QA Hall 2';item_code='QH2';item_kind='HALL';capacity=100;base_price=100}
 $from=[DateTime]::UtcNow.AddDays(3).ToString("yyyy-MM-ddTHH:mm:ssZ")
 $to=[DateTime]::UtcNow.AddDays(3).AddHours(3).ToString("yyyy-MM-ddTHH:mm:ssZ")
 $form=@{resource_id=$h1.id;start=$from;end=$to;draft=$false;source_channel='DESK';customer_name='QA Client';phone='777000000';event_type='WEDDING'}
 $b1=QaAction 'booking.create' $form
 $b2=QaAction 'booking.create' $form
 $hold=QaAction 'booking.hold' @{} $b1.id $b1.row_version
 if($hold.state -ne 'ON_HOLD'){throw 'First booking hold failed'}
 try{QaAction 'booking.hold' @{} $b2.id $b2.row_version|Out-Null;throw 'Overlapping hold succeeded'}catch{if(!$_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 409){throw}}
 $checks.overlapRejected=$true
 $form.resource_id=$h2.id
 $b3=QaAction 'booking.create' $form
 $h3=QaAction 'booking.hold' @{} $b3.id $b3.row_version
 if($h3.state -ne 'ON_HOLD'){throw 'Different branch resource not available'}
 $checks.sharedServerBranchIsolation=$true
 $form.resource_ids=@($h1.id,$h2.id)
 try{QaAction 'booking.create' $form|Out-Null;throw 'Mixed branch reservation accepted'}catch{if(!$_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 422){throw}}
 $checks.mixedBranchRejected=$true

 # Exercise financial screens' real API on the installed MySQL server.
 $cash=QaAction 'finance.account' @{unit_id=$branch;account_kind='CASH';account_name='QA cash';account_code='QACASH';currency='YER-OLD'}
 $cashEdited=QaAction 'finance.account' @{account_name='QA cash edited'} $cash.id $cash.row_version
 if($cashEdited.row_version -le $cash.row_version){throw 'Cash account edit did not advance its version'}
 $checks.financialAccountCreateEdit=$true
 $unused=QaAction 'finance.account' @{unit_id=$branch;account_kind='BANK';account_name='QA unused';account_code='QAUNUSED';currency='YER-OLD'}
 $archived=QaAction 'finance.account' @{state='ARCHIVED'} $unused.id $unused.row_version
 if($archived.state -ne 'ARCHIVED'){throw 'Empty financial account was not archived'}
 $checks.financialAccountArchive=$true
 $invoice=QaAction 'document.create' @{booking_id=$b1.id;doc_kind='INVOICE';currency_code='YER-OLD'}
 $issued=QaAction 'document.issue' @{} $invoice.id $invoice.row_version
 if($issued.state -ne 'ISSUED'){throw 'Invoice issue failed'}
 $print=Invoke-WebRequest ('http://127.0.0.1:43789/print.php?type=document&id='+$invoice.id) -WebSession $cookie -UseBasicParsing
 if($print.StatusCode -ne 200 -or $print.Content -notmatch '<html'){throw 'Invoice print view failed'}
 $checks.invoiceIssuePrint=$true
 $receipt=QaAction 'finance.receive' @{booking_id=$b1.id;purpose='DEPOSIT';amount='50';currency='YER-OLD';account_id=$cash.id;channel='CASH';reference='QA-DEPOSIT-01'}
 try{QaAction 'finance.verify' @{} $receipt.id $receipt.row_version|Out-Null;throw 'Receipt maker verified own receipt'}catch{if(!$_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 403){throw}}
 $checks.receiptMakerCannotVerify=$true
 $reviewRole=QaAction 'role.save' @{label='QA reviewer';role_code='QAREVIEW';audience='STAFF';permissions=@('approve','finance');scope_allowed='UNIT_ONLY';unit_kind_allowed='BRANCH'}
 $invite=QaAction 'auth.invite' @{email='qareviewer';display_name='QA reviewer';unit_id=$branch;role_id=$reviewRole.id;scope_mode='UNIT'}
 $reviewGuest=Invoke-RestMethod $sessionUrl -SessionVariable reviewCookie
 $body=@{action='auth.invite';data=@{token=$invite.token;password=('QA-Reviewer-'+[guid]::NewGuid().ToString('N')+'!')}}|ConvertTo-Json -Depth 8 -Compress
 Invoke-RestMethod $actionUrl -Method Post -WebSession $reviewCookie -Headers @{'X-CSRF-Token'=$reviewGuest.data.csrf} -ContentType 'application/json' -Body $body|Out-Null
 $reviewSession=Invoke-RestMethod $sessionUrl -WebSession $reviewCookie
 $body=@{action='finance.verify';requestId=[guid]::NewGuid().ToString();id=$receipt.id;version=$receipt.row_version;data=@{note='Independent QA match'}}|ConvertTo-Json -Depth 8 -Compress
 $verified=Invoke-RestMethod $actionUrl -Method Post -WebSession $reviewCookie -Headers @{'X-CSRF-Token'=$reviewSession.data.csrf} -ContentType 'application/json' -Body $body
 if(!$verified.ok -or $verified.data.state -ne 'POSTED' -or !$verified.data.document_id){throw 'Independent receipt posting failed'}
 $receiptPrint=Invoke-WebRequest ('http://127.0.0.1:43789/print.php?type=document&id='+$verified.data.document_id) -WebSession $cookie -UseBasicParsing
 if($receiptPrint.StatusCode -ne 200){throw 'Receipt print view failed'}
 $checks.receiptIndependentPostingPrint=$true
 $ledgerState=Invoke-RestMethod 'http://127.0.0.1:43789/api.php?r=state' -WebSession $cookie
 if(@($ledgerState.data.ledger).Count -lt 2){throw 'Receipt did not produce real ledger entries'}
 foreach($entries in ($ledgerState.data.ledger|Group-Object operation_id,currency_code)){
  $debit=($entries.Group|Where-Object direction -eq DEBIT|Measure-Object amount -Sum).Sum
  $credit=($entries.Group|Where-Object direction -eq CREDIT|Measure-Object amount -Sum).Sum
  if([decimal]$debit -ne [decimal]$credit){throw 'Unbalanced ledger entries'}
 }
 $checks.realLedgerEntries=$true
 if($env:MRASIM_RUN_ADMIN_UI -eq '1'){
  QaAction 'org.update' @{customers=$true;suppliers=$true}|Out-Null
  $env:QA_OWNER_PASSWORD=$pass
  $env:MRASIM_ADMIN_UI_REPORT=Join-Path (Split-Path $Report) 'installed-admin-routes.json'
  try{
   & python (Join-Path $env:GITHUB_WORKSPACE 'qa\test-installed-admin.py')
   if($LASTEXITCODE -ne 0){throw 'Installed administration UI test failed'}
   $checks.installedAdminRoutes=$true
   $env:MRASIM_QA_APK=$preparedSetup.apk
   $env:MRASIM_QA_INSTALL=$install
   $uiOperations=Join-Path (Split-Path $Report) 'admin-operations'
   & python (Join-Path $env:GITHUB_WORKSPACE 'qa\test-installed-admin-operations.py') $uiOperations
   if($LASTEXITCODE -ne 0){throw 'Installed UI save/edit/media/booking/document/report operations failed'}
   $checks.installedUiOperations=$true
   $env:MRASIM_QA_INSTALL=$install
   $env:MRASIM_QA_DATA=$data
   $env:MRASIM_QA_MANAGEMENT_REPORT=Join-Path (Split-Path $Report) 'management-bridge.json'
   & python (Join-Path $env:GITHUB_WORKSPACE 'qa\test-management-bridge.py')
   if($LASTEXITCODE -ne 0){throw 'Installed management bridge test failed'}
   $checks.managementBridge=$true
  }finally{Remove-Item Env:QA_OWNER_PASSWORD,Env:MRASIM_QA_APK -ErrorAction SilentlyContinue}
 }

 # Snapshot live rows after every UI fixture has finished; do not assume a fixed fixture size.
 $mysql="$install\runtime\mysql\bin\mysql.exe"
 $env:MYSQL_PWD=$env:MRASIM_DB_PASSWORD
 try{
  $expectedBookingCount=& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u mrasim_app -D mrasim -N -B -e 'SELECT COUNT(*) FROM bookings'
  if($LASTEXITCODE -ne 0 -or "$expectedBookingCount" -notmatch '^\d+
 $backup=Join-Path $data 'qa.mrasim.enc'
 $recovery=('QA-backup-'+[guid]::NewGuid().ToString('N'))|ConvertTo-SecureString -AsPlainText -Force
 $script="$install\deployment\windows\Local-Backup.ps1"
 & $script -InstallRoot $install -DataRoot $data -Action Create -BackupFile $backup -Passphrase $recovery
 if(!(Test-Path $backup)){throw 'Encrypted backup missing'}
 $checks.encryptedBackup=$true
 $scheduledFolder=Join-Path $env:RUNNER_TEMP ('mrasim-qa-scheduled'+$TestSuffix)
 New-Item -ItemType Directory -Path $scheduledFolder|Out-Null
 $scheduleScript="$install\deployment\windows\Scheduled-Backup.ps1"
 try{
  & $scheduleScript -InstallRoot $install -DataRoot $data -Mode Configure -Destination $scheduledFolder -DailyAt '23:59' -Passphrase $recovery
  $config=Get-Content -Raw "$data\backup-schedule.json"|ConvertFrom-Json
  if(!$config.passphraseDpapi -or $config.destination -ne $scheduledFolder){throw 'Schedule config invalid'}
  $checks.scheduledBackupRegistration=$true
  & $scheduleScript -InstallRoot $install -DataRoot $data -Mode Run
  if(@(Get-ChildItem $scheduledFolder -Filter '*.mrasim.enc').Count -ne 1){throw 'Scheduled backup run failed'}
  $checks.scheduledBackupRun=$true
 }finally{& $scheduleScript -InstallRoot $install -DataRoot $data -Mode Disable}

 $bad=('QA-wrong-'+[guid]::NewGuid().ToString('N'))|ConvertTo-SecureString -AsPlainText -Force
 $rejected=$false
 try{& $script -InstallRoot $install -DataRoot $data -Action Extract -BackupFile $backup -RestoreName 'restore-wrong' -Passphrase $bad}catch{$rejected=$true}
 if(!$rejected -or (Test-Path "$data\restore-wrong")){throw 'Wrong backup passphrase was not rejected'}
 $checks.wrongPassphraseRejected=$true
 & $script -InstallRoot $install -DataRoot $data -Action Extract -BackupFile $backup -RestoreName 'restore-qa' -Passphrase $recovery
 $restored="$data\restore-qa"
 if(!(Test-Path "$restored\database.sql") -or !(Test-Path "$restored\signing\password.dpapi") -or (Test-Path "$restored\signing\recovery.txt")){throw 'Restore inventory incomplete'}
 if((Get-FileHash "$data\signing\release.p12").Hash -ne (Get-FileHash "$restored\signing\release.p12").Hash){throw 'Restored signing key mismatch'}
 $original=[Net.NetworkCredential]::new('',(Get-Content "$data\signing\password.dpapi"|ConvertTo-SecureString)).Password
 $copy=[Net.NetworkCredential]::new('',(Get-Content "$restored\signing\password.dpapi"|ConvertTo-SecureString)).Password
 if($original -ne $copy){throw 'Restored signing credential mismatch'}
 $original=$null;$copy=$null;$checks.signingKeyRecovered=$true
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
 try{
  $mysql="$install\runtime\mysql\bin\mysql.exe"
  & $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -e 'CREATE DATABASE mrasim_qa_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci'
  if($LASTEXITCODE -ne 0){throw 'Could not create isolated restore database'}
  $p=Start-Process $mysql -ArgumentList '--protocol=TCP -h 127.0.0.1 -P 43306 -u root --binary-mode --local-infile=0 mrasim_qa_restore' -RedirectStandardInput "$restored\database.sql" -RedirectStandardOutput "$restored\restore-out.txt" -RedirectStandardError "$restored\restore-err.txt" -Wait -PassThru
  if($p.ExitCode -ne 0){throw 'MySQL isolated restore failed'}
  $count=& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D mrasim_qa_restore -N -B -e 'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()'
  $org=& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D mrasim_qa_restore -N -B -e "SELECT LOWER(HEX(id)) FROM org_units WHERE unit_kind='ORG'"
  $drafts=& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D mrasim_qa_restore -N -B -e 'SELECT COUNT(*) FROM bookings'
  if([int]$count -ne 21 -or $org -ne $id -or [long]$drafts -ne $expectedBookingCount){throw 'Restored data validation failed'}
  $checks.restoreIsolatedSchema=$true
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}


 # Retire the original synthetic authority; recover into a wholly new MySQL data directory.
 & "$install\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $install -DataRoot $data
 $checks.gracefulMaintenanceStop=$true
 # In-place reinstall with the exact same bundle; live data is outside Program Files.
 if($BundledRuntime){
  $before=@{}
  foreach($name in @('installation.json','storage\app.key','database.dpapi','root.dpapi','signing\release.p12','server.crt')){$before[$name]=(Get-FileHash (Join-Path $data $name)).Hash}
  $upgradeLog=Join-Path (Split-Path $Report) ('reinstall'+$TestSuffix+'.log')
  $p=Start-Process $Installer -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="'+$install+'"'),('/LOG="'+$upgradeLog+'"')) -PassThru -Wait
  if($p.ExitCode -ne 0){
   if(Test-Path $upgradeLog){Get-Content $upgradeLog -Tail 70|Write-Host}
   throw "In-place reinstall failed (exit $($p.ExitCode))"
  }
  foreach($name in $before.Keys){if((Get-FileHash (Join-Path $data $name)).Hash -ne $before[$name]){throw "Reinstall changed persistent $name"}}
  & "$install\deployment\windows\Server.ps1" -InstallRoot $install -DataRoot $data
  $guest=Invoke-RestMethod $sessionUrl -SessionVariable updateCookie
  $r=Invoke-RestMethod $actionUrl -Method Post -WebSession $updateCookie -Headers @{'X-CSRF-Token'=$guest.data.csrf} -ContentType 'application/json' -Body $login
  if(!$r.ok -or (Invoke-RestMethod $sessionUrl -WebSession $updateCookie).data.org.id -ne $id){throw 'Owner identity lost on reinstall'}
  $env:MYSQL_PWD=$env:MRASIM_DB_PASSWORD
  try{$n=& "$install\runtime\mysql\bin\mysql.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u mrasim_app -D mrasim -N -B -e 'SELECT COUNT(*) FROM bookings';if($LASTEXITCODE -ne 0 -or [long]$n -ne $expectedBookingCount){throw 'Bookings lost on reinstall'}}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
  $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
  try{& "$install\runtime\mysql\bin\mysqladmin.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u root shutdown;if($LASTEXITCODE -ne 0){throw 'QA shutdown failed'}}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
  Get-CimInstance Win32_Process|Where-Object {$_.ExecutablePath -and $_.ExecutablePath.StartsWith($install+'\',[StringComparison]::OrdinalIgnoreCase) -and $_.Name -in @('php-cgi.exe','caddy.exe')}|ForEach-Object {Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop}
  $checks.reinstallPreservedData=$true
 }
 $replacement=Join-Path $env:RUNNER_TEMP ('mrasim-replacement-data'+$TestSuffix)
 & "$install\deployment\windows\Restore-NewServer.ps1" -InstallRoot $install -DataRoot $replacement -BackupFile $backup -LanIPv4 '127.0.0.1' -Passphrase $recovery -OriginalServerRetired
 $newSettings=Get-Content -Raw -Encoding UTF8 "$replacement\installation.json"|ConvertFrom-Json
 if($newSettings.orgId -ne $id -or $newSettings.pin -ne $pin -or (Test-Path "$replacement\recovery.pending")){throw 'Replacement identity mismatch'}
 $checks.replacementServerRecovery=$true
 & "$install\deployment\windows\Server.ps1" -InstallRoot $install -DataRoot $replacement
 $guest=Invoke-RestMethod $sessionUrl -SessionVariable recoveredCookie
 $r=Invoke-RestMethod $actionUrl -Method Post -WebSession $recoveredCookie -Headers @{'X-CSRF-Token'=$guest.data.csrf} -ContentType 'application/json' -Body $login
 $recovered=Invoke-RestMethod $sessionUrl -WebSession $recoveredCookie
 if(!$r.ok -or $recovered.data.org.id -ne $id -or $recovered.data.roles -notcontains 'OWNER'){throw 'Recovered owner login failed'}
 $checks.replacementOwnerLogin=$true
 $apk2=Join-Path (Split-Path $Report) 'MRASIM-Recovered-QA.apk'
 & "$install\deployment\windows\Export-Android.ps1" -InstallRoot $install -Settings "$replacement\installation.json" -Destination $apk2
 if((Get-FileHash "$replacement\signing\release.p12").Hash -ne (Get-FileHash "$data\signing\release.p12").Hash){throw 'Recovered signing identity differs'}
 $checks.replacementApkSigning=$true
 if($env:MRASIM_NATIVE_QA_SDK){
  & (Join-Path $env:GITHUB_WORKSPACE 'qa\native-desktop.ps1') -InstallRoot $install -Sdk $env:MRASIM_NATIVE_QA_SDK -Report (Join-Path (Split-Path $Report) 'native-webview.json')
  $checks.nativeWebViewRendered=$true
 }
 Write-Host 'Windows install, local MySQL/API and replacement recovery checks passed'
}finally{
 foreach($name in @('offline-setup.log','offline-setup-error.txt','vc-redist-install.log')){if(Test-Path "$install\$name"){Copy-Item "$install\$name" (Join-Path (Split-Path $Report) $name);Get-Content "$install\$name"|Write-Host}}
 $checks|ConvertTo-Json -Depth 5|Set-Content -Encoding UTF8 $Report
 Get-CimInstance Win32_Process|Where-Object {($_.ExecutablePath -and $_.ExecutablePath.StartsWith($install+'\',[StringComparison]::OrdinalIgnoreCase)) -or ($_.Name -eq 'powershell.exe' -and $_.CommandLine -and $_.CommandLine.Contains($install+'\deployment\windows\Discovery.ps1') -and $_.CommandLine.Contains('-Listen'))}|ForEach-Object {Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue}
 if(Test-Path "$install\unins000.exe"){Start-Process "$install\unins000.exe" -ArgumentList '/VERYSILENT /NORESTART' -Wait}
}
){throw 'Could not snapshot booking count before backup'}
  $expectedBookingCount=[long]$expectedBookingCount
  if($expectedBookingCount -lt 1){throw 'Backup acceptance requires booking records'}
  $checks.backupBookingCount=$expectedBookingCount
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}

 # Portable encrypted database and identity recovery; no customer data in CI.
 $backup=Join-Path $data 'qa.mrasim.enc'
 $recovery=('QA-backup-'+[guid]::NewGuid().ToString('N'))|ConvertTo-SecureString -AsPlainText -Force
 $script="$install\deployment\windows\Local-Backup.ps1"
 & $script -InstallRoot $install -DataRoot $data -Action Create -BackupFile $backup -Passphrase $recovery
 if(!(Test-Path $backup)){throw 'Encrypted backup missing'}
 $checks.encryptedBackup=$true
 $scheduledFolder=Join-Path $env:RUNNER_TEMP ('mrasim-qa-scheduled'+$TestSuffix)
 New-Item -ItemType Directory -Path $scheduledFolder|Out-Null
 $scheduleScript="$install\deployment\windows\Scheduled-Backup.ps1"
 try{
  & $scheduleScript -InstallRoot $install -DataRoot $data -Mode Configure -Destination $scheduledFolder -DailyAt '23:59' -Passphrase $recovery
  $config=Get-Content -Raw "$data\backup-schedule.json"|ConvertFrom-Json
  if(!$config.passphraseDpapi -or $config.destination -ne $scheduledFolder){throw 'Schedule config invalid'}
  $checks.scheduledBackupRegistration=$true
  & $scheduleScript -InstallRoot $install -DataRoot $data -Mode Run
  if(@(Get-ChildItem $scheduledFolder -Filter '*.mrasim.enc').Count -ne 1){throw 'Scheduled backup run failed'}
  $checks.scheduledBackupRun=$true
 }finally{& $scheduleScript -InstallRoot $install -DataRoot $data -Mode Disable}

 $bad=('QA-wrong-'+[guid]::NewGuid().ToString('N'))|ConvertTo-SecureString -AsPlainText -Force
 $rejected=$false
 try{& $script -InstallRoot $install -DataRoot $data -Action Extract -BackupFile $backup -RestoreName 'restore-wrong' -Passphrase $bad}catch{$rejected=$true}
 if(!$rejected -or (Test-Path "$data\restore-wrong")){throw 'Wrong backup passphrase was not rejected'}
 $checks.wrongPassphraseRejected=$true
 & $script -InstallRoot $install -DataRoot $data -Action Extract -BackupFile $backup -RestoreName 'restore-qa' -Passphrase $recovery
 $restored="$data\restore-qa"
 if(!(Test-Path "$restored\database.sql") -or !(Test-Path "$restored\signing\password.dpapi") -or (Test-Path "$restored\signing\recovery.txt")){throw 'Restore inventory incomplete'}
 if((Get-FileHash "$data\signing\release.p12").Hash -ne (Get-FileHash "$restored\signing\release.p12").Hash){throw 'Restored signing key mismatch'}
 $original=[Net.NetworkCredential]::new('',(Get-Content "$data\signing\password.dpapi"|ConvertTo-SecureString)).Password
 $copy=[Net.NetworkCredential]::new('',(Get-Content "$restored\signing\password.dpapi"|ConvertTo-SecureString)).Password
 if($original -ne $copy){throw 'Restored signing credential mismatch'}
 $original=$null;$copy=$null;$checks.signingKeyRecovered=$true
 $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
 try{
  $mysql="$install\runtime\mysql\bin\mysql.exe"
  & $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -e 'CREATE DATABASE mrasim_qa_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci'
  if($LASTEXITCODE -ne 0){throw 'Could not create isolated restore database'}
  $p=Start-Process $mysql -ArgumentList '--protocol=TCP -h 127.0.0.1 -P 43306 -u root --binary-mode --local-infile=0 mrasim_qa_restore' -RedirectStandardInput "$restored\database.sql" -RedirectStandardOutput "$restored\restore-out.txt" -RedirectStandardError "$restored\restore-err.txt" -Wait -PassThru
  if($p.ExitCode -ne 0){throw 'MySQL isolated restore failed'}
  $count=& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D mrasim_qa_restore -N -B -e 'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()'
  $org=& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D mrasim_qa_restore -N -B -e "SELECT LOWER(HEX(id)) FROM org_units WHERE unit_kind='ORG'"
  $drafts=& $mysql --protocol=TCP -h 127.0.0.1 -P 43306 -u root -D mrasim_qa_restore -N -B -e 'SELECT COUNT(*) FROM bookings'
  if([int]$count -ne 21 -or $org -ne $id -or [int]$drafts -ne 4){throw 'Restored data validation failed'}
  $checks.restoreIsolatedSchema=$true
 }finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}


 # Retire the original synthetic authority; recover into a wholly new MySQL data directory.
 & "$install\deployment\windows\Stop-ManagedServer.ps1" -InstallRoot $install -DataRoot $data
 $checks.gracefulMaintenanceStop=$true
 # In-place reinstall with the exact same bundle; live data is outside Program Files.
 if($BundledRuntime){
  $before=@{}
  foreach($name in @('installation.json','storage\app.key','database.dpapi','root.dpapi','signing\release.p12','server.crt')){$before[$name]=(Get-FileHash (Join-Path $data $name)).Hash}
  $upgradeLog=Join-Path (Split-Path $Report) ('reinstall'+$TestSuffix+'.log')
  $p=Start-Process $Installer -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="'+$install+'"'),('/LOG="'+$upgradeLog+'"')) -PassThru -Wait
  if($p.ExitCode -ne 0){
   if(Test-Path $upgradeLog){Get-Content $upgradeLog -Tail 70|Write-Host}
   throw "In-place reinstall failed (exit $($p.ExitCode))"
  }
  foreach($name in $before.Keys){if((Get-FileHash (Join-Path $data $name)).Hash -ne $before[$name]){throw "Reinstall changed persistent $name"}}
  & "$install\deployment\windows\Server.ps1" -InstallRoot $install -DataRoot $data
  $guest=Invoke-RestMethod $sessionUrl -SessionVariable updateCookie
  $r=Invoke-RestMethod $actionUrl -Method Post -WebSession $updateCookie -Headers @{'X-CSRF-Token'=$guest.data.csrf} -ContentType 'application/json' -Body $login
  if(!$r.ok -or (Invoke-RestMethod $sessionUrl -WebSession $updateCookie).data.org.id -ne $id){throw 'Owner identity lost on reinstall'}
  $env:MYSQL_PWD=$env:MRASIM_DB_PASSWORD
  try{$n=& "$install\runtime\mysql\bin\mysql.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u mrasim_app -D mrasim -N -B -e 'SELECT COUNT(*) FROM bookings';if($LASTEXITCODE -ne 0 -or [int]$n -ne 4){throw 'Bookings lost on reinstall'}}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
  $env:MYSQL_PWD=[Net.NetworkCredential]::new('',(Get-Content "$data\root.dpapi"|ConvertTo-SecureString)).Password
  try{& "$install\runtime\mysql\bin\mysqladmin.exe" --protocol=TCP -h 127.0.0.1 -P 43306 -u root shutdown;if($LASTEXITCODE -ne 0){throw 'QA shutdown failed'}}finally{Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue}
  Get-CimInstance Win32_Process|Where-Object {$_.ExecutablePath -and $_.ExecutablePath.StartsWith($install+'\',[StringComparison]::OrdinalIgnoreCase) -and $_.Name -in @('php-cgi.exe','caddy.exe')}|ForEach-Object {Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop}
  $checks.reinstallPreservedData=$true
 }
 $replacement=Join-Path $env:RUNNER_TEMP ('mrasim-replacement-data'+$TestSuffix)
 & "$install\deployment\windows\Restore-NewServer.ps1" -InstallRoot $install -DataRoot $replacement -BackupFile $backup -LanIPv4 '127.0.0.1' -Passphrase $recovery -OriginalServerRetired
 $newSettings=Get-Content -Raw -Encoding UTF8 "$replacement\installation.json"|ConvertFrom-Json
 if($newSettings.orgId -ne $id -or $newSettings.pin -ne $pin -or (Test-Path "$replacement\recovery.pending")){throw 'Replacement identity mismatch'}
 $checks.replacementServerRecovery=$true
 & "$install\deployment\windows\Server.ps1" -InstallRoot $install -DataRoot $replacement
 $guest=Invoke-RestMethod $sessionUrl -SessionVariable recoveredCookie
 $r=Invoke-RestMethod $actionUrl -Method Post -WebSession $recoveredCookie -Headers @{'X-CSRF-Token'=$guest.data.csrf} -ContentType 'application/json' -Body $login
 $recovered=Invoke-RestMethod $sessionUrl -WebSession $recoveredCookie
 if(!$r.ok -or $recovered.data.org.id -ne $id -or $recovered.data.roles -notcontains 'OWNER'){throw 'Recovered owner login failed'}
 $checks.replacementOwnerLogin=$true
 $apk2=Join-Path (Split-Path $Report) 'MRASIM-Recovered-QA.apk'
 & "$install\deployment\windows\Export-Android.ps1" -InstallRoot $install -Settings "$replacement\installation.json" -Destination $apk2
 if((Get-FileHash "$replacement\signing\release.p12").Hash -ne (Get-FileHash "$data\signing\release.p12").Hash){throw 'Recovered signing identity differs'}
 $checks.replacementApkSigning=$true
 if($env:MRASIM_NATIVE_QA_SDK){
  & (Join-Path $env:GITHUB_WORKSPACE 'qa\native-desktop.ps1') -InstallRoot $install -Sdk $env:MRASIM_NATIVE_QA_SDK -Report (Join-Path (Split-Path $Report) 'native-webview.json')
  $checks.nativeWebViewRendered=$true
 }
 Write-Host 'Windows install, local MySQL/API and replacement recovery checks passed'
}finally{
 foreach($name in @('offline-setup.log','offline-setup-error.txt','vc-redist-install.log')){if(Test-Path "$install\$name"){Copy-Item "$install\$name" (Join-Path (Split-Path $Report) $name);Get-Content "$install\$name"|Write-Host}}
 $checks|ConvertTo-Json -Depth 5|Set-Content -Encoding UTF8 $Report
 Get-CimInstance Win32_Process|Where-Object {($_.ExecutablePath -and $_.ExecutablePath.StartsWith($install+'\',[StringComparison]::OrdinalIgnoreCase)) -or ($_.Name -eq 'powershell.exe' -and $_.CommandLine -and $_.CommandLine.Contains($install+'\deployment\windows\Discovery.ps1') -and $_.CommandLine.Contains('-Listen'))}|ForEach-Object {Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue}
 if(Test-Path "$install\unins000.exe"){Start-Process "$install\unins000.exe" -ArgumentList '/VERYSILENT /NORESTART' -Wait}
}

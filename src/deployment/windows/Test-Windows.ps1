param([Parameter(Mandatory=$true)][string]$Installer,[Parameter(Mandatory=$true)][string]$Runtime,[Parameter(Mandatory=$true)][string]$Report)
$ErrorActionPreference='Stop'
$install=Join-Path $env:RUNNER_TEMP 'mrasim-clean-install'
$data=Join-Path $env:RUNNER_TEMP 'mrasim-clean-data'
$checks=[ordered]@{syntheticData=$true;installer=$false;mysqlProvision=$false;tableCount=0;guestSession=$false;ownerLogin=$false;unauthorizedActionRejected=$false}
try {
 $p=Start-Process $Installer -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',"/DIR=$install") -PassThru -Wait
 if($p.ExitCode -ne 0 -or !(Test-Path "$install\deployment\windows\Launch.ps1")){throw "Installer failed: $($p.ExitCode)"}
 $checks.installer=$true
 Copy-Item $Runtime "$install\runtime" -Recurse
 $ini=[IO.File]::ReadAllText("$install\deployment\windows\php.ini.template").Replace('extension_dir="ext"','extension_dir="'+("$install\runtime\php\ext").Replace('\','/')+'"')
 [IO.File]::WriteAllText("$install\runtime\php\php.ini",$ini,[Text.UTF8Encoding]::new($false))
 & "$install\deployment\windows\Server.ps1" -InstallRoot $install -DataRoot $data -Initialize
 $pass='QA-'+[guid]::NewGuid().ToString('N')+'!'
 $payload=@{name='MRASIM QA';branch='QA Branch';owner='QA Owner';username='qaowner';password=$pass}|ConvertTo-Json -Compress
 $old=$OutputEncoding;$OutputEncoding=[Text.UTF8Encoding]::new($false)
 try{$result=$payload|& "$install\runtime\php\php.exe" "$install\bin\windows-provision.php";if($LASTEXITCODE -ne 0){throw 'Provisioning failed'}}finally{$OutputEncoding=$old}
 $id=($result|ConvertFrom-Json).id
 if($id -notmatch '^[a-f0-9]{32}$'){throw 'No organization ID'}
 $checks.mysqlProvision=$true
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
 Write-Host 'Windows install and local MySQL/API smoke checks passed'
}finally{
 $checks|ConvertTo-Json -Depth 5|Set-Content -Encoding UTF8 $Report
 Get-CimInstance Win32_Process|Where-Object {$_.ExecutablePath -and $_.ExecutablePath.StartsWith($install+'\',[StringComparison]::OrdinalIgnoreCase)}|ForEach-Object {Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue}
 if(Test-Path "$install\unins000.exe"){Start-Process "$install\unins000.exe" -ArgumentList '/VERYSILENT /NORESTART' -Wait}
}

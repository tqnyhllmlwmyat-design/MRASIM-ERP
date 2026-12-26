$ErrorActionPreference='Stop'
$sdk=$env:ANDROID_SDK_ROOT
if(!$sdk){$sdk=$env:ANDROID_HOME}
if(!$sdk -or !(Test-Path $sdk)){throw 'Official Android SDK missing'}
$adb=Join-Path $sdk 'platform-tools\adb.exe'
$emu=Join-Path $sdk 'emulator\emulator.exe'
$manager=Get-ChildItem (Join-Path $sdk 'cmdline-tools') -Filter sdkmanager.bat -Recurse | Select-Object -First 1 -ExpandProperty FullName
$avdm=Join-Path (Split-Path $manager) 'avdmanager.bat'
if(!$manager -or !(Test-Path $adb) -or !(Test-Path $emu)){throw 'Official emulator/SDK manager unavailable'}
& $emu -version
& $adb version
Get-CimInstance Win32_Processor | Select-Object Name,VirtualizationFirmwareEnabled,SecondLevelAddressTranslationExtensions,VMMonitorModeExtensions | Format-List
$ac=& $emu -accel-check 2>&1 | Out-String
$accelExit=$LASTEXITCODE
Write-Host $ac
Write-Host "ACCEL_CHECK_EXIT=$accelExit"
$accel=if($accelExit -eq 0 -and $ac -match 'installed and usable|WHPX.*usable|AEHD.*usable'){'on'}else{'off'}
Write-Host "Selected acceleration $accel"
$systemImage='system-images;android-34;google_apis;x86_64'
$sourceProps=Join-Path $sdk 'system-images\android-34\google_apis\x86_64\source.properties'
if(!(Test-Path $sourceProps)){
   1..30 | ForEach-Object {'y'} | & $manager --sdk_root=$sdk --licenses | Out-Null
   & $manager --sdk_root=$sdk --install $systemImage
   if($LASTEXITCODE -ne 0 -or !(Test-Path $sourceProps)){throw 'Official API34 image install failed'}
}
Get-Content $sourceProps | Where-Object {$_ -match '^Pkg.Revision|^AndroidVersion.ApiLevel|^SystemImage.Abi'}
$env:ANDROID_AVD_HOME=Join-Path $env:RUNNER_TEMP 'mrasim-emulator-preflight-avd'
New-Item -ItemType Directory -Force $env:ANDROID_AVD_HOME | Out-Null
'no' | & $avdm create avd --force --name mrasim_preflight --package $systemImage --device pixel_5
if($LASTEXITCODE -ne 0){throw 'Disposable AVD creation failed'}
$stdout=Join-Path $env:RUNNER_TEMP 'mrasim-emulator.stdout.log'
$stderr=Join-Path $env:RUNNER_TEMP 'mrasim-emulator.stderr.log'
& $adb start-server
$start=[DateTime]::UtcNow
$emuArgs=@('-avd','mrasim_preflight','-port','5554','-accel',$accel,'-no-snapshot','-no-window','-gpu','swiftshader_indirect','-noaudio','-no-boot-anim','-memory','2048','-cores','2','-no-metrics')
Write-Host ("Emulator command: emulator "+($emuArgs -join ' '))
$process=$null;$server=$null;$firewall=$null
try{
   $process=Start-Process $emu -ArgumentList $emuArgs -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
   $deadline=$start.AddMinutes(7)
   $booted=$false
   while([DateTime]::UtcNow -lt $deadline){
       $process.Refresh()
       if($process.HasExited){
           Write-Host "EMULATOR_PROCESS_EXIT=$($process.ExitCode)"
           break
       }
       $devices=(& $adb devices 2>&1 | Out-String)
       if($devices -match 'emulator-5554\s+device'){
           $boot=(& $adb -s emulator-5554 shell getprop sys.boot_completed 2>&1 | Out-String).Trim()
           if($boot -eq '1'){$booted=$true;break}
       }
       Start-Sleep -Seconds 8
   }
   if(!$booted){throw "EMULATOR_BOOT_UNAVAILABLE acceleration=$accel elapsed=$([int]([DateTime]::UtcNow-$start).TotalSeconds)s"}
   Write-Host "PASS emulator boot seconds=$([int]([DateTime]::UtcNow-$start).TotalSeconds)"
   $api=(& $adb -s emulator-5554 shell getprop ro.build.version.sdk | Out-String).Trim()
   if($api -ne '34'){throw 'Unexpected Android API'}
   Write-Host "PASS actual Android API=$api"
   $webview=& $adb -s emulator-5554 shell dumpsys webviewupdate
   $webview | Select-Object -First 18 | Write-Host
   if(($webview -join [Environment]::NewLine) -notmatch 'Current WebView package \(name, version\): \('){throw 'Modern WebView not available'}
   Write-Host 'PASS actual image WebView provider detected'
   $ip=Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred | Where-Object {!$_.SkipAsSource -and $_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'} | Sort-Object InterfaceMetric,IPAddress | Select-Object -First 1 -ExpandProperty IPAddress
   if(!$ip){throw 'No actual assigned RFC1918 host IPv4'}
   $dir=Join-Path $env:RUNNER_TEMP 'mrasim-emulator-http-test';New-Item -ItemType Directory -Force $dir | Out-Null
   $nonce=[Guid]::NewGuid().ToString('N')
   [IO.File]::WriteAllText((Join-Path $dir 'probe.txt'),$nonce)
   $port=43881
   if(Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue){throw 'Disposable test port occupied'}
   $firewall=New-NetFirewallRule -DisplayName ('MRASIM ephemeral emulator preflight '+$nonce) -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -LocalAddress $ip -RemoteAddress LocalSubnet -Profile Any
   $python=(Get-Command python.exe).Source
   $server=Start-Process $python -WorkingDirectory $dir -ArgumentList @('-m','http.server',"$port",'--bind',$ip) -PassThru -RedirectStandardOutput (Join-Path $dir 'stdout.log') -RedirectStandardError (Join-Path $dir 'stderr.log')
   Start-Sleep -Seconds 2
   $local=Invoke-WebRequest -UseBasicParsing -Uri "http://$($ip):$port/probe.txt" -TimeoutSec 5
   if($local.StatusCode -ne 200 -or $local.Content -ne $nonce){throw 'Host disposable endpoint unavailable'}
   Write-Host "PASS Windows actual selected private-interface HTTP test endpoint"
   function guest([string]$command){
       $old=$ErrorActionPreference;$ErrorActionPreference='Continue'
       try{$r=& $adb -s emulator-5554 shell $command 2>&1 | Out-String;return $r.Trim()}
       finally{$ErrorActionPreference=$old}
   }
   # Normal synthetic Android network association. No route injection, ADB
   # forward/reverse, certificate or private key is used.
   Write-Host ('Prior airplane mode: '+(guest 'settings get global airplane_mode_on'))
   Write-Host (guest 'cmd connectivity airplane-mode disable')
   Write-Host (guest 'svc wifi enable')
   Write-Host (guest 'svc data enable')
   Write-Host (guest 'cmd wifi status')
   Write-Host (guest 'cmd wifi connect-network AndroidWifi open')
   $networkDeadline=[DateTime]::UtcNow.AddSeconds(90)
   $ok=$false
   while([DateTime]::UtcNow -lt $networkDeadline){
       $route=guest "ip route get $ip"
       $response=guest "printf 'GET /probe.txt HTTP/1.0\r\nHost: $ip\r\n\r\n' | toybox nc -w 5 $ip $port"
       if($response -match 'HTTP/1\.[01] 200' -and $response.Contains($nonce)){
           Write-Host "Guest actual route: $route";$ok=$true;break
       }
       Write-Host "Private-IP attempt: route=$route result=$($response.Substring(0,[Math]::Min(250,$response.Length)))"
       Start-Sleep -Seconds 8
   }
   Write-Host (guest 'cmd wifi status')
   Write-Host (guest 'ip addr show')
   Write-Host (guest 'ip route show table all')
   $connectivity=guest 'dumpsys connectivity'
   $connectivity.Split([Environment]::NewLine) | Where-Object {$_ -match 'NetworkAgentInfo|NetworkCapabilities|LinkProperties|Default network'} | Select-Object -First 12 | Write-Host
   # Diagnostic only: independent loopback endpoint + emulator's official
   # host alias. It is not accepted as the required private LAN IP result.
   $aliasPort=43882
   $aliasServer=$null
   try{
       if(!(Get-NetTCPConnection -LocalPort $aliasPort -ErrorAction SilentlyContinue)){
           $aliasServer=Start-Process $python -WorkingDirectory $dir -ArgumentList @('-m','http.server',"$aliasPort",'--bind','127.0.0.1') -PassThru -RedirectStandardOutput (Join-Path $dir 'alias-stdout.log') -RedirectStandardError (Join-Path $dir 'alias-stderr.log')
           Start-Sleep -Seconds 2
           $aliasLocal=Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$aliasPort/probe.txt" -TimeoutSec 5
           $aliasResponse=guest "printf 'GET /probe.txt HTTP/1.0\r\nHost: 10.0.2.2\r\n\r\n' | toybox nc -w 5 10.0.2.2 $aliasPort"
           if($aliasLocal.Content -eq $nonce -and $aliasResponse -match 'HTTP/1\.[01] 200' -and $aliasResponse.Contains($nonce)){Write-Host 'DIAGNOSTIC only: emulator host alias 10.0.2.2 reachable'}
           else{Write-Host "DIAGNOSTIC only: emulator host alias unreachable: $aliasResponse"}
       }
   }finally{if($aliasServer -and !$aliasServer.HasExited){Stop-Process -Id $aliasServer.Id -Force -ErrorAction SilentlyContinue}}
   if(!$ok){throw 'Actual Android -> Windows private-IP HTTP test did not reach endpoint after WiFi association and bounded retry'}
   Write-Host "PASS actual Android -> actual assigned Windows private IPv4 ($ip) HTTP response, synthetic nonce verified"
   Write-Host 'PREFLIGHT ONLY: no MRASIM APK, TLS or user acceptance tested.'
}finally{
   if($server -and !$server.HasExited){Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue}
   if($firewall){$firewall|Remove-NetFirewallRule -ErrorAction SilentlyContinue}
   $old=$ErrorActionPreference;$ErrorActionPreference='Continue'
   & $adb -s emulator-5554 emu kill 2>&1 | Out-Null
   $ErrorActionPreference=$old
   if($process){$process.Refresh();if(!$process.HasExited){Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue}}
   if(Test-Path $stdout){Write-Host 'EMULATOR STDOUT TAIL';Get-Content $stdout -Tail 60}
   if(Test-Path $stderr){Write-Host 'EMULATOR STDERR TAIL';Get-Content $stderr -Tail 60}
}

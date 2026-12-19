param([Parameter(Mandatory=$true)][string]$Installer,[Parameter(Mandatory=$true)][string]$ReportDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force $ReportDirectory|Out-Null
$install=Join-Path $env:RUNNER_TEMP 'mrasim-clean-install-offline'
$group='MRASIM-OFFLINE-QA-'+[guid]::NewGuid().ToString('N')
$rules=@()
$result=[ordered]@{scope='Application processes only; GitHub runner networking remains enabled';externalDownloadBlocked=$false;bundledRuntime=$true;vcRuntimeAlreadyOnRunner=$true;vcRuntimeIncludedInCandidate=$true;cleanWindowsImage=$false;testPassed=$false}
try{
 $profiles=Get-NetFirewallProfile
 if(@($profiles|Where-Object Enabled -ne $true).Count){throw 'Firewall is not enabled on all profiles'}
 $programs=@($Installer,"$PSHOME\powershell.exe","$env:SystemRoot\System32\cmd.exe","$env:SystemRoot\System32\curl.exe","$install\runtime\php\php.exe","$install\runtime\php\php-cgi.exe","$install\runtime\mysql\bin\mysqld.exe","$install\runtime\mysql\bin\mysql.exe","$install\runtime\mysql\bin\mysqldump.exe","$install\runtime\caddy\caddy.exe","$install\runtime\jdk\bin\java.exe","$install\runtime\jdk\bin\javac.exe","$install\runtime\jdk\bin\keytool.exe","$install\runtime\android\build-tools\aapt2.exe","$install\runtime\android\build-tools\zipalign.exe","$install\runtime\prerequisites\vc_redist.x64.exe")
 $programs+=@("$install\runtime\prerequisites\webview2-x64.exe","$install\deployment\windows\MRASIM.Desktop.exe")
 $browserRoot=Join-Path ([Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) 'Microsoft\EdgeWebView\Application'
 $programs+=@(Get-ChildItem $browserRoot -Filter msedgewebview2.exe -Recurse -File -ErrorAction SilentlyContinue|Select-Object -ExpandProperty FullName)
 foreach($program in $programs){
  $name=$group+'-'+$rules.Count
  New-NetFirewallRule -Name $name -DisplayName $name -Group $group -Direction Outbound -Action Block -Profile Any -Program $program -RemoteAddress @('1.0.0.0-126.255.255.255','128.0.0.0-223.255.255.255','2000::/3','fc00::/7','fe80::/10')|Out-Null
  $rules+=$name
 }
 $client=[Net.Sockets.TcpClient]::new()
 try{
  $async=$client.BeginConnect('1.1.1.1',443,$null,$null)
  if($async.AsyncWaitHandle.WaitOne(3000)){
   try{$client.EndConnect($async)}catch{}
   if($client.Connected){throw 'External TCP probe unexpectedly succeeded'}
  }
 }finally{$client.Dispose()}
 $result.externalDownloadBlocked=$true
 & "$PSScriptRoot\Test-Windows.ps1" -Installer $Installer -Report (Join-Path $ReportDirectory 'windows-offline-smoke.json') -BundledRuntime -TestSuffix '-offline'
 $result.testPassed=$true
}finally{
 Get-NetFirewallRule -Group $group -ErrorAction SilentlyContinue|Remove-NetFirewallRule -ErrorAction SilentlyContinue
 $result|ConvertTo-Json|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'offline-network-test.json')
}

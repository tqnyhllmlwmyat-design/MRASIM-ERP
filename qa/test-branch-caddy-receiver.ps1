param([Parameter(Mandatory=$true)][string]$Runtime)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path '.').Path
$root=Join-Path $env:RUNNER_TEMP ('mrasim-caddy-route-'+[Guid]::NewGuid().ToString('N'))
$fixture=Join-Path $root 'app'
$data=Join-Path $root 'data'
$storage=Join-Path $data 'storage'
New-Item -ItemType Directory -Force $fixture,$data,$storage|Out-Null
$server=Join-Path $repo 'src\deployment\windows\Server.ps1'
$source=[IO.File]::ReadAllText($server)
$regex=[regex]::new('(?ms)WriteUtf8 \$cfg @"\r?\n(.*?)\r?\n"@')
$m=$regex.Match($source)
if(!$m.Success -or $regex.Matches($source).Count -ne 1){throw 'Expected exact single Caddyfile source block'}
# Copy source to disposable runner fixture; never touch product checkout.
Get-ChildItem (Join-Path $repo 'src') -Force | Copy-Item -Destination $fixture -Recurse -Force
$public=(Join-Path $fixture 'public').Replace('\','/')
$cert=(Join-Path $data 'server.crt').Replace('\','/')
$key=(Join-Path $data 'server.key').Replace('\','/')
$cfg=Join-Path $data 'Caddyfile'
$utf8=[Text.UTF8Encoding]::new($false)
[IO.File]::WriteAllText($cfg,$m.Groups[1].Value.Replace('$public',$public).Replace('$cert',$cert).Replace('$key',$key),$utf8)
$php=Join-Path $Runtime 'php'
$caddy=Join-Path $Runtime 'caddy\caddy.exe'
$env:PHPRC=$php
$env:MRASIM_STORAGE=$storage
$env:MRASIM_DB_DSN='mysql:host=127.0.0.1;port=9;dbname=fixture;charset=utf8mb4'
$env:MRASIM_DB_USER='synthetic-qa'
$env:MRASIM_DB_PASSWORD='synthetic-qa'
$env:PHP_FCGI_MAX_REQUESTS='0'
# Exact product certificate generator, not an insecure test bypass.
& "$php\php.exe" (Join-Path $fixture 'bin\local-certificate.php') $data
if($LASTEXITCODE -ne 0){throw 'Product certificate creation failed'}
[IO.File]::WriteAllText((Join-Path $storage '.migration-quarantine'),'synthetic test quarantine',$utf8)
[IO.File]::WriteAllText((Join-Path $public 'qa-caddy-static.txt'),'static-route-unchanged',$utf8)
function PortOpen([int]$port){$t=New-Object Net.Sockets.TcpClient;try{$t.Connect('127.0.0.1',$port);return $true}catch{return $false}finally{$t.Dispose()}}
function WaitPort([int]$port,$process){for($i=0;$i -lt 100;$i++){if($process.HasExited){throw "Server process exited on port $port"};if(PortOpen $port){return};Start-Sleep -Milliseconds 250};throw "Port $port not ready"}
foreach($port in @(43789,43790,43900)){if(PortOpen $port){throw "Required fixture port $port already occupied"}}
$cgi=$null;$proxy=$null
try {
 & $caddy validate --config $cfg --adapter caddyfile
 if($LASTEXITCODE -ne 0){throw 'Exact product Caddyfile failed validation'}
 $cgi=Start-Process "$php\php-cgi.exe" -ArgumentList @('-b','127.0.0.1:43900') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $data 'php.out') -RedirectStandardError (Join-Path $data 'php.err')
 WaitPort 43900 $cgi
 $proxy=Start-Process $caddy -ArgumentList @('run','--config',"`"$cfg`"",'--adapter','caddyfile') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $data 'caddy.out') -RedirectStandardError (Join-Path $data 'caddy.err')
 WaitPort 43789 $proxy;WaitPort 43790 $proxy
 python (Join-Path $repo 'qa\test-branch-caddy-receiver.py') $cert product
 if($LASTEXITCODE -ne 0){throw 'Actual product adapter gate failed'}
 # Replace only the disposable PHP endpoint with a minimal env probe, using
 # the same already-running real Caddy/CGI and exact source-derived routes.
 $probe=@'
<?php
header('Content-Type: application/json');
echo json_encode(['branch_tls'=>$_SERVER['MRASIM_BRANCH_TLS']??null,'https'=>$_SERVER['HTTPS']??null,'original'=>$_SERVER['MRASIM_BRANCH_PATH']??null,'uri'=>$_SERVER['REQUEST_URI']??null]);
'@
 [IO.File]::WriteAllText((Join-Path $public 'branch-sync.php'),$probe,$utf8)
 python (Join-Path $repo 'qa\test-branch-caddy-receiver.py') $cert probe
 if($LASTEXITCODE -ne 0){throw 'Exact original URI and environment forwarding failed'}
}finally{
 foreach($p in @($proxy,$cgi)){if($p -and !$p.HasExited){Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue}}
 # Only sanitized startup errors; no raw requests or runtime key contents.
 foreach($f in @('caddy.err','php.err')){$p=Join-Path $data $f;if(Test-Path $p){Get-Content $p -Tail 20 | Where-Object {$_ -notmatch 'request|credential|password|secret'}}}
 Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue
}

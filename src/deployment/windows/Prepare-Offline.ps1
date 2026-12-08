param([Parameter(Mandatory=$true)][string]$InstallRoot)
$ErrorActionPreference='Stop'
try{
 $rt=Join-Path $InstallRoot 'runtime'
 $ini=[IO.File]::ReadAllText("$PSScriptRoot\php.ini.template").Replace('extension_dir="ext"','extension_dir="'+("$rt\php\ext").Replace('\','/')+'"')
 [IO.File]::WriteAllText("$rt\php\php.ini",$ini,[Text.UTF8Encoding]::new($false))
 $env:PHPRC="$rt\php"
 & "$rt\php\php.exe" -r 'exit(extension_loaded("pdo_mysql") && extension_loaded("sodium") && extension_loaded("zip") && extension_loaded("openssl") ? 0 : 1);'
 if($LASTEXITCODE -ne 0){throw 'PHP or its runtime dependencies failed'}
 & "$rt\mysql\bin\mysqld.exe" --version
 if($LASTEXITCODE -ne 0){throw 'MySQL or its runtime dependencies failed'}
 & "$rt\caddy\caddy.exe" version
 if($LASTEXITCODE -ne 0){throw 'Caddy failed'}
 & "$rt\jdk\bin\java.exe" -version
 if($LASTEXITCODE -ne 0){throw 'JDK failed'}
 @{source='bundled offline QA runtime';installedAt=[DateTime]::UtcNow.ToString('o');networkDownload=$false;vcRuntimeBundled=$false}|ConvertTo-Json|Set-Content -Encoding UTF8 "$rt\ready.json"
 exit 0
}catch{[IO.File]::WriteAllText("$InstallRoot\offline-setup-error.txt",$_.Exception.Message);exit 1}

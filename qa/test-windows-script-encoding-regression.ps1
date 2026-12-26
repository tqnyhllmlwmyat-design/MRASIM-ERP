$ErrorActionPreference='Stop'
$gate=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'test-windows-script-encoding.ps1')).Path
$base=Join-Path $env:RUNNER_TEMP ('mrasim-encoding-regression-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $base|Out-Null
function Check([bool]$ok,[string]$label){if(!$ok){throw $label};Write-Host "PASS $label"}
function Reject([scriptblock]$operation,[string]$label){
 $rejected=$false;try{& $operation}catch{if($_.Exception.Message -notmatch 'Windows encoding or syntax validation failed before packaging'){throw};$rejected=$true}
 Check $rejected $label
}
Push-Location $base
try{
 git init -q
 if($LASTEXITCODE -ne 0){throw 'Disposable git fixture initialization failed'}
 $file=Join-Path $base 'setup-online.iss'
 $utf8=[System.Text.UTF8Encoding]::new($false)
 $plain=$utf8.GetBytes("[Setup]"+[Environment]::NewLine+"Name="+[char]0x0627)
 [IO.File]::WriteAllBytes($file,$plain)
 git add -- setup-online.iss
 if($LASTEXITCODE -ne 0){throw 'Disposable fixture staging failed'}
 Reject {& $gate} 'non-ASCII online installer script without UTF-8 BOM fails closed'
 $bom=[byte[]]@(239,187,191)
 [IO.File]::WriteAllBytes($file,[byte[]]($bom+$plain))
 & $gate
 Check $true 'same bytes with exact UTF-8 BOM pass shared gate'
 [IO.File]::WriteAllBytes($file,[byte[]]@(255,254,255))
 Reject {& $gate} 'invalid UTF-8 installer script fails closed'
 [IO.File]::WriteAllBytes($file,$utf8.GetBytes('[Setup]'))
 & $gate
 Check $true 'ASCII installer source without BOM is still allowed'
 $ps=Join-Path $base 'bad.ps1'
 [IO.File]::WriteAllText($ps,'if (',$utf8)
 git add -- bad.ps1
 if($LASTEXITCODE -ne 0){throw 'Disposable parser fixture staging failed'}
 Reject {& $gate} 'PowerShell syntax failure still rejected by shared gate'
}finally{Pop-Location;Remove-Item -LiteralPath $base -Recurse -Force -ErrorAction SilentlyContinue}

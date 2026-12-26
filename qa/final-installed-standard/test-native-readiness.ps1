# QA-only pure synthetic filesystem test. No installer, native UI, or package.
$ErrorActionPreference='Stop'
$native=Join-Path $PSScriptRoot 'native.ps1'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($native,[ref]$tokens,[ref]$errors)
if($errors.Count){throw ($errors.Message -join '; ')}
$names=@('Readiness-File','Readiness-State','Readiness-LogSummary','Wait-InstalledReadiness')
foreach($name in $names){
 $fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true)
 if(!$fn){throw ('Missing pure readiness helper '+$name)}
 Invoke-Expression $fn.Extent.Text
}
function Mark([string]$phase){Write-Host ('QA phase '+$phase)}
$tmp=Join-Path $env:RUNNER_TEMP ('center-readiness-fixture-'+[Guid]::NewGuid().ToString('N'))
$Evidence=Join-Path $tmp 'evidence';$selected=Join-Path $tmp 'MRASIM'
$ready=Join-Path $selected 'runtime\ready.json';$hostPath=Join-Path $selected 'deployment\windows\MRASIM.Desktop.exe'
New-Item -ItemType Directory -Force $Evidence,(Split-Path $ready),(Split-Path $hostPath)|Out-Null
$previousLocalAppData=$env:LOCALAPPDATA
$env:LOCALAPPDATA=Join-Path $tmp 'synthetic-local'
$logDir=Join-Path $env:LOCALAPPDATA 'MRASIM-InstallerLogs'
New-Item -ItemType Directory -Force $logDir|Out-Null
$began=[DateTime]::UtcNow.AddSeconds(-2)
$attempt='a'*32
$logPath=Join-Path $logDir ('setup-20261226-000000-'+$attempt+'.log')
'synthetic current attempt only'|Set-Content -LiteralPath $logPath
function Write-Marker([string]$source,[bool]$network,[string]$id,[datetime]$stamp){
 @{source=$source;networkDownload=$network;installedAt=$stamp.ToString('o');attemptId=$id}|ConvertTo-Json -Compress|Set-Content -LiteralPath $ready -Encoding UTF8
}
try{
 $s=Readiness-State $selected $began
 if($s.ready -or $s.runtimeReady.present -or $s.desktopHost.present){throw 'Absent readiness failed closed'}
 Write-Host 'PASS absent marker and host refused'
 Write-Marker 'bundled offline QA runtime' $false $attempt ([DateTime]::UtcNow)
 $s=Readiness-State $selected $began
 if($s.ready -or !$s.runtimeMarkerValid -or $s.desktopHost.present){throw 'Missing host must fail closed'}
 Write-Host 'PASS marker alone insufficient'
 'synthetic fixture only'|Set-Content -LiteralPath $hostPath -Encoding ASCII
 Write-Marker 'wrong' $true $attempt ([DateTime]::UtcNow)
 if((Readiness-State $selected $began).ready){throw 'Wrong marker must fail closed'}
 Write-Host 'PASS wrong marker rejected'
 Write-Marker 'bundled offline QA runtime' $false $attempt ([DateTime]::UtcNow)
 if(!(Readiness-State $selected $began).ready){throw 'Complete synthetic readiness not recognized'}
 Write-Host 'PASS exact current attempt marker and regular nonempty host recognized'
 Write-Marker 'bundled offline QA runtime' $false ('b'*32) ([DateTime]::UtcNow)
 if((Readiness-State $selected $began).ready){throw 'Wrong attempt log must fail closed'}
 Write-Marker 'bundled offline QA runtime' $false $attempt ($began.AddMinutes(-1))
 if((Readiness-State $selected $began).ready){throw 'Stale timestamp must fail closed'}
 Write-Marker 'bundled offline QA runtime' $false $attempt ([DateTime]::UtcNow)
 Write-Host 'PASS wrong attempt and stale timestamp refused'
 Remove-Item -LiteralPath $hostPath
 $blocked=$false
 try{Wait-InstalledReadiness $selected ([DateTime]::UtcNow) 1}catch{$blocked=$_.Exception.Message -like '*bounded wait*'}
 $report=Get-Content -Raw -LiteralPath (Join-Path $Evidence 'native-install-readiness.json') -Encoding UTF8|ConvertFrom-Json
 if(!$blocked -or $report.ready -or $report.desktopHost.present -or $report.waitSeconds -gt 4){throw 'Bounded failure report missing/incorrect'}
 Write-Host 'PASS bounded failure retains exact per-file evidence without bypass'
 $text=Get-Content -Raw -LiteralPath $native -Encoding UTF8
 $i1=$text.LastIndexOf('Mark ''visible-installer-complete-before-readiness''')
 $i2=$text.LastIndexOf('Wait-InstalledReadiness $selected')
 $i3=$text.LastIndexOf('$open.GetCurrentPattern')
 if($i1 -lt 0 -or $i2 -le $i1 -or $i3 -le $i2 -or $text -notmatch 'ValuePattern' -or $text -notmatch 'matchesExpected'){throw 'Visible readiness ordering not verified'}
 Write-Host 'PASS actual Open remains after visible destination and bounded readiness validation'
}finally{$env:LOCALAPPDATA=$previousLocalAppData;Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue}

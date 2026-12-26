# Real production .NET file helper and exact production callers, no product installation.
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot\..\src").Path
$windows=Join-Path $root 'deployment\windows'
function Get-FileHash { throw 'Regression: Get-FileHash unavailable on this test process' }
. (Join-Path $windows 'Runtime-FileSha256.ps1')
$expectedCalls=@{'Prepare-Offline.ps1'=2;'Branch-Release-Guard.ps1'=1;'Branch-Release.ps1'=2;'Branch-Renewal-Actions.ps1'=1;'Branch-Seed-Stage.ps1'=1;'Branch-Staged-Actions.ps1'=1;'Export-Android.ps1'=2;'Management-Bridge.ps1'=1;'Renew-BranchLease.ps1'=1;'Provision-Runtime.ps1'=1}
$inventory=Get-Content -LiteralPath (Join-Path $windows 'Installer-Source-Inventory.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if('deployment/windows/Runtime-FileSha256.ps1' -cnotin @($inventory.common)){throw 'Runtime SHA helper not staged for both installer modes'}
$checked=0
foreach($relative in (@($inventory.common)+@($inventory.offline)+@($inventory.online))){
 if($relative -notmatch '^deployment/windows/[^/]+\.ps1$'){continue}
 $path=Join-Path $root $relative
 $tokens=$null;$parseErrors=$null
 $ast=[System.Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$parseErrors)
 if($parseErrors.Count){throw "Invalid product source AST: $relative"}
 $commands=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.CommandAst]},$true))
 if(@($commands|Where-Object{$_.GetCommandName() -eq 'Get-FileHash'}).Count){throw "Runtime dependency on unavailable cmdlet: $relative"}
 $name=[IO.Path]::GetFileName($path)
 if($expectedCalls.ContainsKey($name)){
  $calls=@($commands|Where-Object{$_.GetCommandName() -eq 'Get-MrasimRuntimeFileSha256'})
  if($calls.Count -ne $expectedCalls[$name]){throw "Missing exact digest callsites: $name"}
  $loader=@($commands|Where-Object{$_.InvocationOperator -eq [System.Management.Automation.Language.TokenKind]::Dot -and $_.Extent.Text -match 'Runtime-FileSha256\.ps1'})
  if($loader.Count -ne 1 -or $loader[0].Extent.StartOffset -ge $calls[0].Extent.StartOffset){throw "Hash helper not loaded before caller: $name"}
  $checked+=$calls.Count
  Write-Host "PASS actual intended literal digest callsites: $name ($($calls.Count))"
 }
}
if($checked -ne 13){throw 'Expected all 13 runtime SHA-256 callsites'}
$fixture=Join-Path $env:TEMP ('mrasim-module-free-sha-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixture|Out-Null
try {
 $path=Join-Path $fixture 'bundle[1].exe'
 [IO.File]::WriteAllBytes($path,[Text.Encoding]::ASCII.GetBytes('abc'))
 $expected='BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD'
 if((Get-MrasimRuntimeFileSha256 -LiteralPath $path) -cne $expected){throw 'Exact known digest/casing or literal path failed'}
 if((Get-MrasimRuntimeFileSha256 -LiteralPath $path).ToLowerInvariant() -cne $expected.ToLowerInvariant()){throw 'Canonical branch digest shape failed'}
 Write-Host 'PASS actual module-independent SHA256 exact uppercase/lowercase digest and literal bracket filename'
 Push-Location $fixture
 try{if((Get-MrasimRuntimeFileSha256 -LiteralPath 'bundle[1].exe') -cne $expected){throw 'Relative literal provider path failed'}}finally{Pop-Location}
 Write-Host 'PASS literal relative PowerShell path'
 [IO.File]::WriteAllBytes($path,[Text.Encoding]::ASCII.GetBytes('abd'))
 if((Get-MrasimRuntimeFileSha256 -LiteralPath $path) -ceq $expected){throw 'Tampered bytes accepted'}
 Write-Host 'PASS tampered prerequisite fails digest comparison'
 [IO.File]::Delete($path)
 foreach($bad in @($path,$fixture)){
  $rejected=$false;try{Get-MrasimRuntimeFileSha256 -LiteralPath $bad|Out-Null}catch{$rejected=$true}
  if(!$rejected){throw 'Missing file or directory accepted'}
 }
 Write-Host 'PASS missing file/directory fail closed; all exact runtime source callsites verified'
 # Reparse-point file target is refused if this Windows runner allows creating a link.
 [IO.File]::WriteAllBytes($path,[Text.Encoding]::ASCII.GetBytes('abc'))
 $link=Join-Path $fixture 'redirect.exe'
 try{New-Item -ItemType SymbolicLink -Path $link -Target $path -ErrorAction Stop|Out-Null}catch{Write-Host 'NOTE file symlink fixture unavailable on runner'}
 if(Test-Path -LiteralPath $link){
  $rejected=$false;try{Get-MrasimRuntimeFileSha256 -LiteralPath $link|Out-Null}catch{$rejected=$true};if(!$rejected){throw 'Reparse-point hash target accepted'}
  Write-Host 'PASS reparse-point file refused';Remove-Item -LiteralPath $link -Force
 }
 # Exercise the actual production export certificate/APK and backup digest statements.
 $certSource=Get-Content -LiteralPath (Join-Path $windows 'Export-Android.ps1') -Encoding UTF8
 $work=$fixture;$Destination=Join-Path $fixture 'fixture.apk';$package='org.mrasim.synthetic';$identity=[pscustomobject]@{name='Synthetic'};$version=1;$TargetId=('a'*32);$TargetKind='HALL'
 [IO.File]::WriteAllBytes((Join-Path $work 'certificate.der'),[Text.Encoding]::ASCII.GetBytes('abc'))
 [IO.File]::WriteAllBytes($Destination,[Text.Encoding]::ASCII.GetBytes('abd'))
 $certLine=@($certSource|Where-Object{$_ -match '^\s*\$certificate=.+Get-MrasimRuntimeFileSha256'})
 $metadataLine=@($certSource|Where-Object{$_ -match '^\s*@\{package=.+Get-MrasimRuntimeFileSha256'})
 if($certLine.Count -ne 1 -or $metadataLine.Count -ne 1){throw 'Actual export certificate or metadata digest statement unavailable'}
 . ([scriptblock]::Create($certLine[0]));. ([scriptblock]::Create($metadataLine[0]))
 $meta=Get-Content -LiteralPath ($Destination+'.json') -Raw -Encoding UTF8|ConvertFrom-Json
 $apkExpected='A52D159F262B2C6DDB724A61840BEFC36EB30C88877A4030B65CBE86298449C9'
 if($meta.certificateSha256 -cne $expected.ToLowerInvariant() -or $meta.sha256 -cne $apkExpected -or $meta.bytes -ne 3){throw 'Actual export digest metadata shape changed'}
 Write-Host 'PASS actual Android certificate lower-case and APK upper-case metadata hash statements, module-free'
 $management=Get-Content -LiteralPath (Join-Path $windows 'Management-Bridge.ps1') -Encoding UTF8
 $backupLine=@($management|Where-Object{$_ -match '^\s*\$hash=if\(\$file\).+Get-MrasimRuntimeFileSha256'})
 if($backupLine.Count -ne 1){throw 'Actual backup digest statement unavailable'}
 $file=$Destination;. ([scriptblock]::Create($backupLine[0]))
 if($hash -cne $apkExpected){throw 'Actual management backup digest shape changed'}
 $file=$null;. ([scriptblock]::Create($backupLine[0]))
 if($null -ne $hash){throw 'Management no-file digest semantics changed'}
 Write-Host 'PASS actual management backup digest uppercase, no-file null and module-free'
}finally{[IO.Directory]::Delete($fixture,$true)}

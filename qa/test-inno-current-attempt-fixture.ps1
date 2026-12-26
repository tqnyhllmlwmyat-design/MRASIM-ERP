# Test-only tiny Inno event fixture: exact production Pascal code, synthetic payload.
# No Build-Installer invocation, no MRASIM output, no application binaries or package.
$ErrorActionPreference='Stop'
$source=(Resolve-Path "$PSScriptRoot\..\src\deployment\windows\setup.iss").Path
$body=[IO.File]::ReadAllText($source,[Text.UTF8Encoding]::new($true,$true))
if($body -notmatch '(?m)postinstall nowait skipifsilent runasoriginaluser; Check: OfflineValidatedSuccessfully'){throw 'Actual production postinstall Open is not guarded'}
$ix=$body.IndexOf('[Code]',[StringComparison]::Ordinal)
if($ix -lt 0){throw 'Actual Inno code section missing'}
$code=$body.Substring($ix)
$root=Join-Path $env:RUNNER_TEMP ('mrasim-inno-engineering-fixture-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $root|Out-Null
try {
 $prep=@'
param([string]$InstallRoot,[string]$AttemptId=([Guid]::NewGuid().ToString('N')))
$ErrorActionPreference='Stop'
[IO.File]::WriteAllText((Join-Path $InstallRoot 'fixture-attempt.txt'),$AttemptId)
if($InstallRoot.EndsWith('-fail')){exit 1}
if($InstallRoot.EndsWith('-missing')){exit 0}
[IO.Directory]::CreateDirectory((Join-Path $InstallRoot 'runtime'))|Out-Null
[IO.File]::WriteAllText((Join-Path $InstallRoot 'runtime\ready.json'),'{"synthetic":true}')
exit 0
'@
 [IO.File]::WriteAllText((Join-Path $root 'Prepare-Offline.fixture.ps1'),$prep,[Text.UTF8Encoding]::new($true))
 $header=@'
[Setup]
AppId=MRASIM-Inno-Engineering-Fixture
AppName=MRASIM Inno Engineering Fixture (not product)
AppVersion=1
DefaultDirName={tmp}\mrasim-engineering-fixture
DisableProgramGroupPage=yes
UsePreviousAppDir=no
Uninstallable=no
CreateUninstallRegKey=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=.
OutputBaseFilename=InnoEventFixture
Compression=lzma2/fast
[Files]
Source: "Prepare-Offline.fixture.ps1"; DestDir: "{app}\deployment\windows"; DestName: "Prepare-Offline.ps1"; Flags: ignoreversion
'@
 $observability=@'

procedure DeinitializeSetup;
begin
  if OfflineValidatedSuccessfully then
    Log('QA_OFFLINE_VALIDATED=TRUE')
  else
    Log('QA_OFFLINE_VALIDATED=FALSE');
end;
'@
 $iss=Join-Path $root 'InnoEventFixture.iss'
 [IO.File]::WriteAllText($iss,$header+[Environment]::NewLine+$code+[Environment]::NewLine+$observability,[Text.UTF8Encoding]::new($true))
 $iscc=Join-Path ([Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) 'Inno Setup 6\ISCC.exe'
 if(!(Test-Path -LiteralPath $iscc -PathType Leaf)){throw 'Inno compiler missing from engineering runner'}
 & $iscc $iss
 if($LASTEXITCODE -ne 0){throw 'Exact production Pascal code failed fixture compilation'}
 $exe=Join-Path $root 'InnoEventFixture.exe'
 if(!(Test-Path -LiteralPath $exe -PathType Leaf) -or (Get-Item -LiteralPath $exe).Length -gt 10000000){throw 'Fixture output unexpectedly absent or product-sized'}
 Write-Host 'PASS exact corrected production Inno code compiled into tiny synthetic event fixture only'
 function Run-Case([string]$name,[string]$attempt,[bool]$expected){
  $dest=Join-Path $root ('install-'+$name);$log=Join-Path $root ($name+'.log')
  $args=@('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="'+$dest+'"'),('/LOG="'+$log+'"'))
  if($attempt){$args+=('/MRASIMATTEMPT='+$attempt)}
  $p=Start-Process -FilePath $exe -ArgumentList $args -PassThru
  if(!$p.WaitForExit(60000)){ $p.Kill();throw "Fixture timed out: $name" }
  $raw=Get-Content -LiteralPath $log -Raw
  $ready=Test-Path -LiteralPath (Join-Path $dest 'runtime\ready.json') -PathType Leaf
  $invoked=Test-Path -LiteralPath (Join-Path $dest 'fixture-attempt.txt') -PathType Leaf
  if($expected){
   if($p.ExitCode -ne 0 -or !$ready -or $raw -notmatch 'QA_OFFLINE_VALIDATED=TRUE' -or $raw -notmatch 'MRASIM_STAGE\|finish\|DONE'){throw "Fixture valid case failed: $name exit=$($p.ExitCode)"}
   $actual=[IO.File]::ReadAllText((Join-Path $dest 'fixture-attempt.txt'))
   if($actual -cnotmatch '\A[a-f0-9]{32}\z' -or ($attempt -and $actual -cne $attempt)){throw 'Exact valid attempt ID was not received'}
  }else{
   if($p.ExitCode -eq 0 -or $ready -or $raw -notmatch 'QA_OFFLINE_VALIDATED=FALSE' -or $raw -match 'MRASIM_STAGE\|finish\|DONE'){throw "Fixture failure falsely succeeded: $name exit=$($p.ExitCode)"}
  }
  if($name -eq 'invalid' -and $invoked){throw 'Invalid token invoked prerequisite'}
  if($name -eq 'fail' -and $raw -notmatch 'Offline validation exit code: 1'){throw 'Actual prerequisite exit 1 was not observed'}
  Write-Host "PASS actual compiled Inno fixture $name expectedSuccess=$expected exit=$($p.ExitCode); guarded Open flag matches"
 }
 $id=[Guid]::NewGuid().ToString('N')
 Run-Case 'fail' $id $false
 Run-Case 'missing' $id $false
 Run-Case 'invalid' 'invalid' $false
 Run-Case 'valid' $id $true
 Run-Case 'direct' '' $true
}finally{[IO.Directory]::Delete($root,$true)}

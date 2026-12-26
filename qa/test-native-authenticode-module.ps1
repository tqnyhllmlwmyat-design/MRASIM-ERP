# SOURCE regression: real system Authenticode cmdlet from trusted native manifest;
# synthetic contaminated module directory must never supply a signature command.
$ErrorActionPreference='Stop'
$helper=(Join-Path (Resolve-Path "$PSScriptRoot\..\src\deployment\windows").Path 'Runtime-Authenticode.ps1')
if(!(Test-Path -LiteralPath $helper -PathType Leaf)){throw 'RED missing explicit trusted native Windows PowerShell Authenticode helper'}
. $helper
$fixture=Join-Path $env:TEMP ('mrasim-signature-module-'+[Guid]::NewGuid().ToString('N'))
$fake=Join-Path $fixture 'Microsoft.PowerShell.Security'
New-Item -ItemType Directory $fake -Force|Out-Null
$sentinel=Join-Path $fixture 'untrusted-module-executed.txt'
$fakePayload="throw 'Untrusted signature module was loaded'"
[IO.File]::WriteAllText((Join-Path $fake 'Microsoft.PowerShell.Security.psm1'),$fakePayload)
$prior=$env:PSModulePath
try {
 $env:PSModulePath=$fixture+';'+$prior
 $contaminated=$env:PSModulePath
 $systemExe=Join-Path $PSHOME 'powershell.exe'
 $sig=Get-MrasimTrustedAuthenticodeSignature -LiteralPath $systemExe
 if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Microsoft'){throw 'Trusted native signature regression: real system executable not Valid Microsoft'}
 if($env:PSModulePath -cne $contaminated){throw 'Process-local module path not restored'}
 Write-Host 'PASS actual trusted Windows PowerShell signature ignores contaminated inherited module path and restores path'
 $tampered=Join-Path $fixture 'tampered.exe'
 Copy-Item -LiteralPath $systemExe -Destination $tampered
 $stream=[IO.File]::Open($tampered,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
 try{$stream.Position=4096;$byte=$stream.ReadByte();$stream.Position=4096;$stream.WriteByte([byte]($byte -bxor 1));$stream.Flush($true)}finally{$stream.Dispose()}
 $bad=Get-MrasimTrustedAuthenticodeSignature -LiteralPath $tampered
 if($bad.Status -eq 'Valid'){throw 'Tampered signed system executable unexpectedly Valid'}
 Write-Host 'PASS real Authenticode rejects tampered bytes without trusting fake module'
}finally{$env:PSModulePath=$prior;[IO.Directory]::Delete($fixture,$true)}

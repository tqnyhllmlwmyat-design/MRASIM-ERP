param([Parameter(Mandatory=$true)][string]$DesktopExe)
$ErrorActionPreference='Stop'
$assembly=[Reflection.Assembly]::LoadFrom($DesktopExe)
$type=$assembly.GetType('StagedPublicFileExport',$true)
$method=$type.GetMethod('WriteNewLocalFile',[Reflection.BindingFlags]'Static,Public,NonPublic')
if(!$method){throw 'Export helper missing'}
$scope=Join-Path $env:RUNNER_TEMP ('staged-public-export-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $scope|Out-Null
try{
 $wire='{"body":"synthetic-public","sig":"synthetic-public"}'
 $sha=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.UTF8Encoding]::new($false).GetBytes($wire))).Replace('-','').ToLowerInvariant()
 $path=Join-Path $scope 'proof.mrasimaccept'
 [void]$method.Invoke($null,@($path,$wire,$sha,'.mrasimaccept'))
 if((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sha){throw 'Saved wire digest mismatch'}
 Write-Host 'PASS actual native writer saves exact bytes and SHA'
 $denied=$false;try{[void]$method.Invoke($null,@($path,$wire,$sha,'.mrasimaccept'))}catch{$denied=$true}
 if(!$denied -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sha){throw 'Existing file overwritten'}
 Write-Host 'PASS native writer refuses existing file overwrite'
 $bad=Join-Path $scope 'bad.mrasimaccept';$denied=$false
 try{[void]$method.Invoke($null,@($bad,$wire,('0'*64),'.mrasimaccept'))}catch{$denied=$true}
 if(!$denied -or (Test-Path $bad)){throw 'Digest bypass'}
 Write-Host 'PASS native writer rejects altered digest before creating file'
 $bad=Join-Path $scope 'bad.exe';$denied=$false
 try{[void]$method.Invoke($null,@($bad,$wire,$sha,'.mrasimaccept'))}catch{$denied=$true}
 if(!$denied -or (Test-Path $bad)){throw 'Wrong extension accepted'}
 Write-Host 'PASS native writer rejects incorrect public file extension'
}finally{Remove-Item -LiteralPath $scope -Recurse -Force}

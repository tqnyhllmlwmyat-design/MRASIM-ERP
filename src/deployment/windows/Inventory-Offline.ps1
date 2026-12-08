param([Parameter(Mandatory=$true)][string]$Runtime,[Parameter(Mandatory=$true)][string]$ReportDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force $ReportDirectory|Out-Null
$root=(Resolve-Path $Runtime).Path
$notices=Join-Path $Runtime 'third-party-notices'
New-Item -ItemType Directory -Force $notices|Out-Null
$files=Get-ChildItem $root -File -Recurse|Where-Object {!$_.FullName.StartsWith($notices+'\',[StringComparison]::OrdinalIgnoreCase)}
$records=foreach($f in $files){
 $path=$f.FullName.Substring($root.Length+1)
 if($f.Name -match '^(LICENSE|LICENCE|COPYING|NOTICE|THIRD.PARTY|ASSEMBLY_EXCEPTION|ADDITIONAL_LICENSE_INFO|README.legal)'){
  $dest=Join-Path $notices $path
  New-Item -ItemType Directory -Force (Split-Path $dest)|Out-Null
  Copy-Item $f.FullName $dest
 }
 [pscustomobject]@{path=$path;bytes=$f.Length;sha256=(Get-FileHash $f.FullName -Algorithm SHA256).Hash}
}
$records|Export-Csv -NoTypeInformation -Encoding UTF8 (Join-Path $ReportDirectory 'runtime-binary-inventory.csv')
$records|Group-Object {($_.path -split '\\')[0]}|ForEach-Object{[pscustomobject]@{component=$_.Name;files=$_.Count;bytes=($_.Group|Measure-Object bytes -Sum).Sum}}|ConvertTo-Json|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'runtime-components.json')
Get-ChildItem $notices -File -Recurse|ForEach-Object{$_.FullName.Substring($notices.Length+1)}|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'notice-inventory.txt')
@{distributionApproved=$false;academicOnly=$true;androidBinaryRights='Requires exact binary and dependency license mapping';vcRuntime='Official signed redistributable included for internal QA only; preinstalled on runner; redistribution rights not verified';gplSource='Corresponding source obligations not yet fulfilled';notices='Collected for review; inventory is not legal clearance'}|ConvertTo-Json|Set-Content -Encoding UTF8 (Join-Path $ReportDirectory 'distribution-gate.json')

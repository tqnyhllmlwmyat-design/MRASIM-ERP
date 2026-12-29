# Shared deterministic source/native staging. This script is build-only and
# is never copied into customer installations. Neither function invokes Inno.
$ErrorActionPreference='Stop'

function Assert-MrasimRelativePath([string]$Path){
 if(!$Path -or $Path -notmatch '^[A-Za-z0-9._/-]+$' -or $Path.StartsWith('/') -or $Path.EndsWith('/') -or $Path.Contains('//') -or $Path -match '(^|/)\.{1,2}(/|$)'){
  throw "Unsafe inventory path: $Path"
 }
}
function Assert-MrasimUnredirected([string]$Path){
 $full=[IO.Path]::GetFullPath($Path)
 $current=$full
 while($current){
  $item=Get-Item -LiteralPath $current -Force -ErrorAction Stop
  if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw "Redirected inventory path: $current"}
  $parent=Split-Path -Parent $current
  if(!$parent -or $parent -eq $current){break};$current=$parent
 }
}
function Get-MrasimInventoryFile([string]$SourceRoot,[string]$Relative){
 Assert-MrasimRelativePath $Relative
 $path=Join-Path $SourceRoot $Relative.Replace('/','\')
 if(!(Test-Path -LiteralPath $path -PathType Leaf)){throw "Missing required installer source: $Relative"}
 Assert-MrasimUnredirected $path
 return $path
}
function Test-MrasimQaSource([string]$Relative){
 return ($Relative -match '^sync/test(?:[-.]|/)' -or $Relative -match '^deployment/windows/Test-')
}
function Assert-MrasimProductSourcePath([string]$Relative){
 Assert-MrasimRelativePath $Relative
 if($Relative -notmatch '^(app|bin|database|public|config|sync)/|^deployment/(android|windows)/'){
  throw "Product inventory outside approved source roots: $Relative"
 }
 if($Relative -cmatch '^config/recovery/developer_(encryption|signing)_public\.key$'){return}
 $leaf=Split-Path -Leaf $Relative
 if((Test-MrasimQaSource $Relative) -or $leaf -match '^(test|qa)[-.]' -or $leaf -match '^\.env(?:\.|$)' -or [IO.Path]::GetExtension($leaf) -in @('.apk','.p12','.jks','.dpapi','.pem','.key','.pfx','.sqlite','.sqlite3','.db','.log') -or ($Relative.StartsWith('config/') -and $Relative -ne 'config/local.example.php')){
  throw "Forbidden product source inventory entry: $Relative"
 }
}
function Read-MrasimInstallerInventory([Parameter(Mandatory=$true)][string]$SourceRoot){
 Assert-MrasimUnredirected $SourceRoot
 $p=Get-MrasimInventoryFile $SourceRoot 'deployment/windows/Installer-Source-Inventory.json'
 $m=Get-Content -LiteralPath $p -Raw -Encoding UTF8 | ConvertFrom-Json
 $names=@($m.PSObject.Properties.Name|Sort-Object)
 $expected=@('build_only','common','native_runtime','offline','offline_docs','online','v'|Sort-Object)
 if(($names -join '|') -ne ($expected -join '|') -or $m.v -ne 1){throw 'Unexpected installer source inventory format'}
 $seen=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
 foreach($name in @('common','offline','online','build_only')){
  if(!$m.$name){throw "Empty inventory group: $name"}
  foreach($relative in @($m.$name)){
   if($relative -isnot [string]){throw 'Non-string inventory source path'}
   if($name -eq 'build_only'){
    Assert-MrasimRelativePath $relative
    if($relative -notmatch '^deployment/windows/[^/]+$'){throw "Invalid build-only source path: $relative"}
   }else{Assert-MrasimProductSourcePath $relative}
   if(!$seen.Add($relative)){throw "Duplicate installer source inventory path: $relative"}
  }
 }
 $docSeen=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
 foreach($relative in @($m.offline_docs)){
  Assert-MrasimRelativePath $relative
  if($relative -notmatch '^docs/[A-Za-z0-9_-]+\.md$' -or !$docSeen.Add($relative)){throw "Invalid offline document inventory: $relative"}
 }
 $native=@($m.native_runtime)
 $required=@('MRASIM.Desktop.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll')
 if(($native -join '|') -cne ($required -join '|')){throw 'Native runtime inventory incomplete or unexpected'}
 # The independent runtime and receiver cannot be removed by merely editing
 # the inventory: required entrypoints/modules must exist in common.
 foreach($relative in @('app/BranchSeedExport.php','app/BranchSyncStatus.php','bin/windows-branch-seed.php','bin/windows-staged-branch.php','public/branch-sync.php','public/js/admin-branch-seed.js','public/js/admin-branch-sync.js',
   'sync/BranchRuntimeBootstrap.php','sync/BranchRuntimeIdentity.php','sync/BranchRuntimeReceiver.php','sync/BranchRuntimeSender.php','sync/BranchAttachmentSpool.php','sync/BranchAttachmentDelivery.php',
   'deployment/windows/Runtime-Authenticode.ps1','deployment/windows/Runtime-FileSha256.ps1','deployment/windows/Runtime-NativePowerShell.ps1','deployment/windows/Branch-Seed-Stage.ps1','deployment/windows/Branch-Staged-Actions.ps1','deployment/windows/Ensure-LocalCertificate.ps1','deployment/windows/Setup-Bridge.ps1','deployment/windows/Management-Bridge.ps1','deployment/windows/Startup-Splash.ps1')){
  if($relative -cnotin @($m.common)){throw "Independent required product entry missing from inventory: $relative"}
 }
 return $m
}
function Get-MrasimScannedSourceFiles([string]$SourceRoot){
 $base=[IO.Path]::GetFullPath($SourceRoot).TrimEnd('\','/')
 $prefix=$base+'\'
 $found=New-Object 'System.Collections.Generic.List[string]'
 foreach($relativeRoot in @('app','bin','database','public','config','sync','deployment/android','deployment/windows')){
  $dir=Join-Path $base $relativeRoot.Replace('/','\')
  if(!(Test-Path -LiteralPath $dir -PathType Container)){throw "Missing product source root: $relativeRoot"}
  Assert-MrasimUnredirected $dir
  $stack=New-Object 'System.Collections.Generic.Stack[string]'
  $stack.Push($dir)
  while($stack.Count){
   $folder=$stack.Pop()
   foreach($item in Get-ChildItem -LiteralPath $folder -Force){
    $relative=$item.FullName.Substring($prefix.Length).Replace('\','/')
    if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw "Redirected source path: $relative"}
    if($item.PSIsContainer){
     # Output directories are not product source; never traverse old builds.
     if($relative -in @('deployment/windows/stage','deployment/windows/stage-online','deployment/windows/output')){continue}
     $stack.Push($item.FullName)
    }else{$found.Add($relative)}
   }
  }
 }
 return $found.ToArray()
}
function Assert-MrasimInstallerSourceCoverage([Parameter(Mandatory=$true)][string]$SourceRoot,[Parameter(Mandatory=$true)]$Inventory){
 $known=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
 foreach($relative in (@($Inventory.common)+@($Inventory.offline)+@($Inventory.online)+@($Inventory.build_only))){
  [void]$known.Add($relative);[void](Get-MrasimInventoryFile $SourceRoot $relative)
 }
 foreach($doc in @($Inventory.offline_docs)){[void](Get-MrasimInventoryFile $SourceRoot $doc)}
 foreach($relative in @(Get-MrasimScannedSourceFiles $SourceRoot)){
  if(!$known.Contains($relative) -and !(Test-MrasimQaSource $relative)){
   throw "Unclassified source file (review and update installer inventory): $relative"
  }
 }
}
function Assert-MrasimInnoStage([Parameter(Mandatory=$true)][string]$SourceRoot,[Parameter(Mandatory=$true)][ValidateSet('Offline','Online')][string]$Mode){
 $file=if($Mode -eq 'Offline'){'deployment/windows/setup.iss'}else{'deployment/windows/setup-online.iss'}
 $source=Get-Content -LiteralPath (Get-MrasimInventoryFile $SourceRoot $file) -Raw -Encoding UTF8
 $matches=[regex]::Matches($source,'(?ms)^\[Files\][ \t]*\r?\n(.*?)(?=^\[|\z)')
 if($matches.Count -ne 1){throw "Invalid Inno Files section: $file"}
 $lines=@($matches[0].Groups[1].Value -split '\r?\n'|ForEach-Object {$_.Trim()}|Where-Object {$_ -and !$_.StartsWith(';')})
 $stage=if($Mode -eq 'Offline'){'stage'}else{'stage-online'}
 $expected='Source: "'+$stage+'\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion'
 if($lines.Count -ne 1 -or $lines[0] -cne $expected){throw "Inno no longer installs exactly the complete validated stage: $file"}
}
function Copy-MrasimInventoryFile([string]$Source,[string]$Target){
 $parent=Split-Path -Parent $Target
 if(!(Test-Path -LiteralPath $parent)){New-Item -ItemType Directory -Path $parent -Force|Out-Null}
 Assert-MrasimUnredirected $parent
 if(Test-Path -LiteralPath $Target){throw "Staged target already exists: $Target"}
 Copy-Item -LiteralPath $Source -Destination $Target
 if((Get-FileHash -LiteralPath $Source -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $Target -Algorithm SHA256).Hash){throw 'Staged product source digest mismatch'}
}
function Copy-MrasimInstallerSource([Parameter(Mandatory=$true)][string]$SourceRoot,[Parameter(Mandatory=$true)][string]$StageRoot,[Parameter(Mandatory=$true)][ValidateSet('Offline','Online')][string]$Mode){
 if(Test-Path -LiteralPath $StageRoot){throw 'Existing stage; refusing overwrite'}
 Assert-MrasimUnredirected (Split-Path -Parent $StageRoot)
 $inv=Read-MrasimInstallerInventory $SourceRoot
 Assert-MrasimInstallerSourceCoverage $SourceRoot $inv
 Assert-MrasimInnoStage $SourceRoot $Mode
 $paths=@($inv.common)+$(if($Mode -eq 'Offline'){@($inv.offline)}else{@($inv.online)})
 New-Item -ItemType Directory -Path $StageRoot|Out-Null
 foreach($relative in $paths){
  Copy-MrasimInventoryFile (Get-MrasimInventoryFile $SourceRoot $relative) (Join-Path $StageRoot $relative.Replace('/','\'))
 }
 if($Mode -eq 'Offline'){
  foreach($doc in @($inv.offline_docs)){Copy-MrasimInventoryFile (Get-MrasimInventoryFile $SourceRoot $doc) (Join-Path $StageRoot (Split-Path $doc -Leaf))}
 }
}
function Copy-MrasimInstallerNativeRuntime([Parameter(Mandatory=$true)][string]$SourceRoot,[Parameter(Mandatory=$true)][string]$StageRoot,[Parameter(Mandatory=$true)][string]$RuntimeDirectory){
 Assert-MrasimUnredirected $StageRoot
 $inv=Read-MrasimInstallerInventory $SourceRoot
 # Validate complete native set before writing any one binary; compiled source
 # and vendor SDK are supplied by the separately verified build prerequisite.
 $files=@()
 foreach($name in @($inv.native_runtime)){
  $source=Get-MrasimInventoryFile $RuntimeDirectory ('desktop/'+$name)
  $target=Join-Path $StageRoot ('deployment\windows\'+$name)
  if(Test-Path -LiteralPath $target){throw "Native staged target already exists: $name"}
  $files+=@(@{source=$source;target=$target})
 }
 foreach($file in $files){Copy-MrasimInventoryFile $file.source $file.target}
}

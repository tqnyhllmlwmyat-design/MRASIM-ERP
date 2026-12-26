# Managed server lifecycle and single-worker locking. All paths derive from
# an already selected private DataRoot; never remove lock files.
function Resolve-BranchSyncRoot([string]$DataRoot){
 $r=Get-Item -LiteralPath ([IO.Path]::GetFullPath($DataRoot)) -Force
 if(!$r.PSIsContainer -or ($r.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe managed data root'}
 return $r.FullName
}
function Get-BranchSyncSafeItem([string]$Path){
 $item=Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
 if($item -and ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint))){throw 'Unsafe sync state file'}
 return $item
}
function Open-BranchSyncFileLock([string]$DataRoot,[string]$Name){
 if($Name -notin @('.branch-sync-lifecycle.lock','.branch-sync-worker.lock')){throw 'Invalid managed sync lock'}
 $path=Join-Path $DataRoot $Name
 $null=Get-BranchSyncSafeItem $path
 try{return [IO.File]::Open($path,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}catch [IO.IOException]{return $null}
}
function Open-BranchSyncLifecycle([string]$DataRoot){
 $root=Resolve-BranchSyncRoot $DataRoot
 for($i=0;$i -lt 40;$i++){
  $lock=Open-BranchSyncFileLock $root '.branch-sync-lifecycle.lock'
  if($lock){return $lock}
  Start-Sleep -Milliseconds 250
 }
 throw 'Another managed server startup or stop is in progress; retry safely.'
}

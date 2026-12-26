# Module-independent SHA-256 for production Windows runtime file checks.
# Keep exact SHA256 bytes/casing returned by Get-FileHash.Hash; callers retain their
# existing expected digest, size, DACL, reparse and scope checks.
function Get-MrasimRuntimeFileSha256([Parameter(Mandatory=$true)][string]$LiteralPath) {
 $full=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($LiteralPath)
 $attributes=[IO.File]::GetAttributes($full)
 if(($attributes -band [IO.FileAttributes]::Directory) -or ($attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unsafe file for SHA-256'}
 $stream=[IO.File]::Open($full,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
 try{
  $sha=[Security.Cryptography.SHA256]::Create()
  try{return ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','').ToUpperInvariant()}finally{$sha.Dispose()}
 }finally{$stream.Dispose()}
}

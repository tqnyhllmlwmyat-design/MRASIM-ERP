$ErrorActionPreference='Stop'
$utf8=[System.Text.UTF8Encoding]::new($false,$true)
$files=@(git ls-files -- '*.ps1' '*.psm1' '*.psd1' '*.iss')
if($LASTEXITCODE -ne 0 -or $files.Count -eq 0){throw 'Could not enumerate tracked Windows scripts'}
$failed=0
foreach($file in $files){
  $path=(Resolve-Path -LiteralPath $file).Path
  $bytes=[IO.File]::ReadAllBytes($path)
  $bom=$bytes.Length -ge 3 -and $bytes[0] -eq 239 -and $bytes[1] -eq 187 -and $bytes[2] -eq 191
  try{$source=$utf8.GetString($bytes).TrimStart([char]0xFEFF)}catch{
    Write-Host "Invalid UTF-8: $file";$failed++;continue
  }
  if($source -match '[^\x00-\x7F]' -and !$bom){
    Write-Host "Non-ASCII Windows script lacks UTF-8 BOM: $file";$failed++;continue
  }
  if([IO.Path]::GetExtension($file) -in @('.ps1','.psm1','.psd1')){
    $tokens=$null;$errors=$null
    [void][System.Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$errors)
    if($errors.Count){
      $errors|ForEach-Object{Write-Host ("Parse error in "+$file+" line "+$_.Extent.StartLineNumber+": "+$_.Message)}
      $failed++
    }
  }
}
Write-Host "Audited $($files.Count) tracked Windows scripts; failures=$failed"
if($failed -ne 0){throw 'Windows encoding or syntax validation failed before packaging'}

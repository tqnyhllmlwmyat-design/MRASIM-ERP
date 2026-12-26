$ErrorActionPreference='Stop'
$locations=@([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('CommonDesktopDirectory'),[Environment]::GetFolderPath('CommonPrograms'))
$shortcut=$null
foreach($d in $locations){if($d -and (Test-Path $d)){$shortcut=Get-ChildItem -LiteralPath $d -Filter 'مراسيم.lnk' -File -Recurse -ErrorAction SilentlyContinue|Select-Object -First 1;if($shortcut){break}}}
if(!$shortcut){throw 'Installed user-facing shortcut not found'}
Start-Process -FilePath $shortcut.FullName

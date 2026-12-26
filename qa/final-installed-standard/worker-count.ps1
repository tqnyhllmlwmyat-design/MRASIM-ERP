$ErrorActionPreference='Stop'
$self=$PID
$workers=@(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $self -and ($_.CommandLine -match 'branch-sync-worker\.php' -or ($_.CommandLine -match 'Branch-Sync-Worker\.ps1' -and $_.CommandLine -match '-Mode\s+(Loop|Run)')) })
Write-Output $workers.Count

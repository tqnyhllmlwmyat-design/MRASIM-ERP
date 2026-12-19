$ErrorActionPreference='Stop'
$info=[Diagnostics.ProcessStartInfo]::new()
$info.FileName=Join-Path $PSHOME 'powershell.exe'
$info.Arguments='-NoProfile -STA -ExecutionPolicy RemoteSigned -File "'+$PSScriptRoot+'\Setup-Bridge.ps1" -Action provision'
$info.UseShellExecute=$false;$info.CreateNoWindow=$true
$info.RedirectStandardInput=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
$info.StandardOutputEncoding=[Text.Encoding]::UTF8;$info.StandardErrorEncoding=[Text.Encoding]::UTF8
$process=[Diagnostics.Process]::Start($info)
try{
 $output=$process.StandardOutput.ReadToEndAsync();$errors=$process.StandardError.ReadToEndAsync()
 $payload=@{kind='INVALID';mode='LOCAL';name='مراسيم';branch='فرع';owner='مالك';username='owner';password='';confirm=''}|ConvertTo-Json -Compress
 $bytes=[Text.Encoding]::UTF8.GetBytes($payload)
 $process.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)
 $process.StandardInput.BaseStream.Flush();$process.StandardInput.BaseStream.Close()
 if(!$process.WaitForExit(15000)){$process.Kill();throw 'Bridge input validation timed out'}
 $messages=@($output.GetAwaiter().GetResult() -split '\r?\n'|Where-Object {$_ -match '^\{'}|ForEach-Object{$_|ConvertFrom-Json})
 $errorText=$errors.GetAwaiter().GetResult()
 $last=$messages|Select-Object -Last 1
 if($process.ExitCode -ne 1 -or $last.kind -ne 'error' -or $last.message -ne 'اختيار غير صالح.'){
  throw ('Bridge UTF-8 input test failed: '+$last.message)
 }
 Write-Output 'PASS UTF-8 stdin reached server-side setup validation without changing data'
}finally{$process.Dispose()}

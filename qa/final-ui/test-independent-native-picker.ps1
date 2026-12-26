# Engineering smoke of actual Windows CommonDialog automation only.
# Not MRASIM installation or branch acceptance, no real private file.
$ErrorActionPreference='Stop'
$root=Join-Path $env:RUNNER_TEMP ('native-picker-smoke-'+[guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory $root)
$ps=Join-Path $PSHOME 'powershell.exe';$fixture=Join-Path $root 'dummy-dialog.ps1'
@'
param([string]$Title,[string]$Kind,[string]$Result)
$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$f=[Windows.Forms.Form]::new();$f.Text='Engineering dialog smoke only';$f.Size=[Drawing.Size]::new(400,190);$f.StartPosition='CenterScreen';$f.TopMost=$true
$f.Show();$f.Activate()
try{
 if($Kind -eq 'Save'){$dialog=[Windows.Forms.SaveFileDialog]::new();$dialog.FileName='new.mrasimaccept';$dialog.DefaultExt='mrasimaccept';$dialog.AddExtension=$true;$dialog.OverwritePrompt=$false;$dialog.Filter='Synthetic public test|*.mrasimaccept'}
 else{$dialog=[Windows.Forms.OpenFileDialog]::new();$dialog.Multiselect=$false;$dialog.Filter='Synthetic input test|*.*';$dialog.CheckFileExists=$true}
 $dialog.Title=$Title
 if($dialog.ShowDialog($f) -ne [Windows.Forms.DialogResult]::OK){exit 2}
 [IO.File]::WriteAllText($Result,$dialog.FileName,[Text.UTF8Encoding]::new($false))
 if($Kind -eq 'Save'){[IO.File]::WriteAllText($dialog.FileName,'SYNTHETIC_PUBLIC_ONLY',[Text.UTF8Encoding]::new($false))}
}finally{if($dialog){$dialog.Dispose()};$f.Dispose()}
'@|Set-Content -LiteralPath $fixture -Encoding UTF8
try{
 foreach($kind in @('SeedOpen','StageOpen','Save')){
  $title=switch($kind){'SeedOpen'{'اختيار حزمة إعداد الفرع الجديدة'}'StageOpen'{'اختيار حزمة إعداد الفرع الموقعة'}'Save'{'حفظ بيانات الفرع العامة الموقعة'}}
  $path=Join-Path $root ($kind+$(if($kind -eq 'Save'){'.mrasimaccept'}else{'.mrasimseed'}));$result=Join-Path $root ($kind+'-result.txt')
  if($kind -ne 'Save'){[IO.File]::WriteAllText($path,'SYNTHETIC_INPUT_ONLY',[Text.UTF8Encoding]::new($false))}
  $dummy=Start-Process -FilePath $ps -ArgumentList @('-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',('"'+$fixture+'"'),'-Title',('"'+$title+'"'),'-Kind',$kind,'-Result',('"'+$result+'"')) -WindowStyle Normal -PassThru
  try{
   & $ps -NoProfile -STA -ExecutionPolicy Bypass -File "$PSScriptRoot\independent-native-picker.ps1" -Kind $kind -Path $path -InstalledHost $ps -EvidencePrefix (Join-Path $root $kind) -DiagnosticFixture
   if($LASTEXITCODE -ne 0 -or !$dummy.WaitForExit(15000) -or $dummy.ExitCode -ne 0 -or !(Test-Path $result) -or (Get-Content -LiteralPath $result -Raw -Encoding UTF8) -ine $path){throw "Actual synthetic CommonDialog $kind rejected"}
   if(!(Test-Path (Join-Path $root ($kind+'-dialog-before.png'))) -or !(Test-Path (Join-Path $root ($kind+'-dialog-typed.png')))){throw 'Real engineering picker screenshots absent'}
   if($kind -eq 'Save' -and (Get-Content -LiteralPath $path -Raw) -cne 'SYNTHETIC_PUBLIC_ONLY'){throw 'Actual synthetic native Save path mismatch'}
   Write-Host "PASS ENGINEERING actual native CommonDialog $kind (not MRASIM acceptance)"
  }finally{if(!$dummy.HasExited){$dummy.Kill();$dummy.WaitForExit()};$dummy.Dispose()}
 }
}finally{Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue}

# Synthetic UI control smoke only; NOT actual MRASIM installed acceptance.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public static class RenewalSmokeWindow {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
'@
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
[ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IRenewalShellLinkW {
 void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file,int cch,IntPtr data,uint flags);
 void GetIDList(out IntPtr id); void SetIDList(IntPtr id);
 void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text,int cch);
 void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
 void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir,int cch);
 void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
 void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args,int cch);
 void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
 void GetHotkey(out short key);void SetHotkey(short key);
 void GetShowCmd(out int cmd);void SetShowCmd(int cmd);
 void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder icon,int cch,out int index);
 void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string icon,int index);
 void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path,uint reserved);
 void Resolve(IntPtr owner,uint flags);
 void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
}
public static class RenewalSyntheticShortcut {
 public static void Create(string file,string target,string args,string dir) {
  object o=Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
  try{
   var l=(IRenewalShellLinkW)o;l.SetPath(target);l.SetArguments(args);l.SetWorkingDirectory(dir);((IPersistFile)o).Save(file,true);
  }finally{Marshal.FinalReleaseComObject(o);}
 }
}
'@
$root=Join-Path $env:RUNNER_TEMP ('native-renewal-ui-smoke-'+[guid]::NewGuid().ToString('N'))
$install=Join-Path $root 'synthetic-install';$windows=Join-Path $install 'deployment\windows'
New-Item -ItemType Directory -Force $windows|Out-Null
$dummy=Join-Path $windows 'MRASIM.Desktop.exe';$script=Join-Path $windows 'Renew-BranchLease.ps1'
$helper=Join-Path $PSScriptRoot 'independent-renewal-native.ps1'
$tokens=$null;$errors=$null;[void][System.Management.Automation.Language.Parser]::ParseFile($helper,[ref]$tokens,[ref]$errors)
if($errors.Count){throw (($errors|ForEach-Object Message)-join '; ')}
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -OutputAssembly $dummy -OutputType WindowsApplication -TypeDefinition @'
using System;using System.Windows.Forms;using System.Drawing;
public static class SyntheticPriorApp {
 [STAThread] public static void Main() {
  Application.EnableVisualStyles();
  using(var f=new Form()) {
   f.Text="مراسيم";f.StartPosition=FormStartPosition.CenterScreen;f.Size=new Size(650,380);f.TopMost=true;
   var l=new Label();l.Dock=DockStyle.Fill;l.Text="SYNTHETIC UI CONTROL SMOKE - NOT PRODUCT";l.TextAlign=ContentAlignment.MiddleCenter;f.Controls.Add(l);
   Application.Run(f);
  }
 }
}
'@
$fixture=@'
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$f=[Windows.Forms.Form]::new();$f.Text='مراسيم | تجديد تفويض الفرع المستقل';$f.StartPosition='CenterScreen';$f.Size=[Drawing.Size]::new(840,640)
$f.RightToLeft='Yes';$f.RightToLeftLayout=$true;$f.Font=[Drawing.Font]::new('Segoe UI',11)
$caption=[Windows.Forms.Label]::new();$caption.Text='SYNTHETIC UI CONTROL SMOKE - NOT PRODUCT';$caption.Dock='Top';$caption.Height=44;$f.Controls.Add($caption)
$out=[Windows.Forms.TextBox]::new();$out.Multiline=$true;$out.ReadOnly=$true;$out.Dock='Fill';$out.RightToLeft='No';$f.Controls.Add($out)
$bar=[Windows.Forms.FlowLayoutPanel]::new();$bar.Dock='Bottom';$bar.Height=100;$bar.FlowDirection='RightToLeft';$f.Controls.Add($bar)
function Button($label){$b=[Windows.Forms.Button]::new();$b.Text=$label;$b.AutoSize=$true;$b.Height=44;$bar.Controls.Add($b);return $b}
$status=Button 'عرض حالة التفويض';$pick=Button 'اختيار تفويض جديد';$commit=Button 'تأكيد التجديد';$commit.Enabled=$false;$open=Button 'فتح مراسيم';$open.Enabled=$false
$script:digest=$null
$status.Add_Click({
 $yes=[Windows.Forms.MessageBox]::Show($f,'ستتوقف خدمات مراسيم المحلية والمزامنة مؤقتًا حتى يكتمل التحقق. هل أنهيت العمليات المفتوحة وتوافق على الصيانة؟','تأكيد الصيانة',[Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Warning)
 if($yes -eq [Windows.Forms.DialogResult]::Yes){$out.Text=("الحالة: LEASE_EXPIRED"+[Environment]::NewLine+"التسلسل: 1"+[Environment]::NewLine+"بصمة التفويض: "+('a'*64)+[Environment]::NewLine+"التفويض ساري: لا")}
})
$pick.Add_Click({
 $d=[Windows.Forms.OpenFileDialog]::new();$d.Title='اختر تفويض الفرع الجديد الموقّع';$d.Filter='تفويض مراسيم (*.mrasimlease;*.lease.json)|*.mrasimlease;*.lease.json';$d.CheckFileExists=$true
 try{if($d.ShowDialog($f) -eq [Windows.Forms.DialogResult]::OK){$script:digest=(Get-FileHash -LiteralPath $d.FileName -Algorithm SHA256).Hash.ToLowerInvariant();$out.Text=("الحالة: RENEWAL_VERIFIED"+[Environment]::NewLine+"التسلسل: 2"+[Environment]::NewLine+"بصمة التفويض: "+$script:digest+[Environment]::NewLine+"لا تعديل قبل التأكيد.");$commit.Enabled=$true}}finally{$d.Dispose()}
})
$commit.Add_Click({
 $yes=[Windows.Forms.MessageBox]::Show($f,('تأكيد تفويض الفرع (التسلسل 2) بالبصمة التالية؟'+[Environment]::NewLine+$script:digest),'تأكيد التجديد',[Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Question)
 if($yes -eq [Windows.Forms.DialogResult]::Yes){$out.Text=("الحالة: LEASE_RENEWED"+[Environment]::NewLine+"التسلسل: 2"+[Environment]::NewLine+"بصمة التفويض: "+$script:digest+[Environment]::NewLine+"تم تشغيل عامل المزامنة والتحقق منه. يمكن فتح مراسيم.");$commit.Enabled=$false;$open.Enabled=$true}
})
$open.Add_Click({$f.Close()})
[void]$f.ShowDialog();$f.Dispose()
'@
[IO.File]::WriteAllText($script,$fixture,[Text.UTF8Encoding]::new($true))
$group=Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\مراسيم'
$other=Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\مراسيم'
if((Test-Path -LiteralPath $group) -or (Test-Path -LiteralPath $other)){throw 'Smoke requires fresh isolated runner shortcut scope'}
New-Item -ItemType Directory $group|Out-Null
$link=Join-Path $group 'تجديد تفويض الفرع المستقل.lnk'
$ps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
[RenewalSyntheticShortcut]::Create($link,$ps,('-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "'+$script+'"'),$install)
$lease=Join-Path $root 'renewed.mrasimlease';[IO.File]::WriteAllText($lease,'Synthetic UI picker only - not a signed lease',[Text.UTF8Encoding]::new($false))
$sha=(Get-FileHash $lease -Algorithm SHA256).Hash.ToLowerInvariant()
$prior=$null
function Run([string]$action,[string]$expected='',[string]$package=''){
 $prefix=Join-Path $root ('screen-'+$action)
 $args=@('-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',$helper,'-Action',$action,'-Install',$install,'-EvidencePrefix',$prefix,'-DiagnosticFixture')
 if($expected){$args+=@('-ExpectedSha',$expected)};if($package){$args+=@('-LeasePath',$package)}
 $raw=& $ps @args
 if($LASTEXITCODE -ne 0){throw ('Synthetic actual UI helper failed: '+$action)}
 return ($raw|ConvertFrom-Json)
}
try{
 $prior=Start-Process $dummy -PassThru
 $deadline=[DateTime]::UtcNow.AddSeconds(30)
 while([DateTime]::UtcNow -lt $deadline){
  $prior.Refresh();if($prior.MainWindowHandle -ne [IntPtr]::Zero){[void][RenewalSmokeWindow]::SetForegroundWindow($prior.MainWindowHandle)}
  [uint32]$owner=0;[void][RenewalSmokeWindow]::GetWindowThreadProcessId([RenewalSmokeWindow]::GetForegroundWindow(),[ref]$owner)
  if($owner -eq $prior.Id){break};Start-Sleep -Milliseconds 250
 }
 if($owner -ne $prior.Id){throw 'Synthetic actual prior WinForms window not foreground'}
 if((Run open).state -cne 'NATIVE_WINDOW_OPEN'){throw 'Visible shortcut smoke failed'}
 Write-Host 'PASS synthetic actual visible Start Menu shortcut launch through Explorer (not product)'
 if((Run status ('a'*64)).state -cne 'LEASE_EXPIRED'){throw 'Visible expired readback smoke failed'}
 Write-Host 'PASS synthetic actual WinForms maintenance confirmation and visible status'
 if((Run preview $sha $lease).state -cne 'RENEWAL_VERIFIED'){throw 'Visible picker smoke failed'}
 Write-Host 'PASS synthetic actual WinForms OpenFileDialog and visible successor review'
 $v=Run commit $sha
 if($v.state -cne 'LEASE_RENEWED' -or !$v.cancel_verified -or !$v.worker_visible){throw 'Visible confirmation smoke failed'}
 Write-Host 'PASS synthetic actual No then Yes modal clicks and visible text assertion (not worker proof)'
 if((Run app).state -cne 'OPEN_APP_CLICKED'){throw 'Visible open button smoke failed'}
 foreach($name in @('screen-open-staff-before-close.png','screen-open-shortcut-selected.png','screen-open-renewal-open.png','screen-status-maintenance-confirm.png','screen-preview-picker-before.png','screen-preview-picker-typed.png','screen-commit-renew-cancel.png','screen-commit-renew-confirm.png')){
  if(!(Test-Path -LiteralPath (Join-Path $root $name) -PathType Leaf)){throw 'Actual synthetic dialog screenshot absent'}
 }
 Write-Host 'PASS actual synthetic UI proof screenshots retained only in disposable runner scope'
}finally{
 if($prior -and !$prior.HasExited){Stop-Process -Id $prior.Id -Force}
 Get-CimInstance Win32_Process -Filter "Name='powershell.exe'"|Where-Object {$_.CommandLine -and $_.CommandLine.Contains($script)}|ForEach-Object {Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue}
 Remove-Item -LiteralPath $group -Recurse -Force -ErrorAction SilentlyContinue
 Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}

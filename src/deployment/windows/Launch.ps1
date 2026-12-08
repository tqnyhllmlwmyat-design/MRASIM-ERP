$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Windows.Forms;Add-Type -AssemblyName System.Drawing;Add-Type -AssemblyName Microsoft.VisualBasic
$root=(Resolve-Path "$PSScriptRoot\..\..").Path;$data=Join-Path $env:LOCALAPPDATA 'MRASIM';$settings="$data\installation.json"
function Ask($label,$default=''){[Microsoft.VisualBasic.Interaction]::InputBox($label,'MRASIM',$default)}
function PasswordPrompt{$f=New-Object Windows.Forms.Form;$f.Text='MRASIM - Owner password';$f.Width=380;$f.Height=170;$f.StartPosition='CenterScreen';$l=New-Object Windows.Forms.Label;$l.Text='Password (12+ characters)';$l.SetBounds(15,15,330,22);$t=New-Object Windows.Forms.TextBox;$t.UseSystemPasswordChar=$true;$t.SetBounds(15,42,330,25);$b=New-Object Windows.Forms.Button;$b.Text='OK';$b.SetBounds(245,78,100,30);$b.DialogResult='OK';$f.Controls.AddRange(@($l,$t,$b));$f.AcceptButton=$b;if($f.ShowDialog() -ne 'OK'){throw 'Cancelled'};return $t.Text}
try{
 if(!(Test-Path "$root\runtime\php\php.exe") -or !(Test-Path "$root\runtime\mysql\bin\mysqld.exe")){throw 'Runtime not prepared. Run MRASIM setup again and complete the prerequisite wizard.'}
 if(!(Test-Path $settings)){
  if(Test-Path "$data\database.dpapi"){throw 'Incomplete installation found. Preserve the data; consult recovery instructions.'}
  $name=Ask 'Organization name';$branch=Ask 'First branch name' 'Main';$owner=Ask 'Owner full name';$username=Ask 'Username (English letters and numbers)' 'owner';$password=PasswordPrompt
  if(!$name -or !$branch -or !$owner -or $username -notmatch '^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$' -or $password.Length -lt 12){throw 'Required fields or password are invalid'}
  $dlg=New-Object Windows.Forms.OpenFileDialog;$dlg.Filter='Images (*.png;*.jpg;*.jpeg)|*.png;*.jpg;*.jpeg';if($dlg.ShowDialog() -ne 'OK'){throw 'Logo is required'}
  $ip=Ask 'LAN IPv4 address of this computer (use a reserved IP on router)' ((Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue|Where-Object {$_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*'}|Select-Object -First 1).IPAddress);$addr=$null;if(![Net.IPAddress]::TryParse($ip,[ref]$addr) -or $addr.AddressFamily -ne 'InterNetwork'){throw 'Invalid IP'}
  New-Item -ItemType Directory -Force $data|Out-Null
  # Restrict installation data to the current Windows account, SYSTEM and administrators.
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;& icacls $data /inheritance:r /grant:r "*$($sid):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'|Out-Null;if($LASTEXITCODE -ne 0){throw 'Data permissions failed'}
  $logo="$data\logo.png";$im=[Drawing.Image]::FromFile($dlg.FileName);try{$im.Save($logo,[Drawing.Imaging.ImageFormat]::Png)}finally{$im.Dispose()}
  & "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data -Initialize
  $payload=@{name=$name;branch=$branch;owner=$owner;username=$username;password=$password}|ConvertTo-Json -Compress
  $oldEncoding=$OutputEncoding;$OutputEncoding=[Text.UTF8Encoding]::new($false);try{$result=$payload|& "$root\runtime\php\php.exe" "$root\bin\windows-provision.php";if($LASTEXITCODE -ne 0){throw 'Database provisioning failed'}}finally{$OutputEncoding=$oldEncoding;$password=$null;$payload=$null}
  $org=($result|ConvertFrom-Json).id;$crt=[Security.Cryptography.X509Certificates.X509Certificate2]::new("$data\server.crt");$sha=[Security.Cryptography.SHA256]::Create();$pin=[Convert]::ToBase64String($sha.ComputeHash($crt.RawData));$c=@{orgId=$org;name=$name;logo=$logo;endpoint="https://$($ip):43790/";pin=$pin;nextVersion=1};$c|ConvertTo-Json|Set-Content -Encoding UTF8 $settings
 }else{& "$PSScriptRoot\Server.ps1" -InstallRoot $root -DataRoot $data}
 Start-Process 'http://127.0.0.1:43789/'
 $form=New-Object Windows.Forms.Form;$form.Text='MRASIM';$form.Width=460;$form.Height=210;$form.StartPosition='CenterScreen';$label=New-Object Windows.Forms.Label;$label.Text='MRASIM server is running. Export an Android APK when needed.';$label.SetBounds(20,20,410,45);$form.Controls.Add($label)
 $button=New-Object Windows.Forms.Button;$button.Text='Export Android APK';$button.SetBounds(20,85,200,35);$button.Add_Click({try{$save=New-Object Windows.Forms.SaveFileDialog;$save.Filter='Android application (*.apk)|*.apk';$save.FileName='MRASIM.apk';$save.InitialDirectory=[Environment]::GetFolderPath('MyDocuments');if($save.ShowDialog() -eq 'OK'){$button.Enabled=$false;& "$PSScriptRoot\Export-Android.ps1" -InstallRoot $root -Settings $settings -Destination $save.FileName;[Windows.Forms.MessageBox]::Show('APK exported successfully.')|Out-Null}}catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message)|Out-Null}finally{$button.Enabled=$true}});$form.Controls.Add($button);$form.ShowDialog()|Out-Null
}catch{[Windows.Forms.MessageBox]::Show($_.Exception.Message,'MRASIM error')|Out-Null;exit 1}

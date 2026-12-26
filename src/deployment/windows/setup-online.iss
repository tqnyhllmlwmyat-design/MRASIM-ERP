[Setup]
AppId=MRASIM-ERP-LOCAL
AppName=MRASIM - Online Provisioning QA
AppVersion=2.1
DefaultDirName={autopf}\MRASIM
DefaultGroupName=MRASIM
OutputDir=output
OutputBaseFilename=MRASIM_Setup_Online_QA
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Uninstallable=yes
[Files]
Source: "stage-online\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
[Icons]
Name: "{group}\MRASIM"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy RemoteSigned -File ""{app}\deployment\windows\Launch.ps1"""; WorkingDir: "{app}"
Name: "{group}\تجديد تفويض الفرع المستقل"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File ""{app}\deployment\windows\Renew-BranchLease.ps1"""; WorkingDir: "{app}"
[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy RemoteSigned -File ""{app}\deployment\windows\Provision-Runtime.ps1"" -InstallRoot ""{app}"""; Flags: waituntilterminated skipifsilent runascurrentuser
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=MRASIM-LAN dir=in action=allow protocol=TCP localport=43790 remoteip=localsubnet profile=private"; Flags: runhidden skipifsilent
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=MRASIM-DISCOVERY dir=in action=allow protocol=UDP localport=43791 remoteip=localsubnet profile=private"; Flags: runhidden skipifsilent
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy RemoteSigned -File ""{app}\deployment\windows\Launch.ps1"""; Description: "Start MRASIM"; Flags: postinstall nowait skipifsilent runasoriginaluser
[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-LAN"; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-DISCOVERY"; Flags: runhidden

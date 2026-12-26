[Setup]
AppId=MRASIM-ERP-LOCAL
AppName=مراسيم
AppVersion=2.5
DefaultDirName={autopf}\MRASIM
DefaultGroupName=مراسيم
UsePreviousGroup=no
SetupIconFile=MRASIM.ico
UninstallDisplayIcon={app}\deployment\windows\MRASIM.ico
OutputDir=output
OutputBaseFilename=MRASIM_Setup_Offline_QA
Compression=lzma2/fast
SolidCompression=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Uninstallable=yes
[Files]
Source: "stage\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
[Icons]
Name: "{group}\مراسيم"; Filename: "{app}\deployment\windows\MRASIM.Desktop.exe"; Parameters: "--launch"; WorkingDir: "{app}"; IconFilename: "{app}\deployment\windows\MRASIM.ico"
Name: "{autodesktop}\مراسيم"; Filename: "{app}\deployment\windows\MRASIM.Desktop.exe"; Parameters: "--launch"; WorkingDir: "{app}"; IconFilename: "{app}\deployment\windows\MRASIM.ico"
Name: "{group}\تجديد تفويض الفرع المستقل"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File ""{app}\deployment\windows\Renew-BranchLease.ps1"""; WorkingDir: "{app}"
[Run]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=MRASIM-LAN dir=in action=allow protocol=TCP localport=43790 remoteip=localsubnet profile=private"; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=MRASIM-DISCOVERY dir=in action=allow protocol=UDP localport=43791 remoteip=localsubnet profile=private"; Flags: runhidden skipifsilent
Filename: "{app}\deployment\windows\MRASIM.Desktop.exe"; Parameters: "--launch"; Description: "فتح مراسيم"; Flags: postinstall nowait skipifsilent runasoriginaluser

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-LAN"; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-DISCOVERY"; Flags: runhidden

[Code]
procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
begin
  if CurStep = ssInstall then
    Log('MRASIM_STAGE|files|RUNNING');
  if CurStep = ssPostInstall then
  begin
    Log('MRASIM_STAGE|files|DONE');
    if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy RemoteSigned -File "' + ExpandConstant('{app}\deployment\windows\Prepare-Offline.ps1') + '" -InstallRoot "' + ExpandConstant('{app}') + '"',
      ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) then
      RaiseException('Offline prerequisite validation could not start.');
    Log(Format('Offline validation exit code: %d', [ResultCode]));
    if ResultCode <> 0 then
      RaiseException('Offline prerequisites invalid or missing Visual C++ runtime. See MRASIM setup log.');
    Log('MRASIM_STAGE|finish|DONE');
  end;
end;

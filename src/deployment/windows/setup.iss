[Setup]
AppId=MRASIM-ERP-LOCAL
AppName=مراسيم
AppVersion=2.4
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
Name: "{group}\مراسيم"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File ""{app}\deployment\windows\Launch.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\deployment\windows\MRASIM.ico"
Name: "{autodesktop}\مراسيم"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File ""{app}\deployment\windows\Launch.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\deployment\windows\MRASIM.ico"
[Run]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=MRASIM-LAN dir=in action=allow protocol=TCP localport=43790 remoteip=localsubnet profile=private"; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=MRASIM-DISCOVERY dir=in action=allow protocol=UDP localport=43791 remoteip=localsubnet profile=private"; Flags: runhidden skipifsilent
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File ""{app}\deployment\windows\Launch.ps1"""; Description: "فتح مراسيم"; Flags: postinstall nowait skipifsilent runasoriginaluser

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-LAN"; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-DISCOVERY"; Flags: runhidden

[Code]
procedure ApplyShortcutBranding(const ShortcutPath: String);
var
  Shell, Shortcut: Variant;
begin
  if not FileExists(ShortcutPath) then
    Exit;
  Shell := CreateOleObject('WScript.Shell');
  Shortcut := Shell.CreateShortcut(ShortcutPath);
  Shortcut.TargetPath := ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe');
  Shortcut.Arguments := '-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' +
    ExpandConstant('{app}\deployment\windows\Launch.ps1') + '"';
  Shortcut.WorkingDirectory := ExpandConstant('{app}');
  Shortcut.IconLocation := ExpandConstant('{app}\deployment\windows\MRASIM.ico') + ',0';
  Shortcut.Save;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy RemoteSigned -File "' + ExpandConstant('{app}\deployment\windows\Prepare-Offline.ps1') + '" -InstallRoot "' + ExpandConstant('{app}') + '"',
      ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) then
      RaiseException('Offline prerequisite validation could not start.');
    Log(Format('Offline validation exit code: %d', [ResultCode]));
    ApplyShortcutBranding(ExpandConstant('{autodesktop}\مراسيم.lnk'));
    ApplyShortcutBranding(ExpandConstant('{group}\مراسيم.lnk'));
    if ResultCode <> 0 then
      RaiseException('Offline prerequisites invalid or missing Visual C++ runtime. See MRASIM setup log.');
  end;
end;

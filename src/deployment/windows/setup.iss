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
Filename: "{app}\deployment\windows\MRASIM.Desktop.exe"; Parameters: "--launch"; Description: "فتح مراسيم"; Flags: postinstall nowait skipifsilent runasoriginaluser; Check: OfflineValidatedSuccessfully

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-LAN"; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-DISCOVERY"; Flags: runhidden

[Code]
var
  OfflineValidated: Boolean;

function OfflineValidatedSuccessfully: Boolean;
begin
  Result := OfflineValidated;
end;

function GetCustomSetupExitCode: Integer;
begin
  { ssPostInstall exceptions may be ignored by silent setup. Never return a normal success then. }
  if OfflineValidated then
    Result := 0
  else
    Result := 9;
end;

function ValidAttemptId(Value: String): Boolean;
var
  Index: Integer;
begin
  Result := Length(Value) = 32;
  if not Result then Exit;
  for Index := 1 to Length(Value) do
    if Pos(Value[Index], '0123456789abcdef') = 0 then
    begin
      Result := False;
      Exit;
    end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
  AttemptId, AttemptArgument: String;
begin
  if CurStep = ssInstall then
  begin
    OfflineValidated := False;
    Log('MRASIM_STAGE|files|RUNNING');
  end;
  if CurStep = ssPostInstall then
  begin
    Log('MRASIM_STAGE|files|DONE');
    AttemptId := ExpandConstant('{param:MRASIMATTEMPT|}');
    AttemptArgument := '';
    { Legitimate direct/unattended engine calls omit this argument: Prepare-Offline generates its own GUID. }
    if AttemptId <> '' then
    begin
      if not ValidAttemptId(AttemptId) then
        RaiseException('Offline prerequisite attempt identifier invalid.');
      AttemptArgument := ' -AttemptId "' + AttemptId + '"';
    end;
    if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy RemoteSigned -File "' + ExpandConstant('{app}\deployment\windows\Prepare-Offline.ps1') + '" -InstallRoot "' + ExpandConstant('{app}') + '"' + AttemptArgument,
      ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) then
      RaiseException('Offline prerequisite validation could not start.');
    Log(Format('Offline validation exit code: %d', [ResultCode]));
    if ResultCode <> 0 then
      RaiseException('Offline prerequisites invalid or missing Visual C++ runtime. See MRASIM setup log.');
    if not FileExists(ExpandConstant('{app}\runtime\ready.json')) then
      RaiseException('Offline readiness marker missing.');
    OfflineValidated := True;
    Log('MRASIM_STAGE|finish|DONE');
  end;
end;

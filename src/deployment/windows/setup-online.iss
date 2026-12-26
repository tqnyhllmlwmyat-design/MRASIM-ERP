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
OutputBaseFilename=MRASIM_Setup_Online_QA
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
DisableWelcomePage=no
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Uninstallable=yes
[Files]
Source: "stage-online\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
[Icons]
Name: "{group}\مراسيم"; Filename: "{app}\deployment\windows\MRASIM.Desktop.exe"; Parameters: "--launch"; WorkingDir: "{app}"; IconFilename: "{app}\deployment\windows\MRASIM.ico"
Name: "{autodesktop}\مراسيم"; Filename: "{app}\deployment\windows\MRASIM.Desktop.exe"; Parameters: "--launch"; WorkingDir: "{app}"; IconFilename: "{app}\deployment\windows\MRASIM.ico"
Name: "{group}\تجديد تفويض الفرع المستقل"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File ""{app}\deployment\windows\Renew-BranchLease.ps1"""; WorkingDir: "{app}"
[Run]
Filename: "{app}\deployment\windows\MRASIM.Desktop.exe"; Parameters: "--launch"; Description: "فتح مراسيم"; Flags: postinstall nowait skipifsilent runasoriginaluser; Check: OnlineValidatedSuccessfully

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-LAN"; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=MRASIM-DISCOVERY"; Flags: runhidden

[Code]
var
  OnlineValidated: Boolean;

function OnlineValidatedSuccessfully: Boolean;
begin
  Result := OnlineValidated;
end;

function GetCustomSetupExitCode: Integer;
begin
  if OnlineValidated then Result := 0 else Result := 9;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if WizardSilent and (CompareText(ExpandConstant('{param:ACCEPTANDROIDSDKLICENSES|NO}'), 'YES') <> 0) then
    Result := 'Online unattended installation requires explicit Android SDK license acceptance (/ACCEPTANDROIDSDKLICENSES=YES).';
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
  ConsentArgument: String;
begin
  if CurStep = ssInstall then
    OnlineValidated := False;
  if CurStep = ssPostInstall then
  begin
    ConsentArgument := '';
    if CompareText(ExpandConstant('{param:ACCEPTANDROIDSDKLICENSES|NO}'), 'YES') = 0 then
      ConsentArgument := ' -AcceptAndroidSdkLicenses';
    WizardForm.StatusLabel.Caption := 'Downloading and verifying official prerequisites. Please follow the PowerShell download window.';
    if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy RemoteSigned -File "' + ExpandConstant('{app}\deployment\windows\Provision-Runtime.ps1') + '" -InstallRoot "' + ExpandConstant('{app}') + '"' + ConsentArgument,
      ExpandConstant('{app}'), SW_SHOW, ewWaitUntilTerminated, ResultCode) then
      RaiseException('Online prerequisite provisioning could not start.');
    Log(Format('Online provisioning exit code: %d', [ResultCode]));
    if ResultCode <> 0 then
      RaiseException('Online prerequisites failed. See online-setup.log; reconnect to the Internet and retry setup.');
    if not FileExists(ExpandConstant('{app}\runtime\ready.json')) then
      RaiseException('Online readiness marker missing. Setup cannot finish.');
    if not Exec(ExpandConstant('{sys}\netsh.exe'),
      'advfirewall firewall add rule name=MRASIM-LAN dir=in action=allow protocol=TCP localport=43790 remoteip=localsubnet profile=private',
      '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
      RaiseException('Local network firewall registration could not start.');
    if ResultCode <> 0 then RaiseException('Local network firewall registration failed.');
    if not Exec(ExpandConstant('{sys}\netsh.exe'),
      'advfirewall firewall add rule name=MRASIM-DISCOVERY dir=in action=allow protocol=UDP localport=43791 remoteip=localsubnet profile=private',
      '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
      RaiseException('Local discovery firewall registration could not start.');
    if ResultCode <> 0 then RaiseException('Local discovery firewall registration failed.');
    OnlineValidated := True;
  end;
end;

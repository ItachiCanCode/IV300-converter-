; IV300 Converter v2.6.0 — Windows Setup Wizard (Inno Setup 6)
; Features:
;   - License & Terms acceptance required before install
;   - Custom install folder picker (per-user by default, no forced admin prompt)
;   - Optional components picker (shortcuts, auto-start, FFmpeg via winget)
;   - Built-in uninstaller registered in Windows Settings -> Installed apps
;   - Blue camcorder app icon throughout wizard & shortcuts

#define MyAppName "IV300 Converter"
#define MyAppVersion "2.6.0"
#define MyAppPublisher "IV300 Converter Contributors"
#define MyAppExeName "iv300-converter.exe"

[Setup]
AppId={{7A9E3001-4C2B-4D1F-9B6A-300400500600}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=auto
DisableDirPage=no
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
LicenseFile=LICENSE.rtf
SetupIconFile=iv300.ico
UninstallDisplayIcon={app}\iv300.ico
UninstallDisplayName={#MyAppName}
OutputDir=dist
OutputBaseFilename=IV300-Converter-v{#MyAppVersion}-win-x64-Setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Types]
Name: "full"; Description: "Full installation (recommended)"
Name: "compact"; Description: "App only (minimal)"
Name: "custom"; Description: "Custom installation"; Flags: iscustom

[Components]
Name: "core"; Description: "IV300 Converter desktop app (required)"; Types: full compact custom; Flags: fixed
Name: "shortcuts"; Description: "Shortcuts"; Types: full custom
Name: "shortcuts\desktop"; Description: "Create a Desktop shortcut"; Types: full custom
Name: "shortcuts\startmenu"; Description: "Create a Start Menu shortcut"; Types: full custom
Name: "autostart"; Description: "Start automatically when I sign in to Windows"; Types: custom
Name: "ffmpeg"; Description: "Also install FFmpeg system-wide to PATH via winget (optional — already built into IV300 Converter)"; Types: custom

[Files]
Source: "dist\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion; Components: core
Source: "iv300.ico"; DestDir: "{app}"; Flags: ignoreversion; Components: core
Source: "LICENSE"; DestDir: "{app}"; Flags: ignoreversion; Components: core
Source: "TERMS.md"; DestDir: "{app}"; Flags: ignoreversion; Components: core
Source: "PRIVACY.md"; DestDir: "{app}"; Flags: ignoreversion; Components: core
Source: "README.md"; DestDir: "{app}"; Flags: ignoreversion; Components: core

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\iv300.ico"; Components: shortcuts\startmenu
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"; IconFilename: "{app}\iv300.ico"; Components: shortcuts\startmenu
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\iv300.ico"; Components: shortcuts\desktop

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "IV300Converter"; ValueData: """{app}\{#MyAppExeName}"""; Flags: uninsdeletevalue; Components: autostart

[Run]
Filename: "winget.exe"; Parameters: "install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements"; StatusMsg: "Installing FFmpeg media engine via winget..."; Flags: runhidden waituntilterminated skipifsilent; Check: NeedsFfmpegInstall; Components: ffmpeg
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\logs"

[Code]
function NeedsFfmpegInstall(): Boolean;
var
  ResultCode: Integer;
begin
  { Skip if ffmpeg is already available on PATH }
  if Exec('cmd.exe', '/C where ffmpeg >nul 2>nul', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0) then
    Result := False
  else
    Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usUninstall then
  begin
    DataDir := ExpandConstant('{localappdata}\IV300 Converter');
    if DirExists(DataDir) then
    begin
      if MsgBox('Do you also want to remove your saved IV300 Converter preferences and logs?', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
        DelTree(DataDir, True, True, True);
    end;
  end;
end;

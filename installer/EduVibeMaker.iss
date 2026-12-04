; EduVibeMaker Windows Installer Script (Inno Setup 6)
#define MyAppName "EduVibeMaker"
#define MyAppDisplayName "EduVibeMaker - K-12 AI 교실 스튜디오"
#ifndef MyAppVersion
#define MyAppVersion "1.0.1"
#endif
#define MyAppPublisher "OnTechnologyCo"
#define MyAppURL "https://github.com/OnTechnologyCo/EduVibeMaker"

[Setup]
AppId={{8F9E2B6C-5D1A-4A77-9C3E-71E4B6C92A01}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/issues
AppUpdatesURL={#MyAppURL}/releases
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
LicenseFile=..\LICENSE
OutputDir=..\dist
OutputBaseFilename=EduVibeMaker-Setup-v{#MyAppVersion}
SetupIconFile=..\tray\eduvibemaker.ico
UninstallDisplayIcon={app}\tray\eduvibemaker.ico
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes

[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "autostart"; Description: "Windows 시작 시 EduVibeMaker 교실 서버 자동 실행"; GroupDescription: "자동 실행 옵션"; Flags: unchecked

[Dirs]
Name: "{app}\data"; Permissions: users-modify
Name: "{app}\logs"; Permissions: users-modify
Name: "{app}\import"; Permissions: users-modify
Name: "{app}\titles"; Permissions: users-modify

[Files]
Source: "..\build-stage\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\EduVibeMaker 교실 서버 시작"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\tray\start-tray.vbs"""; WorkingDir: "{app}\tray"; IconFilename: "{app}\tray\eduvibemaker.ico"
Name: "{group}\EduVibeMaker 교실 홈 열기"; Filename: "http://127.0.0.1:18188/"; IconFilename: "{app}\tray\eduvibemaker.ico"
Name: "{group}\EduVibeMaker 교사 스튜디오"; Filename: "http://127.0.0.1:18188/teacher"; IconFilename: "{app}\tray\eduvibemaker.ico"
Name: "{group}\EduVibeMaker 우리 반 자랑 게시판"; Filename: "http://127.0.0.1:18188/community"; IconFilename: "{app}\tray\eduvibemaker.ico"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\EduVibeMaker"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\tray\start-tray.vbs"""; WorkingDir: "{app}\tray"; IconFilename: "{app}\tray\eduvibemaker.ico"; Tasks: desktopicon
Name: "{userstartup}\EduVibeMaker 교실 서버"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\tray\start-tray.vbs"""; WorkingDir: "{app}\tray"; IconFilename: "{app}\tray\eduvibemaker.ico"; Tasks: autostart

[Run]
Filename: "{sys}\wscript.exe"; Parameters: """{app}\tray\start-tray.vbs"""; WorkingDir: "{app}\tray"; Description: "EduVibeMaker 교실 서버 지금 실행 (트레이 아이콘)"; Flags: nowait postinstall skipifsilent
Filename: "http://127.0.0.1:18188/"; Description: "브라우저에서 EduVibeMaker 교실 홈 열기"; Flags: shellexec nowait postinstall skipifsilent unchecked

[UninstallRun]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command ""Get-CimInstance Win32_Process | Where-Object {{ $_.CommandLine -match 'EduVibeMaker' -and ($_.Name -match 'node|powershell') }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}"""; Flags: runhidden; RunOnceId: "StopEduVibeMaker"

[Code]
procedure StopRunningEduVibeMaker;
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
    '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match ''EduVibeMaker'' -and $_.Name -match ''powershell'' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match ''EduVibeMaker'' -and $_.Name -match ''node'' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"',
    '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Sleep(500);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  if CurPageID = wpReady then
    StopRunningEduVibeMaker;
  Result := True;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunningEduVibeMaker;
  Result := '';
end;

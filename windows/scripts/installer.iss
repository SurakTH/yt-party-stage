; Optional Inno Setup 6 script for Party Karaoke Windows Controller
#ifndef MyAppVersion
  #define MyAppVersion "2.1.0"
#endif
#ifndef MyAppArch
  #define MyAppArch "x64"
#endif

[Setup]
AppId={{8D6B4F3E-4F2B-4E91-B5C3-7A9C1D4E2026}
AppName=Party Karaoke
AppVersion={#MyAppVersion}
AppPublisher=yt-party-stage
DefaultDirName={localappdata}\Programs\Party Karaoke
DefaultGroupName=Party Karaoke
PrivilegesRequired=lowest
OutputDir=..\..\dist-windows
OutputBaseFilename=Party-Karaoke-{#MyAppVersion}-windows-{#MyAppArch}-setup
#if MyAppArch == "arm64"
ArchitecturesAllowed=arm64
ArchitecturesInstallIn64BitMode=arm64
#else
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
#endif
SetupIconFile=..\src\PartyKaraokeController\Resources\app.ico
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\..\dist-windows\Party Karaoke\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Party Karaoke"; Filename: "{app}\Party Karaoke.exe"
Name: "{autodesktop}\Party Karaoke"; Filename: "{app}\Party Karaoke.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Party Karaoke.exe"; Description: "{cm:LaunchProgram,Party Karaoke}"; Flags: nowait postinstall skipifsilent

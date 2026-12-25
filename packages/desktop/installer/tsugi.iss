; Compile only the verified unified TSUGI application payload.
#ifndef StageDir
  #error StageDir must identify the verified application payload
#endif
#ifndef OutputDir
  #error OutputDir must identify a clean build output directory
#endif
#ifndef AppVersion
  #error AppVersion must be specified
#endif

[Setup]
#ifdef WindowsVersion
VersionInfoVersion={#WindowsVersion}
VersionInfoProductVersion={#WindowsVersion}
VersionInfoTextVersion={#AppVersion}
VersionInfoProductTextVersion={#AppVersion}
#endif
AppId=G1NYU.TSUGI.KAI.Windows
AppName=TSUGI Kai
AppVersion={#AppVersion}
AppPublisher=TSUGI Kai
AppPublisherURL=https://github.com/G1NYU/TSUGI-KAI
AppSupportURL=https://github.com/G1NYU/TSUGI-KAI/issues
AppUpdatesURL=https://github.com/G1NYU/TSUGI-KAI/releases
DefaultDirName={autopf}\TSUGI Kai
DefaultGroupName=TSUGI Kai
DisableDirPage=no
DisableProgramGroupPage=yes
UsePreviousAppDir=yes
AllowRootDirectory=no
AllowUNCPath=no
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog commandline
UsePreviousPrivileges=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\current\Tsugi-Kai.exe
SetupIconFile=..\app\icons\tsugi.ico
; Use the native 100%-height wizard instead of its default 120% expansion.
; The 6.7.4 background hook is automatically disabled in High Contrast or /NOSTYLE.
WizardStyle=modern dark hidebevels
WizardSizePercent=105,100
WizardKeepAspectRatio=no
WizardBackColor=#181C23
WizardImageBackColor=#181C23
WizardSmallImageBackColor=#181C23
WizardSmallImageFile=setup-mark.bmp
WizardImageFile=setup-side.bmp
Compression=lzma2
SolidCompression=yes
OutputDir={#OutputDir}
OutputBaseFilename=Tsugi-Kai-windows-x64-setup
CloseApplications=yes
RestartApplications=no
SetupLogging=yes

[LangOptions]
DialogFontName=Segoe UI
DialogFontSize=9

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Files]
; User-approved @yura Tetris loader frame sequence (native bitmap, no browser).
Source: "tetris-frames.txt"; Flags: dontcopy
; Private process-local fonts for the interactive Setup wizard only. Keep the
; small entries first so ExtractTemporaryFile never decompresses the payload.
Source: "{#StageDir}\current\web\native-fonts\Onest-Regular.ttf"; Flags: dontcopy skipifsourcedoesntexist
Source: "{#StageDir}\current\web\native-fonts\Outfit-SemiBold.ttf"; Flags: dontcopy skipifsourcedoesntexist
Source: "{#StageDir}\current\*"; DestDir: "{app}\current"; Excludes: "\music-tools\*,\vault-tools\*,\media-tools\*,\reader-redo\*"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StageDir}\BUILD-INFO.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\.tsugi-kai-installed"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\README-INSTALL.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\current\music-tools\*"; DestDir: "{app}\current\music-tools"; Flags: ignoreversion recursesubdirs createallsubdirs solidbreak; Check: InstallToolBundle(0, 'music-tools')
Source: "{#StageDir}\current\vault-tools\*"; DestDir: "{app}\current\vault-tools"; Flags: ignoreversion recursesubdirs createallsubdirs solidbreak; Check: InstallToolBundle(1, 'vault-tools')
Source: "{#StageDir}\current\media-tools\*"; DestDir: "{app}\current\media-tools"; Flags: ignoreversion recursesubdirs createallsubdirs solidbreak; Check: InstallToolBundle(2, 'media-tools')
Source: "{#StageDir}\current\reader-redo\*"; DestDir: "{app}\current\reader-redo"; Flags: ignoreversion recursesubdirs createallsubdirs solidbreak skipifsourcedoesntexist; Check: InstallToolBundle(3, 'reader-redo')

[Icons]
Name: "{autoprograms}\TSUGI Kai\TSUGI Kai"; Filename: "{app}\current\Tsugi-Kai.exe"; WorkingDir: "{app}\current"; IconFilename: "{app}\current\Tsugi-Kai.exe"; IconIndex: 0; AppUserModelID: "G1NYU.TSUGI.KAI.Windows"
Name: "{autodesktop}\TSUGI Kai"; Filename: "{app}\current\Tsugi-Kai.exe"; WorkingDir: "{app}\current"; IconFilename: "{app}\current\Tsugi-Kai.exe"; IconIndex: 0; AppUserModelID: "G1NYU.TSUGI.KAI.Windows"; Tasks: desktopicon
Name: "{autoprograms}\TSUGI Kai\Uninstall TSUGI Kai"; Filename: "{uninstallexe}"

[Run]
Filename: "{app}\current\Tsugi-Kai.exe"; Description: "Launch TSUGI Kai"; Flags: nowait postinstall skipifsilent runasoriginaluser; Check: LaunchedManually

; All installed Reader runtimes and libraries are per-user and deliberately
; outside the application folder. Do not recursively delete user data.

[Code]
type
  TBundleFileInfo = record
    Attributes, CreateLow, CreateHigh, AccessLow, AccessHigh, WriteLow, WriteHigh,
    Serial, SizeHigh, SizeLow, Links, IndexHigh, IndexLow: Cardinal;
  end;

{ Native dark palette matching the app's reference: foreground pill/fill,
  muted rounded track, stage caption below. TColor uses BGR order. }
const
  SetupCanvasColor = $00231C18;  { #181C23 }
  SetupInkColor = $00CFE7F5;     { #F5E7CF }
  SetupTrackColor = $00483D36;   { #363D48 }
  SetupDoneColor = $00384724;    { #244738 }
  SetupDoneInkColor = $00EFFFEC; { #ECFFEF }

var
  PinnedBundleFiles: array of TFileStream;
  BundleDecision: array[0..3] of Integer;
  SetupProgress, SetupStageLabel, SetupFilename: TNewStaticText;
  SetupPill: TPanel;
  SetupTrack, SetupTetris: TBitmapImage;
  SetupTetrisFrames: TStringList;
  SetupTetrisFrame: Integer;
  SetupTetrisTimer: Longword;
  OriginalHeaderHeight, OriginalNotebookTop, OriginalNotebookHeight: Integer;
  LastSetupPercent: Integer;
  LastSetupFilename: String;
  SetupDone: Boolean;
  SetupMinimize, SetupClose: TNewButton;
  OnestRegistered, OutfitRegistered: Boolean;
  OnestPath, OutfitPath: String;

function AddPrivateFont(const Path: String; Flags: Cardinal; Reserved: Integer): Integer;
  external 'AddFontResourceExW@gdi32.dll stdcall';
function RemovePrivateFont(const Path: String; Flags: Cardinal; Reserved: Integer): Integer;
  external 'RemoveFontResourceExW@gdi32.dll stdcall';

function SetDwmWindowAttribute(Window: HWND; Attribute: Cardinal; var Value: Integer; Size: Cardinal): Integer;
  external 'DwmSetWindowAttribute@dwmapi.dll stdcall';

function CreateRoundRectRgn(X1, Y1, X2, Y2, RadiusX, RadiusY: Integer): THandle;
  external 'CreateRoundRectRgn@gdi32.dll stdcall';
function SetWindowRgn(Window: HWND; Region: THandle; Redraw: Integer): Integer;
  external 'SetWindowRgn@user32.dll stdcall';
function DeleteSetupRegion(Region: THandle): Integer;
  external 'DeleteObject@gdi32.dll stdcall';

procedure RoundSetupControl(Control: TWinControl);
var
  Region: THandle;
begin
  Region := CreateRoundRectRgn(0, 0, Control.Width + 1, Control.Height + 1, Control.Height, Control.Height);
  if Region <> 0 then begin
    { Windows owns the region if SetWindowRgn succeeds. }
    if SetWindowRgn(Control.Handle, Region, 1) = 0 then
      DeleteSetupRegion(Region);
  end;
end;

function ShowSetupWindow(Window: HWND; Command: Integer): Integer;
  external 'ShowWindow@user32.dll stdcall';

function WinFileAttributes(const Path: String): Cardinal;
  external 'GetFileAttributesW@kernel32.dll stdcall';
function WinFileInfo(Handle: THandle; var Info: TBundleFileInfo): Integer;
  external 'GetFileInformationByHandle@kernel32.dll stdcall';

function LaunchedManually: Boolean;
begin
  Result := ExpandConstant('{param:TSUGIUPDATER|0}') <> '1';
end;

procedure LoadSetupFonts;
begin
  { FR_PRIVATE scopes registration to Setup's process, never Windows or users. }
  try
    ExtractTemporaryFile('Onest-Regular.ttf');
    OnestPath := ExpandConstant('{tmp}\Onest-Regular.ttf');
    OnestRegistered := AddPrivateFont(OnestPath, $10, 0) > 0;
    if OnestRegistered then begin
      WizardForm.Font.Name := 'Onest';
      Log('TSUGI private font selected: Onest');
    end;
    ExtractTemporaryFile('Outfit-SemiBold.ttf');
    OutfitPath := ExpandConstant('{tmp}\Outfit-SemiBold.ttf');
    OutfitRegistered := AddPrivateFont(OutfitPath, $10, 0) > 0;
    if OutfitRegistered then begin
      WizardForm.PageNameLabel.Font.Name := 'Outfit SemiBold';
      WizardForm.PageNameLabel.Font.Style := [];
      Log('TSUGI private font selected: Outfit SemiBold');
    end;
  except
    Log('Optional TSUGI Setup fonts could not load; retaining the native font.');
  end;
end;

procedure MinimizeSetup(Sender: TObject);
begin
  ShowSetupWindow(WizardForm.Handle, 6);  { SW_MINIMIZE }
end;

procedure CloseSetup(Sender: TObject);
begin
  { Route through Inno's own cancellation and confirmation, never terminate Setup. }
  if WizardForm.CancelButton.Visible and WizardForm.CancelButton.Enabled then
    WizardForm.Close;
end;

function UseBrandedSetup: Boolean;
var
  I: Integer;
begin
  Result := False;
  if HighContrastActive or not IsDarkInstallMode then Exit;
  for I := 1 to ParamCount do
    if CompareText(ParamStr(I), '/NOSTYLE') = 0 then Exit;
  Result := True;
end;

procedure ReflowSetupHeader;
var
  Gutter, RowHeight, RowTop, HeaderHeight, Delta: Integer;
begin
  if not Assigned(SetupClose) then Exit;
  Gutter := WizardForm.InnerNotebook.Left;
  SetupClose.Left := WizardForm.MainPanel.ClientWidth - Gutter - SetupClose.Width;
  SetupMinimize.Left := SetupClose.Left - ScaleX(8) - SetupMinimize.Width;
  WizardForm.WizardSmallBitmapImage.Left := SetupMinimize.Left - ScaleX(8) - WizardForm.WizardSmallBitmapImage.Width;
  WizardForm.PageNameLabel.Left := Gutter;
  WizardForm.PageNameLabel.Width := WizardForm.WizardSmallBitmapImage.Left - Gutter - ScaleX(12);
  WizardForm.PageNameLabel.WordWrap := True;
  WizardForm.PageNameLabel.AdjustHeight;
  RowTop := ScaleY(8);
  RowHeight := WizardForm.WizardSmallBitmapImage.Height;
  if SetupClose.Height > RowHeight then RowHeight := SetupClose.Height;
  if WizardForm.PageNameLabel.Height > RowHeight then RowHeight := WizardForm.PageNameLabel.Height;
  WizardForm.PageNameLabel.Top := RowTop + (RowHeight - WizardForm.PageNameLabel.Height) div 2;
  WizardForm.WizardSmallBitmapImage.Top := RowTop + (RowHeight - WizardForm.WizardSmallBitmapImage.Height) div 2;
  SetupMinimize.Top := RowTop + (RowHeight - SetupMinimize.Height) div 2;
  SetupClose.Top := RowTop + (RowHeight - SetupClose.Height) div 2;
  { Description owns a full row; it must not wrap into the native button row. }
  WizardForm.PageDescriptionLabel.Left := Gutter;
  WizardForm.PageDescriptionLabel.Width := WizardForm.InnerNotebook.Width;
  WizardForm.PageDescriptionLabel.Top := RowTop + RowHeight + ScaleY(6);
  WizardForm.PageDescriptionLabel.WordWrap := True;
  WizardForm.PageDescriptionLabel.AdjustHeight;
  HeaderHeight := WizardForm.PageDescriptionLabel.Top + WizardForm.PageDescriptionLabel.Height + ScaleY(10);
  if HeaderHeight < OriginalHeaderHeight then HeaderHeight := OriginalHeaderHeight;
  Delta := HeaderHeight - OriginalHeaderHeight;
  WizardForm.MainPanel.Height := HeaderHeight;
  WizardForm.InnerNotebook.SetBounds(Gutter, OriginalNotebookTop + Delta,
    WizardForm.InnerNotebook.Width, OriginalNotebookHeight - Delta);
end;

{ Win32 timer follows the pinned Inno Setup 6.7.4 Examples/CodeDll.iss
  Longword ABI (the compiler targets 32-bit Setup, even in x64 install mode).
  It runs only while interactive Setup is on Installing. No sleep, download or game logic
  executes in the native UI thread. }
function SetSetupTimer(Window, ID, Interval, Callback: Longword): Longword;
  external 'SetTimer@user32.dll stdcall';
function KillSetupTimer(Window, ID: Longword): Integer;
  external 'KillTimer@user32.dll stdcall';
function SetupForegroundWindow: Longword;
  external 'GetForegroundWindow@user32.dll stdcall';
function SetupWindowMinimized(Window: HWND): Integer;
  external 'IsIconic@user32.dll stdcall';
function SetupAnimationPreference(Action, Param: Longword; var Enabled: Integer; Flags: Longword): Integer;
  external 'SystemParametersInfoW@user32.dll stdcall';

function TetrisColor(Value: Char): TColor;
begin
  { Exact sRGB conversions of the seven dark-mode OKLCH tokens in the supplied
    demo. Empty = foreground 10%; clear = foreground; dead = foreground 45%. }
  case Value of
    '1': Result := $00EED321; { #21D3EE }
    '2': Result := $0016CCFA; { #FACC16 }
    '3': Result := $00FA8BA7; { #A78BFA }
    '4': Result := $0080DE4A; { #4ADE80 }
    '5': Result := $007171F8; { #F87171 }
    '6': Result := $00FAA560; { #60A5FA }
    '7': Result := $003C92FB; { #FB923C }
    '8': Result := SetupInkColor;
    '9': Result := $0070777B;
    else Result := $0034302E;
  end;
end;

{ FillRect writes the entire exclusive rectangle. GDI Rectangle/RoundRect
  with psClear reserves the last edge and collapses 3px rounded cells. }
procedure FillSetupRect(Canvas: TCanvas; Left, Top, Right, Bottom: Integer; Color: TColor);
var
  Bounds: TRect;
begin
  if (Right <= Left) or (Bottom <= Top) then Exit;
  Bounds.Left := Left; Bounds.Top := Top;
  Bounds.Right := Right; Bounds.Bottom := Bottom;
  Canvas.Brush.Color := Color;
  Canvas.FillRect(Bounds);
end;

procedure PaintSetupTetris(Index: Integer);
var
  Frame: String;
  X, Y, Left, Top, Right, Bottom, RadiusX, RadiusY: Integer;
  Color: TColor;
begin
  if not Assigned(SetupTetrisFrames) or not Assigned(SetupTetris) then Exit;
  if (Index < 0) or (Index >= SetupTetrisFrames.Count) then Exit;
  Frame := SetupTetrisFrames[Index];
  if Length(Frame) <> 128 then Exit;
  FillSetupRect(SetupTetris.Bitmap.Canvas, 0, 0, SetupTetris.Width, SetupTetris.Height, SetupCanvasColor);
  for Y := 0 to 15 do
    for X := 0 to 7 do begin
      Left := ScaleX(X * 4); Top := ScaleY(Y * 4);
      Right := ScaleX(X * 4 + 3); Bottom := ScaleY(Y * 4 + 3);
      Color := TetrisColor(Frame[Y * 8 + X + 1]);
      RadiusX := ScaleX(1); RadiusY := ScaleY(1);
      if ((Right - Left) > 2 * RadiusX) and ((Bottom - Top) > 2 * RadiusY) then begin
        { Two overlapping spans keep the complete rounded cell center and
          leave only the four corners empty, even at 96 DPI. }
        FillSetupRect(SetupTetris.Bitmap.Canvas, Left + RadiusX, Top, Right - RadiusX, Bottom, Color);
        FillSetupRect(SetupTetris.Bitmap.Canvas, Left, Top + RadiusY, Right, Bottom - RadiusY, Color);
      end else FillSetupRect(SetupTetris.Bitmap.Canvas, Left, Top, Right, Bottom, Color);
    end;
  SetupTetris.Invalidate;
end;

procedure StopSetupTetris;
begin
  if SetupTetrisTimer <> 0 then begin
    KillSetupTimer(0, SetupTetrisTimer);
    SetupTetrisTimer := 0;
  end;
  if Assigned(SetupTetris) then SetupTetris.Visible := False;
end;

procedure SetupTetrisTick(Window, MessageID, TimerID, Time: Longword);
begin
  if (SetupTetrisTimer = 0) or (TimerID <> SetupTetrisTimer) or SetupDone then Exit;
  { Win32 BOOL is a 32-bit integer, not a Pascal Boolean in Inno 6. }
  if SetupWindowMinimized(WizardForm.Handle) <> 0 then Exit;
  if SetupForegroundWindow() <> Longword(WizardForm.Handle) then Exit;
  SetupTetrisFrame := (SetupTetrisFrame + 1) mod SetupTetrisFrames.Count;
  PaintSetupTetris(SetupTetrisFrame);
end;

procedure StartSetupTetris;
var
  Animation: Integer;
begin
  if not Assigned(SetupTetris) or not Assigned(SetupTetrisFrames) then Exit;
  if SetupTetrisFrames.Count = 0 then Exit;
  if SetupTetrisTimer <> 0 then Exit;
  SetupTetris.Visible := True;
  { SPI_GETCLIENTAREAANIMATION, respects Windows accessibility preference. }
  Animation := 0;
  if (SetupAnimationPreference($1042, 0, Animation, 0) = 0) or (Animation = 0) then begin
    PaintSetupTetris(Round(SetupTetrisFrames.Count * 0.55));
    Exit;
  end;
  SetupTetrisFrame := 0;
  PaintSetupTetris(SetupTetrisFrame);
  SetupTetrisTimer := SetSetupTimer(0, 0, 40, CreateCallback(@SetupTetrisTick));
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if Assigned(SetupClose) then begin
    ReflowSetupHeader;
    SetupClose.Enabled := WizardForm.CancelButton.Visible and WizardForm.CancelButton.Enabled;
    if CurPageID = wpSelectDir then
      WizardForm.ActiveControl := WizardForm.DirEdit
    else if CurPageID = wpSelectTasks then
      WizardForm.ActiveControl := WizardForm.TasksList
    else if (CurPageID = wpInstalling) and Assigned(SetupTrack) then begin
      { The original gauge is still updated by Setup. Only its paint is replaced. }
      WizardForm.ProgressGauge.Visible := False;
      SetupTrack.Visible := True;
      StartSetupTetris;
    end else StopSetupTetris;
  end;
end;

procedure AddSetupWindowControls;
begin
  OriginalHeaderHeight := WizardForm.MainPanel.Height;
  OriginalNotebookTop := WizardForm.InnerNotebook.Top;
  OriginalNotebookHeight := WizardForm.InnerNotebook.Height;
  WizardForm.PageNameLabel.Font.Size := 12;
  SetupMinimize := TNewButton.Create(WizardForm);
  SetupMinimize.Parent := WizardForm.MainPanel;
  SetupMinimize.Caption := 'Minimize';
  SetupMinimize.Width := ScaleX(72);
  SetupMinimize.Height := ScaleY(30);
  SetupMinimize.OnClick := @MinimizeSetup;
  SetupClose := TNewButton.Create(WizardForm);
  SetupClose.Parent := WizardForm.MainPanel;
  SetupClose.Caption := '× Close';
  SetupClose.Width := ScaleX(58);
  SetupClose.Height := ScaleY(30);
  SetupClose.OnClick := @CloseSetup;
  ReflowSetupHeader;
end;

procedure DrawSetupTrack(Percent: Integer);
var
  Width, Height, FillWidth, Diameter: Integer;
begin
  Width := SetupTrack.Width;
  Height := SetupTrack.Height;
  if (Width <= 0) or (Height <= 0) then Exit;
  FillWidth := Round(Width * Percent / 100.0);
  SetupTrack.Bitmap.AlphaFormat := afIgnored;
  SetupTrack.Bitmap.Width := Width;
  SetupTrack.Bitmap.Height := Height;
  SetupTrack.Bitmap.Canvas.Pen.Style := psClear;
  FillSetupRect(SetupTrack.Bitmap.Canvas, 0, 0, Width, Height, SetupCanvasColor);
  SetupTrack.Bitmap.Canvas.Brush.Color := SetupTrackColor;
  SetupTrack.Bitmap.Canvas.RoundRect(0, 0, Width, Height, Height, Height);
  if FillWidth > 0 then begin
    Diameter := Height;
    if FillWidth < Diameter then Diameter := FillWidth;
    SetupTrack.Bitmap.Canvas.Brush.Color := SetupInkColor;
    SetupTrack.Bitmap.Canvas.RoundRect(0, 0, FillWidth, Height, Diameter, Diameter);
  end;
  SetupTrack.Invalidate;
end;

procedure RenderSetupProgress(Percent: Integer; Done: Boolean);
var
  EndX, PillX, PillWidth, TextHeight: Integer;
begin
  if not Assigned(SetupPill) then Exit;
  if (LastSetupPercent = Percent) and (SetupDone = Done) then Exit;
  LastSetupPercent := Percent;
  SetupDone := Done;
  if Done then begin
    SetupProgress.Caption := 'Done';
    SetupPill.Color := SetupDoneColor;
    SetupProgress.Font.Color := SetupDoneInkColor;
  end else begin
    SetupProgress.Caption := 'Installing ' + IntToStr(Percent) + '%';
    SetupPill.Color := SetupInkColor;
    SetupProgress.Font.Color := SetupCanvasColor;
    DrawSetupTrack(Percent);
  end;
  SetupProgress.Color := SetupPill.Color;
  SetupTrack.Bitmap.Canvas.Font.Assign(SetupProgress.Font);
  PillWidth := SetupTrack.Bitmap.Canvas.TextWidth(SetupProgress.Caption) + ScaleX(20);
  TextHeight := SetupTrack.Bitmap.Canvas.TextHeight(SetupProgress.Caption) + ScaleY(2);
  EndX := Round(SetupTrack.Width * Percent / 100.0);
  { Match the supplied moving capsule: right edge meets the measured fill,
    flipping near zero and clamping both edges to the track. }
  PillX := EndX;
  if Percent >= 14 then PillX := EndX - PillWidth;
  if Done or (PillX < 0) then PillX := 0;
  if PillX + PillWidth > SetupTrack.Width then PillX := SetupTrack.Width - PillWidth;
  SetupPill.SetBounds(SetupTrack.Left + PillX, SetupTrack.Top - ScaleY(34), PillWidth, ScaleY(28));
  SetupProgress.SetBounds(0, (SetupPill.Height - TextHeight) div 2, PillWidth, TextHeight);
  RoundSetupControl(SetupPill);
  SetupTrack.Visible := not Done;
  SetupStageLabel.Visible := not Done;
end;

procedure AddSetupProgress;
var
  LoaderWidth, LoaderHeight, TextLeft, TextWidth: Integer;
begin
  { The reference demo is 8 columns × 16 rows, 3px cells with 1px gaps.
    Scale exact cell coordinates at the actual Windows DPI. The existing
    real status/path and measured progress remain separate and truthful. }
  LoaderWidth := ScaleX(31);
  LoaderHeight := ScaleY(63);
  try
    ExtractTemporaryFile('tetris-frames.txt');
    SetupTetrisFrames := TStringList.Create;
    SetupTetrisFrames.LoadFromFile(ExpandConstant('{tmp}\tetris-frames.txt'));
    if SetupTetrisFrames.Count > 0 then begin
      SetupTetris := TBitmapImage.Create(WizardForm);
      SetupTetris.Parent := WizardForm.InstallingPage;
      SetupTetris.AutoSize := False;
      SetupTetris.Stretch := False;
      SetupTetris.BackColor := SetupCanvasColor;
      SetupTetris.SetBounds(WizardForm.ProgressGauge.Left, ScaleY(10), LoaderWidth, LoaderHeight);
      SetupTetris.Bitmap.AlphaFormat := afIgnored;
      SetupTetris.Bitmap.Width := LoaderWidth;
      SetupTetris.Bitmap.Height := LoaderHeight;
      SetupTetris.Visible := False;
      TextLeft := SetupTetris.Left + LoaderWidth + ScaleX(20);
      TextWidth := WizardForm.ProgressGauge.Left + WizardForm.ProgressGauge.Width - TextLeft;
      WizardForm.StatusLabel.Left := TextLeft;
      WizardForm.StatusLabel.Width := TextWidth;
      WizardForm.FilenameLabel.Left := TextLeft;
      WizardForm.FilenameLabel.Width := TextWidth;
    end;
  except
    { A decorative asset must never stop installation. }
    Log('Optional Tetris loader could not be initialized.');
  end;
  { Give the real status and filename their own rows. Long names are shortened
    using the font's measured width rather than clipped into the next control. }
  WizardForm.StatusLabel.AutoSize := False;
  WizardForm.StatusLabel.Top := ScaleY(20);
  WizardForm.StatusLabel.Height := ScaleY(20);
  { Inno writes raw file names to its internal label asynchronously. Keep it
    as the source, not the visible control, so unshortened paths never flash. }
  SetupFilename := TNewStaticText.Create(WizardForm);
  SetupFilename.Parent := WizardForm.InstallingPage;
  SetupFilename.AutoSize := False;
  SetupFilename.WordWrap := False;
  SetupFilename.ShowAccelChar := False;
  SetupFilename.Font.Assign(WizardForm.FilenameLabel.Font);
  SetupFilename.SetBounds(WizardForm.FilenameLabel.Left,
    WizardForm.StatusLabel.Top + WizardForm.StatusLabel.Height + ScaleY(4),
    WizardForm.FilenameLabel.Width, ScaleY(20));
  SetupFilename.ShowHint := True;
  SetupFilename.Caption := '';
  WizardForm.FilenameLabel.Visible := False;
  LastSetupFilename := '';
  SetupTrack := TBitmapImage.Create(WizardForm);
  SetupTrack.Parent := WizardForm.InstallingPage;
  SetupTrack.AutoSize := False;
  SetupTrack.Stretch := False;
  SetupTrack.BackColor := SetupCanvasColor;
  SetupTrack.SetBounds(WizardForm.ProgressGauge.Left,
    SetupFilename.Top + SetupFilename.Height + ScaleY(58),
    WizardForm.ProgressGauge.Width, ScaleY(10));
  SetupPill := TPanel.Create(WizardForm);
  SetupPill.Parent := WizardForm.InstallingPage;
  SetupPill.BevelOuter := bvNone;
  SetupPill.ParentBackground := False;
  SetupPill.StyleElements := [];
  SetupProgress := TNewStaticText.Create(WizardForm);
  SetupProgress.Parent := SetupPill;
  SetupProgress.AutoSize := False;
  SetupProgress.Alignment := taCenter;
  SetupProgress.ShowAccelChar := False;
  SetupProgress.ParentBackground := False;
  SetupProgress.StyleElements := [];
  if OnestRegistered then SetupProgress.Font.Name := 'Onest';
  SetupProgress.Font.Size := 9;
  SetupProgress.Font.Style := [fsBold];
  SetupStageLabel := TNewStaticText.Create(WizardForm);
  SetupStageLabel.Parent := WizardForm.InstallingPage;
  SetupStageLabel.AutoSize := False;
  SetupStageLabel.Caption := 'INSTALL';
  SetupStageLabel.Font.Color := SetupInkColor;
  SetupStageLabel.Font.Style := [fsBold];
  SetupStageLabel.SetBounds(SetupTrack.Left, SetupTrack.Top + SetupTrack.Height + ScaleY(6),
    SetupTrack.Width, ScaleY(18));
  LastSetupPercent := -1;
  RenderSetupProgress(0, False);
  WizardForm.ProgressGauge.Visible := False;
end;

procedure InitializeWizard;
var
  CornerPreference, InitialTasksHeight, Delta: Integer;
begin
  { Keep Inno's ordinary folder, scope, navigation, Cancel and Finish controls.
    Conventional native controls stay intact in silent and accessibility mode. }
  if WizardSilent or not UseBrandedSetup then Exit;
  WizardForm.BorderStyle := bsNone;
  CornerPreference := 2;  { Windows 11 rounded window corners; older Windows ignores this attribute. }
  SetDwmWindowAttribute(WizardForm.Handle, 33, CornerPreference, 4);
  WizardForm.PageNameLabel.Font.Style := [fsBold];
  LoadSetupFonts;
  AddSetupWindowControls;
  { Inno measures this label before our private fonts are applied. Reflow it
    with the actual font and preserve the list's bottom, just as Inno does. }
  InitialTasksHeight := WizardForm.SelectTasksLabel.Height;
  WizardForm.SelectTasksLabel.WordWrap := True;
  WizardForm.SelectTasksLabel.AdjustHeight;
  if WizardForm.SelectTasksLabel.Height < InitialTasksHeight then
    WizardForm.SelectTasksLabel.Height := InitialTasksHeight;
  WizardForm.SelectTasksLabel.Height := WizardForm.SelectTasksLabel.Height + ScaleY(4);
  Delta := WizardForm.SelectTasksLabel.Height - InitialTasksHeight;
  WizardForm.TasksList.SetBounds(WizardForm.TasksList.Left, WizardForm.TasksList.Top + Delta,
    WizardForm.TasksList.Width, WizardForm.TasksList.Height - Delta);
  WizardForm.Bevel.Visible := False;
  WizardForm.Bevel1.Visible := False;
  AddSetupProgress;
end;

procedure UpdateSetupFilename;
var
  Filename, Display: String;
  Available: Integer;
begin
  if not Assigned(SetupFilename) or not Assigned(SetupTrack) then Exit;
  { The engine owns the source caption; our fixed-width label only receives a
    measured, safe display value. Keep the actual full path as the tooltip. }
  WizardForm.FilenameLabel.Visible := False;
  Filename := WizardForm.FilenameLabel.Caption;
  if Filename = LastSetupFilename then Exit;
  LastSetupFilename := Filename;
  SetupFilename.Hint := Filename;
  { Paths are not necessary for recognizing the file being installed.
    Keep the basename visible and the complete unmodified path in its hint.
    Reserve 20% for native font rasterization variation in addition to
    the existing optical gutter; the CI measures the actual control font. }
  Available := (SetupFilename.Width * 4) div 5 - ScaleX(12);
  if Available < 1 then begin SetupFilename.Caption := ''; Exit; end;
  Display := ExtractFileName(Filename);
  if Display = '' then Display := Filename;
  SetupTrack.Bitmap.Canvas.Font.Assign(SetupFilename.Font);
  if SetupTrack.Bitmap.Canvas.TextWidth(Display) > Available then begin
    while (Length(Display) > 0) and (SetupTrack.Bitmap.Canvas.TextWidth('...' + Display) > Available) do
      Delete(Display, 1, 1);
    if SetupTrack.Bitmap.Canvas.TextWidth('...' + Display) <= Available then
      Display := '...' + Display
    else Display := '';
  end;
  SetupFilename.Caption := Display;
end;

procedure CurInstallProgressChanged(CurProgress, MaxProgress: Integer);
var
  Percent: Integer;
begin
  if Assigned(SetupClose) then
    SetupClose.Enabled := WizardForm.CancelButton.Visible and WizardForm.CancelButton.Enabled;
  if Assigned(SetupTrack) and not SetupDone and (MaxProgress > 0) then begin
    UpdateSetupFilename;
    Percent := Round(100.0 * CurProgress / MaxProgress);
    if Percent < 0 then Percent := 0;
    if Percent > 100 then Percent := 100;
    WizardForm.ProgressGauge.Visible := False;
    RenderSetupProgress(Percent, False);
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  { A full file bar is not a completion signal while Setup still runs its
    other operations. Collapse only once the real post-install step starts. }
  if (CurStep = ssPostInstall) and Assigned(SetupTrack) then begin
    StopSetupTetris;
    RenderSetupProgress(100, True);
  end;
end;

function ContainsFiles(Directory: String): Boolean;
var
  Entry: TFindRec;
begin
  Result := False;
  if FindFirst(AddBackslash(Directory) + '*', Entry) then
  begin
    try
      repeat
        if (Entry.Name <> '.') and (Entry.Name <> '..') then
        begin
          Result := True;
          Break;
        end;
      until not FindNext(Entry);
    finally
      FindClose(Entry);
    end;
  end;
end;

function IsTsugiInstall(Directory: String): Boolean;
begin
  Result := FileExists(AddBackslash(Directory) + '.tsugi-kai-installed') and
    FileExists(AddBackslash(Directory) + 'BUILD-INFO.json') and
    FileExists(AddBackslash(Directory) + 'current\Tsugi-Kai.exe') and
    not FileExists(AddBackslash(Directory) + '.portable');
end;

function OrdinaryFilePath(Path: String): Boolean;
var
  Attributes: Cardinal;
  Parent: String;
begin
  Result := False;
  repeat
    Attributes := WinFileAttributes(Path);
    if (Attributes = $FFFFFFFF) or ((Attributes and $400) <> 0) then Exit;
    Parent := ExtractFileDir(Path);
    if (Parent = '') or (Parent = Path) then Break;
    Path := Parent;
  until False;
  Result := True;
end;

function CountSafeBundleFiles(Dir: String): Integer;
var
  Entry: TFindRec;
  ChildCount: Integer;
begin
  Result := 0;
  if not FindFirst(AddBackslash(Dir) + '*', Entry) then begin
    Result := -1;
    Exit;
  end;
  try
    repeat
      if (Entry.Name <> '.') and (Entry.Name <> '..') then begin
        if (Entry.Attributes and $400) <> 0 then begin
          Result := -1;
          Exit;
        end;
        if (Entry.Attributes and $10) = 0 then
          Result := Result + 1
        else begin
          ChildCount := CountSafeBundleFiles(AddBackslash(Dir) + Entry.Name);
          if ChildCount < 0 then begin
            Result := -1;
            Exit;
          end;
          Result := Result + ChildCount;
        end;
      end;
    until not FindNext(Entry);
  finally
    FindClose(Entry);
  end;
end;

function PinBundleFile(Dir, RelativePath, ExpectedHash: String): Boolean;
var
  Path: String;
  Stream: TFileStream;
  Info: TBundleFileInfo;
  Slot: Integer;
begin
  Result := False;
  Path := AddBackslash(Dir) + RelativePath;
  if not OrdinaryFilePath(Path) then Exit;
  { Open read-only, deny writes/deletion, and hash that same open stream. }
  Stream := TFileStream.Create(Path, $20);
  try
    if WinFileInfo(Stream.Handle, Info) = 0 then Exit;
    if (Info.Links <> 1) or ((Info.Attributes and $410) <> 0) then Exit;
    if CompareText(GetSHA256OfStream(Stream), ExpectedHash) <> 0 then Exit;
    if not OrdinaryFilePath(Path) then Exit;
    Slot := GetArrayLength(PinnedBundleFiles);
    SetArrayLength(PinnedBundleFiles, Slot + 1);
    PinnedBundleFiles[Slot] := Stream;
    Stream := nil;
    Result := True;
  finally
    if Assigned(Stream) then Stream.Free;
  end;
end;

#include AddBackslash(StageDir) + "tsugi-bundle-manifest.iss"

procedure ReleaseBundleFiles(First: Integer);
var
  Slot: Integer;
begin
  for Slot := First to GetArrayLength(PinnedBundleFiles) - 1 do PinnedBundleFiles[Slot].Free;
  SetArrayLength(PinnedBundleFiles, First);
end;

function InstallToolBundle(Index: Integer; Name: String): Boolean;
var
  Dir: String;
  First: Integer;
begin
  Result := True;
  { Only verified, per-user updater installs may reuse files. }
  if LaunchedManually or IsAdminInstallMode or not IsTsugiInstall(ExpandConstant('{app}')) then Exit;
  if BundleDecision[Index] <> 0 then begin
    Result := BundleDecision[Index] < 0;
    Exit;
  end;
  BundleDecision[Index] := -1;
  Dir := ExpandConstant('{app}\current\') + Name;
  if not OrdinaryFilePath(Dir) then Exit;
  First := GetArrayLength(PinnedBundleFiles);
  try
    if PinToolBundle(Index, Dir) then begin
      Log('Kept verified unchanged bundle: ' + Name);
      BundleDecision[Index] := 1;
      Result := False;
    end;
  except
    Log('Could not reuse tool bundle; installing packaged copy: ' + Name);
  end;
  if Result then ReleaseBundleFiles(First);
end;

procedure DeinitializeSetup;
begin
  StopSetupTetris;
  if Assigned(SetupTetrisFrames) then SetupTetrisFrames.Free;
  ReleaseBundleFiles(0);
  if OutfitRegistered then RemovePrivateFont(OutfitPath, $10, 0);
  if OnestRegistered then RemovePrivateFont(OnestPath, $10, 0);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Target, Previous: String;
begin
  Result := '';
  { Do not silently change the scope of an existing installation. }
  if (IsAdminInstallMode and RegKeyExists(HKCU64, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\G1NYU.TSUGI.KAI.Windows_is1')) or
     (not IsAdminInstallMode and RegKeyExists(HKLM64, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\G1NYU.TSUGI.KAI.Windows_is1')) then
  begin
    Result := 'TSUGI Kai is already installed in the other installation mode. Uninstall that copy first; your personal data will be preserved.';
    Exit;
  end;
  Target := ExpandConstant('{app}');
  Previous := GetPreviousData('InstallRoot', '');
  if FileExists(AddBackslash(Target) + '.tsugi-installed') or
     FileExists(AddBackslash(Target) + 'current\Tsugi.exe') then
  begin
    Result := 'This is a regular TSUGI installation. Choose a separate folder for TSUGI Kai.';
    Exit;
  end;
  if FileExists(AddBackslash(Target) + '.portable') then
  begin
    Result := 'This is a portable TSUGI Kai folder. Choose a separate installation folder to keep your existing data.';
    Exit;
  end;
  if (Previous <> '') and (CompareText(Previous, Target) <> 0) and IsTsugiInstall(Previous) then
  begin
    Result := 'TSUGI Kai is already installed elsewhere. Uninstall that copy before choosing another drive. Your personal data will be preserved.';
    Exit;
  end;
  if DirExists(Target) and ContainsFiles(Target) and not IsTsugiInstall(Target) then
    Result := 'Choose a new or empty folder, or your existing installed TSUGI Kai folder.';
end;

procedure RegisterPreviousData(PreviousDataKey: Integer);
begin
  SetPreviousData(PreviousDataKey, 'InstallRoot', ExpandConstant('{app}'));
end;

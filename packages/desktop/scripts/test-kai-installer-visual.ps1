# Native interactive installer evidence, on an isolated CI Windows account.
# Unlike the silent installer smoke, this drives the actual built Setup wizard.
param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$EvidenceDir
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_REPOSITORY -cne 'G1NYU/TSUGI-KAI') { throw 'Interactive installer proof requires the isolated Kai CI repository.' }
$setup = (Resolve-Path -LiteralPath $Installer).Path
$out = (New-Item -ItemType Directory -Force -Path $EvidenceDir).FullName
$root = Join-Path $env:RUNNER_TEMP ('kai-visual-install-' + [Guid]::NewGuid().ToString('N'))
$target = Join-Path $root 'TSUGI Kai'
$log = Join-Path $out 'interactive-setup.log'
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\G1NYU.TSUGI.KAI.Windows_is1'
$otherRegistry = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\G1NYU.TSUGI.KAI.Windows_is1'
if ((Test-Path $registry) -or (Test-Path $otherRegistry)) { throw 'Interactive proof requires a clean CI installation.' }
New-Item -ItemType Directory -Path $root | Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class KaiSetupVisual {
    [StructLayout(LayoutKind.Sequential)] public struct RECT {
        public int Left,Top,Right,Bottom;
        public int Width { get { return Right-Left; } }
        public int Height { get { return Bottom-Top; } }
    }
    public sealed class Item {
        public IntPtr Handle, Parent;
        public uint Pid;
        public RECT Bounds;
        public string Text, Class;
        public bool Enabled;
    }
    delegate bool EnumProc(IntPtr hwnd,IntPtr data);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f,IntPtr data);
    [DllImport("user32")] static extern bool EnumChildWindows(IntPtr parent,EnumProc f,IntPtr data);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32")] static extern bool IsWindowEnabled(IntPtr hwnd);
    [DllImport("user32")] public static extern bool GetWindowRect(IntPtr hwnd,out RECT rect);
    [DllImport("user32")] public static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32")] static extern IntPtr GetParent(IntPtr hwnd);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
    [DllImport("user32",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,StringBuilder text,int n);
    [DllImport("user32",CharSet=CharSet.Unicode,EntryPoint="SendMessageTimeoutW")] static extern IntPtr ReadMessage(IntPtr hwnd,uint msg,UIntPtr wp,StringBuilder lp,uint flags,uint timeout,out UIntPtr result);
    [DllImport("user32",EntryPoint="SendMessageTimeoutW")] static extern IntPtr ReadValue(IntPtr hwnd,uint msg,UIntPtr wp,IntPtr lp,uint flags,uint timeout,out IntPtr result);
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr hwnd);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr hwnd,IntPtr dc);
    [DllImport("gdi32")] static extern IntPtr SelectObject(IntPtr dc,IntPtr obj);
    [DllImport("user32",CharSet=CharSet.Unicode)] static extern int DrawText(IntPtr dc,string text,int len,ref RECT rect,uint format);
    [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] public static extern bool SetProcessDPIAware();
    [DllImport("user32",EntryPoint="SystemParametersInfoW")] static extern bool SystemParametersInfo(uint action,uint param,[MarshalAs(UnmanagedType.Bool)] out bool value,uint flags);
    public static bool ClientAreaAnimationEnabled() {
        bool enabled;
        return SystemParametersInfo(0x1042,0,out enabled,0) && enabled;
    }

    [DllImport("user32")] public static extern bool PostMessage(IntPtr hwnd,uint msg,IntPtr wp,IntPtr lp);
    static Item Describe(IntPtr hwnd) {
        var cls = new StringBuilder(128);
        GetClassName(hwnd,cls,cls.Capacity);
        var text = new StringBuilder(1024);
        UIntPtr ignored;
        ReadMessage(hwnd,0x000D,new UIntPtr((uint)text.Capacity),text,2,100,out ignored);
        uint pid;
        GetWindowThreadProcessId(hwnd,out pid);
        RECT rect;
        GetWindowRect(hwnd,out rect);
        return new Item { Handle=hwnd,Parent=GetParent(hwnd),Pid=pid,Bounds=rect,
            Text=text.ToString(),Class=cls.ToString(),Enabled=IsWindowEnabled(hwnd) };
    }
    public static Item[] Wizards() {
        var items=new List<Item>();
        EnumWindows((hwnd,unused)=>{
            if (!IsWindowVisible(hwnd)) return true;
            var cls=new StringBuilder(128);
            GetClassName(hwnd,cls,cls.Capacity);
            if (cls.ToString()=="TWizardForm") items.Add(Describe(hwnd));
            return true;
        },IntPtr.Zero);
        return items.ToArray();
    }
    public static Item[] Children(IntPtr parent) {
        var items=new List<Item>();
        EnumChildWindows(parent,(hwnd,unused)=>{
            if(IsWindowVisible(hwnd)) items.Add(Describe(hwnd));
            return true;
        },IntPtr.Zero);
        return items.ToArray();
    }
    public static RECT Bounds(IntPtr hwnd) {
        RECT rect;
        if(!GetWindowRect(hwnd,out rect)) throw new InvalidOperationException("Window bounds unavailable.");
        return rect;
    }
    public static RECT TextBounds(Item item,bool wrap) {
        IntPtr font;
        if(ReadValue(item.Handle,0x0031,UIntPtr.Zero,IntPtr.Zero,2,100,out font)==IntPtr.Zero || font==IntPtr.Zero)
            throw new InvalidOperationException("Cannot measure the actual control font.");
        IntPtr dc=GetDC(item.Handle);
        if(dc==IntPtr.Zero) throw new InvalidOperationException("Cannot measure the actual control.");
        IntPtr previous=SelectObject(dc,font);
        try {
            RECT rect=new RECT { Right=wrap?item.Bounds.Width:0 };
            DrawText(dc,item.Text,item.Text.Length,ref rect,0x400|0x800|(wrap?0x10u:0x20u));
            return rect;
        } finally { SelectObject(dc,previous); ReleaseDC(item.Handle,dc); }
    }
    public static int Checked(IntPtr hwnd) {
        IntPtr result;
        if(ReadValue(hwnd,0x00F0,UIntPtr.Zero,IntPtr.Zero,2,100,out result)==IntPtr.Zero)
            throw new InvalidOperationException("Checkbox state unavailable.");
        return result.ToInt32();
    }
}
'@
[void][KaiSetupVisual]::SetProcessDPIAware()
function Assert([bool]$Condition,[string]$Message) {
    if (-not $Condition) { throw $Message }
}
function Save-InstallerDiagnostic($wizard) {
    if ([KaiSetupVisual]::GetForegroundWindow() -ne $wizard.Handle) { return }
    $bounds=[KaiSetupVisual]::Bounds($wizard.Handle)
    if ($bounds.Width -le 0 -or $bounds.Height -le 0) { return }
    $raw=[Drawing.Bitmap]::new($bounds.Width,$bounds.Height)
    try {
        $graphics=[Drawing.Graphics]::FromImage($raw)
        try {$graphics.CopyFromScreen($bounds.Left,$bounds.Top,0,0,$raw.Size)} finally {$graphics.Dispose()}
        if ([KaiSetupVisual]::GetForegroundWindow() -eq $wizard.Handle) {
            $raw.Save((Join-Path $out 'kai-installer-diagnostic.png'),[Drawing.Imaging.ImageFormat]::Png)
        }
    } finally {$raw.Dispose()}
}
function Save-InstallerEvidence($wizard,$controls,$percent) {
    if ([KaiSetupVisual]::GetForegroundWindow() -ne $wizard.Handle) {
        [void][KaiSetupVisual]::SetForegroundWindow($wizard.Handle)
        return $false
    }
    # Preserve a real visible frame before geometry assertions so a failing
    # measurement cannot leave the artifact with only a setup log.
    Save-InstallerDiagnostic $wizard

    $caption = @($controls | Where-Object Text -ceq "Installing $percent%")
    $title = @($controls | Where-Object Text -ceq 'Installing')
    $description = @($controls | Where-Object Text -like 'Please wait while Setup installs TSUGI Kai*')
    $minimize = @($controls | Where-Object Text -ceq 'Minimize')
    $close = @($controls | Where-Object Text -like '* Close')
    $stage = @($controls | Where-Object Text -ceq 'INSTALL')
    $cancel = @($controls | Where-Object { $_.Text.Replace('&','') -ceq 'Cancel' })
    if ($caption.Count -ne 1 -or $title.Count -ne 1 -or $description.Count -ne 1 -or
        $minimize.Count -ne 1 -or $close.Count -ne 1 -or $stage.Count -ne 1 -or $cancel.Count -ne 1) { return $false }
    $dpi=[KaiSetupVisual]::GetDpiForWindow($wizard.Handle)
    if ($dpi -lt 96) { throw "Cannot measure installer DPI: $dpi." }
    $scale=$dpi/96.0
    $title=$title[0];$description=$description[0];$caption=$caption[0];$stage=$stage[0]
    $header=$title.Bounds;$desc=$description.Bounds;$pill=[KaiSetupVisual]::Bounds($caption.Parent)
    $min=$minimize[0].Bounds;$exit=$close[0].Bounds;$bottom=$cancel[0].Bounds
    $window=[KaiSetupVisual]::Bounds($wizard.Handle)
    Assert ([Math]::Abs($header.Left-$desc.Left) -le 2 -and [Math]::Abs($desc.Left-$stage.Bounds.Left) -le 2) 'Installer header and progress gutters differ.'
    Assert ($desc.Top -ge ([Math]::Max($header.Bottom,[Math]::Max($min.Bottom,$exit.Bottom))+[Math]::Round(4*$scale))) 'Installer description overlaps the upper control row.'
    Assert ($desc.Height -ge ([KaiSetupVisual]::TextBounds($description,$true)).Height) 'Installer description is vertically clipped.'
    Assert ($header.Height -ge ([KaiSetupVisual]::TextBounds($title,$true)).Height) 'Installer title is vertically clipped.'
    Assert ($caption.Bounds.Height -ge ([KaiSetupVisual]::TextBounds($caption,$false)).Height -and $caption.Bounds.Top -ge $pill.Top -and $caption.Bounds.Bottom -le $pill.Bottom) 'Progress caption is clipped.'
    Assert ($min.Right -le $exit.Left -and $exit.Right -lt $window.Right -and $bottom.Bottom -lt $window.Bottom) 'Installer window controls overlap or clip.'
    $rows=@($controls | Where-Object { $_.Parent -eq $stage.Parent -and $_.Text -and $_.Bounds.Top -lt $pill.Top } | Sort-Object { $_.Bounds.Top })
    if ($rows.Count -ne 2) { return $false }
    $status=$rows[0];$filename=$rows[1]
    Assert ($status.Bounds.Top -gt $desc.Bottom -and $filename.Bounds.Top -ge $status.Bounds.Bottom+[Math]::Round(3*$scale) -and $pill.Top -ge $filename.Bounds.Bottom+[Math]::Round(8*$scale)) 'Installer status/path/capsule overlap.'
    foreach ($row in $rows) {
        $textBounds=[KaiSetupVisual]::TextBounds($row,$false)
        Assert ($row.Bounds.Height -ge $textBounds.Height -and $row.Bounds.Width -ge $textBounds.Width) "Installer status or filename is clipped: '$($row.Text)' bounds=$($row.Bounds.Width)x$($row.Bounds.Height), measured=$($textBounds.Width)x$($textBounds.Height)."
    }
    $trackLeft=$stage.Bounds.Left;$trackWidth=$stage.Bounds.Width
    # The bitmap is non-windowed; its actual painted rectangle lies between
    # the native capsule and stage caption. Sample its screenshot pixels.
    $trackTop=$pill.Bottom+[int][Math]::Round(6*$scale)
    $trackBottom=$stage.Bounds.Top-[int][Math]::Round(6*$scale)
    Assert ($trackBottom-$trackTop -ge 7*$scale -and $trackBottom-$trackTop -le 14*$scale -and $stage.Bounds.Bottom -lt $bottom.Top) 'Installer progress row has invalid vertical geometry.'
    $end=[int][Math]::Round($trackWidth*$percent/100.0)
    $expectedPillX=[Math]::Max(0,[Math]::Min($trackWidth-$pill.Width,$end-$pill.Width))
    # Setup may advance while child windows are being enumerated. Only accept
    # a stable measured frame with the exact current label and capsule anchor.
    if ([Math]::Abs($pill.Left-$trackLeft-$expectedPillX) -gt [Math]::Max(2,2*$scale)) { return $false }
    Assert ($pill.Left -ge $trackLeft -and $pill.Right -le $trackLeft+$trackWidth) 'Progress pill exceeds track bounds.'
    if ([KaiSetupVisual]::GetForegroundWindow() -ne $wizard.Handle) { [void][KaiSetupVisual]::SetForegroundWindow($wizard.Handle); return $false }
    $image=[Drawing.Bitmap]::new($window.Width,$window.Height)
    try {
        $graphics=[Drawing.Graphics]::FromImage($image)
        try { $graphics.CopyFromScreen($window.Left,$window.Top,0,0,$image.Size) } finally { $graphics.Dispose() }
        $after=@([KaiSetupVisual]::Children($wizard.Handle) | Where-Object Text -ceq "Installing $percent%")
        if ($after.Count -ne 1 -or $after[0].Bounds.Left -ne $caption.Bounds.Left -or [KaiSetupVisual]::GetForegroundWindow() -ne $wizard.Handle) { return $false }
        # Preserve this actual stable frame on failure, without calling it a pass.
        $diagnostic=Join-Path $out 'kai-installer-diagnostic.png'
        $image.Save($diagnostic,[Drawing.Imaging.ImageFormat]::Png)
        function Sample([int]$x,[int]$y) { return $image.GetPixel($x-$window.Left,$y-$window.Top) }
        function NearColor($pixel,[int]$r,[int]$g,[int]$b) { return ([Math]::Abs($pixel.R-$r)+[Math]::Abs($pixel.G-$g)+[Math]::Abs($pixel.B-$b)) -le 15 }
        # Decode the actual native 8x16 loader at its cell centers, including
        # exact demo palette. It is decorative; percentage is still measured
        # from Setup, never inferred from the board.
        $boardLeft=$trackLeft
        $boardTop=$status.Bounds.Top-[int][Math]::Round(10*$scale)
        $palette=@('2E3034','21D3EE','FACC16','A78BFA','4ADE80','F87171','60A5FA','FB923C','F5E7CF','7B7770')
        function Decode-Board([Drawing.Bitmap]$frame) {
            $cells=@()
            for ($row=0;$row -lt 16;$row++) {
                for ($col=0;$col -lt 8;$col++) {
                    $x=$boardLeft+[int][Math]::Floor(($col*4+1.5)*$scale)-$window.Left
                    $y=$boardTop+[int][Math]::Floor(($row*4+1.5)*$scale)-$window.Top
                    $cell=$frame.GetPixel($x,$y)
                    $matching=@($palette | Where-Object {
                        $r=[Convert]::ToInt32($_.Substring(0,2),16);$g=[Convert]::ToInt32($_.Substring(2,2),16);$b=[Convert]::ToInt32($_.Substring(4,2),16)
                        NearColor $cell $r $g $b
                    })
                    if ($matching.Count -eq 0) {
                        Write-Host "Tetris grid mismatch at row=$row col=$col pixel=($x,$y) RGB=$($cell.R),$($cell.G),$($cell.B) DPI=$dpi"
                        return $null
                    }
                    $cells += $matching[0]
                }
            }
            return $cells
        }
        $boardCells=@(Decode-Board $image)
        Assert ($boardCells.Count -eq 128 -and $null -ne $boardCells[0]) 'Native Tetris grid has an unexpected cell color.'
        # The old GDI Rectangle clear left an unpainted white right/bottom
        # edge on both bitmap controls; check the actual foreground pixels.
        $boardBottom=$boardTop+[int][Math]::Round(63*$scale)-1
        $boardRight=$boardLeft+[int][Math]::Round(31*$scale)-1
        $trackRight=$trackLeft+$trackWidth-1
        $trackLastRow=$trackBottom-1
        foreach ($point in @(@($boardLeft,$boardBottom),@($boardRight,$boardTop),@($boardRight,$boardBottom),@($trackLeft,$trackLastRow),@($trackRight,$trackLastRow),@($trackRight,$trackTop))) {
            $edge=Sample $point[0] $point[1]
            Assert (-not (NearColor $edge 255 255 255)) "Unexpected white bitmap edge at $($point -join ','): $edge"
        }
        Assert ($status.Bounds.Left-$boardLeft -ge [int][Math]::Round(47*$scale)) 'Tetris board overlaps installation status.'
        Assert ($boardTop+[int][Math]::Round(63*$scale) -lt $pill.Top) 'Tetris board overlaps measured progress.'
        if (@($boardCells | Where-Object { $_ -ne '2E3034' }).Count -eq 0) { return $false }
        $trackY=[int](($trackTop+$trackBottom)/2)
        $filled=Sample ($trackLeft+[int]($trackWidth*.10)) $trackY
        $unfilled=Sample ($trackLeft+[int]($trackWidth*.95)) $trackY
        $pillPixel=Sample ($pill.Left+[int][Math]::Round(6*$scale)) ([int](($pill.Top+$pill.Bottom)/2))
        Assert (NearColor $filled 245 231 207) "Installer still shows the wrong fill material: $filled"
        Assert (NearColor $unfilled 54 61 72) "Installer track material mismatch: $unfilled"
        Assert (NearColor $pillPixel 245 231 207) "Installer pill material mismatch: $pillPixel"
        $motionEnabled=[KaiSetupVisual]::ClientAreaAnimationEnabled()
        $secondBoard=$null
        $motionElapsed=0
        if ($motionEnabled) {
            # Poll the actual live Setup window, not a reconstruction; no wait
            # runs in Setup. Require a second distinct, fully decoded nonempty
            # frame in the same foreground Installing window within 800ms.
            $motionClock=[Diagnostics.Stopwatch]::StartNew()
            while ($motionClock.ElapsedMilliseconds -lt 800) {
                Start-Sleep -Milliseconds 80
                if ([KaiSetupVisual]::GetForegroundWindow() -ne $wizard.Handle -or -not [KaiSetupVisual]::IsWindowVisible($stage.Handle)) { return $false }
                $current=[KaiSetupVisual]::Bounds($wizard.Handle)
                if ($current.Left -ne $window.Left -or $current.Top -ne $window.Top -or $current.Width -ne $window.Width -or $current.Height -ne $window.Height) { return $false }
                $motionImage=[Drawing.Bitmap]::new($window.Width,$window.Height)
                try {
                    $capture=[Drawing.Graphics]::FromImage($motionImage)
                    try {$capture.CopyFromScreen($window.Left,$window.Top,0,0,$motionImage.Size)} finally {$capture.Dispose()}
                    if ([KaiSetupVisual]::GetForegroundWindow() -ne $wizard.Handle -or -not [KaiSetupVisual]::IsWindowVisible($stage.Handle)) { return $false }
                    $candidate=@(Decode-Board $motionImage)
                    if ($candidate.Count -ne 128 -or @($candidate | Where-Object { $_ -ne '2E3034' }).Count -eq 0) { continue }
                    if (($candidate -join ',') -ne ($boardCells -join ',')) {
                        $secondBoard=$candidate
                        $motionElapsed=$motionClock.ElapsedMilliseconds
                        $motionImage.Save((Join-Path $out 'kai-installer-tetris-motion.png'),[Drawing.Imaging.ImageFormat]::Png)
                        break
                    }
                } finally {$motionImage.Dispose()}
            }
            Assert ($null -ne $secondBoard) 'Windows motion is enabled, but the live Tetris board did not change in 800ms.'
        } else {
            Write-Host 'Windows client-area animation is disabled or unavailable; verified the reduced-motion still board.'
        }
        $image.Save((Join-Path $out 'kai-installer-actual-installing.png'),[Drawing.Imaging.ImageFormat]::Png)
        $evidence=[ordered]@{
            sourceCommit=$env:GITHUB_SHA
            installerSha256=(Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
            actualInteractiveInstaller=$true
            dpi=$dpi; width=$window.Width; height=$window.Height; percent=$percent
            title=$header; description=$desc; minimize=$min; close=$exit; cancel=$bottom
            status=$status.Bounds; filename=$filename.Bounds; capsule=$pill; stage=$stage.Bounds
            track=@{left=$trackLeft;top=$trackTop;width=$trackWidth;height=$trackBottom-$trackTop}
            fillSample=$filled.ToArgb(); trackSample=$unfilled.ToArgb(); pillSample=$pillPixel.ToArgb()
            tetris=@{columns=8;rows=16;cellSize=3;gap=1;paletteCells=$boardCells;left=$boardLeft;top=$boardTop;clientAreaAnimationEnabled=$motionEnabled;secondPaletteCells=$secondBoard;motionElapsedMs=$motionElapsed;motionScreenshot=if($motionEnabled){'kai-installer-tetris-motion.png'}else{$null}}
            screenshot='kai-installer-actual-installing.png'
        }
        $evidence | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $out 'INSTALLER-VISUAL-INFO.json') -Encoding utf8
        Remove-Item -LiteralPath $diagnostic -Force
        Write-Host "PASS: actual interactive Setup at $dpi DPI, $($window.Width)x$($window.Height), $percent%, unclipped header, native controls and exact foreground progress material."
        return $true
    } finally { $image.Dispose() }
}
$process=$null
$wizard=$null
$captured=$false
$observedPercent=[Collections.Generic.HashSet[int]]::new()
$sampleAttempts=0
$captureFailure=$null
$primaryFailure=$null
$cleanupFailure=$null
try {
    Assert (@([KaiSetupVisual]::Wizards()).Count -eq 0) 'Another installer is already running on the CI desktop.'
    # The existing updater flag only suppresses the post-install application
    # launch here; this is a fresh target and still runs the interactive wizard.
    $setupArgs = '/CURRENTUSER /SP- /NORESTART /TSUGIUPDATER=1 /TASKS=desktopicon /DIR="' + $target + '" /LOG="' + $log + '"'
    $process=Start-Process -FilePath $setup -ArgumentList $setupArgs -PassThru
    $deadline=[DateTime]::UtcNow.AddMinutes(3)
    $lastAction=[DateTime]::MinValue
    while ([DateTime]::UtcNow -lt $deadline) {
        $process.Refresh()
        if ($process.HasExited) { break }
        $wizards=@([KaiSetupVisual]::Wizards() | Where-Object Text -like '*TSUGI Kai*')
        if ($wizards.Count -eq 1) {
            $wizard=$wizards[0]
            $controls=@([KaiSetupVisual]::Children($wizard.Handle))
            if (-not $captured -and $null -eq $captureFailure) {
                $active=@($controls | Where-Object Text -match '^Installing (\d+)%$')
                if ($active.Count -eq 1 -and $active[0].Text -match '^Installing (\d+)%$') {
                    $percent=[int]$Matches[1]
                    [void]$observedPercent.Add($percent)
                    if ($percent -ge 25 -and $percent -le 85) {
                        try {
                            $sampleAttempts++
                            $captured=Save-InstallerEvidence $wizard $controls $percent
                        }
                        catch {
                            $captureFailure=$_
                            # Keep driving the real install/Finish flow. Never
                            # start an uninstaller against a half-written tree.
                            Write-Warning "Installer visual assertion failed: $($_.Exception.Message)"
                            ($_ | Out-String) | Set-Content -LiteralPath (Join-Path $out 'INSTALLER-VISUAL-FAILURE.txt') -Encoding utf8
                        }
                    }
                }
            }
            if (([DateTime]::UtcNow-$lastAction).TotalMilliseconds -gt 700) {
                $finish=@($controls | Where-Object { $_.Enabled -and $_.Text.Replace('&','') -ceq 'Finish' })
                if ($finish.Count -eq 1) {
                    # Never launch a user-profile app as part of this installer test.
                    foreach($checkbox in @($controls | Where-Object { $_.Text.Replace('&','') -like 'Launch TSUGI Kai*' })) {
                        if ([KaiSetupVisual]::Checked($checkbox.Handle) -eq 1) {
                            [void][KaiSetupVisual]::PostMessage($checkbox.Handle,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)
                            $lastAction=[DateTime]::UtcNow
                            continue
                        }
                    }
                    if (([DateTime]::UtcNow-$lastAction).TotalMilliseconds -gt 700) {
                        [void][KaiSetupVisual]::SetForegroundWindow($wizard.Handle)
                        [void][KaiSetupVisual]::PostMessage($finish[0].Handle,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)
                        $lastAction=[DateTime]::UtcNow
                    }
                } else {
                    $next=@($controls | Where-Object { $_.Enabled -and $_.Text.Replace('&','') -match '^(Next\s*>?|Install)$' })
                    if ($next.Count -eq 1) {
                        [void][KaiSetupVisual]::SetForegroundWindow($wizard.Handle)
                        [void][KaiSetupVisual]::PostMessage($next[0].Handle,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)
                        $lastAction=[DateTime]::UtcNow
                    }
                }
            }
        }
        Start-Sleep -Milliseconds 50
    }
    $process.Refresh()
    Assert ($process.HasExited -and $process.ExitCode -eq 0) 'Actual interactive installer did not complete successfully.'
    if ($null -ne $captureFailure) { throw $captureFailure }
    Assert $captured "No real intermediate installer frame was captured; refusing fabricated visual proof. Observed progress: $(@($observedPercent | Sort-Object) -join ','); capture attempts: $sampleAttempts."
    Assert (Test-Path -LiteralPath (Join-Path $target 'current/Tsugi-Kai.exe') -PathType Leaf) 'Interactive Setup did not write the application.'
} catch {
    $primaryFailure=if ($null -ne $captureFailure) {$captureFailure} else {$_}
    ($primaryFailure | Out-String) | Set-Content -LiteralPath (Join-Path $out 'INSTALLER-PRIMARY-FAILURE.txt') -Encoding utf8
    if ($null -ne $captureFailure -and $_.Exception.Message -ne $captureFailure.Exception.Message) {
        ($_ | Out-String) | Set-Content -LiteralPath (Join-Path $out 'INSTALLER-TERMINAL-FAILURE.txt') -Encoding utf8
    }
    Write-Warning "Installer test failed: $($primaryFailure.Exception.Message)"
} finally {
    try {
        # Capture/assert failures are deferred until the ordinary installer
        # closes. For a real setup timeout, request close first. Never start
        # uninstall while either the bootstrap or actual wizard is running.
        if ($process -and -not $process.HasExited) {
            if ($wizard -and [KaiSetupVisual]::IsWindowVisible($wizard.Handle)) {
                Save-InstallerDiagnostic $wizard
                [void][KaiSetupVisual]::PostMessage($wizard.Handle,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)
            }
            if (-not $process.WaitForExit(20000)) {
                if ($wizard -and [KaiSetupVisual]::IsWindowVisible($wizard.Handle)) {
                    Stop-Process -Id $wizard.Pid -ErrorAction SilentlyContinue -Force
                }
                if (-not $process.WaitForExit(5000)) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue -Force }
                Assert ($process.WaitForExit(5000)) 'Controlled installer process did not exit; unsafe to uninstall.'
            }
        }
        if ($wizard -and [KaiSetupVisual]::IsWindowVisible($wizard.Handle)) {
            throw 'Controlled installer wizard is still alive; unsafe to uninstall.'
        }
        # The partially created uninstaller is not trustworthy until setup
        # registered the new install. If no registration exists, remove only
        # the known isolated test target; otherwise demand successful uninstall.
        if ((Test-Path $registry) -or (Test-Path $otherRegistry)) {
            $uninstaller=@(Get-ChildItem -LiteralPath $target -Filter 'unins*.exe' -File -ErrorAction SilentlyContinue)
            Assert ($uninstaller.Count -eq 1) 'Interactive test registered an install but no unique uninstaller was found.'
            $uninstallLog=Join-Path $out 'interactive-uninstall.log'
            $uninstallArgs='/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG="' + $uninstallLog + '"'
            $result=Start-Process -FilePath $uninstaller[0].FullName -ArgumentList $uninstallArgs -PassThru -Wait
            Assert ($result.ExitCode -eq 0) "Interactive test uninstaller failed, exit $($result.ExitCode)."
        }
        Assert (-not (Test-Path $registry) -and -not (Test-Path $otherRegistry)) 'Interactive installer test left an installation registered.'
        if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
    } catch {
        $cleanupFailure=$_
        ($_ | Out-String) | Set-Content -LiteralPath (Join-Path $out 'INSTALLER-CLEANUP-FAILURE.txt') -Encoding utf8
        Write-Warning "Installer cleanup failed: $($_.Exception.Message)"
    }
}
if ($null -ne $primaryFailure) { throw $primaryFailure }
if ($null -ne $cleanupFailure) { throw $cleanupFailure }

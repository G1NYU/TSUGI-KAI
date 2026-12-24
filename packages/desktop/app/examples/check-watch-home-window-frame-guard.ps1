param([Parameter(Mandatory)][string]$Probe,[Parameter(Mandatory)][string]$Destination,[string]$Exercise,
    [int]$RestoredWidth,[int]$RestoredHeight,[int]$MaximizedWidth,[int]$MaximizedHeight,[string]$BenchmarkRevision)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Motion capture requires the isolated Actions runner desktop.' }
$standardBenchmark = $env:TSUGI_STANDARD_RESIZE_BENCHMARK -eq '1'
if ($standardBenchmark -and (-not $Exercise -or $BenchmarkRevision -notmatch '^[0-9a-f]{40}$' -or
    $env:TSUGI_WINDOW_ENABLE_FRAME_GUARD -eq '1' -or $env:TSUGI_REPLAY_DIRECT_ONLY -eq '1')) {
    throw 'The benchmark needs isolated fixture exercise, exact source revision and standard resize only.'
}
Add-Type -AssemblyName System.Windows.Forms,System.Drawing.Common

Add-Type @'
using System.Runtime.InteropServices;
using System.Text;
using System.Collections.Generic;
public static class WindowAnimationSetting {
    [StructLayout(LayoutKind.Sequential)] public struct Value { public uint Size; public int Enabled; }
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left,Top,Right,Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int X,Y; }
    [DllImport("user32.dll")] public static extern bool ClientToScreen(System.IntPtr window,ref Point point);
    [DllImport("dwmapi.dll",EntryPoint="DwmGetWindowAttribute")]
    private static extern int DwmGetBounds(System.IntPtr window,uint attribute,out Rect bounds,uint size);
    public static Rect NativeCaptionPoint(System.IntPtr window) {
        Rect bounds, frame;
        if(DwmGetBounds(window,5,out bounds,16)!=0 || !GetWindowRect(window,out frame)) return new Rect();
        bounds.Left+=frame.Left; bounds.Right+=frame.Left; bounds.Top+=frame.Top; bounds.Bottom+=frame.Top;
        return bounds;
    }
    private delegate bool EnumCallback(System.IntPtr window,System.IntPtr unused);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumCallback callback,System.IntPtr unused);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(System.IntPtr parent,EnumCallback callback,System.IntPtr unused);
    [DllImport("user32.dll")] private static extern System.IntPtr GetParent(System.IntPtr child);
    public sealed class ChildGeometry {
        public string Handle { get; set; }
        public string Parent { get; set; }
        public string WindowClass { get; set; }
        public bool Visible { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }
        public int ClientWidth { get; set; }
        public int ClientHeight { get; set; }
    }
    public static ChildGeometry[] ChildBounds(System.IntPtr parent) {
        var items=new List<ChildGeometry>();
        EnumChildWindows(parent,(child,_) => {
            if(items.Count>=24) return false;
            Rect bounds, client;
            if(!GetWindowRect(child,out bounds) || !GetClientRect(child,out client)) return true;
            var name=new StringBuilder(160);
            GetClassName(child,name,name.Capacity);
            items.Add(new ChildGeometry { Handle=child.ToInt64().ToString("x"), Parent=GetParent(child).ToInt64().ToString("x"),
                WindowClass=name.ToString(), Visible=IsWindowVisible(child), Width=bounds.Right-bounds.Left,
                Height=bounds.Bottom-bounds.Top, ClientWidth=client.Right-client.Left, ClientHeight=client.Bottom-client.Top });
            return true;
        },System.IntPtr.Zero);
        return items.ToArray();
    }

    [DllImport("user32.dll")] public static extern int GetDpiForWindow(System.IntPtr window);
    [DllImport("user32.dll")] private static extern System.IntPtr GetAncestor(System.IntPtr window,uint flag);
    [DllImport("user32.dll")] private static extern System.IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int x,int y);
    [DllImport("user32.dll")] private static extern void mouse_event(uint flags,uint x,uint y,uint data,System.UIntPtr extra);
    public static System.IntPtr OwnedSurface(System.IntPtr parent) {
        var result=System.IntPtr.Zero;
        EnumWindows((window,_) => {
            if (GetWindow(window,4)!=parent || !IsWindowVisible(window)) return true;
            var name=new StringBuilder(160);
            GetClassName(window,name,160);
            if (!System.String.Equals(name.ToString(),"Static",System.StringComparison.OrdinalIgnoreCase)) return true;
            result=window; return false;
        },System.IntPtr.Zero);
        return result;
    }
    public static bool ClickCaption(System.IntPtr window,int index) {
        if(index<0 || index>2 || !GetClientRect(window,out var rect)) return false;
        var point=new Point();
        if(!ClientToScreen(window,ref point)) return false;
        var scale=GetDpiForWindow(window)/96.0;
        point.X+=rect.Right-(int)System.Math.Round((126-index*48)*scale);
        point.Y+=(int)System.Math.Round(20*scale);
        if(!SetCursorPos(point.X,point.Y) || GetAncestor(WindowFromPoint(point),2)!=window) return false;
        mouse_event(2,0,0,0,System.UIntPtr.Zero);
        mouse_event(4,0,0,0,System.UIntPtr.Zero);
        return true;
    }
    [DllImport("user32.dll")] private static extern bool GetWindowRect(System.IntPtr window,out Rect bounds);
    [DllImport("user32.dll")] public static extern bool GetClientRect(System.IntPtr window,out Rect bounds);
    [DllImport("user32.dll")] public static extern bool IsZoomed(System.IntPtr window);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(System.IntPtr window,uint attribute,ref int value,uint size);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(System.IntPtr window,uint attribute,out int value,uint size);
    [DllImport("user32.dll")] private static extern System.IntPtr GetWindow(System.IntPtr window,uint command);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(System.IntPtr window);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] private static extern int GetClassName(System.IntPtr window,StringBuilder name,int size);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] private static extern int GetWindowText(System.IntPtr window,StringBuilder title,int size);
    [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint action, uint size, ref Value value, uint flags);
    [DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr window);
    [DllImport("user32.dll")] public static extern bool ShowWindowAsync(System.IntPtr window,int command);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr window);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(System.IntPtr window);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr window,out uint process);
    public static System.IntPtr FindMain(uint pid) {
        var best = System.IntPtr.Zero;
        var area = 0;
        EnumWindows((window, _) => {
            uint owner;
            GetWindowThreadProcessId(window, out owner);
            if (owner != pid || GetWindow(window,4) != System.IntPtr.Zero) return true;
            Rect bounds;
            if (!GetWindowRect(window,out bounds)) return true;
            int width=bounds.Right-bounds.Left,height=bounds.Bottom-bounds.Top;
            if (width>=480 && height>=320 && width*height>area) { area=width*height; best=window; }
            return true;
        },System.IntPtr.Zero);
        return best;
    }
    public static System.IntPtr[] HideRunnerTerminals(uint appPid) {
        var hidden = new List<System.IntPtr>();
        EnumWindows((window, _) => {
            uint owner;
            GetWindowThreadProcessId(window,out owner);
            if (owner == appPid || !IsWindowVisible(window)) return true;
            var name = new StringBuilder(160);
            GetClassName(window,name,name.Capacity);
            var cls = name.ToString();
            var title = new StringBuilder(160);
            if (cls == "#32770") GetWindowText(window,title,title.Capacity);
            if (cls == "ConsoleWindowClass" || cls.StartsWith("CASCADIA_") || cls == "PseudoConsoleWindow" ||
                (cls == "#32770" && title.ToString() == "System Properties")) {
                if (ShowWindowAsync(window,0)) hidden.Add(window);
            }
            return true;
        },System.IntPtr.Zero);
        return hidden.ToArray();
    }
}
'@
$original = [WindowAnimationSetting+Value]::new()
$original.Size = 8
if (-not [WindowAnimationSetting]::SystemParametersInfo(0x0048,8,[ref]$original,0)) { throw 'Cannot read runner animation settings.' }
$enabled = $original
$enabled.Enabled = 1
if (-not [WindowAnimationSetting]::SystemParametersInfo(0x0049,8,[ref]$enabled,0)) { throw 'Cannot enable runner window animations.' }

$labels = @{ 'maximize'='01-maximize'; 'minimize maximized'='02-minimize-maximized'; 'restore maximized via system command'='03-restore-maximized'; 'restore windowed'='06-restore-windowed'; 'minimize windowed'='07-minimize-windowed'; 'restore windowed via system command'='08-restore-windowed-taskbar' }
if ($Exercise) {
    $labels = @{}
    $repeat = if ($standardBenchmark) {
        @(1..2 | ForEach-Object { "movies-home-repeat-$_"; "movies-discover-repeat-$_" })
    } else { @(1..4 | ForEach-Object { "movies-home-repeat-$_" }) }
    $controls = @('music-discover','reader-library','music-discover-repeat-1','reader-library-repeat-1','music-discover-repeat-2','reader-library-repeat-2')
    foreach ($pane in (@('movies-home','movies-discover') + $repeat + $controls)) {
        foreach ($kind in @('01-maximize','02-minimize-maximized','03-restore-maximized','04-restore-windowed','05-minimize-windowed','06-restore-taskbar')) {
            $direct = $env:TSUGI_REPLAY_DIRECT_ONLY -eq '1' -and $pane -match '^(movies-home|music-discover)(-|$)'
            if (($standardBenchmark -or $direct) -and $kind -in @('02-minimize-maximized','03-restore-maximized')) { continue }
            $labels["$pane-$kind"] = "$pane-$kind"
        }
    }
}
$phases = @{}
$root = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$w = if ($Exercise) { 640 } else { 224 }
$h = [int]($w * $root.Height / $root.Width)
$snapshot = [System.Drawing.Bitmap]::new($root.Width,$root.Height)
$capture = [System.Drawing.Graphics]::FromImage($snapshot)
$phaseFile = Join-Path $Destination 'phase.txt'
$phaseRequest = 0
$restoreRequest = 0
$currentPhase = ''
$lastRestore = ''
$lastPhase = ''
$seenIconic = @{}
$process = $null
$exerciseProcess = $null
$hiddenTerminals = @()
$exerciseFailure = ''

$seenClick = 0
$physicalClicks = [System.Collections.Generic.List[object]]::new()

try {
    if ($Exercise) {
        # Reuse the runner console rather than applying SW_HIDE to TSUGI's
        # first ShowWindow. The renderer window itself must be visible.
        $process = Start-Process -FilePath $Probe -ArgumentList '--remote-debugging-port','49173' -PassThru -NoNewWindow
        $deadline = [DateTime]::UtcNow.AddSeconds(25)
        do {
            if ($process.HasExited -or [DateTime]::UtcNow -gt $deadline) { throw 'Real TSUGI window did not appear.' }
            $hwnd = [WindowAnimationSetting]::FindMain($process.Id)
            if ($hwnd -eq 0) { Start-Sleep -Milliseconds 100 }
        } while ($hwnd -eq 0)
        Write-Host "Found owned TSUGI top-level test window: $hwnd"
        $hwnd.ToInt64().ToString('x') | Set-Content -LiteralPath (Join-Path $Destination 'native-root-handle.txt') -Encoding utf8 -NoNewline
        # This temporary HWND belongs only to the isolated runner's app. The
        # per-window attribute disappears when this test process is closed.
        $hiddenTerminals = @([WindowAnimationSetting]::HideRunnerTerminals($process.Id))
        Write-Host "Temporarily hid $($hiddenTerminals.Count) runner console windows from the frame capture."
        [void][WindowAnimationSetting]::BringWindowToTop($hwnd)
        [void][WindowAnimationSetting]::SetForegroundWindow($hwnd)
        [void][WindowAnimationSetting]::ChildBounds($hwnd)
        $out = Join-Path $Destination 'exercise-out.txt'
        $err = Join-Path $Destination 'exercise-error.txt'
        $exerciseProcess = Start-Process -FilePath (Get-Command node).Source -ArgumentList "`"$Exercise`"" -PassThru -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err
    } else {
        # The fixture needs a real visible window on the dedicated Windows runner.
        $process = Start-Process -FilePath $Probe -PassThru -NoNewWindow
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(310)
    while (-not $process.HasExited -and (-not $exerciseProcess -or -not $exerciseProcess.HasExited)) {
        if ([DateTime]::UtcNow -gt $deadline) { throw 'The motion exercise stalled.' }

        $clickPath = Join-Path $Destination "click-$($seenClick+1).json"
        if (Test-Path -LiteralPath $clickPath) {
            $click = Get-Content -LiteralPath $clickPath -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json
            if ($click -and $click.id -gt $seenClick) {
                $clickWindow = if ($click.inside) { [WindowAnimationSetting]::OwnedSurface($hwnd) } else { $hwnd }
                if ($clickWindow -ne [IntPtr]::Zero) {
                    $physicalStart = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                    if (-not [WindowAnimationSetting]::ClickCaption($clickWindow,[int]$click.button)) {
                        throw "The physical pointer did not hit caption target $($click.button) on the intended TSUGI HWND."
                    }
                    $seenClick = $click.id
                    $record = @{id=$seenClick;inside=[bool]$click.inside;button=$click.button;at=$physicalStart}
                    $physicalClicks.Add($record)
                    $clickReply = Join-Path $Destination "click-reply-$seenClick.json"
                    $tmp = "$clickReply.pending"
                    [System.IO.File]::WriteAllText($tmp,($record | ConvertTo-Json -Compress))
                    [System.IO.File]::Move($tmp,$clickReply)
                    if ($click.inside) { Write-Host "PHYSICAL_OWNED_CAPTION $($click.button)" }
                }
            }
        }
        $restoreFile = Join-Path $Destination "restore-$($restoreRequest+1).txt"
        if ($Exercise -and (Test-Path -LiteralPath $restoreFile)) {
            $restore = Get-Content -LiteralPath $restoreFile -Raw -ErrorAction SilentlyContinue
            if ($restore -and ($labels.ContainsKey($restore) -or $restore -eq 'after-owned-minimize') -and $restore -ne $lastRestore) {
                $restoreRequest++
                $lastRestore = $restore
                $minPhase = if ($restore -match '^(.+)-03-') { "$($Matches[1])-02-minimize-maximized" } else { ($restore -replace '-06-restore-taskbar$','-05-minimize-windowed') }
                if (-not [WindowAnimationSetting]::IsIconic($hwnd)) {
                    Get-Content -LiteralPath $out,$err -ErrorAction SilentlyContinue
                    throw "TSUGI was not minimized at $restore; observed iconic during animation: $($seenIconic[$minPhase])."
                }
                if (-not [WindowAnimationSetting]::ShowWindowAsync($hwnd,9)) { throw "Windows could not restore TSUGI at $restore." }
                [void][WindowAnimationSetting]::SetForegroundWindow($hwnd)
                [void][WindowAnimationSetting]::BringWindowToTop($hwnd)
            }
        }
        if ($Exercise) {
            $nextPhase = Join-Path $Destination "phase-$($phaseRequest+1).txt"
            if (Test-Path -LiteralPath $nextPhase) {
                $currentPhase = Get-Content -LiteralPath $nextPhase -Raw
                $phaseRequest++
            }
            $phase = $currentPhase
        } else {
            $phase = if (Test-Path -LiteralPath $phaseFile) { Get-Content -LiteralPath $phaseFile -Raw -ErrorAction SilentlyContinue } else { '' }
        }
        if ($phase -match '^(\d+) (.+)$' -and $labels.ContainsKey($Matches[2])) {
            $label = $labels[$Matches[2]]
            $elapsed = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - [long]$Matches[1]
            if ($Exercise -and $label -ne $lastPhase) {
                $lastPhase = $label
                $hiddenTerminals += [WindowAnimationSetting]::HideRunnerTerminals($process.Id)
                Write-Host "Capturing $label"
            }
            if ($Exercise -and [WindowAnimationSetting]::IsIconic($hwnd)) { $seenIconic[$label] = $true }
            if (-not $phases.ContainsKey($label)) { $phases[$label] = [System.Collections.Generic.List[object]]::new() }
            $frames = $phases[$label]
            if ($frames.Count -lt 34 -and $elapsed -lt 1250 -and ($frames.Count -eq 0 -or $elapsed - $frames[$frames.Count-1].Time -ge 28)) {
                $client = [WindowAnimationSetting+Rect]::new()
                $valid = $Exercise -and [WindowAnimationSetting]::GetClientRect($hwnd,[ref]$client)
                $iconic = $Exercise -and [WindowAnimationSetting]::IsIconic($hwnd)
                $clientOrigin = [WindowAnimationSetting+Point]::new()
                $mapped = $valid -and [WindowAnimationSetting]::ClientToScreen($hwnd,[ref]$clientOrigin)
                $nativeCaption = [WindowAnimationSetting]::NativeCaptionPoint($hwnd)
                $maximized = $Exercise -and [WindowAnimationSetting]::IsZoomed($hwnd)
                # Bracket the visible grab with native child bounds. A later
                # write of the JSON must not substitute for what existed here.
                $beforeChildren = if ($Exercise) { @([WindowAnimationSetting]::ChildBounds($hwnd)) } else { @() }
                $owned = [WindowAnimationSetting]::OwnedSurface($hwnd)
                $grabStart = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                $capture.CopyFromScreen($root.Location,[System.Drawing.Point]::Empty,$root.Size)
                $grabEnd = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                $afterChildren = if ($Exercise) { @([WindowAnimationSetting]::ChildBounds($hwnd)) } else { @() }
                # A guard copy can contain the same witnesses, so it never counts as live.
                # Confirm real displayed right/bottom pixels, not just the client rectangle.
                $paintWitness = $false
                if ($mapped -and -not $iconic -and $owned -eq [IntPtr]::Zero) {
                    $dpi = [WindowAnimationSetting]::GetDpiForWindow($hwnd) / 96.0
                    $wx = $clientOrigin.X + $client.Right - $root.X - [int][Math]::Round(7.5*$dpi)
                    $wyTop = $clientOrigin.Y - $root.Y + [int][Math]::Round(14*$dpi)
                    $wyBottom = $clientOrigin.Y + $client.Bottom - $root.Y - [int][Math]::Round(14*$dpi)
                    if ($dpi -gt 0 -and $wx -ge 0 -and $wx -lt $root.Width -and $wyTop -ge 0 -and $wyBottom -ge $wyTop -and $wyBottom -lt $root.Height) {
                        $topWitness = $snapshot.GetPixel($wx,$wyTop)
                        $bottomWitness = $snapshot.GetPixel($wx,$wyBottom)
                        $paintWitness = $topWitness.R -le 30 -and $topWitness.G -ge 200 -and $topWitness.B -ge 227 -and
                            $bottomWitness.R -ge 220 -and [Math]::Abs($bottomWitness.G-85) -le 25 -and [Math]::Abs($bottomWitness.B-211) -le 25
                    }
                }
                $frame = $snapshot.GetThumbnailImage($w,$h,$null,[IntPtr]::Zero)
                $caption = $null
                if ($mapped -and -not $iconic) {
                    $right = $clientOrigin.X + $client.Right - $root.X
                    $top = $clientOrigin.Y - $root.Y
                    if ($env:TSUGI_TEST_NATIVE_CAPTION -eq '1' -and $nativeCaption.Right -gt $nativeCaption.Left) {
                        $right = $nativeCaption.Right - $root.X
                        $top = $nativeCaption.Top - $root.Y
                    }
                    $cx = [Math]::Max(0,[Math]::Min($root.Width-190,$right-190))
                    $cy = [Math]::Max(0,[Math]::Min($root.Height-54,$top))
                    $region = [System.Drawing.Rectangle]::new($cx,$cy,190,54)
                    $caption = $snapshot.Clone($region,$snapshot.PixelFormat)
                }
                $frames.Add(@{ Bitmap=$frame; Caption=$caption; CaptionBounds=$nativeCaption;
                    ClientX=$clientOrigin.X; ClientY=$clientOrigin.Y; Time=$elapsed; At=([long]$Matches[1] + $elapsed);
                    Width=($client.Right - $client.Left); Height=($client.Bottom - $client.Top);
                    Valid=$valid; Iconic=$iconic; Maximized=$maximized;
                    OwnedSurface=($owned -ne [IntPtr]::Zero); PaintWitness=$paintWitness; GrabStart=$grabStart; GrabEnd=$grabEnd; BeforeChildren=$beforeChildren; AfterChildren=$afterChildren })
            }
        }
        Start-Sleep -Milliseconds 7
    }
    if ($Exercise) {
        $exerciseProcess.WaitForExit(6500) | Out-Null
        Get-Content -LiteralPath $out,$err -ErrorAction SilentlyContinue
        if ($exerciseProcess.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $Destination 'done.txt'))) { $exerciseFailure = 'One or more TSUGI surface controls could not be exercised; retained captured frames are partial.' }
    } else {
        $process.WaitForExit()
        if ($process.ExitCode -ne 0) { throw "Native fixture exited $($process.ExitCode)." }
    }
    $measurements = [System.Collections.Generic.List[object]]::new()
    foreach ($label in ($phases.Keys | Sort-Object)) {
        $frames = $phases[$label]
        if ($frames.Count -lt 4) { throw "Only $($frames.Count) captured frames for $label." }
        $sheet = [System.Drawing.Bitmap]::new($w*4,($h+16)*[int][Math]::Ceiling($frames.Count/4.0))
        $surface = [System.Drawing.Graphics]::FromImage($sheet)
        $captionSheet = [System.Drawing.Bitmap]::new(190*4,70*[int][Math]::Ceiling($frames.Count/4.0))
        $captionSurface = [System.Drawing.Graphics]::FromImage($captionSheet)
        try {
            $captionSurface.Clear([System.Drawing.Color]::FromArgb(20,20,20))
            $surface.Clear([System.Drawing.Color]::FromArgb(20,20,20))
            for ($i=0; $i -lt $frames.Count; $i++) {
                $x = ($i % 4) * $w
                $y = [int][Math]::Floor($i / 4) * ($h+16)
                $surface.DrawImageUnscaled($frames[$i].Bitmap,$x,$y)
                $f = $frames[$i]
                if ($f.Caption) {
                    $captionX = ($i % 4) * 190
                    $captionY = [int][Math]::Floor($i / 4) * 70
                    $captionSurface.DrawImageUnscaled($f.Caption,$captionX,$captionY)
                    $captionSurface.DrawString("$($f.Time) ms", [System.Drawing.SystemFonts]::DefaultFont,[System.Drawing.Brushes]::White,$captionX+2,$captionY+54)
                }
                $surface.DrawString("$($f.Time) ms  $($f.Width)x$($f.Height)  maximized=$($f.Maximized)",[System.Drawing.SystemFonts]::DefaultFont,[System.Drawing.Brushes]::White,$x+2,$y+$h)
                $measurements.Add([ordered]@{ phase=$label; at=$f.At; elapsed=$f.Time;
                    clientWidth=$f.Width; clientHeight=$f.Height; clientX=$f.ClientX; clientY=$f.ClientY;
                    nativeCaptionBounds=$f.CaptionBounds; valid=$f.Valid; iconic=$f.Iconic; maximized=$f.Maximized;
                    ownedSurface=$f.OwnedSurface; paintWitness=$f.PaintWitness; grabStart=$f.GrabStart; grabEnd=$f.GrabEnd; childrenBefore=@($f.BeforeChildren); childrenAfter=@($f.AfterChildren) })
            }
            $jpg = Join-Path $Destination "$label.jpg"
            $sheet.Save($jpg,[System.Drawing.Imaging.ImageFormat]::Jpeg)
            $captionSheet.Save((Join-Path $Destination "$label-caption.png"),[System.Drawing.Imaging.ImageFormat]::Png)
            Write-Host "Captured $($frames.Count) frames and full-resolution caption crops for $label."
        } finally { $captionSurface.Dispose(); $captionSheet.Dispose(); $surface.Dispose(); $sheet.Dispose() }
    }
    ConvertTo-Json -InputObject $measurements -Depth 6 | Set-Content -LiteralPath (Join-Path $Destination 'native-frame-timing.json') -Encoding utf8 -NoNewline
    if ($phases.Count -ne $labels.Count) { throw 'Not every native window transition was captured.' }
    if ($Exercise) {
        $webTiming = @(Get-Content -LiteralPath (Join-Path $Destination 'webview-timing.json') -Raw | ConvertFrom-Json)
        $minimize = @($webTiming | Where-Object { $_.event -eq 'ipc-minimize' })
        $latencies = @(foreach ($label in ($phases.Keys | Sort-Object)) {
            if ($label -notmatch '-(?:02-minimize-maximized|05-minimize-windowed)$') { continue }
            $frames = $phases[$label]
            $phaseStart = $frames[0].At - $frames[0].Time
            $click = $minimize | Where-Object { $_.at -ge $phaseStart -and $_.at -lt ($phaseStart + 1250) } | Select-Object -First 1
            if (-not $click) { throw "Missing minimize IPC timestamp for $label." }
            $iconic = $frames | Where-Object { $_.Iconic -and $_.At -ge $click.at } | Select-Object -First 1
            if (-not $iconic) { throw "Missing native taskbar transition for $label." }
            $pointer = $physicalClicks | Where-Object { !$_.inside -and $_.button -eq 0 -and $_.at -ge $phaseStart -and $_.at -le $click.at } | Select-Object -Last 1
            if (-not $pointer) { throw "Missing physical minimize input for $label." }
            [ordered]@{
                phase=$label
                milliseconds=$iconic.At - $click.at
                inputToIpcMs=$click.at - $pointer.at
                inputToIconicMs=$iconic.At - $pointer.at
            }
        })
        ConvertTo-Json -InputObject $latencies | Set-Content -LiteralPath (Join-Path $Destination 'minimize-timing.json') -Encoding utf8 -NoNewline
        if ($latencies.Count -lt 8) { throw 'Not enough physical minimize observations.' }
        $times = @($latencies | ForEach-Object { $_.milliseconds } | Sort-Object)
        $mid = [int][Math]::Floor($times.Count/2)
        $median = if ($times.Count % 2 -eq 0) { ($times[$mid-1] + $times[$mid])/2.0 } else { $times[$mid] }
        Write-Host "Physical minimize: median ${median}ms from renderer IPC to first native iconic sample ($($times.Count) samples)."
        if ($RestoredWidth -le 0 -or $RestoredHeight -le 0 -or
            $MaximizedWidth -le $RestoredWidth -or $MaximizedHeight -le $RestoredHeight) {
            throw 'Replay requires the predeclared physical window and work-area dimensions.'
        }
        $restoreClicks = @($webTiming | Where-Object { $_.event -eq 'ipc-window-maximize' })
        $restores = @(foreach ($label in ($phases.Keys | Sort-Object)) {
            if ($label -notmatch '-04-restore-windowed$') { continue }
            $frames = $phases[$label]
            $phaseStart = $frames[0].At - $frames[0].Time
            $click = $restoreClicks | Where-Object { $_.at -ge $phaseStart -and $_.at -lt ($phaseStart + 1250) } | Select-Object -First 1
            if (-not $click) { throw "Missing restore timestamp for $label." }
            $windowed = $frames | Where-Object { $_.Valid -and !$_.Iconic -and !$_.Maximized -and
                $_.Width -eq $RestoredWidth -and $_.Height -eq $RestoredHeight -and $_.At -ge $click.at } | Select-Object -First 1
            if (-not $windowed) { throw "Missing native restore transition for $label." }
            $warm = $webTiming | Where-Object { $_.event -eq 'ipc-prepare-window-restore' -and $_.at -ge ($click.at - 1500) -and $_.at -le $click.at } | Select-Object -Last 1
            [ordered]@{ phase=$label; milliseconds=($windowed.At - $click.at); prepared=($null -ne $warm) }
        })
        ConvertTo-Json -InputObject $restores | Set-Content -LiteralPath (Join-Path $Destination 'restore-timing.json') -Encoding utf8 -NoNewline
        if ($restores.Count -lt 4) { throw 'Not enough physical restore observations.' }
        # The first native size and disappearance of the temporary guard need
        # not coincide. Capture both so a fast HWND resize isn't mistaken for a
        # fast visible handoff. A missing sample stays null rather than zero.
        $resizeTransitions = @(foreach ($label in ($phases.Keys | Sort-Object)) {
            if ($label -notmatch '-(?:01-maximize|04-restore-windowed)$') { continue }
            $frames = $phases[$label]
            $phaseStart = $frames[0].At - $frames[0].Time
            $click = $restoreClicks | Where-Object { $_.at -ge $phaseStart -and $_.at -lt ($phaseStart + 1250) } | Select-Object -First 1
            if (-not $click) { throw "Missing resize IPC timestamp for $label." }
            $pointer = $physicalClicks | Where-Object { !$_.inside -and $_.button -eq 1 -and $_.at -ge $phaseStart -and $_.at -le $click.at } | Select-Object -Last 1
            if (-not $pointer) { throw "Missing physical resize input for $label." }
            $maximizing = $label -like '*-01-maximize'
            $expectedWidth = if ($maximizing) { $MaximizedWidth } else { $RestoredWidth }
            $expectedHeight = if ($maximizing) { $MaximizedHeight } else { $RestoredHeight }
            # IsZoomed can flip while the client still has its previous size.
            # Do not let that intermediate frame poison the paint comparison.
            $target = $frames | Where-Object { $_.Valid -and !$_.Iconic -and $_.Maximized -eq $maximizing -and
                $_.Width -eq $expectedWidth -and $_.Height -eq $expectedHeight -and $_.At -ge $click.at } | Select-Object -First 1
            if (-not $target) { throw "Missing native target geometry for $label." }
            $firstCover = $frames | Where-Object { $_.At -ge $click.at -and $_.OwnedSurface } | Select-Object -First 1
            $handoff = if ($firstCover) { $frames | Where-Object { $_.At -gt $firstCover.At -and $_.At -ge $target.At -and $_.Valid -and !$_.Iconic -and $_.Maximized -eq $maximizing -and !$_.OwnedSurface } | Select-Object -First 1 }
            $prepare = if (!$maximizing) { $webTiming | Where-Object { $_.event -eq 'ipc-prepare-window-restore' -and $_.at -ge ($click.at - 1500) -and $_.at -le $click.at } | Select-Object -Last 1 }
            $browserFrame = $webTiming | Where-Object { $_.event -eq 'second-raf' -and $_.at -ge $click.at -and $_.at -lt ($phaseStart + 1250) -and [Math]::Abs($_.width * $_.scale - $target.Width) -le 3 -and [Math]::Abs($_.height * $_.scale - $target.Height) -le 3 } | Select-Object -First 1
            $presented = if ($browserFrame) {
                $frames | Where-Object {
                    $_.GrabEnd -ge $browserFrame.at -and $_.At -ge $target.At -and $_.Valid -and !$_.Iconic -and
                    $_.Maximized -eq $maximizing -and $_.Width -eq $target.Width -and $_.Height -eq $target.Height -and
                    !$_.OwnedSurface -and $_.PaintWitness
                } | Select-Object -First 1
            }
            [ordered]@{
                phase=$label
                intendedInput=if ($maximizing) { 'maximize' } elseif ($standardBenchmark) { 'quick-restore' } elseif ($label -match '^(movies-home-repeat-(2|4)|(?:music-discover|reader-library)-repeat-2)-') { 'steady-window-quick-restore' } elseif ($label -match '-repeat-(1|3)-') { 'quick-restore' } else { 'hovered-restore' }
                prepareLeadMs=if ($prepare) { $click.at - $prepare.at }
                inputToIpcMs=$click.at - $pointer.at
                inputToNativeGeometryMs=$target.At - $pointer.at
                nativeGeometryMs=$target.At - $click.at
                browserSecondRafMs=if ($browserFrame) { $browserFrame.at - $click.at }
                guardObserved=[bool]$firstCover
                guardHandoffMs=if ($handoff) { $handoff.At - $click.at }
                inputToLivePaintMs=if ($presented) { $presented.GrabEnd - $pointer.at }
                paintSampleSpanMs=if ($presented) { $presented.GrabEnd - $presented.GrabStart }
            }
        })
        ConvertTo-Json -InputObject $resizeTransitions | Set-Content -LiteralPath (Join-Path $Destination 'resize-transition-timing.json') -Encoding utf8 -NoNewline
        $repeats = if ($standardBenchmark) { 2 } else { 4 }
        $moviesHome = @('movies-home') + @(1..$repeats | ForEach-Object { "movies-home-repeat-$_" })
        $moviesDiscover = @('movies-discover')
        if ($standardBenchmark) { $moviesDiscover += @('movies-discover-repeat-1','movies-discover-repeat-2') }
        $controlsByHub = [ordered]@{
            Music = @('music-discover','music-discover-repeat-1','music-discover-repeat-2')
            Reader = @('reader-library','reader-library-repeat-1','reader-library-repeat-2')
        }
        $expectedPhases = @(foreach ($pane in @($moviesHome + $moviesDiscover + $controlsByHub.Music + $controlsByHub.Reader)) {
            "$pane-01-maximize"
            "$pane-04-restore-windowed"
        })
        $phaseMismatch = @(Compare-Object @($expectedPhases | Sort-Object) @($resizeTransitions.phase | Sort-Object) -CaseSensitive)
        if ($phaseMismatch.Count) { throw "Unexpected or missing native resize observations: $($phaseMismatch.InputObject -join ', ')." }
        $movieRestores = @($resizeTransitions | Where-Object { $_.phase -in @($moviesHome | ForEach-Object { "$_-04-restore-windowed" }) })
        if (-not $standardBenchmark -and @($movieRestores | Where-Object guardObserved).Count -ne $moviesHome.Count) {
            throw 'Every Movies Home Restore must have a native frame cover.'
        }
        foreach ($hub in $controlsByHub.Keys) {
            $restored = @($resizeTransitions | Where-Object { $_.phase -in @($controlsByHub[$hub] | ForEach-Object { "$_-04-restore-windowed" }) })
            if ($restored | Where-Object guardObserved) { throw "The $hub control hub unexpectedly showed a native frame cover." }
        }
        if ($standardBenchmark) {
            $work = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
            [ordered]@{
                schema=1
                evidence='windows-webview2-fixture'
                sourceRevision=$BenchmarkRevision
                exeSha256=(Get-FileHash -LiteralPath $Probe -Algorithm SHA256).Hash
                platform=[System.Environment]::OSVersion.VersionString
                captures='CopyFromScreen'
                restored=@($RestoredWidth,$RestoredHeight)
                maximized=@($MaximizedWidth,$MaximizedHeight)
                workArea=@($work.X,$work.Y,$work.Width,$work.Height)
                windowDpi=[WindowAnimationSetting]::GetDpiForWindow($hwnd)
            } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $Destination 'benchmark-manifest.json') -Encoding utf8 -NoNewline
            if ($resizeTransitions | Where-Object { $_.guardObserved -or $null -ne $_.prepareLeadMs }) {
                throw 'Standard resize unexpectedly requested or showed a temporary frame cover.'
            }
        }
        $withoutPaint = @($resizeTransitions | Where-Object { ($standardBenchmark -or $_.phase -like '*-04-restore-windowed') -and $null -eq $_.inputToLivePaintMs })
        if ($withoutPaint.Count) { throw "No exact live paint witness: $($withoutPaint.phase -join ', ')." }
        Write-Host "Physical resize phases: $($resizeTransitions | ConvertTo-Json -Compress)"
        Write-Host "Physical Restore IPC-to-windowed: $($restores | ConvertTo-Json -Compress)"
        # Two previous wide replays gave 52-62 ms without the capture wait and
        # 163-168 ms with it. Leave room for the recorder's sampling interval.
        if ($median -ge 150) { throw "Movies Hub minimize response regressed: median ${median}ms." }
    }
    if ($exerciseFailure) { throw $exerciseFailure }
} finally {
    if ($exerciseProcess -and -not $exerciseProcess.HasExited) { Stop-Process -Id $exerciseProcess.Id }
    if ($process -and -not $process.HasExited) {
        Stop-Process -Id $process.Id
        $process.WaitForExit(5000) | Out-Null
    }
    foreach ($terminal in $hiddenTerminals) { [void][WindowAnimationSetting]::ShowWindowAsync($terminal,8) }
    [void][WindowAnimationSetting]::SystemParametersInfo(0x0049,8,[ref]$original,0)
    foreach ($frames in $phases.Values) { foreach ($frame in $frames) { $frame.Bitmap.Dispose(); if ($frame.Caption) {$frame.Caption.Dispose()} } }
    $capture.Dispose()
    $snapshot.Dispose()
}

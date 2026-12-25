# Launch only the exact disposable Kai portable payload, with a fresh profile.
# A missing or wrong native window fails the gate; a runner without capturable
# desktop graphics records screenshot unavailability instead of fabricating one.
param(
    [Parameter(Mandatory)][string]$PortableZip,
    [Parameter(Mandatory)][string]$EvidenceDir,
    [Parameter(Mandatory)][ValidatePattern('^[0-9]+\.[0-9]+\.[0-9]+$')][string]$Version
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_REPOSITORY -cne 'G1NYU/TSUGI-KAI') { throw 'Kai native launch gate requires the separate CI repository.' }
$zip = (Resolve-Path -LiteralPath $PortableZip).Path
$out = (New-Item -ItemType Directory -Force -Path $EvidenceDir).FullName
$id = [Guid]::NewGuid().ToString('N')
$root = Join-Path $env:RUNNER_TEMP "kai-native-launch-$id"
$process = $null
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class KaiLaunchProbe {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left,Top,Right,Bottom; }
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
try {
    [IO.Compression.ZipFile]::ExtractToDirectory($zip,$root)
    $exe = Join-Path $root 'current/Tsugi-Kai.exe'
    $data = Join-Path $root 'data'
    $info = Get-Content -LiteralPath (Join-Path $root 'BUILD-INFO.json') -Raw | ConvertFrom-Json
    if ($info.repository -cne 'G1NYU/TSUGI-KAI' -or $info.commit -cne $env:GITHUB_SHA -or $info.releaseVersion -cne $Version -or $info.edition -cne 'kai') { throw 'Incorrect native-launch payload source/version.' }
    if (!(Test-Path -LiteralPath (Join-Path $root '.portable') -PathType Leaf) -or (Test-Path -LiteralPath $data)) { throw 'Native launch must start with an empty isolated portable profile.' }
    if ((Get-Item -LiteralPath $exe).VersionInfo.ProductName -cne 'TSUGI Kai') { throw 'Incorrect native launch executable identity.' }
    [void][KaiLaunchProbe]::SetProcessDPIAware()
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $process = Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) -PassThru
    $window = [IntPtr]::Zero
    $title = ''
    do {
        Start-Sleep -Milliseconds 150
        $process.Refresh()
        if ($process.HasExited) { throw "Kai exited before opening a native window (exit $($process.ExitCode))." }
        $window = $process.MainWindowHandle
        $title = [string]$process.MainWindowTitle
    } until (($window -ne [IntPtr]::Zero -and [KaiLaunchProbe]::IsWindowVisible($window) -and $title -match '^(?i:TSUGI Kai)(?:\b|$)') -or $clock.ElapsedMilliseconds -gt 45000)
    if ($window -eq [IntPtr]::Zero -or -not [KaiLaunchProbe]::IsWindowVisible($window) -or $title -notmatch '^(?i:TSUGI Kai)(?:\b|$)') { throw "Kai did not open its own visible native window within 45 seconds. Title: $title" }
    $launchMs = [long]$clock.ElapsedMilliseconds
    if (-not (Test-Path -LiteralPath $data -PathType Container)) { throw 'Kai did not create its own portable profile.' }
    $evidence = [ordered]@{
        sourceCommit = $env:GITHUB_SHA
        edition = 'kai'; releaseVersion = $Version
        executable = 'Tsugi-Kai.exe'
        payloadSha256 = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
        title = $title; processId = $process.Id; launchMs = $launchMs
        visibleNativeWindow = $true; freshPortableProfile = $true
        screenshot = 'unavailable'; screenshotReason = $null
    }
    # Give the WebView time to draw and capture only this app's on-screen rectangle.
    # No account setup, no title playback, no interaction with unrelated windows.
    try {
        Add-Type -AssemblyName System.Drawing
        [void][KaiLaunchProbe]::SetForegroundWindow($window)
        Start-Sleep -Milliseconds 1250
        $process.Refresh()
        if ($process.HasExited) { throw 'Kai exited before the screenshot was taken.' }
        if ([KaiLaunchProbe]::GetForegroundWindow() -ne $window) { throw 'Kai window could not be placed in the foreground; refusing unrelated desktop capture.' }
        $rect = New-Object KaiLaunchProbe+RECT
        if (-not [KaiLaunchProbe]::GetWindowRect($window,[ref]$rect)) { throw 'Unable to obtain native window bounds.' }
        $width = $rect.Right-$rect.Left; $height=$rect.Bottom-$rect.Top
        if ($width -lt 400 -or $height -lt 300 -or $width -gt 8192 -or $height -gt 8192) { throw 'Native desktop bounds are not suitable for screenshot capture.' }
        $bitmap = [Drawing.Bitmap]::new($width,$height)
        try {
            $graphics = [Drawing.Graphics]::FromImage($bitmap)
            try { $graphics.CopyFromScreen($rect.Left,$rect.Top,0,0,$bitmap.Size) } finally { $graphics.Dispose() }
            # Uniform black output is not proof; do not attach it. Sample the whole
            # actual capture without altering any pixel in the accepted image.
            $sampleColors = [Collections.Generic.HashSet[int]]::new()
            for ($y=0; $y -lt $height; $y += [Math]::Max(1,[int]($height/32))) {
                for ($x=0; $x -lt $width; $x += [Math]::Max(1,[int]($width/32))) {
                    [void]$sampleColors.Add($bitmap.GetPixel($x,$y).ToArgb())
                }
            }
            if ($sampleColors.Count -lt 16) { throw 'Runner desktop capture was uniform or unavailable.' }
            $bitmap.Save((Join-Path $out 'kai-native-first-launch.png'),[Drawing.Imaging.ImageFormat]::Png)
            $evidence.screenshot = 'kai-native-first-launch.png'
            $evidence['windowSize'] = @($width,$height)
        } finally { $bitmap.Dispose() }
    } catch { $evidence.screenshotReason = $_.Exception.Message; Write-Warning "Native launch succeeded, desktop screenshot unavailable: $($evidence.screenshotReason)" }
    $process.Refresh()
    if ($process.HasExited) { throw 'Kai did not stay alive after opening its window.' }
    $evidence | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $out 'NATIVE-LAUNCH-INFO.json') -Encoding utf8
    Write-Host "PASS: verified visible native Kai window '$title' in ${launchMs}ms; screenshot=$($evidence.screenshot)."
} finally {
    if ($process -and -not $process.HasExited) {
        [void]$process.CloseMainWindow()
        if (-not $process.WaitForExit(5000)) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue; $process.WaitForExit(5000) | Out-Null }
    }
    if (Test-Path -LiteralPath $root) {
        try { Remove-Item -LiteralPath $root -Recurse -Force } catch { Write-Warning 'Disposable native launch profile cleanup deferred to ephemeral runner cleanup.' }
    }
}

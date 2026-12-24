param([string]$CandidateSetup, [switch]$FromPublic103, [switch]$FromPublic104, [switch]$FromPublic105, [switch]$FromPublic106, [switch]$FromPublic107, [switch]$ReviewPublic104To105)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($env:GITHUB_REPOSITORY -cne 'G1NYU/TSUGI' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted') {
    throw 'Only run the native window render on a disposable Windows runner.'
}
$root = Join-Path $env:RUNNER_TEMP 'tsugi-window-visual-install'
$previous = Join-Path $env:RUNNER_TEMP 'tsugi-window-starting-version.exe'
$base = 'https://github.com/G1NYU/TSUGI/releases/download'
$public102 = '50e7ae134fa4b9284cc87537679715eaa725dafb46403541ed48070906580c1f'
if ($ReviewPublic104To105) {
    if ($CandidateSetup -or $FromPublic103 -or $FromPublic104 -or $FromPublic105 -or $FromPublic106 -or $FromPublic107 -or
        $env:GITHUB_REF -cne 'refs/heads/review/tsugi-native-installer-design') {
        throw 'Public installer review must run only on the dedicated review branch.'
    }
    $fromTag = 'v1.0.4'
    $fromHash = 'dfc0f8e78abbf0f9bae503c9a901bb5df3c3fd894084b36cc5a2cbb311b963dd'
    $tag = 'v1.0.5'
    $commit = '85347b553f573b4786c0d35fa61707d74a1a2601'
    $sha = '471ccddde8ef1a7dc217db986c9d4af2d455f408e189fc0efeedb46c66e068f9'
    $setup = Join-Path $env:RUNNER_TEMP 'tsugi-visual-public-1.0.5.exe'
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$tag/Tsugi-windows-x64-setup.exe" -OutFile $setup
    Write-Host 'REVIEW ONLY: public v1.0.4 to public v1.0.5; candidate handoff script, not a new installer or payload.'
} elseif ($CandidateSetup) {
    $fromTag, $fromHash, $expectedTag = if ($FromPublic107) {
        if ($env:GITHUB_REF -cne 'refs/heads/research/tsugi-1.0.8-production') { throw 'Only verify the new release on its dedicated runner branch.' }
        'v1.0.7', '38bdc6d33ef6999fabc2e07cde82c13e00901fbf873493fdeb5166a9bff18225', 'v1.0.8'
    } elseif ($FromPublic106) {
        if ($env:GITHUB_REF -cne 'refs/heads/research/tsugi-1.0.7-production') { throw 'Only verify the new release on its dedicated runner branch.' }
        'v1.0.6', 'ad78a3433d70d186bda411dedac1838462dd2be3af6cba0381e3229d605e53bf', 'v1.0.7'
    } elseif ($FromPublic105) {
        if ($env:GITHUB_REF -cne 'refs/heads/research/tsugi-1.0.6-production') { throw 'Only verify the new release on its dedicated runner branch.' }
        'v1.0.5', '471ccddde8ef1a7dc217db986c9d4af2d455f408e189fc0efeedb46c66e068f9', 'v1.0.6'
    } elseif ($FromPublic104) {
        'v1.0.4', 'dfc0f8e78abbf0f9bae503c9a901bb5df3c3fd894084b36cc5a2cbb311b963dd', 'v1.0.5'
    } elseif ($FromPublic103) {
        'v1.0.3', '4f5d3501e097e0b0fb2057cce2090dc0b399c7a9562cc09c7573eec53cec3af5', 'v1.0.4'
    } else {
        'v1.0.2', $public102, 'v1.0.3'
    }
    $setup = (Resolve-Path -LiteralPath $CandidateSetup).Path
    $info = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $setup) 'INSTALLER-INFO.json') -Raw | ConvertFrom-Json
    if ($info.tag -cne $expectedTag -or $info.commit -cne $env:GITHUB_SHA -or $info.run_id -cne $env:GITHUB_RUN_ID) {
        throw 'Candidate release identity mismatch.'
    }
    $tag = $info.tag
    $commit = $info.commit
    $sha = $info.installer_sha256
} else {
    $fromTag = 'v1.0.1'
    $fromHash = '8f651bbc8a4df213f0559be1a35ce6a0828182454e128b79885fba12ab000c9e'
    $setup = Join-Path $env:RUNNER_TEMP 'tsugi-visual-next-version.exe'
    $tag = 'v1.0.2'
    $commit = 'c92883c260e20a66d1b13810f15db9df3a369b2f'
    $sha = $public102
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$tag/Tsugi-windows-x64-setup.exe" -OutFile $setup
}
Invoke-WebRequest -UseBasicParsing -Uri "$base/$fromTag/Tsugi-windows-x64-setup.exe" -OutFile $previous
if ((Get-FileHash -LiteralPath $previous).Hash -ine $fromHash -or (Get-FileHash -LiteralPath $setup).Hash -ine $sha) {
    throw 'Installer checksum mismatch.'
}
$install = Start-Process -FilePath $previous -ArgumentList ('/CURRENTUSER /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR="' + $root + '"') -WindowStyle Hidden -Wait -PassThru
$stamp = Join-Path $root 'BUILD-INFO.json'
if ($install.ExitCode -ne 0 -or (Get-Content -LiteralPath $stamp -Raw | ConvertFrom-Json).releaseVersion -cne $fromTag.Substring(1)) {
    throw 'Wrong starting install.'
}

if ($ReviewPublic104To105) {
    # The old, verified installer predates the new faces. Supply only these
    # QA assets to its disposable install so the candidate helper can use them.
    $fontSource = Resolve-Path (Join-Path $PSScriptRoot '../../packages/web/public/native-fonts')
    $fontTarget = New-Item -ItemType Directory -Force (Join-Path $root 'current/web/native-fonts')
    foreach ($font in @('Onest-Regular.ttf', 'Outfit-SemiBold.ttf')) {
        Copy-Item -LiteralPath (Join-Path $fontSource $font) -Destination (Join-Path $fontTarget.FullName $font)
    }
}

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TsugiWindowStyleProbe {
    [DllImport("user32.dll", EntryPoint="GetWindowLongW")]
    public static extern int GetWindowLong(IntPtr hwnd, int index);
}
'@
Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName UIAutomationClient
$appFile = Join-Path $root 'current/Tsugi.exe'
$app = Start-Process -FilePath $appFile -WorkingDirectory (Split-Path -Parent $appFile) -PassThru
$deadline = [DateTime]::UtcNow.AddSeconds(25)
do {
    $app.Refresh()
    if ($app.HasExited) { throw 'The starting TSUGI app closed early.' }
    if ($app.MainWindowHandle -ne [IntPtr]::Zero) { break }
    Start-Sleep -Milliseconds 100
} while ([DateTime]::UtcNow -lt $deadline)
if ($app.MainWindowHandle -eq [IntPtr]::Zero) { throw 'Could not open the starting TSUGI version.' }

$data = Join-Path $env:LOCALAPPDATA 'TSUGI'
$probe = Join-Path $data 'visual-upgrade-probe.txt'
$marker = [guid]::NewGuid().ToString()
[IO.File]::WriteAllText($probe, $marker)
$path = Join-Path $PSScriptRoot '../../packages/desktop/app/src/tsugi_update_handoff.ps1'
$bootstrap = Join-Path (Split-Path -Parent $path) 'tsugi_update_bootstrap.ps1'
$script = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes([IO.File]::ReadAllText($bootstrap)))
$start = [Diagnostics.ProcessStartInfo]::new(
    (Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'))
$start.UseShellExecute = $false
$start.CreateNoWindow = $true
$start.RedirectStandardInput = $true
$start.RedirectStandardOutput = $true
$helperSource = [IO.File]::ReadAllText($path)
$start.Environment['TSUGI_HANDOFF_SCRIPT'] = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($helperSource))
foreach ($arg in @('-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', $script)) {
    $start.ArgumentList.Add($arg)
}
$preview = [Diagnostics.Process]::Start($start)
$out = Join-Path $env:RUNNER_TEMP 'tsugi-window-visual'
New-Item -ItemType Directory -Path $out -Force | Out-Null
$scope = [Windows.Automation.TreeScope]::Descendants

$desktop = [Windows.Automation.AutomationElement]::RootElement
$closeName = [Windows.Automation.PropertyCondition]::new(
    [Windows.Automation.AutomationElement]::NameProperty, 'Close')
$oldProcess = [Windows.Automation.PropertyCondition]::new(
    [Windows.Automation.AutomationElement]::ProcessIdProperty, [int]$app.Id)
$closeDeadline = [DateTime]::UtcNow.AddSeconds(35)
$close = $null
do {
    # The first HWND can be the startup splash rather than the live app.
    foreach ($oldWindow in $desktop.FindAll([Windows.Automation.TreeScope]::Children, $oldProcess)) {
        foreach ($control in $oldWindow.FindAll($scope, $closeName)) {
            if ($control.Current.ControlType -eq [Windows.Automation.ControlType]::Button -and
                $control.Current.IsEnabled -and -not $control.Current.IsOffscreen -and
                $control.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$close)) { break }
        }
        if ($close) { break }
    }
    if ($close) { break }
    Start-Sleep -Milliseconds 100
} while ([DateTime]::UtcNow -lt $closeDeadline)
if (-not $close) {
    $labels = foreach ($oldWindow in $desktop.FindAll([Windows.Automation.TreeScope]::Children, $oldProcess)) {
        $oldWindow.FindAll($scope, [Windows.Automation.Condition]::TrueCondition) |
            ForEach-Object { if ($_.Current.Name) { $_.Current.Name } }
    }
    Write-Host ('Original TSUGI labels: ' + (($labels | Select-Object -First 35) -join ' | '))
    throw 'The original TSUGI close control did not become available.'
}

function Find-Label($window, [string]$name) {
    $condition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, $name)
    $window.FindFirst($scope, $condition)
}
function Save-NativeWindow($window, [string]$name) {
    $bounds = $window.Current.BoundingRectangle
    $bitmap = [Drawing.Bitmap]::new([int]$bounds.Width, [int]$bounds.Height)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.CopyFromScreen([int]$bounds.Left, [int]$bounds.Top, 0, 0, $bitmap.Size)
        $bitmap.Save((Join-Path $out "$name.png"), [Drawing.Imaging.ImageFormat]::Png)
    } finally { $graphics.Dispose(); $bitmap.Dispose() }
}
try {
    $config = @{ root=$root; parent=$app.Id; installer=$setup; sha256=$sha; tag=$tag; commit=$commit } | ConvertTo-Json -Compress
    $pipe = $preview.StandardInput.BaseStream
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($config))
    $request = [Text.Encoding]::ASCII.GetBytes($encoded + "`n")
    # Candidate is already downloaded and checksummed; measure from the local
    # handoff request as well as the actual install permit, not network download.
    $handoffClock = [Diagnostics.Stopwatch]::StartNew()
    $pipe.Write($request, 0, $request.Length)
    $pipe.Flush()
    $ready = $preview.StandardOutput.ReadLineAsync()
    if (-not $ready.Wait(25000)) { throw 'Helper did not signal within its visual test budget.' }
    if ($ready.Result -cne 'READY') {
        throw "Expected READY, read [$($ready.Result)]."
    }
    $preview.Refresh()
    $window = [Windows.Automation.AutomationElement]::FromHandle($preview.MainWindowHandle)
    if ($window.Current.Name -cne 'Updating TSUGI' -or $window.Current.IsOffscreen -or $app.HasExited) {
        throw 'Progress was not visible before the old TSUGI window closed.'
    }
    if (([TsugiWindowStyleProbe]::GetWindowLong($preview.MainWindowHandle, -16) -band 0x00C00000) -ne 0) {
        throw 'The handoff still has a native title bar.'
    }
    Save-NativeWindow $window '01-before-app-exit'

    $clock = [Diagnostics.Stopwatch]::StartNew()
    $pipe.WriteByte(1)
    $pipe.Flush()
    # Handoff::commit owns and immediately drops its stdin handle.
    $pipe.Dispose()
    $close.Invoke()
    $deadline = [DateTime]::UtcNow.AddSeconds(50)
    $captured = $false
    $afterCloseCaptured = $false
    do {
        $app.Refresh()
        if ($app.HasExited -and -not $afterCloseCaptured -and -not $window.Current.IsOffscreen) {
            Save-NativeWindow $window '02-after-app-exit'
            $afterCloseCaptured = $true
        }
        if ($app.HasExited -and (Find-Label $window 'Installing the update')) {
            if ($window.Current.IsOffscreen) { throw 'Progress disappeared during Setup.' }
            $bounds = $window.Current.BoundingRectangle
            foreach ($label in @($tag, 'Installing the update', 'Leave this window open. TSUGI will reopen on its own.', 'Step 4 of 5')) {
                $control = Find-Label $window $label
                if (-not $control -or $control.Current.IsOffscreen -or -not $bounds.Contains($control.Current.BoundingRectangle)) {
                    throw "Installer label is invisible or clipped: $label"
                }
            }
            Save-NativeWindow $window '02-installing-after-tsugi-closes'
            $captured = $true
            Write-Host "PASS: actual installing window after the old TSUGI process exited ($($bounds.Width)x$($bounds.Height))."
            break
        }
        Start-Sleep -Milliseconds 75
    } while ([DateTime]::UtcNow -lt $deadline -and -not $preview.HasExited)
    if (-not $captured) {
        $app.Refresh()
        $preview.Refresh()
        Write-Host "Window check timed out: previousExited=$($app.HasExited); helperExited=$($preview.HasExited)."
        if (-not $preview.HasExited) {
            $controls = $window.FindAll($scope, [Windows.Automation.Condition]::TrueCondition) |
                ForEach-Object { $_.Current.Name }
            Write-Host ("Native labels at timeout: " + ($controls -join ' | '))
            Save-NativeWindow $window 'diagnostic-timeout'
        }
        throw 'The installer phase was not observed after old TSUGI exited.'
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(40)
    do {
        $current = Get-Content -LiteralPath $stamp -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue
        $running = @(Get-Process -Name Tsugi -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $app.Id -and $_.Path -eq $appFile -and $_.MainWindowHandle -ne [IntPtr]::Zero })
        if ($current.commit -ceq $commit -and $running.Count -gt 0) { break }
        Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $deadline)
    if ($current.commit -cne $commit -or $running.Count -eq 0 -or [IO.File]::ReadAllText($probe) -cne $marker) {
        throw 'The exact target did not reopen automatically with the original profile marker.'
    }
    $elapsed = $clock.Elapsed.TotalSeconds
    $handoffElapsed = $handoffClock.Elapsed.TotalSeconds
    if ($FromPublic105 -or $FromPublic106 -or $FromPublic107) {
        @{ purpose='exact candidate local-package handoff'; previous=$fromTag; installed=$tag; installedCommit=$commit;
           requestToVisibleProcessSeconds=$handoffElapsed; permitToVisibleProcessSeconds=$elapsed;
           profileMarkerPreserved=$true; previousInstallerSha256=$fromHash; installedInstallerSha256=$sha } |
            ConvertTo-Json | Set-Content -LiteralPath (Join-Path $out 'candidate-upgrade-review.json') -Encoding utf8
        if ($elapsed -ge 15 -or $handoffElapsed -ge 15) { throw 'Candidate handoff exceeded the 15-second local-package request or install-permit budget.' }
    }
    Write-Host ('PASS: installed {0} and reopened in {1:F2}s from the local package handoff request (download excluded).' -f $tag, $handoffElapsed)
    Write-Host ('PASS: installed {0} and reopened without a click in {1:F2}s from install permit (download excluded).' -f $tag, $elapsed)
    if ($ReviewPublic104To105) {
        @{ purpose='candidate handoff on public installers only'; helperCommit=$env:GITHUB_SHA;
           previous=$fromTag; installed=$tag; installedCommit=$commit; permitToVisibleProcessSeconds=$elapsed;
           profileMarkerPreserved=$true; previousInstallerSha256=$fromHash; installedInstallerSha256=$sha } |
            ConvertTo-Json | Set-Content -LiteralPath (Join-Path $out 'public-payload-review.json') -Encoding utf8
        if ($elapsed -ge 15) { throw 'Public-payload helper review exceeded 15 seconds from permit to reopened window.' }
    }
    if (-not $preview.WaitForExit(10000) -or $preview.ExitCode -ne 0) { throw 'The update window did not finish normally.' }
} finally {
    try { $preview.StandardInput.Close() } catch { }
    if (-not $preview.HasExited) { $preview.Kill() }
    $preview.Dispose()
}

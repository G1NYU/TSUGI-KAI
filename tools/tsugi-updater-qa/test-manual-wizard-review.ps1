param([string]$Compiler, [string]$CandidateSetup)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($env:GITHUB_REPOSITORY -cne 'G1NYU/TSUGI' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted') { throw 'Only run Setup review on a disposable hosted runner.' }
if ($CandidateSetup) {
    if ($Compiler -or $env:GITHUB_REF -cnotin @('refs/heads/research/tsugi-1.0.6-production','refs/heads/research/tsugi-1.0.7-production','refs/heads/research/tsugi-1.0.8-production')) { throw 'Actual candidate review requires its isolated release branch.' }
    $expectedTag = if ($env:GITHUB_REF -ceq 'refs/heads/research/tsugi-1.0.8-production') { 'v1.0.8' } elseif ($env:GITHUB_REF -ceq 'refs/heads/research/tsugi-1.0.7-production') { 'v1.0.7' } else { 'v1.0.6' }
} elseif (-not $Compiler -or $env:GITHUB_REF -cne 'refs/heads/review/tsugi-native-installer-design') {
    throw 'Only compile the inert fixture on the dedicated disposable review runner.'
}
$out = New-Item -ItemType Directory -Force (Join-Path $env:RUNNER_TEMP 'tsugi-manual-wizard-review')
$fixture = New-Item -ItemType Directory -Force (Join-Path $env:RUNNER_TEMP ('tsugi-inert-fixture-' + [guid]::NewGuid()))
$stage = New-Item -ItemType Directory (Join-Path $fixture.FullName 'stage')
$setupOut = New-Item -ItemType Directory (Join-Path $fixture.FullName 'setup')
$target = Join-Path $fixture.FullName 'must-not-install'
$log = Join-Path $out.FullName 'wizard.log'
try {
    if ($CandidateSetup) {
        $setup = (Resolve-Path -LiteralPath $CandidateSetup).Path
        $identity = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $setup) 'INSTALLER-INFO.json') -Raw | ConvertFrom-Json
        if ($identity.tag -cne $expectedTag -or $identity.commit -cne $env:GITHUB_SHA -or $identity.run_id -cne $env:GITHUB_RUN_ID -or $identity.run_attempt -cne $env:GITHUB_RUN_ATTEMPT -or
            (Get-FileHash -LiteralPath $setup).Hash.ToLowerInvariant() -cne $identity.installer_sha256) { throw 'Candidate wizard installer identity mismatch.' }
    } else {
    # No usable app, real release payload, or executable is present in this fixture.
    $current = New-Item -ItemType Directory (Join-Path $stage.FullName 'current')
    'Inert text, not an executable' | Set-Content -LiteralPath (Join-Path $current.FullName 'Tsugi.exe')
    foreach ($bundle in @('music-tools', 'vault-tools', 'media-tools', 'reader-redo')) {
        $dir = New-Item -ItemType Directory (Join-Path $current.FullName $bundle)
        'Inert fixture only' | Set-Content -LiteralPath (Join-Path $dir.FullName 'fixture.txt')
    }
    foreach ($file in @('BUILD-INFO.json','LICENSE','.tsugi-installed','README-INSTALL.txt')) {
        'Inert review fixture' | Set-Content -LiteralPath (Join-Path $stage.FullName $file)
    }
    $fontTarget = New-Item -ItemType Directory -Force (Join-Path $current.FullName 'web/native-fonts')
    Copy-Item -Path (Join-Path $PSScriptRoot '../../packages/web/public/native-fonts/*') -Destination $fontTarget.FullName
    @'
function PinToolBundle(Index: Integer; Dir: String): Boolean;
begin
  Result := False;
end;
'@ | Set-Content -LiteralPath (Join-Path $stage.FullName 'tsugi-bundle-manifest.iss')
    $script = (Resolve-Path (Join-Path $PSScriptRoot '../../packages/desktop/installer/tsugi.iss')).Path
    & $Compiler "/DStageDir=$($stage.FullName)" "/DOutputDir=$($setupOut.FullName)" '/DAppVersion=0.0.0' $script |
        Tee-Object -FilePath (Join-Path $out.FullName 'compiler.log')
    if ($LASTEXITCODE -ne 0) { throw 'Failed to compile the exact Setup script with inert files.' }
    $setup = Join-Path $setupOut.FullName 'Tsugi-windows-x64-setup.exe'
    if (-not (Test-Path -LiteralPath $setup)) { throw 'No review-only fixture Setup was built.' }
    }
    Add-Type -AssemblyName System.Drawing
    Add-Type -AssemblyName WindowsBase
    Add-Type -AssemblyName UIAutomationTypes
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WizardStyleProbe {
    [DllImport("user32.dll", EntryPoint="GetWindowLongW")]
    public static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hwnd, int command);
    [DllImport("user32.dll")]
    public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")]
    public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extraInfo);
}
'@
    $desktop = [Windows.Automation.AutomationElement]::RootElement
    $desc = [Windows.Automation.TreeScope]::Descendants
    $children = [Windows.Automation.TreeScope]::Children
    $all = [Windows.Automation.Condition]::TrueCondition
    function Find-Wizard {
        foreach ($candidate in $desktop.FindAll($children, $all)) {
            if ($candidate.Current.ClassName -eq 'TWizardForm' -and -not $candidate.Current.IsOffscreen -and
                $candidate.Current.Name -match 'TSUGI') { return $candidate }
        }
    }
    function Find-Control($window, [string]$name, [bool]$button = $false) {
        foreach ($control in $window.FindAll($desc, $all)) {
            if ($control.Current.Name -match $name -and -not $control.Current.IsOffscreen -and
                (-not $button -or (($control.Current.ControlType -eq [Windows.Automation.ControlType]::Button -or $control.Current.ClassName -match 'Button$') -and $control.Current.IsEnabled))) {
                return $control
            }
        }
    }
    function Wait-Visible([scriptblock]$probe, [string]$what = 'wizard-control') {
        $deadline = [DateTime]::UtcNow.AddSeconds(15)
        do {
            try { $item = & $probe; if ($item) { return $item } } catch [Windows.Automation.ElementNotAvailableException] { }
            Start-Sleep -Milliseconds 100
        } while ([DateTime]::UtcNow -lt $deadline)
        $visible = Find-Wizard
        if ($visible) {
            Capture $visible ('timeout-' + $what)
            $visible.FindAll($desc, $all) | ForEach-Object {
                Write-Host ('  UIA [{0}] name=[{1}] enabled={2} offscreen={3}' -f $_.Current.ClassName, $_.Current.Name, $_.Current.IsEnabled, $_.Current.IsOffscreen)
            }
        } else {
            $desktop.FindAll($children, $all) | ForEach-Object {
                Write-Host ('  Window [{0}] name=[{1}] offscreen={2}' -f $_.Current.ClassName, $_.Current.Name, $_.Current.IsOffscreen)
            }
        }
        throw "Expected manual Setup control did not appear: $what"
    }
    function Press-Button($button) {
        # VCL styled buttons may expose the UIA Invoke pattern without actually
        # receiving its synthetic click. Click the center of the verified visible
        # button on this disposable interactive desktop, like a person would.
        if (-not $button.Current.IsEnabled -or $button.Current.IsOffscreen -or
            $button.Current.Name -notmatch '^(<\s*)?&?(Next|Back|Cancel|Yes|Minimize|× Close)(\s*>)?$') {
            throw 'Refusing to click an unverified or non-navigation control.'
        }
        $owner = $button
        $walker = [Windows.Automation.TreeWalker]::ControlViewWalker
        while ($owner.Current.ControlType -ne [Windows.Automation.ControlType]::Window) {
            $owner = $walker.GetParent($owner)
            if (-not $owner) { throw 'Cannot identify the button window.' }
        }
        [void][WizardStyleProbe]::SetForegroundWindow([IntPtr]$owner.Current.NativeWindowHandle)
        $bounds = $button.Current.BoundingRectangle
        $x = [int]($bounds.Left + $bounds.Width / 2)
        $y = [int]($bounds.Top + $bounds.Height / 2)
        if ($bounds.IsEmpty -or $bounds.Width -lt 8 -or $bounds.Height -lt 8) { throw 'Invalid button bounds.' }
        if (-not [WizardStyleProbe]::SetCursorPos($x, $y)) { throw 'Cannot move to the verified button.' }
        Start-Sleep -Milliseconds 100
        $underPointer = [Windows.Automation.AutomationElement]::FromPoint([Windows.Point]::new($x,$y))
        if ($underPointer.Current.ProcessId -ne $button.Current.ProcessId) { throw 'The verified Setup button is obscured.' }
        Write-Host ('Clicking visible Setup button: ' + $button.Current.Name)
        [WizardStyleProbe]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
        [WizardStyleProbe]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
    }
    function Capture($window, [string]$name) {
        $bounds = $window.Current.BoundingRectangle
        $bitmap = [Drawing.Bitmap]::new([int]$bounds.Width, [int]$bounds.Height)
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.CopyFromScreen([int]$bounds.X, [int]$bounds.Y, 0, 0, $bitmap.Size)
            $bitmap.Save((Join-Path $out.FullName ($name + '.png')), [Drawing.Imaging.ImageFormat]::Png)
        } finally { $graphics.Dispose(); $bitmap.Dispose() }
    }
    $process = Start-Process -FilePath $setup -PassThru -ArgumentList ('/CURRENTUSER /SP- /NORESTART /DIR="' + $target + '" /LOG="' + $log + '"')
    $window = Wait-Visible { Find-Wizard } 'wizard-window'
    $wizardProcessId = $window.Current.ProcessId
    if (([WizardStyleProbe]::GetWindowLong([IntPtr]$window.Current.NativeWindowHandle, -16) -band 0x00C00000) -ne 0) {
        throw 'Interactive Setup still has a native title bar.'
    }
    if (Find-Control $window '^Welcome') {
        Press-Button (Wait-Visible { Find-Control $window '^&?Next' $true } 'next-button')
    }
    $null = Wait-Visible { Find-Control $window '^Select Destination Location$' } 'destination-page'
    $null = Wait-Visible { $window.FindAll($desc, $all) | Where-Object { $_.Current.ClassName -eq 'TNewPathEdit' -and $_.Current.HasKeyboardFocus } | Select-Object -First 1 } 'initial-folder-keyboard-focus'
    $minimize = Wait-Visible { Find-Control $window '^Minimize$' $true } 'minimize-button'
    $close = Wait-Visible { Find-Control $window '^× Close$' $true } 'close-button'
    $heading = Find-Control $window '^Select Destination Location$'
    $rectMin = $minimize.Current.BoundingRectangle
    $rectClose = $close.Current.BoundingRectangle
    $rectHead = $heading.Current.BoundingRectangle
    if ($rectMin.Left -lt $rectHead.Right -or $rectMin.Right -gt $rectClose.Left -or
        [Math]::Abs($rectMin.Top - $rectClose.Top) -gt 1 -or $rectClose.Right -gt $window.Current.BoundingRectangle.Right - 8) {
        throw 'Setup window buttons overlap or escape the header.'
    }
    Capture $window '01-folder'
    $wizardHandle = [IntPtr]$window.Current.NativeWindowHandle
    Press-Button $minimize
    $null = Wait-Visible { if ([WizardStyleProbe]::IsIconic($wizardHandle)) { $true } } 'minimized-window'
    [void][WizardStyleProbe]::ShowWindow($wizardHandle, 9)
    $window = Wait-Visible { Find-Wizard } 'restored-window'
    $null = Wait-Visible { Find-Control $window '^Select Destination Location$' } 'restored-destination'
    if ([WizardStyleProbe]::IsIconic($wizardHandle)) { throw 'Setup failed to restore.' }
    Capture $window '01b-restored'
    Write-Host 'PASS: minimize and restore preserve the current Setup page.'
    Press-Button (Wait-Visible { Find-Control $window '^&?Next' $true } 'next-button')
    $null = Wait-Visible { Find-Control $window '^(Select Additional Tasks|Create a desktop shortcut)$' } 'tasks-page'
    $null = Wait-Visible { $window.FindAll($desc, $all) | Where-Object { $_.Current.ClassName -eq 'TNewCheckListBox' -and $_.Current.HasKeyboardFocus } | Select-Object -First 1 } 'tasks-keyboard-focus'
    Capture $window '02-additional-tasks'
    $instruction = Wait-Visible { Find-Control $window '^Select the additional tasks you would like Setup to perform' } 'tasks-instructions'
    $task = Wait-Visible { $window.FindAll($desc, $all) | Where-Object { $_.Current.ClassName -eq 'TNewCheckListBox' -and -not $_.Current.IsOffscreen } | Select-Object -First 1 } 'desktop-shortcut-list'
    $instructionBounds = $instruction.Current.BoundingRectangle
    $taskBounds = $task.Current.BoundingRectangle
    # Inno reserves extra height for the page-description label, even for one
    # line. Compare the wrapped label to actual checkbox geometry instead.
    Write-Host ('Wrapped instruction bounds {0}; task bounds {1}.' -f $instructionBounds, $taskBounds)
    if ($instructionBounds.Height -lt 26 -or $instructionBounds.Bottom -gt $taskBounds.Top - 2) {
        throw 'The compact tasks instruction is clipped or overlaps the checklist.'
    }
    Write-Host 'PASS: wrapped task instruction clears the desktop shortcut control.'
    Press-Button (Wait-Visible { Find-Control $window '^(<\s*)?&?Back' $true } 'back-button')
    $null = Wait-Visible { Find-Control $window '^Select Destination Location$' } 'destination-page'
    Capture $window '03-back-to-folder'
    Press-Button (Wait-Visible { Find-Control $window '^× Close$' $true } 'header-close-button')
    # Exit Setup is a styled owned dialog, not necessarily a desktop-root
    # window whose UIA name literally says Exit Setup. Tie confirmation to
    # the actual wizard child process and the exact logged cancellation prompt.
    $confirmed = $false
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    do {
        $cancelLog = Get-Content -LiteralPath $log -Raw -ErrorAction SilentlyContinue
        if ($cancelLog -match 'Setup is not complete\. If you exit now, the program will not be installed\.') {
            $candidates = @()
            try {
                $active = [Windows.Automation.AutomationElement]::FromHandle([WizardStyleProbe]::GetForegroundWindow())
                if ($active) { $candidates += $active }
            } catch [Windows.Automation.ElementNotAvailableException] { }
            $candidates += @($desktop.FindAll($children, $all))
            foreach ($dialog in $candidates) {
                try {
                    if ($dialog.Current.ProcessId -ne $wizardProcessId -or $dialog.Current.IsOffscreen) { continue }
                    $yes = Find-Control $dialog '^&?Yes$' $true
                    if ($yes) {
                        Capture $dialog '04-cancel-confirmation'
                        Press-Button $yes
                        $confirmed = $true
                        break
                    }
                } catch [Windows.Automation.ElementNotAvailableException] { }
            }
        }
        if ($confirmed -or -not (Get-Process -Id $wizardProcessId -ErrorAction SilentlyContinue)) { break }
        Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $deadline)
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    while ((Get-Process -Id $wizardProcessId -ErrorAction SilentlyContinue) -and [DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Milliseconds 100
    }
    if ((Get-Process -Id $wizardProcessId -ErrorAction SilentlyContinue) -or
        (Test-Path -LiteralPath (Join-Path $target 'current/Tsugi.exe'))) {
        foreach ($candidate in $desktop.FindAll($children, $all)) {
            if ($candidate.Current.ProcessId -eq $wizardProcessId) {
                Capture $candidate ('timeout-cancel-' + $candidate.Current.NativeWindowHandle)
                $candidate.FindAll($desc, $all) | ForEach-Object {
                    Write-Host ('  Cancel UIA [{0}] name=[{1}] enabled={2} offscreen={3}' -f $_.Current.ClassName, $_.Current.Name, $_.Current.IsEnabled, $_.Current.IsOffscreen)
                }
            }
        }
        throw 'The review fixture failed to cancel without installing.'
    }
    $logText = Get-Content -LiteralPath $log -Raw
    if ($logText -notmatch 'TSUGI private font selected: Onest' -or $logText -notmatch 'TSUGI private font selected: Outfit SemiBold') {
        throw 'Both private Setup font registrations and selections were not confirmed by the log.'
    }
    $sourceKind = if ($CandidateSetup) { 'exact candidate installer' } else { 'inert fixture compiled from exact Setup source' }
    Write-Host "PASS: $sourceKind, title bar removed, private fonts selected, Next/Back/Cancel verified without installing."
} finally {
    # The fixture directory contains only temporary files created above. Upload
    # logs and screenshots separately; the review-only Setup is never an artifact.
    if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $fixture.FullName -Recurse -Force -ErrorAction SilentlyContinue
}

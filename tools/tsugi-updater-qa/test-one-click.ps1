param([switch]$MeasurePublicUpgrade, [string]$ReplacementShell)
$ErrorActionPreference = 'Stop'
if ($ReplacementShell -and -not $MeasurePublicUpgrade) { throw 'A replacement shell is for the isolated timing test only.' }
if ($env:RUNNER_ENVIRONMENT -cne 'github-hosted') { throw 'Use an isolated hosted runner only.' }
& "$PSScriptRoot/test-handoff-worker.ps1"
if ($MeasurePublicUpgrade) {
  $candidateVersion = '1.0.1'
  $publicVersion = '1.0.2'
  $publicCommit = 'c92883c260e20a66d1b13810f15db9df3a369b2f'
  $startingCommit = '3b7e69a5185db4e3a8d0cab7701f44566a106668'
} else {
  $candidateVersion, $publicVersion, $publicCommit, $fixtureVersion, $fixtureCommit = switch -CaseSensitive ($env:GITHUB_REF) {
    'refs/heads/research/tsugi-0.9.7-rc' { '0.9.7', '0.9.6', '3e6ac8f2e7f2dd42e6a910ab84fbbe28813c70b1', '0.9.5', '1331cac476ccb335c25bc12267b8c8881f838f6d' }
    'refs/heads/research/tsugi-0.9.8-rc' { '0.9.8', '0.9.7', '0f4aab79afbe3e35b4ba8dbf51f1f20808dd5ba3', '0.9.6', '3e6ac8f2e7f2dd42e6a910ab84fbbe28813c70b1' }
    'refs/heads/research/tsugi-0.9.9-rc' { '0.9.9', '0.9.8', '77c691a045af4acdcd9bbfc42b9329196f0c4e8e', '0.9.7', '0f4aab79afbe3e35b4ba8dbf51f1f20808dd5ba3' }
    'refs/heads/research/tsugi-1.0.0-rc' { '1.0.0', '0.9.9', 'db75c5b387ed2688f5f205f3b0c57fd6c90b0aa4', '0.9.8', '77c691a045af4acdcd9bbfc42b9329196f0c4e8e' }
    'refs/heads/research/tsugi-automix-refill' { '1.0.1', '1.0.1', '3b7e69a5185db4e3a8d0cab7701f44566a106668', '1.0.0', '4d48a6a044cbb1a54f7b29eee29989eb881cd8f4' }
    'refs/heads/research/tsugi-1.0.2-rc' { '1.0.2', '1.0.1', '3b7e69a5185db4e3a8d0cab7701f44566a106668', '1.0.0', '4d48a6a044cbb1a54f7b29eee29989eb881cd8f4' }
    default { throw 'Unexpected updater test branch.' }
  }
  $startingCommit = $env:GITHUB_SHA
}
$headers = @{ 'User-Agent' = 'TSUGI Windows release acceptance' }
if ($env:TSUGI_QA_RELEASE_TOKEN) {
  $headers.Authorization = 'Bearer ' + $env:TSUGI_QA_RELEASE_TOKEN
  Remove-Item Env:TSUGI_QA_RELEASE_TOKEN
}
$latest = Invoke-RestMethod -Headers $headers -MaximumRedirection 0 -Uri 'https://api.github.com/repos/G1NYU/TSUGI/releases/latest'
$headers.Remove('Authorization')
if ($latest.tag_name -cne ('v'+$publicVersion) -or $latest.target_commitish -cne $publicCommit) { throw 'Unexpected public Latest release.' }
if ($MeasurePublicUpgrade) {
  $exe = Join-Path $env:RUNNER_TEMP 'tsugi-timing-v1.0.1-setup.exe'
  Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/G1NYU/TSUGI/releases/download/v1.0.1/Tsugi-windows-x64-setup.exe' -OutFile $exe
  $expectedHash = '8f651bbc8a4df213f0559be1a35ce6a0828182454e128b79885fba12ab000c9e'
} else {
  $exe = (Resolve-Path 'installer-output/Tsugi-windows-x64-setup.exe').Path
  $expectedHash = ((Get-Content -LiteralPath 'installer-output/SHA256SUMS.txt' -Raw).Trim() -split '\s+')[0]
}
if ($expectedHash -cnotmatch '^[a-f0-9]{64}$' -or (Get-FileHash $exe).Hash.ToLowerInvariant() -cne $expectedHash) { throw 'Starting installer hash mismatch.' }
$root = Join-Path $env:RUNNER_TEMP 'tsugi-one-click-exact-candidate'
$install = Start-Process -FilePath $exe -ArgumentList ('/CURRENTUSER /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR="' + $root + '"') -WindowStyle Hidden -Wait -PassThru
if ($install.ExitCode -ne 0) { throw "Candidate installation failed: $($install.ExitCode)" }
$stamp = Join-Path $root 'BUILD-INFO.json'
$info = Get-Content -LiteralPath $stamp -Raw | ConvertFrom-Json
if ($info.releaseVersion -cne $candidateVersion -or $info.commit -cne $startingCommit) { throw 'Wrong starting install.' }
if ($ReplacementShell) {
  Copy-Item -LiteralPath (Resolve-Path $ReplacementShell) -Destination (Join-Path $root 'current/Tsugi.exe') -Force
}
if (-not $MeasurePublicUpgrade) {
  # Fixture stamp only; the candidate's installed renderer and executable are untouched.
  $info.releaseVersion = $fixtureVersion
  $info.commit = $fixtureCommit
  $info | ConvertTo-Json | Set-Content -LiteralPath $stamp -Encoding utf8
}
$record = Join-Path $env:RUNNER_TEMP 'tsugi-one-click-visual'
New-Item -ItemType Directory -Path $record -Force | Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
function Capture([string]$name) {
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bitmap = [Drawing.Bitmap]::new($b.Width,$b.Height)
  $graphics = [Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.CopyFromScreen($b.X,$b.Y,0,0,$b.Size)
    $bitmap.Save((Join-Path $record "$name.png"),[Drawing.Imaging.ImageFormat]::Png)
  } finally { $graphics.Dispose(); $bitmap.Dispose() }
}
Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName UIAutomationClient
$desktop = [Windows.Automation.AutomationElement]::RootElement
$scope = [Windows.Automation.TreeScope]::Children
$buttonScope = [Windows.Automation.TreeScope]::Descendants
$app = Join-Path $root 'current/Tsugi.exe'
$initial = Start-Process -FilePath $app -WorkingDirectory (Split-Path -Parent $app) -PassThru
function Find-AppControl([string]$name, [Diagnostics.Process]$process = $initial) {
  $process.Refresh()
  if ($process.HasExited) { throw "TSUGI exited before showing '$name'." }
  $window = $process.MainWindowHandle
  if ($window -eq [IntPtr]::Zero) { return }
  $appWindow = [Windows.Automation.AutomationElement]::FromHandle($window)
  $condition = [Windows.Automation.PropertyCondition]::new(
    [Windows.Automation.AutomationElement]::NameProperty, $name,
    [Windows.Automation.PropertyConditionFlags]::IgnoreCase)
  $matches = $appWindow.FindAll($buttonScope, $condition)
  foreach ($match in $matches) { if ($match.Current.ControlType -eq [Windows.Automation.ControlType]::ComboBox) { return $match } }
  if ($matches.Count) { return $matches[0] }
}
function Press-AppButton([string]$name, [int]$seconds) {
  $deadline = [DateTime]::UtcNow.AddSeconds($seconds)
  do {
    $button = Find-AppControl $name
    $pattern = $null
    if ($button -and $button.Current.IsEnabled -and
        $button.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
      Write-Host "Pressing $name in TSUGI."
      if ($name -ceq 'Download and install') {
        Capture '01-download-and-install'
        $downloadClock.Restart()
      }
      $pattern.Invoke()
      return
    }
    Start-Sleep -Seconds 1
  } while ([DateTime]::UtcNow -lt $deadline)
  $initial.Refresh()
  if ($initial.MainWindowHandle -ne [IntPtr]::Zero) {
    $window = [Windows.Automation.AutomationElement]::FromHandle($initial.MainWindowHandle)
    $controls = foreach ($node in $window.FindAll($buttonScope,[Windows.Automation.Condition]::TrueCondition)) {
      if ($node.Current.Name) { $node.Current.Name }
    }
    Write-Host ('Visible controls: ' + (($controls | Select-Object -First 55) -join ' | '))
  }
  throw "Could not click '$name' on the isolated Windows runner."
}
# A new profile can enter Reader without adding a TMDB key or streaming account.
if (-not (Find-AppControl 'Tsugi updates')) {
  $deadline = [DateTime]::UtcNow.AddSeconds(25)
  do {
    $purpose = Find-AppControl 'Use Tsugi for'
    if ($purpose -and $purpose.Current.ControlType -eq [Windows.Automation.ControlType]::ComboBox) { break }
    Start-Sleep -Seconds 1
  } while ([DateTime]::UtcNow -lt $deadline)
  if ($purpose -and $purpose.Current.ControlType -eq [Windows.Automation.ControlType]::ComboBox) {
    Add-Type -AssemblyName System.Windows.Forms
    $shell = New-Object -ComObject WScript.Shell
    $choiceName = [Windows.Automation.PropertyCondition]::new(
      [Windows.Automation.AutomationElement]::NameProperty, 'Manga & Books')
    for ($attempt = 0; $attempt -lt 3 -and -not (Find-AppControl 'Enter Manga & Books'); $attempt++) {
      $purpose = Find-AppControl 'Use Tsugi for'
      $select = $null
      $choice = $purpose.FindFirst($buttonScope, $choiceName)
      if ($choice -and $choice.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$select)) {
        try { $select.Select() } catch { Write-Host 'Reader selection requires the keyboard fallback.' }
      }
      if (-not (Find-AppControl 'Enter Manga & Books') -and $shell.AppActivate($initial.Id)) {
        $purpose.SetFocus()
        Start-Sleep -Milliseconds 180
        if ($attempt -eq 1) { [Windows.Forms.SendKeys]::SendWait('%{DOWN}{END}{ENTER}') }
        else { [Windows.Forms.SendKeys]::SendWait('{END}') }
      }
      Start-Sleep -Milliseconds 500
    }
    Press-AppButton 'Enter Manga & Books' 30
  }
}
Press-AppButton 'Tsugi updates' 45
Press-AppButton 'Check for updates' 40
if ($MeasurePublicUpgrade) {
  $profileProbe = Join-Path $env:LOCALAPPDATA 'Tsugi/updater-qa-preserve.txt'
  $profileMarker = [Guid]::NewGuid().ToString()
  [IO.File]::WriteAllText($profileProbe, $profileMarker)
}
$downloadClock = [Diagnostics.Stopwatch]::new()
Press-AppButton 'Download and install' 40
$seenInstaller = $false
$setupCaptured = $false
$progressCondition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, 'Updating TSUGI')
$handoffAt = $null
$exitAt = $null
$setupAt = $null
$downloadAt = $null
if ($MeasurePublicUpgrade) {
  $asset = @($latest.assets | Where-Object name -CEQ 'Tsugi-windows-x64-setup.exe')
  if ($asset.Count -ne 1 -or $asset[0].digest -cnotmatch '^sha256:[a-f0-9]{64}$' -or $asset[0].size -le 0) { throw 'Unexpected published Setup metadata.' }
  $stage = Join-Path $env:LOCALAPPDATA ("Tsugi/tsugi-updates/v$publicVersion-" + $asset[0].digest.Substring(7))
}
$deadline = [DateTime]::UtcNow.AddMinutes(6)
do {
  $initial.Refresh()
  if ($null -eq $exitAt -and $initial.HasExited) { $exitAt = $downloadClock.Elapsed.TotalSeconds }
  if ($MeasurePublicUpgrade -and $null -eq $downloadAt) {
    $package = Get-Item -LiteralPath (Join-Path $stage 'installer.part'), (Join-Path $stage 'Tsugi-windows-x64-setup.exe') -ErrorAction SilentlyContinue
    if ($package | Where-Object Length -EQ $asset[0].size) { $downloadAt = $downloadClock.Elapsed.TotalSeconds }
  }
  if ($null -eq $handoffAt -and -not $initial.HasExited) {
    try {
      if (Find-AppControl 'Installing update') { $handoffAt = $downloadClock.Elapsed.TotalSeconds }
    } catch { if (-not $initial.HasExited) { throw } }
  }
  if (-not $seenInstaller -and $initial.HasExited -and (Get-Process -Name 'Tsugi-windows-x64-setup' -ErrorAction SilentlyContinue)) {
    $setupAt = $downloadClock.Elapsed.TotalSeconds
    $seenInstaller = $true
    if ($null -ne $handoffAt) {
      Write-Host ('PASS: Setup started {0:F2} seconds after observing Installing update.' -f ($downloadClock.Elapsed.TotalSeconds - $handoffAt))
    }
    Write-Host ('PASS: real Setup process started {0:F2} seconds after Download and install (including download and verification).' -f $downloadClock.Elapsed.TotalSeconds)
  }
  if ($initial.HasExited -and -not $setupCaptured) {
    $visibleStatus = $desktop.FindFirst($scope, $progressCondition)
    if ($visibleStatus -and -not $visibleStatus.Current.IsOffscreen) {
      if ($env:GITHUB_REF -ceq 'refs/heads/research/tsugi-updater-window') {
        $bounds = $visibleStatus.Current.BoundingRectangle
        $screen = [Windows.Forms.Screen]::FromPoint([Drawing.Point]::new(
          [int]($bounds.Left + $bounds.Width / 2), [int]($bounds.Top + $bounds.Height / 2))).WorkingArea
        if ($bounds.Width -lt 420 -or $bounds.Height -lt 180 -or
            $bounds.Left -lt $screen.Left - 8 -or $bounds.Top -lt $screen.Top - 8 -or
            $bounds.Right -gt $screen.Right + 8 -or $bounds.Bottom -gt $screen.Bottom + 8) {
          throw 'Native update window is missing or clipped.'
        }
        Write-Host "PASS: native update window is visible within the monitor bounds ($($bounds.Width)x$($bounds.Height))."
      }
      Capture '02-visible-install-progress'
      $setupCaptured = $true
      Write-Host ('PASS: update progress was visible after TSUGI closed, at {0:F2} seconds from the download click.' -f $downloadClock.Elapsed.TotalSeconds)
    }
  }
  $currentInfo = Get-Content -LiteralPath $stamp -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue
  $reopened = @(Get-Process -Name Tsugi -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $initial.Id -and $_.Path -ceq $app })
  if ($currentInfo.releaseVersion -ceq $publicVersion -and $currentInfo.commit -ceq $publicCommit -and $initial.HasExited -and $reopened.Count -gt 0) {
    if (-not $seenInstaller -or -not $setupCaptured) { throw 'New build reopened without observing both Setup and a visible progress window.' }
    if (-not $MeasurePublicUpgrade) {
      $nativeLogs = Get-ChildItem -LiteralPath (Join-Path $env:LOCALAPPDATA 'Tsugi/logs') -File -Filter '*.log' -ErrorAction Stop
      if (-not ($nativeLogs | Select-String -SimpleMatch 'TSUGI updater: handing off with a fresh release check')) {
        throw 'Native logs did not confirm the no-extra-GitHub-request handoff.'
      }
      Write-Host 'PASS: fresh release proof reused during the real Windows handoff.'
    }
    $visibleDeadline = [DateTime]::UtcNow.AddSeconds(15)
    do {
      $reopened[0].Refresh()
      if ($reopened[0].HasExited) { throw 'Updated TSUGI exited before displaying a window.' }
      if ($reopened[0].MainWindowHandle -ne [IntPtr]::Zero) { break }
      Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $visibleDeadline)
    if ($reopened[0].MainWindowHandle -eq [IntPtr]::Zero) { throw 'Updated TSUGI did not display a window.' }
    $reopenAt = $downloadClock.Elapsed.TotalSeconds
    if ($MeasurePublicUpgrade) {
      if ($null -eq $downloadAt) { throw 'Download completion was not observed.' }
      # Measure a usable WebView separately from a native HWND appearing.
      $readyDeadline = [DateTime]::UtcNow.AddSeconds(15)
      $readyAt = $null
      do {
        $readyControl = Find-AppControl 'Tsugi updates' -process $reopened[0]
        if ($readyControl -and $readyControl.Current.IsEnabled -and -not $readyControl.Current.IsOffscreen) {
          $onReady = $null
          if ($readyControl.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$onReady)) {
            $readyAt = $downloadClock.Elapsed.TotalSeconds
            $onReady.Invoke()
            break
          }
        }
        Start-Sleep -Milliseconds 100
      } while ([DateTime]::UtcNow -lt $readyDeadline)
      if ($null -eq $readyAt) { throw 'The reopened WebView never exposed an enabled Updates control.' }
      $readyDeadline = [DateTime]::UtcNow.AddSeconds(5)
      do {
        $checkControl = Find-AppControl 'Check for updates' -process $reopened[0]
        if ($checkControl -and $checkControl.Current.IsEnabled -and -not $checkControl.Current.IsOffscreen) { break }
        Start-Sleep -Milliseconds 100
      } while ([DateTime]::UtcNow -lt $readyDeadline)
      if (-not $checkControl -or -not $checkControl.Current.IsEnabled -or $checkControl.Current.IsOffscreen) {
        throw 'The reopened WebView did not respond to the Updates control.'
      }

      if ($ReplacementShell) {
        $logs = Get-ChildItem -LiteralPath (Join-Path $env:LOCALAPPDATA 'Tsugi/logs') -File -Filter '*.log'
        $phases = @($logs | Select-String -SimpleMatch 'TSUGI updater handoff:')
        if (-not ($phases | Where-Object Line -Match 'helper_prewarmed=true')) {
          throw 'The patched update did not use the prewarmed helper.'
        }
        $phases | ForEach-Object { Write-Host $_.Line }
      }

      if ([IO.File]::ReadAllText($profileProbe) -cne $profileMarker) { throw 'Upgrade did not preserve the disposable profile marker.' }
      $timings = [ordered]@{
        lane = $(if ($ReplacementShell) { 'candidate-shell' } else { 'public-baseline' })
        download_seconds = [Math]::Round($downloadAt, 2)
        download_to_exit_seconds = [Math]::Round($exitAt - $downloadAt, 2)
        exit_to_setup_seconds = [Math]::Round($setupAt - $exitAt, 2)
        setup_to_window_seconds = [Math]::Round($reopenAt - $setupAt, 2)
        total_seconds = [Math]::Round($reopenAt, 2)
        download_to_usable_seconds = [Math]::Round($readyAt - $downloadAt, 2)
        window_to_usable_seconds = [Math]::Round($readyAt - $reopenAt, 2)
      }
      $timings | ConvertTo-Json -Compress | Tee-Object -FilePath (Join-Path $record 'timings.json')
    }
    Capture '03-automatically-reopened'
    Write-Host ('PASS: exact public {0} reopened at the same path in {1:F2} seconds; no clicks after Download and install.' -f $publicVersion, $reopenAt)
    exit 0
  }
  if ($initial.HasExited) {
    foreach ($window in $desktop.FindAll($scope,[Windows.Automation.Condition]::TrueCondition)) {
      if ($window.Current.Name -ceq 'TSUGI update') {
        $names = $window.FindAll($buttonScope,[Windows.Automation.Condition]::TrueCondition) | ForEach-Object { $_.Current.Name }
        throw ('Updater error dialog: ' + ($names -join ' | '))
      }
    }
  }
  Start-Sleep -Milliseconds 250
} while ([DateTime]::UtcNow -lt $deadline)
throw "One-click update did not automatically reopen the exact public build. Setup observed=$seenInstaller; previous app exited=$($initial.HasExited)."

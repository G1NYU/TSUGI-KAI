# Exercise install, in-place upgrade and uninstall using a selected path.
param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$PortableZip,
    [Parameter(Mandatory)][string]$Version,
    [switch]$AllUsers,
    [string]$PreviousInstaller,
    [string]$PreviousVersion
)
$ErrorActionPreference = 'Stop'
$setup = (Resolve-Path -LiteralPath $Installer).Path
if ([bool]$PreviousInstaller -ne [bool]$PreviousVersion) { throw 'Both previous installer and version are required for an upgrade test' }
$previousSetup = if ($PreviousInstaller) { (Resolve-Path -LiteralPath $PreviousInstaller).Path } else { $null }
$zip = (Resolve-Path -LiteralPath $PortableZip).Path
$id = [Guid]::NewGuid().ToString('N')
$root = Join-Path $env:RUNNER_TEMP "tsugi-install-smoke-$id"
$other = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Where-Object { $_.DeviceID -ne $env:SystemDrive -and $_.FreeSpace -gt 3GB } | Select-Object -First 1)
if ($other.Count -eq 1) {
    $candidate = Join-Path ($other[0].DeviceID + '\') "tsugi-install-smoke-$id"
    try { New-Item -ItemType Directory -Path $candidate | Out-Null; $root = $candidate } catch { Write-Host 'Alternate drive not writable; using temporary test root.' }
}
New-Item -ItemType Directory -Path $root -Force | Out-Null
$target = Join-Path $root 'Custom TSUGI Kai folder'
$expected = Join-Path $root 'expected'
$mode = '/CURRENTUSER'
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\G1NYU.TSUGI.KAI.Windows_is1'
$otherRegistry = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\G1NYU.TSUGI.KAI.Windows_is1'
$programs = [Environment]::GetFolderPath('Programs')
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
if ($AllUsers) {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]::new($identity)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'All-users installer smoke requires an elevated Windows runner'
    }
    $mode = '/ALLUSERS'
    $target = Join-Path $env:ProgramFiles "TSUGI Kai Installer Smoke $id"
    $registry = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\G1NYU.TSUGI.KAI.Windows_is1'
    $otherRegistry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\G1NYU.TSUGI.KAI.Windows_is1'
    $programs = [Environment]::GetFolderPath('CommonPrograms')
    $desktop = [Environment]::GetFolderPath('CommonDesktopDirectory')
}
$shortcut = Join-Path $programs 'TSUGI Kai\TSUGI Kai.lnk'
$desktopShortcut = Join-Path $desktop 'TSUGI Kai.lnk'
$data = Join-Path $env:LOCALAPPDATA 'TSUGI Kai'
$sentinel = Join-Path $data "installer-smoke-$id.txt"
$createdDataDir = -not (Test-Path -LiteralPath $data)
$runtime = Join-Path $data 'read-tools'
$runtimeCreated = $false
$expectedAppId = 'G1NYU.TSUGI.KAI.Windows'
if ((Test-Path $registry) -or (Test-Path $otherRegistry) -or (Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath $runtime)) { throw 'Installer smoke requires a clean runner account and installation/runtime location' }
if ((Test-Path $shortcut) -or (Test-Path $desktopShortcut)) { throw 'Installer smoke requires fresh shortcuts' }
function Install-Test([string]$Destination, [string]$Program = $setup) {
    $arguments = "$mode /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /TASKS=desktopicon /DIR=" + '"' + $Destination + '"'
    $result = Start-Process -FilePath $Program -ArgumentList $arguments -PassThru -Wait
    if ($result.ExitCode -ne 0) { throw "Installer returned $($result.ExitCode)" }
}
function Assert-ApplicationIdentity([string]$Executable) {
    $probe = Start-Process -FilePath $Executable -ArgumentList @('--check-windows-app-id', $expectedAppId) -PassThru -Wait
    if ($probe.ExitCode -ne 0) { throw "Process AppUserModelID does not match $expectedAppId" }
}
function Assert-Payload {
    foreach ($file in Get-ChildItem -LiteralPath (Join-Path $expected 'current') -File -Recurse -Force) {
        $relative = [IO.Path]::GetRelativePath($expected, $file.FullName)
        $installed = Join-Path $target $relative
        if (-not (Test-Path -LiteralPath $installed -PathType Leaf)) { throw "Installed payload missing $relative" }
        if ((Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash -cne (Get-FileHash -LiteralPath $installed -Algorithm SHA256).Hash) { throw "Installed payload differs: $relative" }
    }
    foreach ($name in @('BUILD-INFO.json','LICENSE')) {
        if ((Get-FileHash -LiteralPath (Join-Path $expected $name) -Algorithm SHA256).Hash -cne (Get-FileHash -LiteralPath (Join-Path $target $name) -Algorithm SHA256).Hash) { throw "Installed identity differs: $name" }
    }
    if (Test-Path -LiteralPath (Join-Path $target '.portable')) { throw 'Installed copy incorrectly marked portable' }
    $exe = Join-Path $target 'current/Tsugi-Kai.exe'
    Assert-ApplicationIdentity $exe
    foreach ($probe in @(@('--check-tsugi-installation',0),@('--check-vault-engine',0),@('--check-media-tools',0),@('--check-reading-setup',2))) {
        $result = Start-Process -FilePath $exe -ArgumentList $probe[0] -PassThru -Wait
        if ($result.ExitCode -ne $probe[1]) { throw "Installed probe $($probe[0]) returned $($result.ExitCode), expected $($probe[1])" }
    }
    if (Test-Path -LiteralPath (Join-Path $expected 'current/reader-redo') -PathType Container) {
        $viewer = Start-Process -FilePath $exe -ArgumentList '--check-reader-webview' -PassThru -Wait
        if ($viewer.ExitCode -ne 0) { throw 'Installed EXE did not advertise Reader Open in WebView' }
    }
    & (Join-Path $PSScriptRoot 'verify-music-tools.ps1') -Directory (Join-Path $target 'current/music-tools')
    $entry = Get-ItemProperty -LiteralPath $registry
    if (Test-Path $otherRegistry) { throw 'Installer registered the wrong or duplicate scope' }
    if ($entry.DisplayName -notlike 'TSUGI Kai*' -or $entry.DisplayVersion -cne $Version -or $entry.InstallLocation.TrimEnd('\') -ne $target.TrimEnd('\')) { throw 'Installed application registration mismatch' }
    $shell = New-Object -ComObject WScript.Shell
    $propertyShell = New-Object -ComObject Shell.Application
    foreach ($link in @($shortcut,$desktopShortcut)) {
        if (-not (Test-Path -LiteralPath $link -PathType Leaf)) { throw "Missing shortcut $link" }
        $saved = $shell.CreateShortcut($link)
        if ($saved.TargetPath -ne $exe) { throw 'Shortcut target mismatch' }
        if ($saved.IconLocation -match '^(.*),\s*0\s*$') {
            $iconPath = [Environment]::ExpandEnvironmentVariables($Matches[1].Trim().Trim('"'))
            if ($iconPath -ne $exe) { throw "Shortcut icon path mismatch: $link" }
        } else {
            throw "Shortcut must explicitly use the TSUGI executable's first icon: $link"
        }
        $folder = $propertyShell.NameSpace((Split-Path -Parent $link))
        $item = if ($folder) { $folder.ParseName((Split-Path -Leaf $link)) } else { $null }
        $actualAppId = if ($item) { $item.ExtendedProperty('System.AppUserModel.ID') } else { $null }
        if ([string]$actualAppId -cne $expectedAppId) { throw "Shortcut AppUserModelID mismatch: $link" }
    }
    Write-Host "PASS: installed process and both saved shortcuts share $expectedAppId and the TSUGI executable icon."
}
function Remove-TestInstall {
    $uninstaller = @(Get-ChildItem -LiteralPath $target -Filter 'unins*.exe' -File -ErrorAction SilentlyContinue)
    if ($uninstaller.Count -ne 1) { throw 'Expected one uninstaller in the test folder' }
    $result = Start-Process -FilePath $uninstaller[0].FullName -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -PassThru -Wait
    if ($result.ExitCode -ne 0) { throw "Uninstaller returned $($result.ExitCode)" }
}
try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $expected)
    $portableExe = Join-Path $expected 'current/Tsugi-Kai.exe'
    Assert-ApplicationIdentity $portableExe
    $negativeProbe = Start-Process -FilePath $portableExe -ArgumentList @('--check-windows-app-id', 'velopack.aiostreams-desktop') -PassThru -Wait
    if ($negativeProbe.ExitCode -ne 2) { throw 'Portable TSUGI must reject the inherited AIOStreams AppUserModelID' }
    Write-Host "PASS: portable process uses $expectedAppId, not the inherited AIOStreams identity."
    $portableFixture = Join-Path $root 'Protected portable folder'
    New-Item -ItemType Directory -Path $portableFixture | Out-Null
    'Portable fixture, do not overwrite' | Set-Content -LiteralPath (Join-Path $portableFixture '.portable') -Encoding ascii
    $blockedArgs = "$mode /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR=" + '"' + $portableFixture + '"'
    $blocked = Start-Process -FilePath $setup -ArgumentList $blockedArgs -PassThru -Wait
    if ($blocked.ExitCode -eq 0 -or (Test-Path -LiteralPath (Join-Path $portableFixture 'current/Tsugi-Kai.exe')) -or (Test-Path $registry)) { throw 'Setup did not protect an existing portable folder' }
    if ((Get-Content -LiteralPath (Join-Path $portableFixture '.portable') -Raw).Trim() -cne 'Portable fixture, do not overwrite') { throw 'Portable marker changed' }
    if ($previousSetup) {
        Install-Test $target $previousSetup
        $previousEntry = Get-ItemProperty -LiteralPath $registry
        if ($previousEntry.DisplayVersion -cne $PreviousVersion -or $previousEntry.InstallLocation.TrimEnd('\') -ne $target.TrimEnd('\') -or (Test-Path $otherRegistry)) {
            throw 'Previous installer registration does not match the upgrade fixture'
        }
        $previousExe = Join-Path $target 'current/Tsugi-Kai.exe'
        Assert-ApplicationIdentity $previousExe
        if ($PreviousVersion -ceq $Version -and
            (Get-FileHash -LiteralPath $previousExe -Algorithm SHA256).Hash -ceq (Get-FileHash -LiteralPath $portableExe -Algorithm SHA256).Hash) {
            throw 'Same-version upgrade fixture already contains the new EXE'
        }
    } else {
        $regularFixture = Join-Path $root 'regular-tsugi-install'
    New-Item -ItemType Directory -Path (Join-Path $regularFixture 'current') -Force | Out-Null
    'TSUGI-INSTALLATION-1' | Set-Content -LiteralPath (Join-Path $regularFixture '.tsugi-installed') -Encoding ascii
    'Regular edition sentinel' | Set-Content -LiteralPath (Join-Path $regularFixture 'current/Tsugi.exe') -Encoding ascii
    $regularHash = (Get-FileHash -LiteralPath (Join-Path $regularFixture 'current/Tsugi.exe')).Hash
    $arguments = "$mode /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR=" + '"' + $regularFixture + '"'
    $blocked = Start-Process -FilePath $setup -ArgumentList $arguments -PassThru -Wait
    if ($blocked.ExitCode -eq 0 -or (Test-Path -LiteralPath (Join-Path $regularFixture 'current/Tsugi-Kai.exe')) -or (Get-FileHash -LiteralPath (Join-Path $regularFixture 'current/Tsugi.exe')).Hash -cne $regularHash) {
        throw 'Kai installer must reject and preserve regular TSUGI installations'
    }
    Install-Test $target
        Assert-Payload
    }
    New-Item -ItemType Directory -Path $data -Force | Out-Null
    'Preserve personal data' | Set-Content -LiteralPath $sentinel -Encoding ascii
    # Recreate the two test-owned shortcuts with the old implicit identity.
    # Upgrade must replace them, not require a clean install to repair them.
    $legacyShell = New-Object -ComObject WScript.Shell
    foreach ($link in @($shortcut,$desktopShortcut)) {
        Remove-Item -LiteralPath $link -Force
        $legacy = $legacyShell.CreateShortcut($link)
        $legacy.TargetPath = Join-Path $target 'current/Tsugi-Kai.exe'
        $legacy.WorkingDirectory = Join-Path $target 'current'
        $legacy.Save()
    }
    Install-Test $target
    Assert-Payload
    if ((Get-Content -LiteralPath $sentinel -Raw).Trim() -cne 'Preserve personal data') { throw 'Upgrade modified user data' }
    if ($AllUsers) {
        # Exercise the actual first-time Reader setup in Program Files, not
        # merely a successful installer copy. Downloads must stay per-user.
        $runtimeCreated = $true
        $exe = Join-Path $target 'current/Tsugi-Kai.exe'
        $prepare = Start-Process -FilePath $exe -ArgumentList '--prepare-reading' -PassThru -Wait
        if ($prepare.ExitCode -ne 0) { throw "Installed Reader preparation failed: $($prepare.ExitCode)" }
        foreach ($name in @('jre/bin/java.exe','bin/Suwayomi-Server.jar','launcher/TsugiReadLauncher.class')) {
            if (-not (Test-Path -LiteralPath (Join-Path $runtime $name) -PathType Leaf)) { throw "Per-user runtime missing $name" }
        }
        $ready = Start-Process -FilePath $exe -ArgumentList '--check-reading-setup' -PassThru -Wait
        if ($ready.ExitCode -ne 0) { throw 'Installed Reader runtime not detected after preparation' }
        if (Test-Path -LiteralPath (Join-Path $expected 'current/reader-redo') -PathType Container) {
            $redo = Start-Process -FilePath $exe -ArgumentList '--check-kotatsu-read-setup' -PassThru -Wait
            if ($redo.ExitCode -ne 0) { throw "Installed EXE could not open the packaged Kotatsu registry: $($redo.ExitCode)" }
        }
        if (Test-Path -LiteralPath (Join-Path $target 'current/read-tools')) { throw 'Reader wrote into Program Files' }
    }
    Remove-TestInstall
    if ($AllUsers -and -not (Test-Path -LiteralPath (Join-Path $runtime 'bin/Suwayomi-Server.jar'))) { throw 'Uninstall deleted per-user Reader runtime' }
    if ((Test-Path -LiteralPath (Join-Path $target 'current/Tsugi-Kai.exe')) -or (Test-Path -LiteralPath (Join-Path $target '.tsugi-kai-installed')) -or (Test-Path $registry) -or (Test-Path $shortcut) -or (Test-Path $desktopShortcut)) { throw 'Uninstaller left registered program files or shortcuts' }
    if ((Get-Content -LiteralPath $sentinel -Raw).Trim() -cne 'Preserve personal data') { throw 'Uninstall modified user data' }
    if ($previousSetup) { Write-Host "PASS: preserved data upgrading TSUGI $PreviousVersion to $Version in the same folder and scope." }
    Write-Host "PASS: $mode selectable install folder ($target), exact program files, native probes, shortcuts, upgrade and uninstall with preserved personal data."
} finally {
    if (Test-Path -LiteralPath $sentinel) { Remove-Item -LiteralPath $sentinel -Force }
    if ($runtimeCreated -and (Test-Path -LiteralPath $runtime)) { Remove-Item -LiteralPath $runtime -Recurse -Force }
    if ($createdDataDir -and (Test-Path -LiteralPath $data) -and -not (Get-ChildItem -LiteralPath $data -Force | Select-Object -First 1)) { Remove-Item -LiteralPath $data }
    if (Test-Path -LiteralPath (Join-Path $target 'current/Tsugi-Kai.exe')) {
        try { Remove-TestInstall } catch { Write-Warning 'Test uninstaller cleanup failed.' }
    }
    if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}

#requires -Version 7.0
# Stages a fresh, disposable source-matched runtime on Windows.
# It does not update an existing installation, make a release, or create an archive.
[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[0-9a-f]{40}$')]
    [string]$ExpectedCommit,

    [Parameter(Mandatory = $true)]
    [string]$Destination
)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString() -ne 'X64') {
    throw 'Use an x64 Windows development machine or runner.'
}

$root = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$stage = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $stage) { throw 'Choose a new, unused destination. Nothing will be replaced.' }
if ($stage.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Choose a disposable destination outside the source checkout.'
}
if ($stage.EndsWith([IO.Path]::DirectorySeparatorChar)) { $stage = $stage.TrimEnd([IO.Path]::DirectorySeparatorChar) }

function Confirm-Command([string]$Step) {
    if ($LASTEXITCODE -ne 0) { throw "$Step failed with exit code $LASTEXITCODE." }
}

Push-Location $root
try {
    $actualCommit = (git rev-parse HEAD).Trim()
    Confirm-Command 'Read source revision'
    if ($actualCommit -cne $ExpectedCommit) { throw "Expected $ExpectedCommit; checkout is $actualCommit." }
    $dirty = @(git status --porcelain --untracked-files=normal)
    Confirm-Command 'Read checkout status'
    if ($dirty.Count) { throw 'Use a clean checkout of the exact source revision.' }

    $java = $env:JAVA_HOME_21_X64
    if (-not $java) { $java = $env:JAVA_HOME }
    if (-not $java) { throw 'Set JAVA_HOME_21_X64 or JAVA_HOME to an x64 JDK 21.' }
    $javac = Join-Path $java 'bin/javac.exe'
    if (-not (Test-Path -LiteralPath $javac -PathType Leaf)) { throw 'JDK compiler not found.' }
    $version = (& $javac -version 2>&1 | Out-String).Trim()
    Confirm-Command 'Read Java version'
    if ($version -notmatch '^javac 21(?:\.|$)') { throw 'Use JDK 21 for the pinned Reader launcher.' }

    foreach ($override in @('AIOSTREAMS_WEB_DIR', 'AIOSTREAMS_LIBMPV', 'CARGO_TARGET_DIR')) {
        if ([Environment]::GetEnvironmentVariable($override)) { throw "Unset $override before source staging." }
    }
    if (-not $PSCmdlet.ShouldProcess($stage, "Build and stage exact source $ExpectedCommit")) { return }

    & pnpm install --frozen-lockfile
    Confirm-Command 'Install locked dependencies'
    & pnpm -F '@aiostreams/core' build
    Confirm-Command 'Build web core'
    & pnpm -F '@aiostreams/web' build:standalone
    Confirm-Command 'Build standalone web'
    & (Join-Path $PSScriptRoot 'fetch-libs.ps1') -Arch x86_64
    Confirm-Command 'Fetch pinned desktop libraries'
    Push-Location (Join-Path $root 'packages/desktop')
    try {
        & cargo build --locked --release -p aiostreams-desktop
        Confirm-Command 'Build native app'
    } finally { Pop-Location }

    $builtCommit = (git rev-parse HEAD).Trim()
    Confirm-Command 'Verify source revision after compilation'
    if ($builtCommit -cne $ExpectedCommit) { throw 'The source checkout changed during compilation.' }
    $changed = @(git diff --name-only HEAD)
    Confirm-Command 'Verify source file changes after compilation'
    if (@($changed | Where-Object { $_ -cnotmatch '^packages/web/src/locales/' }).Count) {
        throw 'A source file other than generated message catalogues changed during compilation.'
    }

    # The stage name and separate .portable root keep the working installation
    # and its real data out of both the build and the acceptance session.
    $null = New-Item -ItemType Directory -Path $stage
    $current = Join-Path $stage 'current'
    $null = New-Item -ItemType Directory -Path $current
    $null = New-Item -ItemType File -Path (Join-Path $stage '.portable')
    $vendor = Join-Path $root 'packages/desktop/vendor/x86_64'
    Copy-Item -LiteralPath (Join-Path $root 'packages/desktop/target/release/aiostreams-desktop.exe') -Destination (Join-Path $current 'Tsugi.exe')
    Copy-Item -Path (Join-Path $vendor '*.dll') -Destination $current
    Copy-Item -LiteralPath (Join-Path $vendor 'vulkan') -Destination (Join-Path $current 'vulkan') -Recurse
    Copy-Item -LiteralPath (Join-Path $vendor 'licenses') -Destination (Join-Path $current 'licenses') -Recurse
    Copy-Item -LiteralPath (Join-Path $root 'packages/desktop/THIRD-PARTY.md') -Destination $current
    Copy-Item -LiteralPath (Join-Path $root 'LICENSE') -Destination $stage
    Copy-Item -LiteralPath (Join-Path $root 'packages/web/dist-standalone') -Destination (Join-Path $current 'web') -Recurse

    $launcher = Join-Path $current 'read-launcher'
    $null = New-Item -ItemType Directory -Path $launcher
    & $javac --release 21 -d $launcher (Join-Path $PSScriptRoot 'read-runtime/TsugiReadLauncher.java')
    Confirm-Command 'Build Reader launcher'
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fetch-read-tools.ps1') -Destination $launcher

    $temp = $env:RUNNER_TEMP
    $musicTemp = Join-Path ([IO.Path]::GetTempPath()) "tsugi-navigation-$([Guid]::NewGuid().ToString('N'))"
    try {
        $null = New-Item -ItemType Directory -Path $musicTemp
        $env:RUNNER_TEMP = $musicTemp
        & (Join-Path $PSScriptRoot 'fetch-music-tools.ps1') -Destination (Join-Path $current 'music-tools')
        Confirm-Command 'Stage pinned Music provider tools'
    } finally {
        $env:RUNNER_TEMP = $temp
        if (Test-Path -LiteralPath $musicTemp -PathType Container) { Remove-Item -LiteralPath $musicTemp -Recurse -Force }
    }

    $files = [ordered]@{}
    foreach ($relative in @('.portable', 'current/Tsugi.exe', 'current/web/index.html', 'current/read-launcher/TsugiReadLauncher.class',
        'current/read-launcher/fetch-read-tools.ps1', 'current/music-tools/deno.exe', 'current/music-tools/yt-dlp.exe')) {
        $path = Join-Path $stage $relative
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Staged runtime is missing $relative." }
        $files[$relative] = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    if (Test-Path -LiteralPath (Join-Path $stage 'data')) { throw 'A fresh stage must not contain application data.' }
    if (Test-Path -LiteralPath (Join-Path $current 'read-tools')) { throw 'Do not bundle a downloaded Reader runtime.' }
    [ordered]@{ sourceCommit = $ExpectedCommit; purpose = 'development navigation acceptance'; hashes = $files } |
        ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $stage 'NAVIGATION-BUILD-INFO.json') -Encoding UTF8
    Write-Output "Staged $ExpectedCommit in $stage. This is not a released package."
} finally { Pop-Location }

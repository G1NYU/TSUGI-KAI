param([switch]$CompareOptimized)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($env:GITHUB_REPOSITORY -cne 'G1NYU/TSUGI' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted') {
    throw 'Use an isolated TSUGI Windows runner.'
}
$root = Join-Path $env:RUNNER_TEMP 'tsugi-setup-profile'
$from = Join-Path $env:RUNNER_TEMP 'tsugi-profile-old.exe'
$to = Join-Path $env:RUNNER_TEMP 'tsugi-profile-new.exe'
$log = Join-Path $env:RUNNER_TEMP 'tsugi-profile-setup.log'
$base = 'https://github.com/G1NYU/TSUGI/releases/download'
foreach ($asset in @(
    @{tag='v1.0.1';path=$from;sha='8f651bbc8a4df213f0559be1a35ce6a0828182454e128b79885fba12ab000c9e'},
    @{tag='v1.0.2';path=$to;sha='50e7ae134fa4b9284cc87537679715eaa725dafb46403541ed48070906580c1f'}
)) {
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$($asset.tag)/Tsugi-windows-x64-setup.exe" -OutFile $asset.path
    if ((Get-FileHash -LiteralPath $asset.path).Hash -ine $asset.sha) { throw 'Public Setup checksum mismatch.' }
}
$setupArgs = '/CURRENTUSER /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCLOSEAPPLICATIONS /SP- /TSUGIUPDATER=1 /DIR="' + $root + '"'
$old = Start-Process -FilePath $from -ArgumentList $setupArgs -WindowStyle Hidden -Wait -PassThru
$info = Join-Path $root 'BUILD-INFO.json'
if ($old.ExitCode -ne 0 -or (Get-Content -LiteralPath $info -Raw | ConvertFrom-Json).releaseVersion -cne '1.0.1') { throw 'Wrong starting install.' }

function Get-BundledInventory {
    $payload = Join-Path $root 'current'
    $items = @{}
    Get-ChildItem -LiteralPath $payload -Recurse -File | ForEach-Object {
        $items[[IO.Path]::GetRelativePath($payload, $_.FullName)] = @{
            bytes=$_.Length; sha=(Get-FileHash -LiteralPath $_.FullName).Hash
        }
    }
    return $items
}
$before = Get-BundledInventory
$clock = [Diagnostics.Stopwatch]::StartNew()
$updated = Start-Process -FilePath $to -ArgumentList ($setupArgs + ' /LOG="' + $log + '"') -WindowStyle Hidden -Wait -PassThru
$setupSeconds = $clock.Elapsed.TotalSeconds
if ($updated.ExitCode -ne 0 -or (Get-Content -LiteralPath $info -Raw | ConvertFrom-Json).commit -cne 'c92883c260e20a66d1b13810f15db9df3a369b2f') { throw 'The verified update did not install.' }
$after = Get-BundledInventory

$fileCopyStarted = $false
$completed = @{}
$destination = $null
$fileStart = $null
$startInstall = $null
$lastInstall = $null
foreach ($line in Get-Content -LiteralPath $log) {
    if ($line -notmatch '^(?<time>\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3})\s+(?<event>.*)$') { continue }
    $time = [DateTime]::ParseExact($Matches.time, 'yyyy-MM-dd HH:mm:ss.fff', [Globalization.CultureInfo]::InvariantCulture)
    $event = $Matches.event.Trim()
    if ($event -eq 'Starting the installation process.') { $startInstall = $time; continue }
    if ($event -eq '-- File entry --') { $destination = $null; $fileStart = $null; continue }
    if ($event.StartsWith('Dest filename: ')) { $destination = $event.Substring(15); continue }
    if ($event -eq 'Installing the file.') { $fileStart = $time; continue }
    if ($event -eq 'Successfully installed the file.' -and $fileStart -and $destination) {
        $fileCopyStarted = $true
        $lastInstall = $time
        $relative = [IO.Path]::GetRelativePath((Join-Path $root 'current'), $destination)
        if ($after.ContainsKey($relative)) { $completed[$relative] = ($time - $fileStart).TotalMilliseconds }
    }
}
if (-not $fileCopyStarted -or -not $startInstall -or -not $lastInstall -or $completed.Count -eq 0) { throw 'Could not identify measured Setup file phases.' }
$rows = foreach ($path in $completed.Keys) {
    $fixed = $before.ContainsKey($path) -and $before[$path].sha -ceq $after[$path].sha
    [pscustomobject]@{ group=($path -split '\\',2)[0]; bytes=$after[$path].bytes; unchanged=$fixed; write_ms=$completed[$path] }
}
$groups = foreach ($group in ($rows | Group-Object group)) {
    $same = @($group.Group | Where-Object unchanged)
    [pscustomobject]@{
        group=$group.Name; written=$group.Count; unchanged=$same.Count
        mib=[Math]::Round(($group.Group | Measure-Object bytes -Sum).Sum / 1MB, 1)
        unchanged_mib=[Math]::Round(($same | Measure-Object bytes -Sum).Sum / 1MB, 1)
        write_seconds=[Math]::Round(($group.Group | Measure-Object write_ms -Sum).Sum / 1000, 3)
        unchanged_write_seconds=[Math]::Round(($same | Measure-Object write_ms -Sum).Sum / 1000, 3)
    }
}
[ordered]@{
    setup_seconds=[Math]::Round($setupSeconds, 3)
    install_start_to_last_file_seconds=[Math]::Round(($lastInstall-$startInstall).TotalSeconds, 3)
    groups=@($groups | Sort-Object unchanged_write_seconds -Descending)
} | ConvertTo-Json -Depth 4

if (-not $CompareOptimized) { exit 0 }
$payload = Join-Path $env:RUNNER_TEMP 'profile-verified-payload/Tsugi-windows-x64-test.zip'
if ((Get-FileHash -LiteralPath $payload).Hash -ine 'baaacd34a8ecac8c2ab15afbbede6903c4cc63f198f4075a51e508982db38177') {
    throw 'Wrong immutable application payload.'
}
$compiler = Join-Path $env:RUNNER_TEMP 'inno-profile-compiler'
$compilerSetup = "$compiler.exe"
Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe' -OutFile $compilerSetup
if ((Get-FileHash -LiteralPath $compilerSetup).Hash -ine 'a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c') {
    throw 'Compiler checksum mismatch.'
}
$bootstrap = Start-Process -FilePath $compilerSetup -ArgumentList ('/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR="' + $compiler + '"') -WindowStyle Hidden -Wait -PassThru
if ($bootstrap.ExitCode -ne 0) { throw 'Compiler installation failed.' }

# The app payload was built and accepted by the exact published Windows run.
$env:GITHUB_SHA = 'c92883c260e20a66d1b13810f15db9df3a369b2f'
$env:GITHUB_REF = 'refs/heads/research/tsugi-1.0.2-rc'
$env:GITHUB_RUN_ID = '50745399161'
$env:GITHUB_RUN_ATTEMPT = '1'
$output = Join-Path $env:RUNNER_TEMP 'tsugi-optimized-setup'
& ./packages/desktop/scripts/build-tsugi-installer.ps1 -PortableZip $payload -OutputDir $output -Compiler (Join-Path $compiler 'ISCC.exe') -Version 1.0.2
$optimized = Join-Path $output 'Tsugi-windows-x64-setup.exe'
$old = Start-Process -FilePath $from -ArgumentList $setupArgs -WindowStyle Hidden -Wait -PassThru
if ($old.ExitCode -ne 0 -or (Get-Content -LiteralPath $info -Raw | ConvertFrom-Json).releaseVersion -cne '1.0.1') { throw 'Failed to restore the baseline install.' }

function Assert-PayloadParity {
    $actual = Get-BundledInventory
    if ($actual.Count -ne $after.Count) { throw 'Optimized Setup left a different installed file count.' }
    foreach ($path in $after.Keys) {
        if (-not $actual.ContainsKey($path) -or $actual[$path].sha -cne $after[$path].sha) { throw "Payload parity failed: $path" }
    }
}
$fastLog = Join-Path $env:RUNNER_TEMP 'tsugi-fast-setup.log'
$clock.Restart()
$fast = Start-Process -FilePath $optimized -ArgumentList ($setupArgs + ' /LOG="' + $fastLog + '"') -WindowStyle Hidden -Wait -PassThru
$fastSeconds = $clock.Elapsed.TotalSeconds
if ($fast.ExitCode -ne 0 -or (Get-Content -LiteralPath $info -Raw | ConvertFrom-Json).releaseVersion -cne '1.0.2') {
    throw 'Optimized installer did not complete.'
}
$kept = @(Get-Content -LiteralPath $fastLog | Select-String -SimpleMatch 'Kept verified unchanged bundle:')
if ($kept.Count -ne 4) { throw "Expected four unchanged tool bundles retained; saw $($kept.Count)." }
Assert-PayloadParity

# A modified executable must never be treated as an unchanged tool.
$repairTool = Join-Path $root 'current/music-tools/deno.exe'
[IO.File]::WriteAllText($repairTool, 'untrusted fixture bytes')
$repairLog = Join-Path $env:RUNNER_TEMP 'tsugi-repair-setup.log'
$repair = Start-Process -FilePath $optimized -ArgumentList ($setupArgs + ' /LOG="' + $repairLog + '"') -WindowStyle Hidden -Wait -PassThru
if ($repair.ExitCode -ne 0 -or (Get-Content -LiteralPath $repairLog | Select-String -SimpleMatch 'Kept verified unchanged bundle: music-tools')) {
    throw 'Modified executable was not repaired.'
}
Assert-PayloadParity
[ordered]@{
    baseline_seconds=[Math]::Round($setupSeconds, 3)
    optimized_seconds=[Math]::Round($fastSeconds, 3)
    saved_seconds=[Math]::Round($setupSeconds - $fastSeconds, 3)
    files_verified=$after.Count
    unchanged_tool_bundles_retained=$kept.Count
    tampered_tool_repaired=$true
} | ConvertTo-Json -Compress

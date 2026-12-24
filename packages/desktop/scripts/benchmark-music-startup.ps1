# Compare official pinned one-file and unpackaged Windows binaries.
# Offline commands only: this is process/extractor initialization, not a
# YouTube network or actual first-audio measurement.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$version = '2026.11.23'
$root = Join-Path ([System.IO.Path]::GetTempPath()) ('tsugi-music-startup-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $root
function Fetch-Verified([string]$Name, [string]$Expected) {
    $file = Join-Path $root $Name
    Invoke-WebRequest -UseBasicParsing "https://github.com/yt-dlp/yt-dlp/releases/download/$version/$Name" -OutFile $file
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -cne $Expected) {
        throw "Unexpected pinned $Name checksum"
    }
    return $file
}
function Measure-Tool([string]$Program, [string]$Name, [string]$Mode, [int]$Trial) {
    $out = Join-Path $root 'stdout.txt'
    $err = Join-Path $root 'stderr.txt'
    $args = @('--ignore-config', '--no-plugin-dirs', '--no-cache-dir', '--no-js-runtimes', $Mode)
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $proc = Start-Process -FilePath $Program -ArgumentList $args -WorkingDirectory $root -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
    try {
        if (-not $proc.WaitForExit(30000)) {
            # Terminate only this benchmark's owned process tree.
            & taskkill.exe /PID $proc.Id /T /F | Out-Null
            throw "Timed out: $Name $Mode"
        }
        $clock.Stop()
        if ($proc.ExitCode -ne 0) { throw "Nonzero exit: $Name $Mode ($($proc.ExitCode))" }
        $output = Get-Content -LiteralPath $out -Raw
        if ($Mode -eq '--version') {
            if ($output.Trim() -cne $version) { throw "Unexpected version: $Name" }
        } elseif ($output -notmatch '(?m)^youtube\s*$' -or $output -notmatch '(?m)^generic\s*$') {
            throw "Expected extractor inventory missing: $Name"
        }
        $elapsed = [math]::Round($clock.Elapsed.TotalMilliseconds, 1)
        Write-Host "STARTUP BENCHMARK: $Name $Mode trial=$Trial ms=$elapsed"
        return $elapsed
    } finally { $proc.Dispose() }
}
function Median($Values) {
    $sorted = @($Values | Sort-Object)
    if ($sorted.Count -eq 0) { throw 'No timing samples' }
    $middle = [int][math]::Floor($sorted.Count / 2)
    if ($sorted.Count % 2 -eq 1) { return $sorted[$middle] }
    return [math]::Round(($sorted[$middle - 1] + $sorted[$middle]) / 2, 1)
}
try {
    $single = Fetch-Verified 'yt-dlp.exe' '622ed48023cac1daa52a3bf3a6ac38f03514de214b5f0fa069389fd0f6d17e5c'
    $archive = Fetch-Verified 'yt-dlp_win.zip' '824860984b96ca01de09f98f7bfd74ed7bbdce72a3340b51af8b9dc5ee037a5f'
    $expanded = Join-Path $root 'unpacked'
    Expand-Archive -LiteralPath $archive -DestinationPath $expanded
    $matches = @(Get-ChildItem -LiteralPath $expanded -Recurse -File -Filter 'yt-dlp.exe')
    if ($matches.Count -ne 1) { throw 'Unexpected unpackaged binary layout' }
    $programs = @{ onefile = $single; unpackaged = $matches[0].FullName }
    foreach ($mode in @('--version', '--list-extractors')) {
        $samples = @{ onefile = @(); unpackaged = @() }
        # The first sample is recorded separately; subsequent paired samples
        # alternate order to reduce systematic machine-warming bias.
        for ($trial = 0; $trial -le 6; $trial++) {
            $order = if ($trial % 2 -eq 0) { @('onefile', 'unpackaged') } else { @('unpackaged', 'onefile') }
            foreach ($name in $order) {
                $ms = Measure-Tool $programs[$name] $name $mode $trial
                if ($trial -gt 0) { $samples[$name] += $ms }
            }
        }
        foreach ($name in @('onefile','unpackaged')) {
            Write-Host "STARTUP MEDIAN: $name $mode ms=$(Median $samples[$name]) n=$($samples[$name].Count)"
        }
    }
    Write-Host 'PASS: both exact-version official binaries completed every offline startup and extractor-inventory trial.'
} finally {
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}

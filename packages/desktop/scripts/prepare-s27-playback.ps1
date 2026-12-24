# S27 evaluation only. Provision the private runtime directly from upstream.
# No system Python install, account access, stable application or profile changes.
param([switch]$PrepareOnly)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$current = Join-Path $root 'current'
$exe = Join-Path $current 'Tsugi.exe'
$runtime = Join-Path $current 'resident-music-runtime'
$identity = Get-Content -LiteralPath (Join-Path $root 'BUILD-INFO.json') -Raw | ConvertFrom-Json
$bootstrap = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'S27-BOOTSTRAP.json') -Raw | ConvertFrom-Json
if ($identity.evaluation -cne 's27-resident-music' -or
    $identity.ref -cne 'refs/heads/research/s27-native-music-transport' -or
    $identity.commit -cne $bootstrap.commit -or
    $bootstrap.version -cne '3.14.10' -or
    $bootstrap.sha256 -cnotmatch '^[a-f0-9]{64}$' -or
    -not (Test-Path -LiteralPath (Join-Path $root '.portable') -PathType Leaf) -or
    -not (Test-Path -LiteralPath $exe -PathType Leaf) -or
    -not (Test-Path -LiteralPath (Join-Path $current 'music-tools/deno.exe') -PathType Leaf)) {
    throw 'Not an intact S27 evaluation portable.'
}
foreach ($path in @($root, $current, $PSScriptRoot)) {
    if ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Linked evaluation directories are not supported.'
    }
}
if (Test-Path -LiteralPath $runtime) {
    throw 'An existing private runtime will not be overwritten. Launch current/Tsugi.exe if already prepared.'
}
if (Get-Process -Name Tsugi -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) {
    throw 'Close this evaluation copy of Tsugi before preparing it.'
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('tsugi-s27-' + [Guid]::NewGuid().ToString('N'))
$candidate = Join-Path $current ('.s27-stage-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work -ErrorAction Stop | Out-Null
try {
    Write-Host 'Preparing S27 once from verified upstream Python packages. No login or system install.'
    $package = Join-Path $work 'python.3.14.10.nupkg'
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 120 -Uri 'https://api.nuget.org/v3-flatcontainer/python/3.14.10/python.3.14.10.nupkg' -OutFile $package
    if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash.ToLowerInvariant() -cne $bootstrap.sha256) {
        throw 'Python build package differs from the signed package verified in evaluation CI.'
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $build = Join-Path $work 'build-python'
    [IO.Compression.ZipFile]::ExtractToDirectory($package, $build)
    $python = Join-Path $build 'tools/python.exe'
    if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Missing private build interpreter.' }
    & $python -I -B -c "import sys, platform; assert sys.version_info[:3] == (3, 14, 10) and sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64')"
    if ($LASTEXITCODE -ne 0) { throw 'Unexpected build interpreter.' }
    & $python -I -B -m pip --version
    if ($LASTEXITCODE -ne 0) { throw 'The verified build interpreter is missing pip.' }
    $stager = Join-Path $PSScriptRoot 'stage-resident-music-runtime.py'
    & $python -I -B $stager --stage $candidate
    if ($LASTEXITCODE -ne 0) { throw 'Private runtime staging failed.' }
    & $python -I -B $stager --verify $candidate
    if ($LASTEXITCODE -ne 0) { throw 'Private runtime verification failed.' }
    # Directory.Move fails if the destination appeared; never replace or nest into it.
    [IO.Directory]::Move($candidate, $runtime)
    Write-Host 'S27 runtime prepared. Subsequent launches use current/Tsugi.exe directly.'
} finally {
    if (Test-Path -LiteralPath $candidate) { Remove-Item -LiteralPath $candidate -Recurse -Force }
    Remove-Item -LiteralPath $work -Recurse -Force
}
if (-not $PrepareOnly) { Start-Process -FilePath $exe -WorkingDirectory $current }

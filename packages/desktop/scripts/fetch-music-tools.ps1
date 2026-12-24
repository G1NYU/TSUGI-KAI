# Fetch pinned, unmodified Windows x64 music tools for a fresh build stage.
# Use the official unpackaged yt-dlp distribution to avoid self-extraction on
# every native music request. Keep the executable path and whole companion tree.
param([Parameter(Mandatory = $true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$dir = (New-Item -ItemType Directory -Force $Destination).FullName
$verify = Join-Path $PSScriptRoot 'verify-music-tools.ps1'
if (Get-ChildItem -LiteralPath $dir -Force | Select-Object -First 1) {
    # Idempotent only for a complete exact distribution. Never merge with a
    # stale onefile/companion tree or delete a caller's existing files.
    & $verify -Directory $dir
    return
}
$work = Join-Path ([IO.Path]::GetTempPath()) ('tsugi-music-stage-' + [guid]::NewGuid().ToString('N'))
$payload = Join-Path $work 'payload'
$null = New-Item -ItemType Directory -Path $payload -Force
function Fetch-Verified($Url, $Path, $Hash) {
    Invoke-WebRequest -UseBasicParsing $Url -OutFile $Path
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $Hash) {
        throw 'Music tool checksum mismatch'
    }
}
try {
    $ytArchive = Join-Path $work 'yt-dlp_win.zip'
    Fetch-Verified 'https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.06/yt-dlp_win.zip' $ytArchive 'f5b1b60670e58b85079603c2c86e4a55ca71f50247061322ed7eec193dd65ea5'
    $ytStage = Join-Path $work 'yt-dlp'
    Expand-Archive -LiteralPath $ytArchive -DestinationPath $ytStage
    $executables = @(Get-ChildItem -LiteralPath $ytStage -Recurse -File -Force -Filter 'yt-dlp.exe')
    if ($executables.Count -ne 1) { throw 'Unexpected unpackaged yt-dlp layout' }
    $bundle = $executables[0].Directory.FullName
    # Preserve the official executable and every sibling dependency as a tree.
    $allArchiveFiles = @(Get-ChildItem -LiteralPath $ytStage -Recurse -File -Force)
    $bundleFiles = @(Get-ChildItem -LiteralPath $bundle -Recurse -File -Force)
    if ($allArchiveFiles.Count -ne $bundleFiles.Count -or $bundleFiles.Count -lt 2) { throw 'Unexpected files outside the unpackaged yt-dlp bundle' }
    foreach ($entry in Get-ChildItem -LiteralPath $bundle -Force) {
        if ($entry.Name -in @('deno.exe','deno-LICENSE.md','yt-dlp-LICENSE.txt','GPL-3.0.txt','yt-dlp-THIRD_PARTY_LICENSES.txt','SOURCE.txt','MUSIC-TOOLS-SHA256SUMS.txt')) {
            throw 'Unexpected upstream tool/notice filename collision'
        }
        Copy-Item -LiteralPath $entry.FullName -Destination $payload -Recurse -Force
    }
    $denoArchive = Join-Path $work 'deno.zip'
    Fetch-Verified 'https://github.com/denoland/deno/releases/download/v2.9.8/deno-x86_64-pc-windows-msvc.zip' $denoArchive 'cba84b26e0df5ae7f74fc66b86a95b866872a86292ebd84fa1e959927edd93bf'
    $denoStage = Join-Path $work 'deno'
    Expand-Archive -LiteralPath $denoArchive -DestinationPath $denoStage
    $deno = Join-Path $denoStage 'deno.exe'
    if (-not (Test-Path -LiteralPath $deno -PathType Leaf)) { throw 'Deno executable missing' }
    foreach ($entry in Get-ChildItem -LiteralPath $denoStage -Force) {
        if ((Test-Path -LiteralPath (Join-Path $payload $entry.Name)) -or $entry.Name -in @('deno-LICENSE.md','yt-dlp-LICENSE.txt','GPL-3.0.txt','yt-dlp-THIRD_PARTY_LICENSES.txt','SOURCE.txt','MUSIC-TOOLS-SHA256SUMS.txt')) {
            throw 'Unexpected Deno tool/notice filename collision'
        }
        Copy-Item -LiteralPath $entry.FullName -Destination $payload -Recurse -Force
    }
    Invoke-WebRequest 'https://raw.githubusercontent.com/yt-dlp/yt-dlp/2026.12.06/LICENSE' -OutFile (Join-Path $payload 'yt-dlp-LICENSE.txt')
    # Verbatim GPL v3 text, vendored from GCC COPYING3 (94a9ed024d3859793618152ea559a168bbcbb5e2).
    $licenseSource = Join-Path $PSScriptRoot 'licenses/GPL-3.0.txt'
    if (-not (Test-Path -LiteralPath $licenseSource -PathType Leaf)) { throw 'Vendored GPL-3.0 license missing' }
    Copy-Item -LiteralPath $licenseSource -Destination (Join-Path $payload 'GPL-3.0.txt')
    Invoke-WebRequest 'https://raw.githubusercontent.com/yt-dlp/yt-dlp/2026.12.06/THIRD_PARTY_LICENSES.txt' -OutFile (Join-Path $payload 'yt-dlp-THIRD_PARTY_LICENSES.txt')
    Invoke-WebRequest 'https://raw.githubusercontent.com/denoland/deno/v2.9.8/LICENSE.md' -OutFile (Join-Path $payload 'deno-LICENSE.md')
    @'
Separate upstream executable tools; see ../THIRD-PARTY.md.
yt-dlp Windows unpackaged executable and companion files: GPL-3.0-or-later.
https://github.com/yt-dlp/yt-dlp/tree/2026.12.06
https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.06
Official yt-dlp_win.zip SHA-256: f5b1b60670e58b85079603c2c86e4a55ca71f50247061322ed7eec193dd65ea5
Deno: MIT; source and build instructions:
https://github.com/denoland/deno/tree/v2.9.8
https://github.com/denoland/deno/releases/tag/v2.9.8
'@ | Set-Content -LiteralPath (Join-Path $payload 'SOURCE.txt') -Encoding utf8
    $checksums = foreach ($file in Get-ChildItem -LiteralPath $payload -Recurse -File -Force | Sort-Object FullName) {
        $name = [IO.Path]::GetRelativePath($payload, $file.FullName).Replace('\','/')
        "$((Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant())  $name"
    }
    $checksums | Set-Content -LiteralPath (Join-Path $payload 'MUSIC-TOOLS-SHA256SUMS.txt') -Encoding utf8
    & $verify -Directory $payload
    if (Get-ChildItem -LiteralPath $dir -Force | Select-Object -First 1) { throw 'Music staging directory changed while preparing tools' }
    foreach ($entry in Get-ChildItem -LiteralPath $payload -Force) {
        Move-Item -LiteralPath $entry.FullName -Destination $dir
    }
    & $verify -Directory $dir
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

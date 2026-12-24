# Verify the complete, pinned staged/installed music tool distribution.
# Run offline commands from outside the bundle to exercise its actual DLL layout.
param([Parameter(Mandatory = $true)][string]$Directory)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Directory).Path
$manifestName = 'MUSIC-TOOLS-SHA256SUMS.txt'
$manifest = Join-Path $root $manifestName
if (-not (Test-Path -LiteralPath $manifest -PathType Leaf)) { throw 'Music tool manifest missing; use a fresh verified staging directory' }
$entries = @(Get-ChildItem -LiteralPath $root -Recurse -Force)
if ($entries | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } | Select-Object -First 1) {
    throw 'Unexpected reparse point in music tools'
}
$seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($line in Get-Content -LiteralPath $manifest) {
    if ($line -cnotmatch '^([0-9a-f]{64})  (.+)$') { throw 'Invalid music tool checksum record' }
    $hash = $Matches[1]
    $name = $Matches[2]
    if ($name -match '[\\:\x00-\x1f]' -or ($name -split '/' | Where-Object { $_ -in @('', '.', '..') }) -or
        $name -ieq $manifestName -or -not $seen.Add($name)) { throw 'Invalid or duplicate music tool checksum path' }
    $file = Join-Path $root $name
    if (-not (Test-Path -LiteralPath $file -PathType Leaf) -or
        (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -cne $hash) { throw "Music tool checksum mismatch: $name" }
}
$files = @($entries | Where-Object { -not $_.PSIsContainer })
foreach ($file in $files) {
    $name = [IO.Path]::GetRelativePath($root, $file.FullName).Replace('\','/')
    if ($name -ne $manifestName -and -not $seen.Contains($name)) { throw "Unexpected music tool file: $name" }
}
if ($files.Count -ne ($seen.Count + 1)) { throw 'Music tool manifest coverage mismatch' }
foreach ($name in @('yt-dlp.exe','deno.exe','yt-dlp-LICENSE.txt','GPL-3.0.txt','yt-dlp-THIRD_PARTY_LICENSES.txt','deno-LICENSE.md','SOURCE.txt')) {
    if (-not $seen.Contains($name)) { throw "Required music tool file missing: $name" }
}
if (-not ($files | Where-Object { $_.Extension -in @('.dll','.pyd') } | Select-Object -First 1)) {
    throw 'Unpackaged yt-dlp companion files are missing'
}
$source = Get-Content -LiteralPath (Join-Path $root 'SOURCE.txt') -Raw
if ($source -notmatch 'f5b1b60670e58b85079603c2c86e4a55ca71f50247061322ed7eec193dd65ea5') {
    throw 'Unexpected upstream yt-dlp distribution identity'
}
$yt = Join-Path $root 'yt-dlp.exe'
$deno = Join-Path $root 'deno.exe'
$version = (& $yt --ignore-config --no-plugin-dirs --no-cache-dir --no-js-runtimes --version | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $version -cne '2026.12.06') { throw 'Unexpected yt-dlp version' }
$extractors = & $yt --ignore-config --no-plugin-dirs --no-cache-dir --no-js-runtimes --list-extractors | Out-String
if ($LASTEXITCODE -ne 0 -or $extractors -notmatch '(?m)^youtube\s*$' -or $extractors -notmatch '(?m)^generic\s*$') { throw 'Bundled yt-dlp extractor inventory unavailable' }
$denoVersion = & $deno --version
if ($LASTEXITCODE -ne 0 -or $denoVersion[0] -notmatch '^deno 2\.9\.8\b') { throw 'Unexpected Deno runtime version' }
Write-Host "PASS: verified all $($seen.Count) music tool files and actual unpackaged yt-dlp 2026.12.06 / Deno 2.9.8 offline startup."

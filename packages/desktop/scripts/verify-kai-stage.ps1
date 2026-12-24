# Verify the fresh same-run Kai portable stage before installer creation.
param(
    [Parameter(Mandatory)][string]$Stage,
    [Parameter(Mandatory)][ValidatePattern('^[0-9]+\.[0-9]+\.[0-9]+$')][string]$Version
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_REPOSITORY -cne 'G1NYU/TSUGI-KAI' -or (git rev-parse HEAD).Trim() -cne $env:GITHUB_SHA) { throw 'Kai source revision mismatch.' }
$root = (Resolve-Path -LiteralPath $Stage).Path
$current = Join-Path $root 'current'
$exe = Join-Path $current 'Tsugi-Kai.exe'
function Require-File([string]$Path) { if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Missing Kai payload file: $Path" } }
function Probe([string]$Argument, [int]$Expected=0) {
    $result = Start-Process -FilePath $exe -ArgumentList $Argument -PassThru -Wait
    if ($result.ExitCode -ne $Expected) { throw "Kai native $Argument returned $($result.ExitCode), expected $Expected" }
}
function Check-Hash([string]$Path, [string]$Hash) {
    Require-File $Path
    if ($Hash -cnotmatch '^[0-9a-f]{64}$' -or (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $Hash) { throw "Kai package checksum mismatch: $Path" }
}
foreach ($path in @('data','.tsugi-installed','.tsugi-kai-installed','current/Tsugi.exe','current/aiostreams-desktop.exe','current/read-tools')) {
    if (Test-Path -LiteralPath (Join-Path $root $path)) { throw "Unexpected regular or mutable payload: $path" }
}
foreach ($path in @('.portable','LICENSE','current/Tsugi-Kai.exe','current/libmpv-2.dll','current/vulkan/vulkan-1.dll','current/web/index.html','current/read-launcher/TsugiReadLauncher.class','current/read-launcher/fetch-read-tools.ps1','current/music-tools/yt-dlp.exe','current/music-tools/deno.exe','current/vault-tools/aria2-next.exe','current/media-tools/ffmpeg.exe','current/media-tools/ffprobe.exe','current/reader-redo/tsugi-redo-gate.jar','current/reader-redo-source/PACKAGE-MANIFEST.json')) { Require-File (Join-Path $root $path) }
$identity = [ordered]@{
    repository = $env:GITHUB_REPOSITORY
    commit = $env:GITHUB_SHA
    run_id = $env:GITHUB_RUN_ID
    run_attempt = $env:GITHUB_RUN_ATTEMPT
    ref = $env:GITHUB_REF
    package_format = 1
    architecture = 'windows-x64'
    releaseVersion = $Version
    edition = 'kai'
}
$identity | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'BUILD-INFO.json') -Encoding utf8
@'
TSUGI Kai — Windows x64 portable candidate

Extract the complete ZIP into its own empty writable folder. Open current/Tsugi-Kai.exe.
Keep .portable; this copy stores its own configuration and libraries in data/.
Use a separate folder from regular TSUGI. Kai does not copy or migrate your existing TSUGI profile.
The conventional installer instead preserves Kai data under %LOCALAPPDATA%\TSUGI Kai.
Internet is needed for the verified first-time Reader engine setup.
Verify the published SHA-256 before installing. This unsigned candidate is not a public release.
'@ | Set-Content -LiteralPath (Join-Path $root 'README-TEST.txt') -Encoding utf8
$pe = (Get-Item -LiteralPath $exe).VersionInfo
if ($pe.ProductName -cne 'TSUGI Kai' -or $pe.OriginalFilename -cne 'Tsugi-Kai.exe' -or $pe.ProductVersion.Trim() -cne $Version -or $pe.ProductMajorPart -ne 1) { throw 'Unexpected PE product identity' }
Probe '--check-windows-app-id G1NYU.TSUGI.KAI.Windows'
Probe '--check-windows-app-id G1NYU.TSUGI.Windows' 2
Probe '--check-tsugi-installation' 2
Probe '--check-vault-engine'
Probe '--check-media-tools'
Probe '--check-reader-webview'
foreach ($asset in @('launch-purple.jpg','world-hero.webp','world-video.webp','world-music.webp','world-read.webp','world-vault.webp')) {
    $source = Join-Path 'packages/web/public/design/launch' $asset
    $staged = Join-Path $current "web/design/launch/$asset"
    Require-File $source
    Check-Hash $staged (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant()
}
$vault = Join-Path $current 'vault-tools'
foreach ($path in @('SOURCE.txt','source/COPYING','source/AUTHORS','source/SOURCE.sha256')) { Require-File (Join-Path $vault $path) }
$hash = ((Get-Content -LiteralPath (Join-Path $vault 'source/SOURCE.sha256') -Raw).Trim() -split '\s+')[0]
Check-Hash (Join-Path $vault 'source/aria2-next-3.1.2-source.tar.gz') $hash
$media = Join-Path $current 'media-tools'
$wanted = @('ffmpeg.exe','ffprobe.exe','source/ffmpeg-8.1.2-source.tar.gz')
$seen = @{}
foreach ($line in Get-Content -LiteralPath (Join-Path $media 'SHA256SUMS')) {
    $hash,$name = $line -split '  ',2
    if ($name -notin $wanted -or $seen.ContainsKey($name)) { throw 'Invalid media checksum list' }
    $seen[$name] = $true
    Check-Hash (Join-Path $media $name) $hash
}
if ($seen.Count -ne $wanted.Count) { throw 'Media checksum list is incomplete' }
foreach ($file in @('SOURCE.txt','source/build-media-tools.sh','source/COPYING.LGPLv2.1','source/LICENSE.md','source/config.mak')) { Require-File (Join-Path $media $file) }
& (Join-Path $PSScriptRoot 'verify-music-tools.ps1') -Directory (Join-Path $current 'music-tools')
$notices = Join-Path $current 'reader-redo-source'
$redo = Join-Path $current 'reader-redo'
$required = @('kotatsu-redo-upstream.zip','tsugi-redo-host-source.zip','LICENSE','SOURCE.txt','PACKAGE-MANIFEST.json')
$lines = @(Get-Content -LiteralPath "$notices/SHA256SUMS.txt")
if ($lines.Count -ne $required.Count) { throw 'Kotatsu source checksum list is incomplete' }
foreach ($name in $required) {
    $matchedLines = @($lines | Where-Object { $_ -cmatch ("^[0-9a-f]{64}  " + [regex]::Escape($name) + '$') })
    if ($matchedLines.Count -ne 1) { throw "Missing Kotatsu source checksum $name" }
    Check-Hash (Join-Path $notices $name) ($matchedLines[0].Substring(0,64))
}
$embedded = (Get-Content -LiteralPath "$notices/PACKAGE-MANIFEST.json" -Raw).Trim()
$generated = python packages/desktop/scripts/read-runtime/redo-package/verify_host_package.py $redo
if ($LASTEXITCODE -ne 0 -or $generated -cne $embedded) { throw 'Assembled Kotatsu JARs differ from the build-time package manifest' }
Probe '--check-reading-setup' 2
Probe '--prepare-reading'
Probe '--check-reading-setup'
Probe '--check-kotatsu-read-setup'
& (Join-Path $PSScriptRoot 'test-read-runtime.ps1') -Runtime (Join-Path $current 'read-tools')
Remove-Item -LiteralPath (Join-Path $current 'read-tools') -Recurse -Force
# Portable preparation may have created only disposable fixture data. If a probe
# ever writes normal TSUGI/Kai user data, the install smoke test must detect it.
if (Test-Path -LiteralPath (Join-Path $root 'data')) { throw 'Native probes wrote mutable data into candidate payload.' }
Write-Host 'PASS: fresh source-stamped Kai payload, isolated PE/AppUserModel identity, native bundled tools, Reader setup and corresponding source checks.'

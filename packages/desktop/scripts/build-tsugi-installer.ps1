# Compile only the validated application payload. No source compilation here.
param(
    [Parameter(Mandatory)][string]$PortableZip,
    [Parameter(Mandatory)][string]$OutputDir,
    [Parameter(Mandatory)][string]$Compiler,
    [Parameter(Mandatory)][ValidatePattern('^[0-9]+\.[0-9]+\.[0-9]+$')][string]$Version,
    [string]$AcceptedEvaluationManifest,
    [ValidatePattern('^[0-9]+\.[0-9]+\.[0-9]+-beta\.[1-9][0-9]*$')][string]$DisplayVersion
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($DisplayVersion -and (-not $DisplayVersion.StartsWith("$Version-beta.", [StringComparison]::Ordinal) -or $AcceptedEvaluationManifest)) {
    throw 'Preview display version must match the numeric version and a same-run payload'
}
$installVersion = if ($DisplayVersion) { $DisplayVersion } else { $Version }
$zip = (Resolve-Path -LiteralPath $PortableZip).Path
$compilerPath = (Resolve-Path -LiteralPath $Compiler).Path
$out = (New-Item -ItemType Directory -Path $OutputDir -Force).FullName
if (Get-ChildItem -LiteralPath $out -Force | Select-Object -First 1) { throw 'Installer output directory must be empty' }
$stage = Join-Path ([IO.Path]::GetTempPath()) ('tsugi-installer-' + [Guid]::NewGuid().ToString('N'))
try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $stage)
    $identity = Get-Content -LiteralPath (Join-Path $stage 'BUILD-INFO.json') -Raw | ConvertFrom-Json
    $expectedCommit = $env:GITHUB_SHA
    $expectedRun = $env:GITHUB_RUN_ID
    $expectedAttempt = $env:GITHUB_RUN_ATTEMPT
    $expectedRef = $env:GITHUB_REF
    if ($AcceptedEvaluationManifest) { throw 'Kai accepts only current-run artifacts.' }
    if ($env:GITHUB_REPOSITORY -cne 'G1NYU/TSUGI-KAI') { throw 'Kai installer compilation is restricted to the separate Kai repository.' }
    if ($identity.repository -cne $env:GITHUB_REPOSITORY -or $identity.commit -cne $expectedCommit -or $identity.run_id -cne $expectedRun -or $identity.run_attempt -cne $expectedAttempt -or $identity.ref -cne $expectedRef -or $identity.architecture -cne 'windows-x64' -or $identity.package_format -ne 1) {
        throw 'Installer payload does not match the validated build'
    }
    foreach ($name in @('current/Tsugi-Kai.exe','current/web/index.html','current/read-launcher/fetch-read-tools.ps1','current/read-launcher/TsugiReadLauncher.class','current/vault-tools/aria2-next.exe','current/media-tools/ffmpeg.exe','current/media-tools/ffprobe.exe','current/music-tools/yt-dlp.exe','current/music-tools/deno.exe','current/music-tools/MUSIC-TOOLS-SHA256SUMS.txt','LICENSE','BUILD-INFO.json','.portable')) {
        if (-not (Test-Path -LiteralPath (Join-Path $stage $name) -PathType Leaf)) { throw "Missing validated payload file $name" }
    }
    if ((Test-Path -LiteralPath (Join-Path $stage 'current/Tsugi.exe')) -or (Test-Path -LiteralPath (Join-Path $stage '.tsugi-installed')) -or (Test-Path -LiteralPath (Join-Path $stage 'data'))) { throw 'Regular TSUGI or personal data found in Kai payload.' }
    if (Test-Path -LiteralPath (Join-Path $stage 'current/read-tools')) { throw 'Unexpected upstream reading runtime in distributable payload' }
    [IO.File]::WriteAllText((Join-Path $stage '.tsugi-kai-installed'), "TSUGI-KAI-INSTALLATION-1" + [char]10, [Text.UTF8Encoding]::new($false))
    @'
TSUGI KAI WINDOWS INSTALLATION

Launch TSUGI Kai from the Start menu. The selected installation folder contains
the application and its bundled tools. Preferences, libraries, history,
backups and default downloads are under %LOCALAPPDATA%\TSUGI Kai.
The Vault download folder can be changed from the application.

Choose Install for all users (administrator approval) to install into
Program Files or another protected local folder. Install for me only is
available without elevation and defaults to your user Programs directory.
Both modes allow a custom suitable local folder on another drive. Start
TSUGI Kai normally from the shortcut; administrator rights are not required
for ordinary application use.

Read downloads its verified Java/server runtime into
%LOCALAPPDATA%\TSUGI Kai\read-tools on first setup, even when TSUGI is installed
in Program Files. Internet access and sufficient space are required.

Upgrading in the same folder preserves user data. Uninstall from Windows
Settings or the Start menu. The uninstaller leaves personal data, downloads
and the per-user Reader runtime alone. To switch installation mode or move
the program to another drive, uninstall the existing copy first, then
reinstall. Your user data stays in its original location.

TSUGI Kai uses a dedicated Windows taskbar identity. If an older pinned
shortcut still shows the AIOStreams name or icon, unpin that old shortcut
and pin TSUGI Kai again from the updated Start menu. Upgrades preserve your
personal taskbar pins and do not reset the Windows icon cache.

Previous portable builds keep their own data folders. This installer does
not copy or delete them. Retain the original and use the supported backup/
restore features to migrate data you want to keep.

The executable and installer are unsigned. Verify the published SHA-256.
'@ | Set-Content -LiteralPath (Join-Path $stage 'README-INSTALL.txt') -Encoding utf8
    $script = (Resolve-Path (Join-Path $PSScriptRoot '../installer/tsugi.iss')).Path
    # Embed the exact per-file checksums from the already-validated app payload.
    $bundleNames = @('music-tools', 'vault-tools', 'media-tools', 'reader-redo')
    $manifestLines = @(
        'function PinToolBundle(Index: Integer; Dir: String): Boolean;',
        'begin', '  Result := False;', '  case Index of'
    )
    for ($index = 0; $index -lt $bundleNames.Count; $index++) {
        $bundleRoot = Join-Path (Join-Path $stage 'current') $bundleNames[$index]
        if (-not (Test-Path -LiteralPath $bundleRoot -PathType Container)) { continue }
        $files = @(Get-ChildItem -LiteralPath $bundleRoot -Recurse -File -Force | Sort-Object FullName)
        if (-not $files.Count) { continue }
        $manifestLines += "    ${index}: begin"
        $manifestLines += "      if CountSafeBundleFiles(Dir) <> $($files.Count) then Exit;"
        foreach ($file in $files) {
            $relative = [IO.Path]::GetRelativePath($bundleRoot, $file.FullName).Replace("'", "''")
            $sha = (Get-FileHash -LiteralPath $file.FullName).Hash.ToLowerInvariant()
            $manifestLines += "      if not PinBundleFile(Dir, '$relative', '$sha') then Exit;"
        }
        $manifestLines += '    end;'
    }
    $manifestLines += @('  else', '    Exit;', '  end;', '  Result := True;', 'end;')
    Set-Content -LiteralPath (Join-Path $stage 'tsugi-bundle-manifest.iss') -Value $manifestLines -Encoding utf8
    $definitions = @("/DStageDir=$stage", "/DOutputDir=$out", "/DAppVersion=$installVersion")
    if ($DisplayVersion) { $definitions += "/DWindowsVersion=$Version" }
    & $compilerPath @definitions $script
    if ($LASTEXITCODE -ne 0) { throw "Inno Setup compiler failed: $LASTEXITCODE" }
    $exe = Join-Path $out 'Tsugi-Kai-windows-x64-setup.exe'
    if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'No installer output' }
    if ($DisplayVersion) {
        $info = (Get-Item -LiteralPath $exe).VersionInfo
        $product = ([string]$info.ProductVersion).TrimEnd([char]32)
        $file = ([string]$info.FileVersion).TrimEnd([char]32)
        $pn = "$($info.ProductMajorPart).$($info.ProductMinorPart).$($info.ProductBuildPart).$($info.ProductPrivatePart)"
        $fn = "$($info.FileMajorPart).$($info.FileMinorPart).$($info.FileBuildPart).$($info.FilePrivatePart)"
        if ($product -cne $DisplayVersion -or $file -cne $DisplayVersion -or $pn -cne "$Version.0" -or $fn -cne "$Version.0") {
            throw "Preview PE version mismatch (product='$product' $pn, file='$file' $fn)"
        }
    }
    $hash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  Tsugi-Kai-windows-x64-setup.exe" | Set-Content -LiteralPath (Join-Path $out 'SHA256SUMS.txt') -Encoding ascii
    $installerInfo = [ordered]@{
        repository = $identity.repository
        commit = $identity.commit
        run_id = $identity.run_id
        run_attempt = $identity.run_attempt
        tag = "v$installVersion"
        architecture = 'windows-x64'
        portable_payload_sha256 = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
        installer_sha256 = $hash
    }
    if ($DisplayVersion) {
        $installerInfo['windows_version'] = $Version
        $installerInfo['display_version'] = $DisplayVersion
    }
    $installerInfo | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $out 'INSTALLER-INFO.json') -Encoding utf8
    Write-Host "PASS: compiled installer for exact validated payload. SHA256=$hash"
} finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}

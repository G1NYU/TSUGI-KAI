# Test installer only. No publishing token or release mutation.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$version = switch -CaseSensitive ($env:GITHUB_REF) {
    'refs/heads/research/tsugi-updater-preview' { '0.9.3' }
    'refs/heads/research/tsugi-media-planners' { '0.9.4' }
    'refs/heads/research/tsugi-0.9.5-rc' { '0.9.5' }
    'refs/heads/research/tsugi-0.9.6-rc' { '0.9.6' }
    'refs/heads/research/tsugi-0.9.7-rc' { '0.9.7' }
    'refs/heads/research/tsugi-0.9.8-rc' { '0.9.8' }
    'refs/heads/research/tsugi-0.9.9-rc' { '0.9.9' }
    'refs/heads/research/tsugi-1.0.0-rc' { '1.0.0' }
    'refs/heads/research/tsugi-automix-refill' { '1.0.1' }
    'refs/heads/research/tsugi-1.0.2-rc' { '1.0.2' }
}
if ($env:GITHUB_REPOSITORY -cne 'G1NYU/TSUGI' -or
    -not $version -or
    $env:RUNNER_ENVIRONMENT -cne 'github-hosted') {
    throw 'This preview is only for the isolated GitHub Windows runner.'
}
function Assert-Hash([string]$Path, [string]$Sha256) {
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $Sha256) {
        throw 'A pinned input does not match its verified SHA-256.'
    }
}
$root = Join-Path $env:RUNNER_TEMP ('tsugi-updater-preview-' + [Guid]::NewGuid().ToString('N'))
$prior = Join-Path $env:RUNNER_TEMP 'tsugi-pinned-previous/Tsugi-windows-x64-test.zip'
Assert-Hash $prior '9eb94602df89939a233f25c87b29efb8bc844a3f036af6ced9b71628a2da5236'
$original = Join-Path $root 'original'
$stage = Join-Path $root 'stage'
$current = Join-Path $stage 'current'
New-Item -ItemType Directory -Path $current -Force | Out-Null
[IO.Compression.ZipFile]::ExtractToDirectory($prior, $original)
$base = Get-Content -LiteralPath (Join-Path $original 'BUILD-INFO.json') -Raw | ConvertFrom-Json
if ($base.repository -cne $env:GITHUB_REPOSITORY -or $base.commit -cne '5393818cc6b5aeb922fbc648c66fb94b61eb830c' -or
    $base.architecture -cne 'windows-x64' -or $base.package_format -ne 1 -or (Test-Path -LiteralPath (Join-Path $original 'data'))) {
    throw 'Unexpected previous dependency payload.'
}
foreach ($item in (Get-ChildItem -LiteralPath (Join-Path $original 'current') -Force)) {
    if (@('Tsugi.exe','web') -cnotcontains $item.Name) {
        Copy-Item -LiteralPath $item.FullName -Destination $current -Recurse
    }
}
foreach ($name in @('.portable','LICENSE')) {
    Copy-Item -LiteralPath (Join-Path $original $name) -Destination $stage
}
Copy-Item -LiteralPath 'native/aiostreams-desktop.exe' -Destination (Join-Path $current 'Tsugi.exe')
Copy-Item -LiteralPath 'renderer' -Destination (Join-Path $current 'web') -Recurse
@'
TSUGI combined Windows preview (not a public release)
Extract into a fresh folder and run current\Tsugi.exe normally. Keep BUILD-INFO.json
and .portable beside current. Do not copy these files over an installed app or an
older portable folder. Portable data stays with the extracted copy.
Review the new screens in the ZIP. Updates can show official
release information here, but in-app Setup is only available to installed builds
and only for a newer verified public stable release. The public release was not
changed by this preview.
'@ | Set-Content -LiteralPath (Join-Path $stage 'README-TEST.txt') -Encoding utf8
[ordered]@{
    repository = $env:GITHUB_REPOSITORY
    commit = $env:GITHUB_SHA
    run_id = $env:GITHUB_RUN_ID
    run_attempt = $env:GITHUB_RUN_ATTEMPT
    ref = $env:GITHUB_REF
    package_format = 1
    releaseVersion = $version
    architecture = 'windows-x64'
} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stage 'BUILD-INFO.json') -Encoding utf8
$zip = Join-Path $root 'Tsugi-windows-x64-test.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip)

$compilerInstaller = Join-Path $root 'innosetup-6.7.4.exe'
$compilerRoot = Join-Path $root 'inno-6.7.4'
Invoke-WebRequest -UseBasicParsing 'https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe' -OutFile $compilerInstaller
Assert-Hash $compilerInstaller 'a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c'
$process = Start-Process -FilePath $compilerInstaller -ArgumentList ('/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR="' + $compilerRoot + '"') -WindowStyle Hidden -Wait -PassThru
if ($process.ExitCode -ne 0) { throw 'Inno Setup bootstrap failed.' }
& './packages/desktop/scripts/build-tsugi-installer.ps1' -PortableZip $zip -OutputDir installer-output -Compiler (Join-Path $compilerRoot 'ISCC.exe') -Version $version
$setup = 'installer-output/Tsugi-windows-x64-setup.exe'
$previousVersion, $previousHash = if ($version -ceq '1.0.2') {
    '1.0.1', '8f651bbc8a4df213f0559be1a35ce6a0828182454e128b79885fba12ab000c9e'
} elseif ($version -ceq '1.0.1') {
    '1.0.0', '2dc40ecf28b5f6e866e6371bd31f7d46e52bb1642f75a2de2b460a187e6a6136'
} elseif ($version -ceq '1.0.0') {
    '0.9.9', 'a174e29f9ec5946f456997ce5c6681da1c94e175eca120dacb557913556d689a'
} elseif ($version -ceq '0.9.9') {
    '0.9.8', '2d5d2a0973ff3dd1b316ab074613de59ad21853a4c5e728d704ac216c2b8bc1e'
} elseif ($version -ceq '0.9.8') {
    '0.9.7', '026918d86c0bfa0862985d953d74447303a122f29e9cd5985cf0c6aa56eba5d4'
} elseif ($version -ceq '0.9.7') {
    '0.9.6', 'a105c264d5824597f75c31b1a618495de82e0c7b3e5567e3a1448e4836ef3fa9'
} elseif ($version -ceq '0.9.6') {
    '0.9.5', '02f5cf80985987f1b331d8ef106326cfa1f241359e2e1fd585d9b935940e9e7e'
} elseif ($version -ceq '0.9.5') {
    '0.9.4', '01ecd0b1c41fd341ef51bad889c8fa9946fe1bee4f64a0a31dbc87da95ec2554'
} elseif ($version -ceq '0.9.4') {
    '0.9.3', '139ea8a20a70c15076c65fa48b581b53bf5183444098e5c9ea3d6f473f9de4ee'
} else {
    '0.9.2', 'a3b1bf1f8d31523bc5aa8f496f166e36a52f883c359599a596697b1f3c04160b'
}
$previous = Join-Path $root "Tsugi-Public-$previousVersion-Upgrade.exe"
Invoke-WebRequest -UseBasicParsing "https://github.com/G1NYU/TSUGI/releases/download/v$previousVersion/Tsugi-windows-x64-setup.exe" -OutFile $previous
Assert-Hash $previous $previousHash
& './packages/desktop/scripts/test-tsugi-installer.ps1' -Installer $setup -PortableZip $zip -Version $version -PreviousInstaller $previous -PreviousVersion $previousVersion
if ($version -ceq '0.9.5') {
    $from093 = Join-Path $root 'Tsugi-Public-0.9.3-Upgrade.exe'
    Invoke-WebRequest -UseBasicParsing 'https://github.com/G1NYU/TSUGI/releases/download/v0.9.3/Tsugi-windows-x64-setup.exe' -OutFile $from093
    Assert-Hash $from093 '139ea8a20a70c15076c65fa48b581b53bf5183444098e5c9ea3d6f473f9de4ee'
    & './packages/desktop/scripts/test-tsugi-installer.ps1' -Installer $setup -PortableZip $zip -Version $version -PreviousInstaller $from093 -PreviousVersion '0.9.3'
}
$legacy = Join-Path $root 'Tsugi-Public-0.1.22-Upgrade.exe'
Invoke-WebRequest -UseBasicParsing 'https://github.com/G1NYU/TSUGI/releases/download/v0.1.22/Tsugi-windows-x64-setup.exe' -OutFile $legacy
Assert-Hash $legacy 'da9596203ce3dc8b5c5a89bfebdc3e020d62a27e54d64e77506d2026bf6ecde7'
& './packages/desktop/scripts/test-tsugi-installer.ps1' -Installer $setup -PortableZip $zip -Version $version -PreviousInstaller $legacy -PreviousVersion '0.1.22'
& './packages/desktop/scripts/test-tsugi-installer.ps1' -Installer $setup -PortableZip $zip -Version $version -AllUsers

New-Item -ItemType Directory -Path 'portable-output' | Out-Null
Copy-Item -LiteralPath $zip -Destination 'portable-output/Tsugi-windows-x64-test.zip'
$portableHash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
"$portableHash  Tsugi-windows-x64-test.zip" | Set-Content -LiteralPath 'portable-output/SHA256SUMS.txt' -Encoding ascii

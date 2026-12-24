param([Parameter(Mandatory)][string]$PreviousPayload, [Parameter(Mandatory)][string]$NativeShell)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($env:GITHUB_REPOSITORY -cne 'G1NYU/TSUGI' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_REF -cne 'refs/heads/research/tsugi-updater-window') {
    throw 'Only use the isolated updater candidate branch on a hosted Windows runner.'
}
$base = (Resolve-Path -LiteralPath $PreviousPayload).Path
if ((Get-FileHash -LiteralPath $base).Hash -ine 'baaacd34a8ecac8c2ab15afbbede6903c4cc63f198f4075a51e508982db38177') {
    throw 'Published v1.0.2 payload checksum mismatch.'
}
$root = Join-Path $env:RUNNER_TEMP 'tsugi-window-release-candidate'
$stage = Join-Path $root 'stage'
New-Item -ItemType Directory -Path $root | Out-Null
[IO.Compression.ZipFile]::ExtractToDirectory($base, $stage)
$stamp = Join-Path $stage 'BUILD-INFO.json'
$info = Get-Content -LiteralPath $stamp -Raw | ConvertFrom-Json
if ($info.repository -cne $env:GITHUB_REPOSITORY -or $info.commit -cne 'c92883c260e20a66d1b13810f15db9df3a369b2f' -or $info.releaseVersion -cne '1.0.2') {
    throw 'The verified portable payload was not the published starting version.'
}
# Keep the already-approved v1.0.2 renderer and media payload byte-for-byte.
Copy-Item -LiteralPath (Resolve-Path -LiteralPath $NativeShell).Path -Destination (Join-Path $stage 'current/Tsugi.exe') -Force
$info.commit = $env:GITHUB_SHA
$info.run_id = $env:GITHUB_RUN_ID
$info.run_attempt = $env:GITHUB_RUN_ATTEMPT
$info.ref = $env:GITHUB_REF
$info.releaseVersion = '1.0.3'
$info | ConvertTo-Json | Set-Content -LiteralPath $stamp -Encoding utf8
$zip = Join-Path $root 'Tsugi-windows-x64-test.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip)

$compiler = Join-Path $root 'inno'
$compilerSetup = "$compiler.exe"
Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe' -OutFile $compilerSetup
if ((Get-FileHash -LiteralPath $compilerSetup).Hash -ine 'a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c') {
    throw 'Pinned Inno Setup checksum mismatch.'
}
$bootstrap = Start-Process -FilePath $compilerSetup -ArgumentList ('/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR="' + $compiler + '"') -WindowStyle Hidden -Wait -PassThru
if ($bootstrap.ExitCode -ne 0) { throw 'Compiler installation failed.' }

& ./packages/desktop/scripts/build-tsugi-installer.ps1 -PortableZip $zip -OutputDir installer-output -Compiler (Join-Path $compiler 'ISCC.exe') -Version 1.0.3
$setup = 'installer-output/Tsugi-windows-x64-setup.exe'
$previous = Join-Path $root 'Tsugi-Public-v1.0.2.exe'
Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/G1NYU/TSUGI/releases/download/v1.0.2/Tsugi-windows-x64-setup.exe' -OutFile $previous
if ((Get-FileHash -LiteralPath $previous).Hash -ine '50e7ae134fa4b9284cc87537679715eaa725dafb46403541ed48070906580c1f') { throw 'Starting release Setup checksum mismatch.' }

& ./packages/desktop/scripts/test-tsugi-installer.ps1 -Installer $setup -PortableZip $zip -Version 1.0.3 -PreviousInstaller $previous -PreviousVersion 1.0.2
& ./packages/desktop/scripts/test-tsugi-installer.ps1 -Installer $setup -PortableZip $zip -Version 1.0.3 -PreviousInstaller $previous -PreviousVersion 1.0.2 -AllUsers

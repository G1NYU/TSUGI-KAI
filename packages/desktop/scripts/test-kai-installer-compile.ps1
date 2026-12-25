# Compile and exercise the complete production Inno script with inert fixture files.
# This disposable setup is installed/uninstalled only on the isolated CI runner,
# never uploaded or allowed into a release payload. The full actual package gate remains mandatory.
param(
    [Parameter(Mandatory)][string]$Compiler,
    [Parameter(Mandatory)][ValidatePattern('^[0-9]+\.[0-9]+\.[0-9]+$')][string]$Version
)
$ErrorActionPreference = 'Stop'
$compilerPath = (Resolve-Path -LiteralPath $Compiler).Path
$script = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../installer/tsugi.iss')).Path
$root = Join-Path ([IO.Path]::GetTempPath()) ('kai-compile-only-' + [Guid]::NewGuid().ToString('N'))
$stage = Join-Path $root 'stage'
$out = Join-Path $root 'out'
try {
    New-Item -ItemType Directory -Path $stage,$out -Force | Out-Null
    $files = @('current/compile-only.txt','current/music-tools/compile-only.txt','current/vault-tools/compile-only.txt','current/media-tools/compile-only.txt','current/reader-redo/compile-only.txt','BUILD-INFO.json','LICENSE','.tsugi-kai-installed','README-INSTALL.txt')
    foreach ($file in $files) {
        $path = Join-Path $stage $file
        New-Item -ItemType Directory -Path (Split-Path -Parent $path) -Force | Out-Null
        Set-Content -LiteralPath $path -Value 'Compile-only fixture; never install.' -Encoding ascii
    }
    # A realistic extraction window lets the same native visual harness
    # exercise geometry and motion before the expensive renderer/media builds.
    # No actual application executable or provider data is used.
    Set-Content -LiteralPath (Join-Path $stage 'current/Tsugi-Kai.exe') -Value 'Inert installer visual fixture. Never execute.' -Encoding ascii
    $fixtureDir = Join-Path $stage 'current/web/static/js'
    New-Item -ItemType Directory -Path $fixtureDir -Force | Out-Null
    $bytes = [byte[]]::new(524288)
    # 2 GiB of repeated pattern, compressed compactly, keeps the real
    # extraction window open long enough for two stable native screenshots.
    $pattern = [byte[]]::new(32768)
    [Random]::new(102).NextBytes($pattern)
    for ($offset=0; $offset -lt $bytes.Length; $offset+=$pattern.Length) {
        [Array]::Copy($pattern,0,$bytes,$offset,$pattern.Length)
    }
    for ($i=0; $i -lt 4096; $i++) {
        $name = ('{0:D4}.wide-WWW-extraction-visual-test.very-long-license-filename.LICENSE.txt' -f $i)
        [IO.File]::WriteAllBytes((Join-Path $fixtureDir $name),$bytes)
    }
    $fontSource = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../web/public/native-fonts')).Path
    $fontTarget = Join-Path $stage 'current/web/native-fonts'
    New-Item -ItemType Directory -Path $fontTarget -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $fontSource 'Onest-Regular.ttf'),(Join-Path $fontSource 'Outfit-SemiBold.ttf') -Destination $fontTarget
    @'
function PinToolBundle(Index: Integer; Dir: String): Boolean;
begin
  Result := False;
end;
'@ | Set-Content -LiteralPath (Join-Path $stage 'tsugi-bundle-manifest.iss') -Encoding ascii
    & $compilerPath "/DStageDir=$stage" "/DOutputDir=$out" "/DAppVersion=$Version" $script
    if ($LASTEXITCODE -ne 0) { throw "Pinned Inno full-script compile gate failed: $LASTEXITCODE" }
    if (-not (Test-Path -LiteralPath (Join-Path $out 'Tsugi-Kai-windows-x64-setup.exe') -PathType Leaf)) { throw 'Compile-only gate produced no output' }
    Write-Host 'PASS: full production installer script compiled with pinned Inno 6.7.4.'
    # Use the exact same strict native visual check as the real package. The
    # artifacts here are deliberately temporary and never become test builds.
    & (Join-Path $PSScriptRoot 'test-kai-installer-visual.ps1') -Installer (Join-Path $out 'Tsugi-Kai-windows-x64-setup.exe') -EvidenceDir (Join-Path $root 'visual')
    Write-Host 'PASS: isolated inert fixture completed the native visual and cleanup gate. No fixture executable is published.'
} finally {
    if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}

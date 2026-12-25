# Compile the complete production Inno script with small inert fixture files.
# Nothing in this gate is installed, uploaded or allowed into a release payload.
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
    Write-Host 'PASS: full production installer script compiled with pinned Inno 6.7.4. No fixture executable is published.'
} finally {
    if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}

# Stage a pinned Kotatsu Redo host for this candidate only. The runtime
# classpath is verified against the exact JAR hashes embedded at build time.
param(
    [Parameter(Mandatory)][string]$Upstream,
    [Parameter(Mandatory)][string]$Stage,
    [Parameter(Mandatory)][string]$JreTools
)
$ErrorActionPreference = 'Stop'
$revision = 'd036a84e907d3a01751ba5cfd1606d65b163d703'
$upstreamRoot = (Resolve-Path -LiteralPath $Upstream).Path
$scripts = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'read-runtime')).Path
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$runtime = Join-Path $Stage 'reader-redo'
$notices = Join-Path $Stage 'reader-redo-source'
$gate = Join-Path $env:RUNNER_TEMP 'tsugi-redo-candidate-gate'
$classes = Join-Path $env:RUNNER_TEMP 'tsugi-redo-candidate-classes'
$qa = Join-Path $env:RUNNER_TEMP 'tsugi-redo-candidate-linkage'

function Invoke-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}

if ((Invoke-Checked git @('-C', $upstreamRoot, 'rev-parse', 'HEAD')) -cne $revision) {
    throw 'Unexpected Kotatsu Redo upstream revision'
}
if (Invoke-Checked git @('-C', $upstreamRoot, 'status', '--porcelain')) { throw 'Upstream source checkout is not clean' }
if (Invoke-Checked git @('-C', $upstreamRoot, 'ls-files', '--stage') | Where-Object { $_ -match '^160000 ' }) {
    throw 'Upstream includes source submodules; archive would be incomplete'
}
foreach ($root in @($runtime, $notices, $gate, $classes, $qa)) {
    if (Test-Path -LiteralPath $root) { throw "Kotatsu candidate staging directory already exists: $root" }
    New-Item -ItemType Directory -Path $root | Out-Null
}
New-Item -ItemType Directory -Path "$runtime/jars" | Out-Null

# Preserve exact upstream and host build inputs along with the license.
Invoke-Checked git @('-C', $upstreamRoot, 'archive', '--format=zip', "--output=$notices/kotatsu-redo-upstream.zip", $revision)
$source = Invoke-Checked git @('-C', $repo, 'rev-parse', 'HEAD')
if ($source -cne $env:GITHUB_SHA) { throw 'Kotatsu host source revision does not match the candidate' }
Invoke-Checked git @('-C', $repo, 'archive', '--format=zip', "--output=$notices/tsugi-redo-host-source.zip", $source, 'LICENSE', 'packages/desktop/scripts/read-runtime/redo', 'packages/desktop/scripts/read-runtime/redo-host', 'packages/desktop/scripts/read-runtime/redo-package', 'packages/desktop/scripts/stage-redo-candidate.ps1')
Copy-Item -LiteralPath "$upstreamRoot/LICENSE" -Destination "$notices/LICENSE"
@"
Kotatsu Redo parser library, upstream revision $revision, GNU GPL v3.
Upstream: https://github.com/Kotatsu-Redo/kotatsu-parsers-redo/tree/$revision
This candidate adds the TSUGI JVM host and build inputs from $source.
The two corresponding source archives are included here. Classpath dependencies
are separate, unmodified JARs; their individual notices are preserved within them.
"@ | Set-Content -LiteralPath "$notices/SOURCE.txt" -Encoding utf8

Push-Location $upstreamRoot
try {
    Invoke-Checked './gradlew.bat' @('--no-daemon', '--no-configure-on-demand', '--no-configuration-cache', '--init-script', "$scripts/redo-package/production-host.gradle", '--init-script', "$scripts/redo/prepare-runtime.gradle", "-PtsugiRedoHostSources=$scripts/redo-host/src", "-PtsugiRedoDescriptorSource=$scripts/redo/SourceDescriptors.kt", "-PtsugiRedoRuntimeDir=$runtime/jars", ':tsugiRedoJvmRuntime')
} finally { Pop-Location }

Invoke-Checked javac @('--release', '17', '-encoding', 'UTF-8', '-cp', "$runtime/jars/*", '-d', $classes, "$scripts/redo/SourceInventory.java")
Invoke-Checked jar @('--create', '--file', "$runtime/jars/tsugi-redo-inventory.jar", '-C', $classes, '.')
Invoke-Checked javac @('--release', '17', '-encoding', 'UTF-8', '-d', $gate, "$scripts/redo/InventoryGate.java", "$scripts/redo-package/SessionGate.java")
Invoke-Checked jar @('--create', '--file', "$runtime/tsugi-redo-gate.jar", '-C', $gate, '.')
Invoke-Checked javac @('--release', '17', '-encoding', 'UTF-8', '-d', $qa, "$scripts/redo-package/PackageLinkage.java")
& (Join-Path $PSScriptRoot 'fetch-read-tools.ps1') -Destination $JreTools
Invoke-Checked python @("$scripts/redo-package/test_verify_host_package.py")
$manifest = Invoke-Checked python @("$scripts/redo-package/verify_host_package.py", $runtime, (Join-Path $JreTools 'jre/bin/java.exe'), $qa)
if (!$manifest -or $manifest -is [array]) { throw 'Expected a single-line verified Kotatsu package manifest' }
$manifest | Set-Content -LiteralPath "$notices/PACKAGE-MANIFEST.json" -Encoding utf8
$sourceHashes = foreach ($file in @('kotatsu-redo-upstream.zip', 'tsugi-redo-host-source.zip', 'LICENSE', 'SOURCE.txt', 'PACKAGE-MANIFEST.json')) {
    $sha = (Get-FileHash -LiteralPath (Join-Path $notices $file) -Algorithm SHA256).Hash.ToLowerInvariant()
    "$sha  $file"
}
$sourceHashes | Set-Content -LiteralPath "$notices/SHA256SUMS.txt" -Encoding utf8
"TSUGI_REDO_PACKAGE_MANIFEST=$manifest" | Out-File -LiteralPath $env:GITHUB_ENV -Append -Encoding utf8
'TSUGI_REDO_SESSION_PACKAGE=1' | Out-File -LiteralPath $env:GITHUB_ENV -Append -Encoding utf8

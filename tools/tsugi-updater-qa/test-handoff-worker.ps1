$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot '../../packages/desktop/app/src/tsugi_update_handoff.ps1'
$tokens = $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($file, [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw ($errors -join "`n") }
$worker = $ast.Find({
    param($node)
    $node -is [System.Management.Automation.Language.ScriptBlockExpressionAst] -and
        $node.ScriptBlock.ParamBlock -and
        $node.ScriptBlock.ParamBlock.Parameters.Count -eq 5
}, $true)
if (-not $worker) { throw 'The handoff worker could not be found.' }
$workerText = $worker.Extent.Text.Substring(1, $worker.Extent.Text.Length - 2)
$lockType = $ast.Find({
    param($node)
    $node -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $node.Value.Contains('public static class TsugiFileLocks')
}, $true)
if (-not $lockType) { throw 'The handoff lock checker could not be found.' }
Add-Type -TypeDefinition ($lockType.Value.Replace('class TsugiFileLocks', 'class TsugiFileLocksCompileCheck'))

Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Threading;
public static class TsugiFileLocksFixture {
    public static bool WaitUntilClear(string[] paths) {
        if (!Array.Exists(paths, p => Path.GetFileName(p) == "Tsugi.exe")) throw new Exception("Missing app file");
        var stamp = Array.Find(paths, p => Path.GetFileName(p) == "BUILD-INFO.json");
        if (stamp == null) throw new Exception("Missing build stamp");
        var gate = Path.Combine(Path.GetDirectoryName(stamp), "fixture-go");
        var time = System.Diagnostics.Stopwatch.StartNew();
        while (!File.Exists(gate)) {
            if (time.ElapsedMilliseconds > 10000) throw new Exception("The caller did not receive the lock phase");
            Thread.Sleep(20);
        }
        return !Array.Exists(paths, p => Path.GetFileName(p) == "locked");
    }
}
'@

# Replace only the Windows-only lock scan and process launch.
$mocks = @'
function Start-Process($FilePath, $ArgumentList, [switch]$Wait, [switch]$PassThru) {
    if ((Split-Path -Leaf $FilePath) -cne 'verified setup.exe' -or
        ($ArgumentList -join ';') -cne '/CURRENTUSER;/NOCLOSEAPPLICATIONS;/TSUGIUPDATER=1' -or
        -not $Wait -or -not $PassThru) { throw 'Incorrect Setup handoff.' }
    [IO.File]::WriteAllText((Join-Path (Split-Path -Parent $FilePath) 'fixture-setup-started'), 'yes')
    [pscustomobject]@{ ExitCode = 0 }
}
'@

function Invoke-Fixture([string]$digest, [string]$expectedError = '') {
    $gate = Join-Path $root 'fixture-go'
    $started = Join-Path $root 'fixture-setup-started'
    Remove-Item -LiteralPath $gate, $started -Force -ErrorAction SilentlyContinue
    $phases = [Collections.Concurrent.ConcurrentQueue[string]]::new()
    $operation = [PowerShell]::Create()
    try {
        # The worker must receive its param block first, then the test-only overrides.
        $fixture = $workerText.Insert($worker.ScriptBlock.ParamBlock.Extent.EndOffset - $worker.Extent.StartOffset - 1, "`n$mocks`n").Replace('[TsugiFileLocks]', '[TsugiFileLocksFixture]')
        [void]$operation.AddScript($fixture).AddArgument($setup).AddArgument($root).AddArgument($digest).AddArgument(@('/CURRENTUSER','/NOCLOSEAPPLICATIONS','/TSUGIUPDATER=1')).AddArgument($phases)
        $pending = $operation.BeginInvoke()
        $clock = [Diagnostics.Stopwatch]::StartNew()
        $checkedBeforeFinish = $false
        while (-not $pending.AsyncWaitHandle.WaitOne(20)) {
            if ($clock.Elapsed.TotalSeconds -gt 15) { throw 'The handoff worker did not finish.' }
            if (-not $checkedBeforeFinish -and $phases.Count -eq 1) {
                $checkedBeforeFinish = $true
                [IO.File]::WriteAllText($gate, 'go')
            }
        }
        $caught = $false
        try { $result = $operation.EndInvoke($pending) }
        catch {
            if (-not $expectedError -or $_.Exception.Message -notlike "*$expectedError*") { throw }
            $caught = $true
        }
        if ($expectedError) {
            if (-not $caught -or (Test-Path -LiteralPath $started)) { throw "Setup was not blocked: $expectedError" }
        } elseif ($operation.HadErrors -or $result.Count -ne 1 -or $result[0] -ne 0 -or -not (Test-Path -LiteralPath $started)) {
            throw 'Unexpected Setup result.'
        }
        if ($expectedError -like '*checksum*') {
            if ($phases.Count -ne 0) { throw 'The worker continued after failing checksum verification.' }
        } elseif (-not $checkedBeforeFinish -or $phases.Count -ne $(if ($expectedError) { 1 } else { 2 })) {
            throw 'Lock checking must report progress before Setup, and blocked files must prevent launch.'
        }
    } finally { $operation.Dispose() }
}

$root = Join-Path ([IO.Path]::GetTempPath()) ('tsugi-handoff-' + [guid]::NewGuid())
$current = Join-Path $root 'current'
$setup = Join-Path $root 'verified setup.exe'
try {
    New-Item -ItemType Directory -Path $current | Out-Null
    New-Item -ItemType File -Path (Join-Path $current 'Tsugi.exe'), (Join-Path $root 'BUILD-INFO.json') | Out-Null
    if ($IsWindows) {
        $start = [Diagnostics.ProcessStartInfo]::new(
            (Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'))
        $start.UseShellExecute = $false
        $start.CreateNoWindow = $true
        $start.RedirectStandardInput = $true
        $start.RedirectStandardOutput = $true
        $bootstrap = Join-Path (Split-Path -Parent $file) 'tsugi_update_bootstrap.ps1'
        $start.Environment['TSUGI_HANDOFF_SCRIPT'] = [Convert]::ToBase64String([IO.File]::ReadAllBytes($file))
        foreach ($arg in @('-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
            [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes([IO.File]::ReadAllText($bootstrap))))) {
            $start.ArgumentList.Add($arg)
        }
        $warm = [Diagnostics.Process]::Start($start)
        try {
            $warm.StandardInput.Close()
            if (-not $warm.WaitForExit(20000) -or $warm.ExitCode -ne 0 -or $warm.StandardOutput.ReadToEnd()) {
                throw 'Prewarmed helper did not exit quietly without an installer or permit.'
            }
        } finally {
            if (-not $warm.HasExited) { $warm.Kill() }
            $warm.Dispose()
        }
        # The real Restart Manager must accept more than the old 64-file batch.
        [string[]]$paths = foreach ($i in 1..150) {
            $path = Join-Path $current "asset-$i"
            [IO.File]::WriteAllText($path, 'asset')
            $path
        }
        if (-not [TsugiFileLocksCompileCheck]::WaitUntilClear($paths)) {
            throw 'Restart Manager did not clear the complete unlocked fixture.'
        }
    }
    [IO.File]::WriteAllText($setup, 'fixture installer')
    $digest = (Get-FileHash -LiteralPath $setup).Hash.ToLowerInvariant()
    Invoke-Fixture $digest
    Invoke-Fixture ('0' * 64) 'no longer matches its checksum'
    New-Item -ItemType File -Path (Join-Path $current 'locked') | Out-Null
    Invoke-Fixture $digest 'still in use'
    Write-Host 'PASS: installer verifies its checksum and reports progress without bypassing the lock gate.'
} finally { Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue }

$ErrorActionPreference = 'Stop'
$handoff = $env:TSUGI_HANDOFF_SCRIPT
Remove-Item Env:TSUGI_HANDOFF_SCRIPT -ErrorAction SilentlyContinue
if ([string]::IsNullOrEmpty($handoff)) { exit 1 }
& ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($handoff))))

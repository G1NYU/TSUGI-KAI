# Shared pinned compiler bootstrap for the syntax gate and real packaging.
param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$compiler = [IO.Path]::GetFullPath($Destination)
$installer = "$compiler.exe"
Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe' -OutFile $installer
if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant() -cne 'a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c') { throw 'Inno compiler checksum mismatch' }
$bootstrap = Start-Process -FilePath $installer -ArgumentList ('/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR="' + $compiler + '"') -WindowStyle Hidden -Wait -PassThru
if ($bootstrap.ExitCode -ne 0) { throw 'Inno installation failed' }
if (-not (Test-Path -LiteralPath (Join-Path $compiler 'ISCC.exe') -PathType Leaf)) { throw 'Pinned Inno compiler executable missing' }

# Builds VeaMusic into dist\VeaMusic. Needs only Rust (x86_64-pc-windows-gnu).
param([string]$TargetDir = (Join-Path $env:TEMP 'veamusic-build'))
$ErrorActionPreference = 'Stop'
$cargo = Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe'
$oldPath = $env:PATH
Push-Location $PSScriptRoot
try {
    # rustc needs a dlltool that works without a full MinGW: build ours first.
    $env:CARGO_TARGET_DIR = Join-Path $TargetDir 'dlltool'
    & $cargo build --release --manifest-path tools\dlltool\Cargo.toml
    if ($LASTEXITCODE) { throw 'dlltool build failed' }
    $env:PATH = "$env:CARGO_TARGET_DIR\release;$env:PATH"

    $env:CARGO_TARGET_DIR = $TargetDir
    & $cargo build --release
    if ($LASTEXITCODE) { throw 'build failed' }

    New-Item -ItemType Directory -Force dist\VeaMusic | Out-Null
    Copy-Item "$TargetDir\release\veamusic.exe" dist\VeaMusic
    'Done: dist\VeaMusic\veamusic.exe'
}
finally {
    $env:PATH = $oldPath
    Remove-Item Env:CARGO_TARGET_DIR -ErrorAction Ignore
    Pop-Location
}

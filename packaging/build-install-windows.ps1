# Builds DashHub from the current repository (web, bundled server, installer), then installs it
# with install-windows.ps1. To install the last build without rebuilding, run install-windows.ps1 alone.
# Needs Python with server/requirements.txt and pyinstaller, Node with pnpm, and Rust (see docs\BUILD.md).

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot

function Invoke-Step($exe, [string[]]$arguments, $where) {
    Write-Host "+ $exe $arguments"
    Push-Location $where
    try {
        & $exe @arguments
        if ($LASTEXITCODE) { throw "$exe failed with code $LASTEXITCODE." }
    } finally { Pop-Location }
}

Write-Host "Building the web pages and the server"
$venv = Join-Path $repo "server\.venv\Scripts\python.exe"
$python = if (Test-Path $venv) { $venv } else { "python" }
Invoke-Step $python @("packaging\build.py") $repo

Write-Host "Building the installer"
$tauri = Join-Path $repo "desktop\src-tauri"
cmd /c "cargo tauri --version >nul 2>&1"
if ($LASTEXITCODE -eq 0) {
    Invoke-Step "cargo" @("tauri", "build", "--bundles", "nsis") $tauri
} else {
    # Without the Tauri CLI installed, pnpm fetches it for this run.
    Invoke-Step "pnpm" @("dlx", "@tauri-apps/cli@2", "build", "--bundles", "nsis") $tauri
}

& (Join-Path $PSScriptRoot "install-windows.ps1")

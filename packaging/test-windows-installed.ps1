# Isolated Windows CI only. Builds and actually installs three signed-feed DashHub versions.
# No production key, publish credentials, or network distribution is used.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Workspace)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$PSNativeCommandUseErrorActionPreference = $true
if (-not $IsWindows -or $env:GITHUB_ACTIONS -ne 'true') { throw 'Run this only on a disposable Windows Actions runner.' }

$Workspace = [IO.Path]::GetFullPath($Workspace)
$install = Join-Path $Workspace com.dashhub.desktop
$data = Join-Path $Workspace 'appdata'
$env:DASHHUB_DATA = $data
$env:DASHHUB_UPDATE_REPOSITORY = 'dashhub-fixtures/windows'
New-Item -ItemType Directory -Force -Path $Workspace,$data | Out-Null
if (Test-Path $install) { throw 'Test requires a fresh install location.' }
$keys = @(python -c 'from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey as Key; from base64 import b64encode as b64; k=Key.generate(); print(b64(k.private_bytes_raw()).decode()); print(b64(k.public_key().public_bytes_raw()).decode())')
if ($keys.Count -ne 2) { throw 'Could not generate test keys.' }
$env:DASHHUB_UPDATE_PRIVATE_KEY = $keys[0]
$env:DASHHUB_UPDATE_PUBLIC_KEYS = $keys[1]
Add-Content -Path (Join-Path $data 'persistence-fixture.txt') -Value 'preserve me'
$notes = Join-Path $Workspace 'notes.md'
'CI fixture, not a release.' | Set-Content -Path $notes -Encoding utf8
$source = Split-Path -Parent $PSScriptRoot
$versions = @('90.1.0','90.2.0','90.3.0')
$tauri = Join-Path $source desktop/src-tauri
$tauriFile = Join-Path $tauri tauri.conf.json
$cargoFile = Join-Path $tauri Cargo.toml
$lockFile = Join-Path $tauri Cargo.lock
$original = @{}
foreach ($file in $tauriFile,$cargoFile,$lockFile) { $original[$file] = [IO.File]::ReadAllBytes($file) }

function Wait-Installed([string]$Version) {
    $spec = Join-Path $install 'current/sq.version'
    $deadline = (Get-Date).AddSeconds(30)
    do {
        if ((Test-Path $spec) -and (Test-Path (Join-Path $install 'current/server/dashhub-server.exe'))) {
            [xml]$manifest = Get-Content -LiteralPath $spec -Raw
            if ($manifest.package.metadata.version -eq $Version) { return }
        }
        Start-Sleep -Milliseconds 300
    } while ((Get-Date) -lt $deadline)
    throw "Installed version $Version not found at $install."
}

function Run-Update([string]$Package,[string]$Expected,[switch]$Restart) {
    $updater = Join-Path $install 'Update.exe'
    $updateArgs = @('--silent','apply','--package',('"' + $Package + '"'))
    if (-not $Restart) { $updateArgs += '--norestart' }
    $proc = Start-Process -FilePath $updater -ArgumentList $updateArgs -PassThru
    if (-not $proc.WaitForExit(60000)) { throw "Timed out applying $Expected." }
    if ($proc.ExitCode -ne 0) { throw "Apply failed for $Expected with exit $($proc.ExitCode)." }
    Wait-Installed $Expected
    if ((Get-Content (Join-Path $data 'persistence-fixture.txt') -Raw).Trim() -ne 'preserve me') { throw 'Local data did not survive update.' }
    if ($Restart) {
        $appPath = Join-Path $install 'current/dashhub.exe'
        $deadline = (Get-Date).AddSeconds(30)
        do {
            $app = Get-Process -Name dashhub -ErrorAction SilentlyContinue | Where-Object Path -eq $appPath
            if ($app) { return }
            Start-Sleep -Milliseconds 300
        } while ((Get-Date) -lt $deadline)
        throw 'Updated DashHub did not restart from its installed executable.'
    }
}

Push-Location $source
try {
    $bases = @()
    foreach ($version in $versions) {
        $tauriConfig = Get-Content $tauriFile -Raw | ConvertFrom-Json
        $tauriConfig.version = $version
        $tauriConfig | ConvertTo-Json -Depth 40 | Set-Content $tauriFile -Encoding utf8
        [regex]::new('(?m)^version\s*=\s*"[^"]+"').Replace((Get-Content $cargoFile -Raw), ('version = "' + $version + '"'), 1) |
            Set-Content $cargoFile -Encoding utf8
        $lockPattern = '(?m)(^name = "dashhub"\r?\nversion = ")[^"]+"'
        [regex]::Replace((Get-Content $lockFile -Raw), $lockPattern, ('${1}' + $version + '"')) |
            Set-Content $lockFile -Encoding utf8

        $out = Join-Path $Workspace $version
        & "$PSScriptRoot/windows-release.ps1" -Version $version -Output $out -Notes $notes -Base $bases
        $bases += (Get-ChildItem $out -Filter '*-full.nupkg').FullName
    }

    $setup = (Get-ChildItem (Join-Path $Workspace $versions[0]) -Filter '*-Setup.exe').FullName
    $setupProcess = Start-Process -FilePath $setup -ArgumentList @('--silent','--installto',('"' + $install + '"')) -PassThru -Wait
    if ($setupProcess.ExitCode -ne 0) { throw "Initial setup failed: $($setupProcess.ExitCode)." }
    Wait-Installed $versions[0]
    if (-not (Get-ChildItem (Join-Path $install 'packages') -Filter '*-full.nupkg')) { throw 'EXE installer did not retain a delta base.' }

    $out3 = Join-Path $Workspace $versions[2]
    $manifest3 = Get-Content (Join-Path $out3 'dashhub-update.json') -Raw | ConvertFrom-Json
    $manifest2 = Get-Content (Join-Path (Join-Path $Workspace $versions[1]) 'dashhub-update.json') -Raw | ConvertFrom-Json
    foreach ($fixture in @($manifest2,$manifest3)) {
        $baseVersion = $versions[0]
        if (-not ($fixture.deltas | Where-Object { $_.base_version -eq $baseVersion -and $_.bytes -lt $fixture.full.bytes })) {
            throw "Expected a useful signed delta from $baseVersion to $($fixture.version)."
        }
    }

    # Use the updater actually installed with version 1. Skip version 2 on this installation.
    $direct = $manifest3.deltas | Where-Object { $_.base_version -eq $versions[0] } | Select-Object -First 1
    $base = (Get-ChildItem (Join-Path $install 'packages') -Filter '*-full.nupkg').FullName
    $delta = Join-Path $out3 $direct.name
    $rebuilt = Join-Path $Workspace "com.dashhub.desktop-$($versions[2])-full.nupkg"
    $updater = Join-Path $install Update.exe
    $patchArgs = @('--silent','patch','--old',('"' + $base + '"'),'--delta',('"' + $delta + '"'),'--output',('"' + $rebuilt + '"'))
    $p = Start-Process -FilePath $updater -ArgumentList $patchArgs -PassThru -Wait
    if ($p.ExitCode -ne 0 -or -not (Test-Path $rebuilt)) { throw 'Installed Velopack updater could not apply the direct delta.' }

    $env:PYTHONPATH = Join-Path $source server
    python -c 'from dashhub.update_security import archive_identity; from pathlib import Path; import sys; assert archive_identity(Path(sys.argv[1])) == sys.argv[2]' $rebuilt $manifest3.tree
    Run-Update $rebuilt $versions[2]
    "Skipped-version delta installed: $($direct.bytes) delta vs $($manifest3.full.bytes) full bytes." |
        Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY
    "Bandwidth saved: $($manifest3.full.bytes - $direct.bytes) bytes." | Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY

    # Remove the disposable installation before reinstalling V1 in the same path.
    $uninstall = Start-Process -FilePath $updater -ArgumentList @('--silent','uninstall') -PassThru -Wait
    if ($uninstall.ExitCode -ne 0 -or (Test-Path (Join-Path $install 'current/dashhub.exe'))) { throw 'Fixture uninstall did not complete.' }
    $setupProcess = Start-Process -FilePath $setup -ArgumentList @('--silent','--installto',('"' + $install + '"')) -PassThru -Wait
    if ($setupProcess.ExitCode -ne 0) { throw "Initial setup for full update failed: $($setupProcess.ExitCode)." }
    Wait-Installed $versions[0]
    Run-Update $bases[2] $versions[2] -Restart
    'Installed full update, verified restart and checked data preservation in both fixtures.' | Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY
} finally {
    foreach ($file in $original.Keys) { [IO.File]::WriteAllBytes($file, $original[$file]) }
    Remove-Item Env:DASHHUB_UPDATE_PRIVATE_KEY -ErrorAction SilentlyContinue
    Pop-Location
}

# Build, package and verify one Windows release. Does not publish.
# Requires PowerShell 7, Python 3.11, pnpm 10, Rust MSVC and the pinned vpk dotnet tool.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Version,
    [Parameter(Mandatory)][string]$Output,
    [Parameter(Mandatory)][string]$Notes,
    [string[]]$Base = @(),
    [ValidateSet('x64','arm64')][string]$Arch = 'x64',
    [ValidateSet('off','azure','certificate','custom')][string]$Signing = 'off'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$PSNativeCommandUseErrorActionPreference = $true
if (-not $IsWindows) { throw 'Windows packaging must run on Windows.' }
$pattern = '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-beta\.(0|[1-9][0-9]*))?$'
if ($Version -cnotmatch $pattern) { throw "Invalid release version: $Version" }
if ($Arch -ne 'x64') { throw 'Windows ARM64 toolchain/runner and release manifest support are not enabled yet.' }

$Root = Split-Path -Parent $PSScriptRoot
$Output = [IO.Path]::GetFullPath($Output)
$Notes = (Resolve-Path -LiteralPath $Notes).Path
$Base = @($Base | ForEach-Object { (Resolve-Path -LiteralPath $_).Path })
if (Test-Path -LiteralPath $Output) {
    if (@(Get-ChildItem -LiteralPath $Output -Force).Count) { throw "Output directory must be empty: $Output" }
}
New-Item -ItemType Directory -Force -Path $Output | Out-Null
if (-not $env:DASHHUB_UPDATE_PUBLIC_KEYS -or -not $env:DASHHUB_UPDATE_PRIVATE_KEY) {
    throw 'Update signing is required. Set DASHHUB_UPDATE_PUBLIC_KEYS and DASHHUB_UPDATE_PRIVATE_KEY.'
}
if ($env:DASHHUB_UPDATE_REPOSITORY -cnotmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') {
    throw 'Set DASHHUB_UPDATE_REPOSITORY to the separate public artifact repository (owner/name).'
}
$privateKey = $env:DASHHUB_UPDATE_PRIVATE_KEY
Remove-Item Env:DASHHUB_UPDATE_PRIVATE_KEY
$vpk = if ($env:VPK_EXE) { $env:VPK_EXE } else { 'vpk' }
if ((& $vpk --version | Out-String) -notmatch '(?<![0-9.])1\.3\.39-g8d2844f(?![0-9a-f])') {
    throw 'Expected Velopack CLI 1.3.39-g8d2844f.'
}

$packageArgs = @()
switch ($Signing) {
    'azure' {
        if (-not $env:DASHHUB_AZURE_METADATA) { throw 'DASHHUB_AZURE_METADATA is required.' }
        $packageArgs += @('--azureTrustedSignFile', (Resolve-Path -LiteralPath $env:DASHHUB_AZURE_METADATA).Path)
    }
    'certificate' {
        if ($env:DASHHUB_CERTIFICATE_THUMBPRINT -notmatch '^[a-fA-F0-9]{40}$') {
            throw 'DASHHUB_CERTIFICATE_THUMBPRINT must identify the trusted certificate in the Windows store.'
        }
        if ($env:DASHHUB_TIMESTAMP_URL -notmatch '^https?://[^\s"<>%&|]+$') {
            throw 'Set DASHHUB_TIMESTAMP_URL to the certificate provider RFC 3161 endpoint.'
        }
        $packageArgs += @('--signParams', "/sha1 $($env:DASHHUB_CERTIFICATE_THUMBPRINT) /fd SHA256 /tr $($env:DASHHUB_TIMESTAMP_URL) /td SHA256")
    }
    'custom' {
        if ($env:DASHHUB_SIGN_TEMPLATE -notmatch '\{\{file(\.\.\.)?\}\}') {
            throw 'The trusted signing command must include Velopack {{file}} or {{file...}}.'
        }
        $packageArgs += @('--signTemplate', $env:DASHHUB_SIGN_TEMPLATE)
    }
}

function Assert-Authenticode([string]$File, [string]$SignTool) {
    & $SignTool verify /pa /all /tw $File
    $signature = Get-AuthenticodeSignature -LiteralPath $File
    if ($signature.Status -ne 'Valid' -or -not $signature.TimeStamperCertificate) {
        throw "Trusted, timestamped Authenticode signature required: $File"
    }
}

Push-Location $Root
$stage = Join-Path ([IO.Path]::GetTempPath()) "dashhub-pack-$([Guid]::NewGuid().ToString('N'))"
try {
    $tauri = 'desktop/src-tauri'
    $tauriVersion = (Get-Content "$tauri/tauri.conf.json" -Raw | ConvertFrom-Json).version
    $cargoVersion = [regex]::Match((Get-Content "$tauri/Cargo.toml" -Raw), '(?m)^version\s*=\s*"([^"]+)"').Groups[1].Value
    if ($tauriVersion -cne $Version -or $cargoVersion -cne $Version) {
        throw "Tag v$Version, tauri.conf.json ($tauriVersion) and Cargo.toml ($cargoVersion) must match."
    }

    $privateKey = $env:DASHHUB_UPDATE_PRIVATE_KEY
    Remove-Item Env:DASHHUB_UPDATE_PRIVATE_KEY
    try {
        python packaging/build.py --skip-web
        Push-Location desktop
        try {
            pnpm dlx @tauri-apps/cli@2.13.0 build --no-bundle -- --locked
        } finally { Pop-Location }
    } finally { $env:DASHHUB_UPDATE_PRIVATE_KEY = $privateKey }

    $payload = Join-Path $stage payload
    New-Item -ItemType Directory -Force -Path $payload | Out-Null
    Copy-Item "$tauri/target/release/dashhub.exe" (Join-Path $payload 'dashhub.exe')
    Copy-Item "$tauri/resources/server" (Join-Path $payload 'server') -Recurse
    if (-not (Test-Path (Join-Path $payload 'server/dashhub-server.exe'))) {
        throw 'Bundled Python helper is missing.'
    }

    # Same installation identity across all channels and installer types.
    # Per-tag folders and authenticated manifests (not Velopack's mutable feeds) isolate channels.
    $channel = 'win'
    $icon = (Resolve-Path "$tauri/icons/icon.ico").Path
    $pack = @('pack','--packId','com.dashhub.desktop','--packTitle','DashHub','--packAuthors','DashHub',
        '--packVersion',$Version,'--packDir',$payload,'--mainExe','dashhub.exe','--channel',$channel,
        '--runtime','win-x64','--framework','webview2','--icon',$icon,'--aumid','com.dashhub.desktop',
        '--msi','--instLocation','PerUser','--noPortable','--delta','None','--outputDir',$Output)
    Remove-Item Env:DASHHUB_UPDATE_PRIVATE_KEY
    try { & $vpk @pack @packageArgs } finally { $env:DASHHUB_UPDATE_PRIVATE_KEY = $privateKey }

    $full = @(Get-ChildItem -LiteralPath $Output -File -Filter '*-full.nupkg')
    $exe = @(Get-ChildItem -LiteralPath $Output -File -Filter '*-Setup.exe')
    $msi = @(Get-ChildItem -LiteralPath $Output -File -Filter '*.msi')
    if ($full.Count -ne 1 -or $exe.Count -ne 1 -or $msi.Count -ne 1) {
        throw 'Expected exactly one full update package, EXE installer and MSI installer.'
    }

    # Remove Velopack's generated feeds: clients use only the independent authenticated manifest.
    Get-ChildItem -LiteralPath $Output -File | Where-Object {
        $_.Name -match '^(RELEASES|releases\.|assets\.)'
    } | Remove-Item -Force

    if ($Signing -ne 'off') {
        $command = Get-Command signtool.exe -ErrorAction SilentlyContinue
        $signTool = if ($command) { $command.Source } else {
            $kits = Join-Path ([Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) 'Windows Kits/10/bin'
            Get-ChildItem "$kits/*/x64/signtool.exe" | Sort-Object FullName -Descending |
                Select-Object -First 1 -ExpandProperty FullName
        }
        if (-not $signTool) { throw 'Windows SDK signtool.exe is required to verify signing.' }
        Assert-Authenticode $exe[0].FullName $signTool
        Assert-Authenticode $msi[0].FullName $signTool
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $extracted = Join-Path $stage verified-package
        [IO.Compression.ZipFile]::ExtractToDirectory($full[0].FullName, $extracted)
        $binaries = @(Get-ChildItem $extracted -Recurse -File | Where-Object { $_.Extension -in '.exe','.dll','.node' })
        foreach ($required in 'dashhub.exe','dashhub-server.exe','Squirrel.exe','DashHub_ExecutionStub.exe') {
            if ($required -notin $binaries.Name) { throw "Missing $required from signed package." }
        }
        foreach ($file in $binaries) { Assert-Authenticode $file.FullName $signTool }
    } else {
        Write-Warning 'Windows Authenticode is intentionally disabled; update signing is still mandatory.'
    }

    $build = @('packaging/update_release.py','build','--version',$Version,'--output',$Output,
        '--repo',$env:DASHHUB_UPDATE_REPOSITORY,'--notes-file',$Notes)
    foreach ($path in $Base) { $build += @('--base',$path) }
    $env:DASHHUB_UPDATE_PRIVATE_KEY = $privateKey
    try { python @build } finally { Remove-Item Env:DASHHUB_UPDATE_PRIVATE_KEY }
    python packaging/update_release.py verify --version $Version --output $Output --repo $env:DASHHUB_UPDATE_REPOSITORY
} finally {
    # Preserve the caller's environment for local fixture loops.
    $env:DASHHUB_UPDATE_PRIVATE_KEY = $privateKey
    if (Test-Path -LiteralPath $stage) { Remove-Item -Recurse -Force -LiteralPath $stage }
    Pop-Location
}

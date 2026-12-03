# Installe DashHub pour ce compte Windows à partir de l'installeur compilé dans ce dépôt,
# et reprend la configuration de développement (data/) si l'appli n'en a pas encore.
# À lancer dans une session Windows normale (clic droit, Exécuter avec PowerShell), pas depuis une appli
# du Microsoft Store: Windows y redirige le dossier AppData et l'appli resterait invisible ailleurs.

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$setup = Get-ChildItem (Join-Path $repo "desktop\src-tauri\target\release\bundle\nsis") -Filter "DashHub_*_x64-setup.exe" |
    Sort-Object LastWriteTime | Select-Object -Last 1
if (-not $setup) { throw "Installeur introuvable. Compile d'abord l'appli (voir docs\BUILD.md)." }
$data = Join-Path $env:APPDATA "com.dashhub.desktop"
$dev = Join-Path $repo "data"

Write-Host "1. Arrêt de l'ancien lancement depuis le dépôt"
if (Get-ScheduledTask -TaskName "DashHub" -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName "DashHub"
    Disable-ScheduledTask -TaskName "DashHub" | Out-Null
}
Get-CimInstance Win32_Process -Filter "Name like 'python%'" |
    Where-Object { $_.CommandLine -match "-m dashhub" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

Write-Host "2. Configuration"
if (Test-Path (Join-Path $data "settings.json")) {
    Write-Host "   L'appli a déjà sa configuration, elle est gardée telle quelle."
} elseif (Test-Path (Join-Path $dev "settings.json")) {
    New-Item -ItemType Directory -Force $data | Out-Null
    Copy-Item (Join-Path $dev "settings.json"), (Join-Path $dev "deck.json") $data -ErrorAction SilentlyContinue
    foreach ($folder in "plugins", "icons") {
        if (Test-Path (Join-Path $dev $folder)) { Copy-Item (Join-Path $dev $folder) $data -Recurse -Force }
    }
    Write-Host "   Reprise de $dev"
} else {
    Write-Host "   Aucune configuration à reprendre: l'assistant s'ouvrira au premier lancement."
}

Write-Host "3. Installation de $($setup.Name)"
# une version déjà lancée est fermée d'abord: l'installeur ne peut pas remplacer ses fichiers pendant qu'elle tourne
Get-Process -Name "dashhub", "dashhub-server" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1
Start-Process $setup.FullName -ArgumentList "/S" -Wait

Write-Host "4. Lancement"
# l'installeur rend la main avant d'avoir tout fini, et ferme alors les programmes qui tiennent ses fichiers:
# on attend qu'il soit vraiment fini, puis on vérifie que DashHub tourne encore, et on le relance au besoin
Start-Sleep -Seconds 5
$exe = Join-Path $env:LOCALAPPDATA "DashHub\dashhub.exe"
foreach ($try in 1..3) {
    if (-not (Get-Process -Name "dashhub" -ErrorAction SilentlyContinue)) { Start-Process $exe }
    Start-Sleep -Seconds 5
}
if (Get-Process -Name "dashhub" -ErrorAction SilentlyContinue) {
    Write-Host "DashHub est installé et lancé. Il se lancera aussi à l'ouverture de ta session."
} else {
    Write-Host "DashHub est installé, mais n'a pas démarré. Lance-le depuis le menu Démarrer."
}
Start-Sleep -Seconds 4

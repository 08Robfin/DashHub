# Serveur DashHub empaqueté en un dossier (dashhub-server/), lancé par l'appli de bureau.
# Un dossier plutôt qu'un seul fichier: démarrage plus rapide, moins de faux positifs des antivirus.
# Console et non fenêtré: l'appli lit la sortie standard et écrit sur l'entrée, et cache la console elle-même.
#
#   python -m PyInstaller packaging/dashhub-server.spec   (ou simplement python packaging/build.py)
import ast
import sys
from pathlib import Path

ROOT = Path(SPECPATH).parent
SERVER = ROOT / "server"
PLUGINS = ROOT / "plugins"
WEB = ROOT / "web" / "dist"
ICON = ROOT / "desktop" / "src-tauri" / "icons" / "icon.ico"

if not (WEB / "index.html").exists():
    raise SystemExit("web/dist est absent: lance d'abord pnpm build dans web/ (ou packaging/build.py sans --skip-web).")


def tree(source, target):
    """Les fichiers d'un dossier, sans les caches de Python."""
    return [(str(f), str(Path(target) / f.parent.relative_to(source)))
            for f in source.rglob("*") if f.is_file() and "__pycache__" not in f.parts and f.suffix != ".pyc"]


def imports(files):
    """Modules importés par ces fichiers. Les extensions sont chargées à la volée: PyInstaller ne les voit pas."""
    found = set()
    for file in files:
        for node in ast.walk(ast.parse(file.read_text("utf-8"), str(file))):
            if isinstance(node, ast.Import):
                found.update(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
                found.add(node.module)
    return found


sources = [*PLUGINS.glob("*/*.py"), *(SERVER / "dashhub").rglob("*.py")]
hidden = imports(sources) | {
    # dépendances que l'analyse ne voit pas toujours (imports faits à l'exécution par ces paquets)
    "aiohttp", "psutil", "PIL.Image", "pychromecast", "pychromecast.controllers.dashcast", "pychromecast.discovery",
    "zeroconf", "zeroconf.asyncio", "hid",
}
if sys.platform == "win32":
    hidden |= {"pythoncom", "pywintypes", "win32api", "win32con", "win32gui", "win32ui", "win32process", "win32pdh",
               "win32com", "win32com.client", "win32timezone", "comtypes", "comtypes.client", "pycaw", "pycaw.pycaw"}
hidden = sorted(hidden)

datas = tree(PLUGINS, "plugins") + tree(WEB, "web/dist")
if (SERVER / "dashhub" / "locales").exists():
    datas += tree(SERVER / "dashhub" / "locales", "dashhub/locales")

a = Analysis(
    [str(ROOT / "packaging" / "dashhub_server.py")],
    pathex=[str(SERVER)],
    datas=datas,
    hiddenimports=hidden,
    # numpy: Pillow l'essaie sans en avoir besoin (37 Mo). cryptography: tiré par l'analyse, jamais chargé.
    excludes=["tkinter", "numpy", "cryptography"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="dashhub-server",
    console=True,
    upx=False,
    icon=str(ICON) if ICON.exists() and sys.platform == "win32" else None,
)
coll = COLLECT(exe, a.binaries, a.datas, name="dashhub-server", upx=False)

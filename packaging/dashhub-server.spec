import ast
import json
import sys
from pathlib import Path
from PyInstaller.utils.hooks import collect_data_files

ROOT = Path(SPECPATH).parent
SERVER = ROOT / "server"
PLUGINS = ROOT / "plugins"
WEB = ROOT / "web" / "dist"
ICON = ROOT / "desktop" / "src-tauri" / "icons" / "icon.ico"

if not (WEB / "index.html").exists():
    raise SystemExit("web/dist is missing: run pnpm build in web/ first (or packaging/build.py without --skip-web).")


def tree(source, target):
    return [(str(f), str(Path(target) / f.parent.relative_to(source)))
            for f in source.rglob("*") if f.is_file() and "__pycache__" not in f.parts and f.suffix != ".pyc"]


def imports(files):
    found = set()
    for file in files:
        for node in ast.walk(ast.parse(file.read_text("utf-8"), str(file))):
            if isinstance(node, ast.Import):
                found.update(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
                found.add(node.module)
    return found


def shipped(folder):
    return folder.name == "_shared" or not folder.name.startswith(("_", "."))


sources = [*(f for f in PLUGINS.glob("*/*.py") if shipped(f.parent)), *(SERVER / "dashhub").rglob("*.py")]
hidden = imports(sources) | {
    "aiohttp", "psutil", "PIL.Image", "pychromecast", "pychromecast.controllers.dashcast", "pychromecast.discovery",
    "zeroconf", "zeroconf.asyncio", "hid",
}
if sys.platform == "win32":
    hidden |= {"pythoncom", "pywintypes", "win32api", "win32con", "win32gui", "win32ui", "win32process", "win32pdh",
               "win32com", "win32com.client", "win32timezone", "comtypes", "comtypes.client", "pycaw", "pycaw.pycaw"}
if sys.platform.startswith("linux"):
    hidden |= {"dbus_fast", "dbus_fast.aio", "dbus_fast.service", "dbus_fast.message", "dbus_fast._private"}
hidden = {name for name in hidden if not name.startswith(("winsdk", "win32", "pythoncom", "pywintypes", "comtypes", "pycaw"))
          or sys.platform == "win32"}
hidden = {name for name in hidden if not name.startswith("dbus_fast") or sys.platform.startswith("linux")}
hidden = {name for name in hidden if name.split(".")[0] not in ("objc", "AppKit", "Foundation", "Quartz", "ApplicationServices", "GameController", "ScreenCaptureKit", "CoreMedia") or sys.platform == "darwin"}
hidden = sorted(hidden)

datas = [d for folder in PLUGINS.iterdir() if folder.is_dir() and shipped(folder)
         for d in tree(folder, f"plugins/{folder.name}")] + tree(WEB, "web/dist")
if sys.platform.startswith("linux"):
    datas.append((str(ROOT / "packaging" / "linux" / "70-dashhub.rules"), "linux"))
if (SERVER / "dashhub" / "locales").exists():
    datas += tree(SERVER / "dashhub" / "locales", "dashhub/locales")

datas += collect_data_files("rapidocr_onnxruntime", excludes=["**/*.onnx", "models/**"])

a = Analysis(
    [str(ROOT / "packaging" / "dashhub_server.py")],
    pathex=[str(SERVER)],
    datas=datas,
    hiddenimports=hidden,
    excludes=["tkinter", "cryptography"],
    noarchive=False,
)
# OCR models are fetched only after an extension opts in; guard against hooks adding them back.
a.datas = [item for item in a.datas if not ("rapidocr_onnxruntime" in item[0].lower() and item[0].lower().endswith(".onnx"))]
a.binaries = [item for item in a.binaries if not ("rapidocr_onnxruntime" in item[0].lower() and item[0].lower().endswith(".onnx"))]
version = None
if sys.platform == "win32":
    from PyInstaller.utils.win32 import versioninfo as vi

    conf = json.loads((ROOT / "desktop" / "src-tauri" / "tauri.conf.json").read_text("utf-8"))
    numbers = (*map(int, conf["version"].split("-")[0].split(".")), 0)
    strings = {"CompanyName": "dashhub", "FileDescription": "DashHub server", "ProductName": conf["productName"],
               "FileVersion": conf["version"], "ProductVersion": conf["version"], "LegalCopyright": conf["bundle"]["copyright"],
               "InternalName": "dashhub-server", "OriginalFilename": "dashhub-server.exe"}
    version = vi.VSVersionInfo(
        ffi=vi.FixedFileInfo(filevers=numbers, prodvers=numbers),
        kids=[vi.StringFileInfo([vi.StringTable("040904B0", [vi.StringStruct(k, v) for k, v in strings.items()])]),
              vi.VarFileInfo([vi.VarStruct("Translation", [0x0409, 1200])])])

pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="dashhub-server",
    console=True,
    upx=False,
    version=version,
    icon=str(ICON) if ICON.exists() and sys.platform == "win32" else None,
)
coll = COLLECT(exe, a.binaries, a.datas, name="dashhub-server", upx=False)

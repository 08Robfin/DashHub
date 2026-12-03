"""Applications, commandes et session Windows."""
import asyncio
import ctypes
import os
import shlex
import subprocess

import psutil

from .. import deck
from .. import i18n
from .. import winput
from ..api import Plugin, action, button, control, field, slider


def running_processes():
    return {(p.info["name"] or "").lower() for p in psutil.process_iter(["name"])}


def process_of(path, process=""):
    return (process or os.path.basename(path or "")).lower()


def installed_apps():
    """Raccourcis du menu Démarrer, avec le nom du programme qu'ils lancent."""
    import pythoncom
    from win32com.client import Dispatch

    pythoncom.CoInitialize()
    shell = Dispatch("WScript.Shell")
    apps = {}
    for var in ("APPDATA", "PROGRAMDATA"):
        root = os.path.join(os.environ.get(var, ""), r"Microsoft\Windows\Start Menu\Programs")
        for folder, _, files in os.walk(root):
            for f in files:
                if not f.lower().endswith(".lnk") or "uninstall" in f.lower() or "désinstaller" in f.lower():
                    continue
                path = os.path.join(folder, f)
                try:
                    target = shell.CreateShortCut(path).Targetpath
                except Exception:
                    continue
                if target.lower().endswith(".exe"):
                    apps[f[:-4]] = {"name": f[:-4], "path": path, "process": os.path.basename(target), "exe": target}
    return sorted(apps.values(), key=lambda a: a["name"].lower())


def running_apps():
    """Applis qui ont une fenêtre ouverte, avec leur programme."""
    import win32gui
    import win32process

    found = {}

    def visit(hwnd, _):
        title = win32gui.GetWindowText(hwnd)
        if not win32gui.IsWindowVisible(hwnd) or not title or win32gui.GetWindow(hwnd, 4):  # 4: fenêtre secondaire
            return
        try:
            exe = psutil.Process(win32process.GetWindowThreadProcessId(hwnd)[1]).exe()
        except (psutil.Error, OSError):
            return
        process = os.path.basename(exe)
        if process.lower() not in ("applicationframehost.exe", "textinputhost.exe", "explorer.exe"):
            found.setdefault(exe.lower(), {"name": process[:-4] if process.lower().endswith(".exe") else process,
                                           "title": title[:70], "path": exe, "process": process, "exe": exe})

    win32gui.EnumWindows(visit, None)
    return sorted(found.values(), key=lambda a: a["name"].lower())


def process_list():
    """Noms des processus en cours, avec leur nombre d'instances."""
    found = {}
    for p in psutil.process_iter(["name", "exe"]):
        name = p.info["name"]
        if name:
            entry = found.setdefault(name, {"name": name, "count": 0, "exe": ""})
            entry["count"] += 1
            entry["exe"] = entry["exe"] or p.info["exe"] or ""
    return sorted(found.values(), key=lambda e: e["name"].lower())


_icons = {}


def app_icon(exe, process=""):
    """Icône d'un programme, en PNG. Gardée en mémoire: l'extraction est lente.

    process: si le programme lancé n'a pas d'icône (un lanceur comme Update.exe), on prend celle du processus qui tourne sous ce nom.
    """
    key = os.path.normcase(os.path.abspath(exe)) if exe else ""
    if key not in _icons:
        _icons[key] = _extract_icon(key) if key.endswith(".exe") and os.path.isfile(key) else None
    if _icons[key] is None and process:
        name = process.lower()
        for p in psutil.process_iter(["name", "exe"]):
            if (p.info["name"] or "").lower() == name and p.info["exe"]:
                return app_icon(p.info["exe"])
    return _icons[key]


def _extract_icon(exe):
    import io

    import win32gui
    import win32ui
    from PIL import Image

    try:
        large, small = win32gui.ExtractIconEx(exe, 0)
    except Exception:
        return None
    if not large:
        return None
    try:
        screen = win32ui.CreateDCFromHandle(win32gui.GetDC(0))
        bitmap = win32ui.CreateBitmap()
        bitmap.CreateCompatibleBitmap(screen, 32, 32)
        memory = screen.CreateCompatibleDC()
        memory.SelectObject(bitmap)
        memory.DrawIcon((0, 0), large[0])
        image = Image.frombuffer("RGBA", (32, 32), bitmap.GetBitmapBits(True), "raw", "BGRA", 0, 1)
        if image.getextrema()[3][1] == 0:  # vieille icône sans transparence: le noir du fond devient transparent
            image.putalpha(image.convert("L").point(lambda v: 255 if v else 0))
        out = io.BytesIO()
        image.save(out, "PNG")
        return out.getvalue()
    except Exception:
        return None
    finally:
        for handle in list(large) + list(small):
            win32gui.DestroyIcon(handle)


def browse_program():
    """Fenêtre Windows de choix d'un programme. Renvoie le chemin, ou None si on annule."""
    import win32con
    import win32gui

    try:
        path, _, _ = win32gui.GetOpenFileNameW(
            hwndOwner=win32gui.GetForegroundWindow(), Title=i18n.t("Choisir un programme"),
            Filter=f"{i18n.t('Programmes et raccourcis')}\0*.exe;*.lnk;*.bat;*.cmd\0{i18n.t('Tous les fichiers')}\0*.*\0",
            Flags=win32con.OFN_EXPLORER | win32con.OFN_FILEMUSTEXIST | win32con.OFN_NOCHANGEDIR)
        return path
    except Exception:
        return None  # annulé


SETTINGS_PAGES = [["", "Accueil des paramètres"], ["sound", "Son"], ["display", "Affichage"], ["bluetooth", "Bluetooth"],
                  ["network", "Réseau"], ["windowsupdate", "Mises à jour"], ["apps-volume", "Volume par appli"],
                  ["nightlight", "Éclairage nocturne"], ["notifications", "Notifications"], ["gaming-gamebar", "Game Bar"]]


def master_volume(volume=None, mute=None):
    """Lit le volume général de Windows, et le règle si on lui donne une valeur. Renvoie (volume de 0 à 1, coupé)."""
    import comtypes
    from pycaw.pycaw import AudioUtilities

    comtypes.CoInitialize()
    endpoint = AudioUtilities.GetSpeakers().EndpointVolume
    if volume is not None:
        endpoint.SetMasterVolumeLevelScalar(min(1.0, max(0.0, float(volume))), None)
    if mute is not None:
        endpoint.SetMute(bool(mute), None)
    return round(endpoint.GetMasterVolumeLevelScalar(), 2), bool(endpoint.GetMute())


class Windows(Plugin):
    id = "windows"
    name = "Windows"
    icon = "monitor"
    description = "Applis, volume, alimentation, raccourcis système, et la charge du PC."
    interval = 2
    presets = [
        slider("Volume du PC", "volume", "windows.volume"),
        button("Éteindre le PC", "power", "windows.power", what="shutdown"),
        button("Redémarrer", "power", "windows.power", what="restart"),
        button("Fermer la session", "user", "windows.power", what="signout"),
        button("Volume +", "volume", "windows.volume_step", step=5),
        button("Volume -", "volume", "windows.volume_step", step=-5),
        button("Appli", "app", "windows.app", mode="toggle", path="", process=""),
        button("Dossier ou site", "folder", "windows.open", target=""),
        button("Commande", "terminal", "windows.command", cmd=""),
    ]

    async def poll(self):
        watched = {process_of(a.get("path"), a.get("process")) for a in deck.all_actions(self.host.deck)
                   if a.get("do") == "windows.app"} - {""}
        out = {"running": {}}
        if watched:
            running = await asyncio.to_thread(running_processes)
            out["running"] = {name: True for name in sorted(watched & running)}
        try:
            out["volume"], out["muted"] = await asyncio.to_thread(master_volume)
        except Exception:
            pass  # pas de sortie audio pour l'instant
        return out

    # ----- son -----

    @control("volume", "Volume général de Windows", icon="volume", value="windows.volume", muted="windows.muted", tap="windows.mute")
    async def volume(self, value):
        await asyncio.to_thread(master_volume, value)

    @action("mute", "Couper ou rétablir le son du PC", icon="volume", icon_on="volume-off", short="Son du PC", active="windows.muted")
    async def mute(self):
        _, muted = await asyncio.to_thread(master_volume)
        await asyncio.to_thread(master_volume, None, not muted)

    @action("volume_step", "Monter ou baisser le volume du PC", icon="volume", fields=[
        field("step", "De combien, en % (négatif pour baisser)", kind="number", default=5),
    ])
    async def volume_step(self, step=5):
        level, _ = await asyncio.to_thread(master_volume)
        await asyncio.to_thread(master_volume, level + float(step) / 100)

    # ----- alimentation et session -----

    @action("power", "Éteindre, redémarrer ou fermer la session", icon="power", fields=[
        field("what", "Action", kind="select", default="shutdown",
              choices=[["shutdown", "Éteindre le PC"], ["restart", "Redémarrer"], ["hibernate", "Veille prolongée"], ["signout", "Fermer la session"]]),
    ])
    def power(self, what="shutdown"):
        args = {"shutdown": ["/s", "/t", "0"], "restart": ["/r", "/t", "0"], "hibernate": ["/h"], "signout": ["/l"]}[what]
        subprocess.Popen(["shutdown", *args], creationflags=subprocess.CREATE_NO_WINDOW)

    @action("screen_off", "Éteindre les écrans", icon="monitor", short="Éteindre l'écran")
    def screen_off(self):
        ctypes.windll.user32.PostMessageW(0xFFFF, 0x0112, 0xF170, 2)  # à toutes les fenêtres: mise en veille des écrans

    # ----- raccourcis système -----

    @action("screenshot", "Capturer une zone de l'écran", icon="camera", short="Capture d'écran")
    async def screenshot(self):
        await asyncio.to_thread(winput.hotkey, "win+shift+s")

    @action("desktop", "Afficher le bureau", icon="monitor", short="Bureau")
    async def desktop(self):
        await asyncio.to_thread(winput.hotkey, "win+d")

    @action("close_window", "Fermer la fenêtre active", icon="x", short="Fermer la fenêtre")
    async def close_window(self):
        await asyncio.to_thread(winput.hotkey, "alt+f4")

    @action("task_manager", "Ouvrir le gestionnaire des tâches", icon="cpu", short="Gestionnaire des tâches")
    def task_manager(self):
        os.startfile("taskmgr.exe")

    @action("explorer", "Ouvrir l'explorateur de fichiers", icon="folder", short="Explorateur")
    def explorer(self):
        os.startfile("explorer.exe")

    @action("settings", "Ouvrir une page des paramètres Windows", icon="settings", short="Paramètres", fields=[
        field("page", "Page", kind="select", choices=SETTINGS_PAGES, default=""),
    ])
    def open_settings(self, page=""):  # pas « settings »: ce nom est celui de la liste des réglages de l'extension
        os.startfile(f"ms-settings:{page}")

    @action("recycle", "Vider la corbeille", icon="trash", short="Vider la corbeille")
    def recycle(self):
        ctypes.windll.shell32.SHEmptyRecycleBinW(None, None, 7)  # 7: sans confirmation, sans fenêtre, sans son

    # ----- applis -----

    @action("app", "Ouvrir ou fermer une appli", icon="app", active="windows.running.{process|lower}", fields=[
        field("path", "Programme", kind="app"),
        field("args", "Arguments", advanced=True),
        field("process", "Nom du processus", kind="process", advanced=True, help="Sert à savoir si l'appli tourne et à la fermer. Exemple: Discord.exe"),
        field("mode", "Si l'appli est déjà ouverte", kind="select", default="toggle",
              choices=[["toggle", "La fermer"], ["open", "Ne rien changer (ouvrir seulement)"], ["close", "La fermer, sans jamais l'ouvrir"]]),
    ])
    async def app(self, path="", args="", process="", mode="toggle"):
        name = process_of(path, process)
        running = name in await asyncio.to_thread(running_processes)
        if mode == "close" or (mode == "toggle" and running):
            await asyncio.to_thread(self._kill, name)
        else:
            path = os.path.expandvars(path)
            if args:
                subprocess.Popen([path, *shlex.split(args, posix=False)], cwd=os.path.dirname(path) or None)
            else:
                os.startfile(path)

    @staticmethod
    def _kill(name):
        for p in psutil.process_iter(["name"]):
            if (p.info["name"] or "").lower() == name:
                try:
                    p.terminate()
                except psutil.Error:
                    pass

    @action("open", "Ouvrir un fichier, un dossier ou un site", icon="folder", fields=[
        field("target", "Chemin ou adresse", help="Exemples: C:\\Jeux, https://twitch.tv, spotify:"),
    ])
    def open(self, target=""):
        os.startfile(os.path.expandvars(target))

    @action("command", "Lancer une commande", icon="terminal", fields=[field("cmd", "Commande", kind="textarea")])
    def command(self, cmd=""):
        subprocess.Popen(cmd, shell=True, creationflags=subprocess.CREATE_NO_WINDOW)

    @action("lock", "Verrouiller le PC", icon="lock", short="Verrouiller")
    def lock(self):
        ctypes.windll.user32.LockWorkStation()

    @action("sleep", "Mettre le PC en veille", icon="moon", short="Veille")
    def sleep(self):
        subprocess.Popen(["rundll32.exe", "powrprof.dll,SetSuspendState", "0,1,0"], creationflags=subprocess.CREATE_NO_WINDOW)

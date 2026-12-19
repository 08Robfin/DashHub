"""Games installed outside Steam's own library: non-Steam games added to Steam, Epic Games, GOG, Xbox (PC Game Pass and the
Microsoft Store) and the games the user lists in DashHub. Everything is read from files on this PC, nothing from the internet."""

import hashlib
import json
import os
import re
import struct
import sys
import xml.etree.ElementTree as ElementTree
import zlib
from pathlib import Path
from urllib.parse import quote

MAX_FILE = 4 << 20
IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif"}
URI = re.compile(r"[A-Za-z][A-Za-z0-9+.-]{1,40}:")
EPIC_PART = re.compile(r"[A-Za-z0-9._-]{1,120}")
SHORTCUT_GAMEID = 0x02000000


def parse_binary_vdf(data):
    """Steam's binary KeyValues (shortcuts.vdf) into nested dicts with lowercase keys, or None if the file is cut short."""
    pos = 0

    def text():
        nonlocal pos
        end = data.index(b"\x00", pos)
        value = data[pos:end].decode("utf-8", errors="replace")
        pos = end + 1
        return value

    def node():
        nonlocal pos
        out = {}
        while True:
            kind = data[pos]
            pos += 1
            if kind == 0x08:
                return out
            key = text().lower()
            if kind == 0x00:
                out[key] = node()
            elif kind == 0x01:
                out[key] = text()
            elif kind in (0x02, 0x03, 0x04, 0x06):
                fmt = "<f" if kind == 0x03 else "<i"
                out[key] = struct.unpack_from(fmt, data, pos)[0]
                pos += 4
            elif kind in (0x07, 0x0A):
                out[key] = struct.unpack_from("<Q" if kind == 0x07 else "<q", data, pos)[0]
                pos += 8
            else:
                raise ValueError(kind)

    try:
        return node()
    except (IndexError, ValueError, struct.error):
        return None


def unquote_path(value):
    value = str(value or "").strip()
    return value[1:-1] if len(value) > 1 and value[0] == value[-1] == '"' else value


def shortcut_appid(entry):
    appid = entry.get("appid")
    if isinstance(appid, int) and appid:
        return appid & 0xFFFFFFFF
    # Steam before 2020 left the id out and computed it from the target and the name
    seed = (str(entry.get("exe") or "") + str(entry.get("appname") or "")).encode("utf-8")
    return zlib.crc32(seed) | 0x80000000


def shortcuts(data):
    """The non-Steam games of one account's shortcuts.vdf, as {"appid", "name", "exe", "dir", "last"}. Hidden ones are left out."""
    tree = parse_binary_vdf(data) if data else {}
    if tree is None:
        return None
    entries = tree.get("shortcuts") if isinstance(tree.get("shortcuts"), dict) else {}
    out = []
    for entry in entries.values():
        if not isinstance(entry, dict) or entry.get("ishidden") == 1:
            continue
        name = str(entry.get("appname") or "").strip()
        exe = unquote_path(entry.get("exe"))
        if not name or not exe:
            continue
        last = entry.get("lastplaytime")
        out.append({"appid": shortcut_appid(entry), "name": name[:200], "exe": exe, "dir": unquote_path(entry.get("startdir")) or None,
                    "last": last if isinstance(last, int) and last > 0 else 0})
    return out


def shortcut_url(appid):
    return f"steam://rungameid/{(int(appid) << 32) | SHORTCUT_GAMEID}"


def grid_art(grid, appid):
    """The artwork Steam keeps for a non-Steam game: the tall capsule first, the wide one after."""
    for stem in (f"{appid}p", f"{appid}"):
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            path = Path(grid) / f"{stem}{ext}"
            if path.is_file():
                return path
    return None


def epic_folders(home=None, platform=None):
    platform = platform or sys.platform
    if platform == "win32":
        return [Path(os.environ.get("ProgramData") or r"C:\ProgramData") / "Epic" / "EpicGamesLauncher" / "Data" / "Manifests"]
    if platform == "darwin":
        return [Path(home or Path.home()) / "Library" / "Application Support" / "Epic" / "EpicGamesLauncher" / "Data" / "Manifests"]
    return []


def epic_manifest(text):
    """One installed Epic game from its .item manifest, or None for an add-on, a broken file or an unknown id."""
    try:
        item = json.loads(text)
    except ValueError:
        return None
    if not isinstance(item, dict):
        return None
    app, namespace, catalog = (str(item.get(k) or "") for k in ("AppName", "CatalogNamespace", "CatalogItemId"))
    if not all(EPIC_PART.fullmatch(p) for p in (app, namespace, catalog)):
        return None
    main = str(item.get("MainGameAppName") or app)
    categories = [str(c).lower() for c in item.get("AppCategories") or [] if isinstance(c, str)]
    if main != app or "addons" in categories or (categories and "games" not in categories):
        return None
    name = str(item.get("DisplayName") or "").strip() or app
    size = item.get("InstallSize")
    return {"key": app, "name": name[:200], "dir": str(item.get("InstallLocation") or "") or None,
            "size": round(size / 1e9, 1) if isinstance(size, (int, float)) and size > 0 else 0,
            "state": "updating" if item.get("bIsIncompleteInstall") else "ready",
            "url": f"com.epicgames.launcher://apps/{quote(namespace, safe='')}%3A{quote(catalog, safe='')}%3A{quote(app, safe='')}?action=launch&silent=true"}


def gog_info(text):
    """The main play task of a GOG game's goggame-<id>.info: (path, arguments, working folder), relative to the game's folder."""
    try:
        info = json.loads(text)
    except ValueError:
        return None
    tasks = [t for t in (info.get("playTasks") or []) if isinstance(t, dict) and t.get("category") == "game" and t.get("type") == "FileTask"] \
        if isinstance(info, dict) else []
    task = next((t for t in tasks if t.get("isPrimary")), tasks[0] if tasks else None)
    if not task or not task.get("path"):
        return None
    return str(task["path"]), str(task.get("arguments") or ""), str(task.get("workingDir") or "")


def gog_game(gid, values):
    """One installed GOG game from its registry values, or None for an add-on."""
    if not str(gid).isdigit() or values.get("dependsOn") or not values.get("path"):
        return None
    name = str(values.get("gameName") or values.get("GAMENAME") or "").strip()
    if not name:
        return None
    return {"key": str(gid), "name": name[:200], "dir": str(values["path"]), "exe": str(values.get("exe") or "") or None,
            "args": str(values.get("launchParam") or ""), "cwd": str(values.get("workingDir") or "") or None}


def gog_registry():
    if sys.platform != "win32":
        return {}
    try:
        import winreg
    except ImportError:
        return {}
    out = {}
    for path in (r"SOFTWARE\WOW6432Node\GOG.com\Games", r"SOFTWARE\GOG.com\Games"):
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, path) as games:
                for i in range(winreg.QueryInfoKey(games)[0]):
                    gid = winreg.EnumKey(games, i)
                    with winreg.OpenKey(games, gid) as key:
                        out[gid] = {winreg.EnumValue(key, j)[0]: winreg.EnumValue(key, j)[1] for j in range(winreg.QueryInfoKey(key)[1])}
        except OSError:
            continue
    return out


def gog_launch(game):
    """(executable, arguments, working folder) of a GOG game, from its .info file when there is one, else from the registry."""
    folder = Path(game["dir"])
    info = folder / f"goggame-{game['key']}.info"
    task = None
    try:
        if info.is_file() and info.stat().st_size <= MAX_FILE:
            task = gog_info(info.read_text("utf-8", errors="replace"))
    except OSError:
        task = None
    if task:
        path, args, cwd = task
        return folder / path, args, folder / cwd if cwd else (folder / path).parent
    if game.get("exe"):
        exe = Path(game["exe"])
        return exe, game.get("args") or "", Path(game["cwd"]) if game.get("cwd") else exe.parent
    return None


CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz"


def publisher_hash(publisher):
    """The 13 characters Windows appends to a package's family name, computed from its publisher."""
    bits = int.from_bytes(hashlib.sha256(publisher.encode("utf-16-le")).digest()[:8], "big") << 1
    return "".join(CROCKFORD[(bits >> (60 - 5 * i)) & 31] for i in range(13))


def appx_manifest(text):
    """Name, family, application id and logo of a Microsoft Store game from its appxmanifest.xml, or None."""
    try:
        root = ElementTree.fromstring(text)
    except ElementTree.ParseError:
        return None
    local = lambda el: el.tag.rsplit("}", 1)[-1]
    first = lambda name: next((el for el in root.iter() if local(el) == name), None)
    identity, app = first("Identity"), first("Application")
    if identity is None or app is None:
        return None
    package, publisher, app_id = identity.get("Name") or "", identity.get("Publisher") or "", app.get("Id") or ""
    if not re.fullmatch(r"[A-Za-z0-9.-]{3,50}", package) or not publisher or not re.fullmatch(r"[A-Za-z][A-Za-z0-9.]{0,63}", app_id):
        return None
    visual = next((el for el in app.iter() if local(el) == "VisualElements"), None)
    names = [visual.get("DisplayName") if visual is not None else None, (first("DisplayName").text if first("DisplayName") is not None else None)]
    name = next((n.strip() for n in names if n and n.strip() and not n.startswith("ms-resource:")), None)
    logos = [visual.get(k) for k in ("Square150x150Logo", "Square44x44Logo") if visual is not None and visual.get(k)]
    if first("Logo") is not None and first("Logo").text:
        logos.append(first("Logo").text)
    return {"name": name, "family": f"{package}_{publisher_hash(publisher)}", "app": app_id, "logos": logos}


def game_config_name(text):
    """The shown name in a MicrosoftGame.config, used when the appxmanifest only names a resource."""
    try:
        root = ElementTree.fromstring(text)
    except ElementTree.ParseError:
        return None
    for el in root.iter():
        if el.tag.rsplit("}", 1)[-1] == "ShellVisuals" and el.get("DefaultDisplayName"):
            return el.get("DefaultDisplayName").strip() or None
    return None


def gaming_roots(data):
    """The game folders a drive's .GamingRoot file lists, relative to that drive."""
    if len(data) < 8 or data[:4] != b"RGBX":
        return []
    return [p for p in data[8:].decode("utf-16-le", errors="ignore").split("\x00") if p.strip()]


def xbox_folders():
    if sys.platform != "win32":
        return []
    import psutil

    out = []
    try:
        drives = [Path(d.mountpoint) for d in psutil.disk_partitions() if d.fstype and "cdrom" not in d.opts]
    except OSError:
        drives = []
    for drive in drives:
        marker = drive / ".GamingRoot"
        try:
            if marker.is_file() and marker.stat().st_size <= 4096:
                out += [drive / p.lstrip("\\/") for p in gaming_roots(marker.read_bytes())]
        except OSError:
            continue
    default = Path("C:\\XboxGames")
    return out if out else [default]


def logo_file(content, logo):
    """A manifest's logo path, or the scaled copy Windows ships (StoreLogo.scale-200.png for StoreLogo.png)."""
    path = Path(content) / logo.replace("\\", "/")
    if path.is_file():
        return path
    try:
        scaled = sorted(path.parent.glob(f"{path.stem}.*{path.suffix}"), key=lambda p: [int(n) for n in re.findall(r"\d+", p.name)] or [0])
    except OSError:
        return None
    return scaled[-1] if scaled else None


def custom_id(name, target):
    return hashlib.sha1(f"{name}\x00{target}".encode("utf-8")).hexdigest()[:12]


def custom_games(rows):
    """The games the user typed in the settings: a name, a program, a shortcut or a launch link, and an optional cover."""
    out, seen = [], set()
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        name, target, cover = (str(row.get(k) or "").strip() for k in ("name", "target", "cover"))
        if not target:
            continue
        name = name or Path(unquote_path(target)).stem or target
        gid = custom_id(name, target)
        if gid in seen:
            continue
        seen.add(gid)
        out.append({"key": gid, "name": name[:200], "target": target, "cover": cover or None})
    return out


def is_uri(target):
    # C:\Games is a path, not a link with the scheme "c"
    return bool(URI.match(target)) and not re.match(r"[A-Za-z]:[\\/]", target)


def expand(path):
    return Path(os.path.expandvars(os.path.expanduser(unquote_path(path))))


def image_type(path):
    return IMAGE_TYPES.get(Path(path).suffix.lower())

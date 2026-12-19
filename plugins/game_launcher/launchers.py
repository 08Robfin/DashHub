"""Games installed outside Steam's own library: non-Steam games added to Steam, Epic Games, GOG, Xbox (PC Game Pass and the
Microsoft Store) and the games the user lists in DashHub. Everything is read from files on this PC, nothing from the internet."""

import hashlib
import json
import os
import re
import secrets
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


def epic_catalog_files(home=None, platform=None):
    """Where the classic Epic launcher keeps its catalog cache. Sources disagree on Windows, so both places are tried."""
    platform = platform or sys.platform
    if platform == "win32":
        return [Path(os.environ.get("ProgramData") or r"C:\ProgramData") / "Epic" / "EpicGamesLauncher" / "Data" / "Catalog" / "catcache.bin",
                Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "EpicGamesLauncher" / "Saved" / "Data" / "Catalog" / "catcache.bin"]
    if platform == "darwin":
        return [Path(home or Path.home()) / "Library" / "Application Support" / "Epic" / "EpicGamesLauncher" / "Data" / "Catalog" / "catcache.bin"]
    return []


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
    return {"key": app, "name": name[:200], "catalog": catalog, "dir": str(item.get("InstallLocation") or "") or None,
            "size": round(size / 1e9, 1) if isinstance(size, (int, float)) and size > 0 else 0,
            "state": "updating" if item.get("bIsIncompleteInstall") else "ready",
            "url": f"com.epicgames.launcher://apps/{quote(namespace, safe='')}%3A{quote(catalog, safe='')}%3A{quote(app, safe='')}?action=launch&silent=true"}


EGLV2 = "com.epicgames.eglv2"


def eglv2_registry():
    if sys.platform != "win32":
        return None
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Epic Games\EpicGamesLauncher") as key:
            return Path(str(winreg.QueryValueEx(key, "AppDataPath")[0]))
    except (ImportError, OSError):
        return None


def eglv2_roots(home=None, platform=None):
    """The data folders of the rebuilt Epic launcher (October 2026 preview), each with its folder of cached pictures."""
    platform = platform or sys.platform
    home = Path(home or Path.home())
    if platform == "win32":
        local = Path(os.environ.get("LOCALAPPDATA") or home / "AppData" / "Local") / EGLV2
        found = [(p, p / "images") for p in (eglv2_registry(), local) if p]
    elif platform == "darwin":
        found = [(home / "Library" / "Application Support" / EGLV2, home / "Library" / "Caches" / EGLV2 / "images")]
    else:
        data = Path(os.environ.get("XDG_DATA_HOME") or home / ".local" / "share")
        cache = Path(os.environ.get("XDG_CACHE_HOME") or home / ".cache")
        flatpak = home / ".var" / "app" / EGLV2
        found = [(data / EGLV2, cache / EGLV2 / "images"), (flatpak / "data" / EGLV2, flatpak / "cache" / EGLV2 / "images")]
    seen, out = set(), []
    for root, images in found:
        if str(root) not in seen:
            seen.add(str(root))
            out.append((root, images))
    return out


def eglv2_installs(text):
    """The installed games of the rebuilt Epic launcher. installations.jsonl is a log: the last line of an install is its state."""
    last = {}
    for line in text.splitlines():
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        if not isinstance(entry, dict) or not isinstance(entry.get("installationId"), str):
            continue
        last.pop(entry["installationId"], None)
        if not entry.get("deleted"):
            last[entry["installationId"]] = entry
    games = []
    for entry in last.values():
        app, namespace, item = (str(entry.get(k) or "") for k in ("artifactId", "namespace", "itemId"))
        folder = str(entry.get("dir") or "")
        if entry.get("parentInstallationId") or not folder or not all(EPIC_PART.fullmatch(p) for p in (app, namespace, item)):
            continue
        if not entry.get("complete") and not entry.get("version"):
            continue
        games.append({"key": app, "name": unquote_path(folder).replace("\\", "/").rstrip("/").rsplit("/", 1)[-1][:200] or app,
                      "catalog": item, "dir": folder, "size": 0, "state": "ready" if entry.get("complete") else "updating",
                      "url": f"com.epicgames.launcher://apps/{quote(namespace, safe='')}%3A{quote(item, safe='')}%3A{quote(app, safe='')}?action=launch&silent=true"})
    return games


def eglv2_catalog(text):
    """catalog-cache.json of the rebuilt Epic launcher: the catalog items by item id."""
    try:
        items = json.loads(text).get("items")
    except (ValueError, AttributeError):
        return {}
    if not isinstance(items, dict):
        return {}
    return {str(k): v["item"] for k, v in items.items() if isinstance(v, dict) and isinstance(v.get("item"), dict)}


def epic_is_game(item):
    categories = [str(c.get("path") if isinstance(c, dict) else c).lower() for c in (item or {}).get("categories") or []]
    return not categories or "games" in categories


def eglv2_cover(item, images):
    """The tall cover the launcher already downloaded: named after the md5 the catalog gives for it."""
    pictures = [i for i in (item or {}).get("keyImages") or [] if isinstance(i, dict)]
    tall = [i for i in pictures if i.get("type") == "DieselGameBoxTall"]
    for image in tall or [i for i in pictures if i.get("type") == "DieselGameBox"]:
        md5 = str(image.get("md5") or "")
        if re.fullmatch(r"[0-9a-f]{32}", md5):
            for ext in (".jpg", ".png", ".webp", ""):
                if (images / (md5 + ext)).is_file():
                    return images / (md5 + ext)
    return None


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


def heroic_folders(home=None, platform=None):
    home, platform = Path(home or Path.home()), platform or sys.platform
    if platform == "win32":
        return [Path(os.environ.get("APPDATA") or home / "AppData" / "Roaming") / "heroic"]
    if platform == "darwin":
        return [home / "Library" / "Application Support" / "heroic"]
    return [home / ".config" / "heroic", home / ".var" / "app" / "com.heroicgameslauncher.hgl" / "config" / "heroic"]


def heroic_url(app, runner):
    return f"heroic://launch?appName={quote(app, safe='')}&runner={runner}"


def heroic_epic(text):
    """The Epic games Heroic installed, from legendary's installed.json."""
    try:
        found = json.loads(text)
    except ValueError:
        return []
    out = []
    for app, item in (found.items() if isinstance(found, dict) else []):
        if not isinstance(item, dict) or item.get("is_dlc") or not EPIC_PART.fullmatch(str(app)):
            continue
        size = item.get("install_size")
        out.append({"key": str(app), "name": (str(item.get("title") or "").strip() or str(app))[:200],
                    "dir": str(item.get("install_path") or "") or None, "runner": "legendary",
                    "size": round(size / 1e9, 1) if isinstance(size, (int, float)) and size > 0 else 0})
    return out


def heroic_gog(installed, library):
    """The GOG games Heroic installed: installed.json lists them, library.json names them."""
    try:
        found, names = json.loads(installed), json.loads(library) if library else {}
    except ValueError:
        return []
    titles = {str(g.get("app_name")): str(g.get("title") or "") for g in (names.get("games") or []) if isinstance(g, dict)} \
        if isinstance(names, dict) else {}
    out = []
    for item in (found.get("installed") or []) if isinstance(found, dict) else []:
        app = str(item.get("appName") or "") if isinstance(item, dict) else ""
        if not app.isdigit() or item.get("is_dlc"):
            continue
        folder = str(item.get("install_path") or "")
        name = titles.get(app) or Path(folder.replace("\\", "/")).name or app
        out.append({"key": app, "name": name.strip()[:200], "dir": folder or None, "runner": "gog", "size": 0})
    return out


def heroic_sideload(text):
    """The programs added to Heroic by hand."""
    try:
        found = json.loads(text)
    except ValueError:
        return []
    out = []
    for item in (found.get("games") or []) if isinstance(found, dict) else []:
        if isinstance(item, dict) and EPIC_PART.fullmatch(str(item.get("app_name") or "")) and item.get("title"):
            out.append({"key": str(item["app_name"]), "name": str(item["title"]).strip()[:200], "dir": str(item.get("folder_name") or "") or None,
                        "runner": "sideload", "size": 0})
    return out


def lutris_folders(home=None, platform=None):
    home, platform = Path(home or Path.home()), platform or sys.platform
    if platform in ("win32", "darwin"):
        return []
    return [home / ".local" / "share" / "lutris", home / ".var" / "app" / "net.lutris.Lutris" / "data" / "lutris"]


def lutris_games(db):
    """The installed games of Lutris, read from its database without writing to it."""
    import sqlite3

    try:
        con = sqlite3.connect(f"file:{Path(db).as_posix()}?mode=ro", uri=True, timeout=1)
    except sqlite3.Error:
        return []
    try:
        rows = con.execute("SELECT id, name, slug, lastplayed, playtime, directory FROM games WHERE installed = 1").fetchall()
    except sqlite3.Error:
        return []
    finally:
        con.close()
    out = []
    for gid, name, slug, last, hours, folder in rows:
        if not isinstance(gid, int) or not name:
            continue
        out.append({"key": str(gid), "name": str(name).strip()[:200], "slug": str(slug or ""), "dir": str(folder or "") or None,
                    "last": int(last or 0), "minutes": int(round(float(hours or 0) * 60)), "size": 0})
    return out


def lutris_art(folder, slug):
    if not re.fullmatch(r"[a-z0-9-]{1,120}", slug or ""):
        return None
    for sub in ("coverart", "banners"):
        for ext in (".jpg", ".png"):
            path = Path(folder) / sub / f"{slug}{ext}"
            if path.is_file():
                return path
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


LIBRARY_SOURCES = ("steam", "shortcut", "epic", "gog", "xbox", "heroic", "lutris")
PHOTO = re.compile(r"[0-9a-f]{24}\.(?:webp|jpg|png|gif)")
MAX_LIBRARIES, MAX_PROGRAMS, MAX_HIDDEN = 50, 200, 2000


def clean_libraries(raw):
    """The libraries as the editor sends them, kept in the one shape DashHub reads back: a name, the launchers whose games
    it holds, the programs added to it and the games hidden from it."""
    out, ids, pids = [], set(), set()
    for lib in raw if isinstance(raw, list) else []:
        if not isinstance(lib, dict) or len(out) >= MAX_LIBRARIES:
            continue
        lid = str(lib.get("id") or "")
        if not re.fullmatch(r"[0-9a-f]{8}", lid) or lid in ids:
            lid = secrets.token_hex(4)
        ids.add(lid)
        programs = []
        for program in lib.get("programs") if isinstance(lib.get("programs"), list) else []:
            if not isinstance(program, dict) or len(programs) >= MAX_PROGRAMS:
                continue
            path = str(program.get("path") or "").strip()[:1000]
            if not path:
                continue
            pid = str(program.get("id") or "")
            if not re.fullmatch(r"[0-9a-f]{12}", pid) or pid in pids:
                pid = secrets.token_hex(6)
            pids.add(pid)
            cover = str(program.get("cover") or "")
            name = str(program.get("name") or "").strip() or Path(unquote_path(path).replace("\\", "/")).stem or path
            programs.append({"id": pid, "name": name[:120], "path": path, "process": str(program.get("process") or "")[:200],
                             "cover": cover if PHOTO.fullmatch(cover) else ""})
        sources = lib.get("sources") if isinstance(lib.get("sources"), list) else []
        hidden = lib.get("hidden") if isinstance(lib.get("hidden"), list) else []
        out.append({"id": lid, "name": str(lib.get("name") or "").strip()[:60] or "Library",
                    "sources": [s for s in LIBRARY_SOURCES if s in sources], "programs": programs,
                    "hidden": sorted({h[:200] for h in hidden if isinstance(h, str) and h})[:MAX_HIDDEN]})
    return out


def pick(games, libraries, chosen=(), programs_only=False):
    """The games a widget shows from the libraries it names, all of them when it names none, in the order of games."""
    libs = [lib for lib in libraries if not chosen or lib["id"] in chosen]
    shown = set()
    for lib in libs:
        own = {f"custom:{p['id']}" if isinstance(p, dict) else p for p in lib["programs"]}
        hidden = set(lib["hidden"])
        shown |= {g["id"] for g in games if g["id"] not in hidden
                  and (g["id"] in own or (not programs_only and g["source"] in lib["sources"]))}
    return [g for g in games if g["id"] in shown]


def is_uri(target):
    # C:\Games is a path, not a link with the scheme "c"
    return bool(URI.match(target)) and not re.match(r"[A-Za-z]:[\\/]", target)


def expand(path):
    return Path(os.path.expandvars(os.path.expanduser(unquote_path(path))))


def image_type(path):
    return IMAGE_TYPES.get(Path(path).suffix.lower())

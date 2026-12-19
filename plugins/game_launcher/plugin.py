"""Game launchers: the games installed on this PC, whichever launcher they come from, and Steam friends online.

Several extensions live here. "games" is the library: it reads every launcher, starts and stops games, serves covers and
store pages, and keeps the libraries composed in the editor. Each launcher (steam, epic, gog, xbox, heroic, lutris) is an
extension of its own: turned off, its games leave the library. "steam" also holds what only Steam has, its friends.

Steam's games come from its own files (libraryfolders.vdf, appmanifest_*.acf, localconfig.vdf for the last play time and
the library cache for covers), so the library needs no account and no internet. Epic Games, GOG, Xbox, Heroic, Lutris
and the non-Steam games added to Steam are read by launchers.py, and the programs a user adds live in the libraries
composed in the editor. Starting a game hands the system its own link (steam://rungameid/<appid> for Steam), as a click
on that link would. A widget shows every game, only those of one launcher, or only those of the libraries it names.
A Steam Web API key adds the friends list.
"""

import asyncio
import hashlib
import html
import json
import os
import re
import shlex
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import quote, urlsplit

import aiohttp
import psutil
from aiohttp import web

from dashhub import keyart, photos, xdg
from dashhub.api import Plugin, action, button, field, preset
from dashhub.paths import read_json, write_json

from . import details, launchers

API = "https://api.steampowered.com"
CDN = "https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/library_600x900.jpg"
STORE = "https://store.steampowered.com/api/appdetails"
STORE_LANGUAGE = {
    "fr": "french", "de": "german", "es": "spanish", "it": "italian", "pt": "brazilian", "nl": "dutch", "pl": "polish", "ru": "russian",
    "uk": "ukrainian", "tr": "turkish", "ja": "japanese", "zh": "schinese", "ko": "koreana", "id": "indonesian", "nb": "norwegian",
}
AVATAR_HOSTS = (".steamstatic.com", ".akamaihd.net", ".steamcommunity.com")
BAD = (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError, TypeError, AttributeError, LookupError)
MAX_MANIFEST, MAX_LOCALCONFIG, MAX_COVER, MAX_STORE = 1 << 20, 32 << 20, 4 << 20, 1 << 20
MAX_EGL_LOG, MAX_EGL_CATALOG = 8 << 20, 64 << 20
COVER_NAMES = ("library_600x900.jpg", "library_600x900_2x.jpg", "library_capsule.jpg")
WIDE_NAMES = ("header.jpg",)
# Steam tools, runtimes and redistributables: installed like games, but nothing to play
TOOLS = {"228980", "1007", "1070560", "1391110", "1628350", "1493710", "2180100", "2348590", "250820", "1826330"}
TOOL_PREFIXES = ("proton ", "steam linux runtime", "steamworks ")
FRIENDS_EVERY, LIST_EVERY = 60, 900
# a page found is kept for a month, a game no store knows is asked again after a day
PAGE_KEEP, MISS_KEEP, MAX_PAGES, MAX_ART = 30 * 86400, 86400, 400, 300
PERSONA = {0: "offline", 1: "online", 2: "busy", 3: "away", 4: "snooze", 5: "online", 6: "online"}
STEAMID = re.compile(r"7656119\d{10}")
PRIVATE_METHODS = ("ISteamUser/GetFriendList", "IPlayerService/GetRecentlyPlayedGames")
SOURCES = ("shortcut", "epic", "gog", "xbox", "heroic", "lutris")
WINDOWS, MAC = sys.platform == "win32", sys.platform == "darwin"
# a launcher that cannot be on this system has no extension here, and no entry in the widget's list
HERE = {"steam": True, "shortcut": True, "epic": True, "gog": WINDOWS, "xbox": WINDOWS, "heroic": True, "lutris": not (WINDOWS or MAC)}
LAUNCHER_CHOICES = [[s, f"games.source_{s}"] for s in ("steam", *SOURCES) if HERE[s]]
# when two sources list the same game, the first one here is kept
RANK = {"steam": 0, "custom": 1, "shortcut": 2, "epic": 3, "gog": 4, "xbox": 5, "heroic": 6, "lutris": 7}


def parse_vdf(text):
    """Reads KeyValues text into nested dicts with lowercase keys. Returns (tree, complete): complete is False for a file
    cut short (Steam still writing it) or broken, and what could be read is kept. Comments, escapes and [$WIN32]-style
    conditions are handled. A key seen twice keeps its last value, and two blocks of the same name are merged."""
    root, stack, key, complete, i, n = {}, [], None, True, 0, len(text)
    node = root
    while i < n:
        c = text[i]
        if c.isspace():
            i += 1
        elif c == "/" and text.startswith("//", i):
            j = text.find("\n", i)
            i = n if j < 0 else j
        elif c == "{":
            i += 1
            if key is None:
                complete = False
                child = {}
            else:
                child = node.get(key) if isinstance(node.get(key), dict) else {}
                node[key] = child
                key = None
            stack.append(node)
            node = child
        elif c == "}":
            i += 1
            if stack:
                node = stack.pop()
            else:
                complete = False
            if key is not None:
                complete = False
                key = None
        else:
            if c == '"':
                out, i = [], i + 1
                while i < n and text[i] != '"':
                    if text[i] == "\\" and i + 1 < n:
                        out.append({"n": "\n", "t": "\t"}.get(text[i + 1], text[i + 1]))
                        i += 2
                    else:
                        out.append(text[i])
                        i += 1
                if i >= n:
                    complete = False
                    break
                i += 1
                token = "".join(out)
            else:
                start = i
                while i < n and not text[i].isspace() and text[i] not in '{}"':
                    i += 1
                token = text[start:i]
                if token.startswith("[") and token.endswith("]"):
                    continue
            if key is None:
                key = token.lower()
            else:
                node[key] = token
                key = None
    if stack or key is not None:
        complete = False
    return root, complete


def dig(tree, *keys):
    for k in keys:
        tree = tree.get(k.lower()) if isinstance(tree, dict) else None
    return tree


def integer(value):
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return 0


def is_appid(value):
    return isinstance(value, str) and value.isdigit() and 0 < len(value) <= 10


def candidates(home=None, platform=None):
    home = Path(home or Path.home())
    platform = platform or sys.platform
    out = []
    if platform == "win32":
        try:
            import winreg

            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
                out.append(Path(str(winreg.QueryValueEx(key, "SteamPath")[0]).replace("/", "\\")))
        except (ImportError, OSError):
            pass
        for env in ("ProgramFiles(x86)", "ProgramFiles"):
            if os.environ.get(env):
                out.append(Path(os.environ[env]) / "Steam")
    elif platform == "darwin":
        out.append(home / "Library" / "Application Support" / "Steam")
    else:
        out += [home / ".steam" / "steam", home / ".local" / "share" / "Steam", home / ".steam" / "root",
                home / ".var" / "app" / "com.valvesoftware.Steam" / ".local" / "share" / "Steam",
                home / "snap" / "steam" / "common" / ".local" / "share" / "Steam"]
    return out


def find_root(folder="", home=None, platform=None):
    for path in ([Path(os.path.expanduser(folder))] if str(folder or "").strip() else candidates(home, platform)):
        try:
            if (path / "steamapps").is_dir():
                return path.resolve()
        except OSError:
            continue
    return None


def library_folders(root, text):
    folders = [str(root)]
    tree, _ = parse_vdf(text)
    for key, value in (dig(tree, "libraryfolders") or {}).items():
        if not key.isdigit():
            continue
        path = value if isinstance(value, str) else value.get("path") if isinstance(value, dict) else None
        if path and path.strip():
            folders.append(path.strip().rstrip("/\\"))
    seen, out = set(), []
    for f in folders:
        k = os.path.normcase(os.path.normpath(f))
        if k not in seen:
            seen.add(k)
            out.append(f)
    return out


def state_of(flags, to_download=0, downloaded=0):
    progress = round(min(max(downloaded / to_download, 0), 1), 3) if to_download > 0 else None
    if flags & ((1 << 9) | (1 << 23)):
        return "paused", progress
    if flags & sum(1 << b for b in (8, 10, 16, 17, 18, 19, 20, 21, 22)):
        return "updating", progress
    if flags & 2 or not flags & 4:
        return "update", progress
    return "ready", None


def read_manifest(text):
    tree, complete = parse_vdf(text)
    app = dig(tree, "AppState")
    if not complete or not isinstance(app, dict):
        return None
    appid = str(app.get("appid") or "")
    if not is_appid(appid) or appid in TOOLS:
        return None
    name = str(app.get("name") or "").strip() or f"App {appid}"
    if name.lower().startswith(TOOL_PREFIXES):
        return None
    state, progress = state_of(integer(app.get("stateflags")), integer(app.get("bytestodownload")), integer(app.get("bytesdownloaded")))
    folder = str(app.get("installdir") or "")
    return {"id": appid, "name": name, "last": integer(app.get("lastplayed")),
            "size": round(integer(app.get("sizeondisk")) / 1e9, 1), "state": state, "progress": progress,
            "dir": folder if folder not in ("", ".", "..") and not re.search(r"[/\\:]", folder) else None}


def last_played(text):
    """Per game, when it was last played and its minutes of play, from an account's localconfig.vdf."""
    tree, _ = parse_vdf(text)
    apps = dig(tree, "UserLocalConfigStore", "Software", "Valve", "Steam", "apps") or {}
    return {k: (integer(v.get("lastplayed")), integer(v.get("playtime"))) for k, v in apps.items()
            if is_appid(k) and isinstance(v, dict) and (integer(v.get("lastplayed")) > 0 or integer(v.get("playtime")) > 0)}


def library_cache(text):
    """Steam's own cache of a game's library page: achievements, and a description that works offline."""
    try:
        found = {k: v.get("data") for k, v in json.loads(text) if isinstance(v, dict)}
    except (ValueError, TypeError):
        return None
    out = {}
    desc, links, data = (found.get(k) if isinstance(found.get(k), dict) else {} for k in ("descriptions", "associations", "achievements"))
    if desc.get("strSnippet"):
        out["text"] = str(desc["strSnippet"])[:600]
    devs = [str(d.get("strName")) for d in links.get("rgDevelopers") or [] if isinstance(d, dict) and d.get("strName")]
    if devs:
        out["developer"] = ", ".join(devs)[:120]
    if integer(data.get("nTotal")) > 0:
        def one(a, done):
            image = str(a.get("strImage") or "")
            return {"name": str(a.get("strName") or "")[:80], "text": str(a.get("strDescription") or "")[:160],
                    "image": image if avatar_ok(image) else None, "done": done}
        got = sorted((a for a in data.get("vecHighlight") or [] if isinstance(a, dict)), key=lambda a: -integer(a.get("rtUnlocked")))
        # a hidden achievement not unlocked yet keeps its secret
        todo = [a for a in data.get("vecUnachieved") or [] if isinstance(a, dict) and not a.get("bHidden")]
        out["achievements"] = {"done": integer(data.get("nAchieved")), "total": integer(data.get("nTotal")),
                               "list": ([one(a, True) for a in got] + [one(a, False) for a in todo])[:12]}
    return out


def same_path(arg, base):
    if os.sep == "/":
        # Proton runs a game as Z:\home\...\Game.exe
        arg = re.sub(r"^[A-Za-z]:", "", arg.replace("\\", "/"))
    return os.path.normcase(arg).startswith(base)


def stop_game(folder, exact=False):
    """Ends what runs from the game's folder, or with exact only its program: the executable itself, or under Proton the
    wine process that runs it."""
    base = os.path.normcase(str(folder)).rstrip("/\\") + ("" if exact else os.sep)
    found = 0
    for proc in psutil.process_iter(["exe", "cmdline"]):
        if proc.pid != os.getpid() and any(same_path(a, base) for a in [proc.info["exe"] or "", *(proc.info["cmdline"] or [])]):
            try:
                proc.terminate()
                found += 1
            except psutil.Error:
                pass
    return found


def stop_named(name):
    """Ends the processes with this name, the one the app picker gave for a program started from a shortcut."""
    name, found = name.casefold(), 0
    for proc in psutil.process_iter(["name"]):
        if proc.pid != os.getpid() and (proc.info["name"] or "").casefold() == name:
            try:
                proc.terminate()
                found += 1
            except psutil.Error:
                pass
    return found


def running_from_registry_vdf(text):
    tree, _ = parse_vdf(text)
    return str(integer(dig(tree, "Registry", "HKCU", "Software", "Valve", "Steam", "RunningAppID")))


def inside(base, path):
    try:
        real, top = os.path.realpath(path), os.path.realpath(base)
    except OSError:
        return False
    return os.path.commonpath([real, top]) == top and os.path.isfile(real)


def find_cover(root, appid, names=COVER_NAMES):
    """A cover in Steam's library cache that belongs to this app id: <appid>/<name> (also one or two folders deeper, as
    newer Steam keeps them under a hash) or <appid>_<name> (older Steam). Only files that resolve inside the cache."""
    if not is_appid(appid):
        return None
    cache = Path(root) / "appcache" / "librarycache"
    folder = cache / appid
    for name in names:
        options = [folder / name]
        if folder.is_dir():
            try:
                options += sorted(p for p in folder.glob(f"*/{name}")) + sorted(p for p in folder.glob(f"*/*/{name}"))
            except OSError:
                pass
        options.append(cache / f"{appid}_{name}")
        for path in options:
            try:
                if inside(cache, path) and 0 < path.stat().st_size <= MAX_COVER:
                    return path
            except OSError:
                continue
    return None


class Library:
    def __init__(self):
        self.files = {}
        self.dirs = {}
        self.xbox_roots, self.xbox_at = [], 0.0

    def _read(self, path, limit, parse, binary=False):
        try:
            st = path.stat()
        except OSError:
            self.files.pop(str(path), None)
            return None
        key = str(path)
        known = self.files.get(key)
        if known and known[0] == (st.st_mtime_ns, st.st_size):
            return known[1]
        value = None
        if st.st_size <= limit:
            try:
                value = parse(path.read_bytes() if binary else path.read_text("utf-8", errors="replace"))
            except OSError:
                value = None
        self.files[key] = ((st.st_mtime_ns, st.st_size), value)
        return value

    def scan(self, root):
        root = Path(root)
        vdf = root / "steamapps" / "libraryfolders.vdf"
        if not vdf.is_file():
            vdf = root / "config" / "libraryfolders.vdf"
        folders = self._read(vdf, MAX_MANIFEST, lambda text: library_folders(root, text)) or [str(root)]
        played = {}
        users = root / "userdata"
        try:
            configs = sorted((d / "config" / "localconfig.vdf" for d in users.iterdir() if d.is_dir()), key=_mtime)
        except OSError:
            configs = []
        for config in configs:
            # every account that signed in here: the newest play wins
            for appid, (at, minutes) in (self._read(config, MAX_LOCALCONFIG, last_played) or {}).items():
                was = played.get(appid, (0, 0))
                played[appid] = (max(was[0], at), max(was[1], minutes))
        games, seen = {}, set()
        for folder in folders:
            apps = Path(folder) / "steamapps"
            try:
                files = sorted(apps.glob("appmanifest_*.acf"))
            except OSError:
                continue
            for file in files:
                seen.add(str(file))
                game = self._read(file, MAX_MANIFEST, read_manifest)
                if not game:
                    continue
                at, minutes = played.get(game["id"], (0, 0))
                installdir = game["dir"]
                game = {**{k: v for k, v in game.items() if k != "dir"}, "last": max(game["last"], at), "minutes": minutes}
                other = games.get(game["id"])
                # a game in two libraries (a copy left behind): keep the one ready to play
                if not other or (other["state"] != "ready" and game["state"] == "ready"):
                    games[game["id"]] = game
                    self.dirs[game["id"]] = Path(folder).resolve() / "steamapps" / "common" / installdir if installdir else None
        for key in [k for k in self.files if k.endswith(".acf") and k not in seen]:
            del self.files[key]
        return sorted(games.values(), key=lambda g: (-g["last"], g["name"].casefold()))

    def others(self, root, sources, libraries, covers):
        """The games of the other sources, and for each how to start, stop and show it. Ids carry their source, so a
        number alone always stays a Steam app id."""
        games, how = [], {}

        def add(source, key, game, fit=None, **info):
            gid = f"{source}:{key}"
            games.append({"id": gid, "name": game["name"], "last": game.get("last", 0), "size": game.get("size", 0),
                          "state": game.get("state", "ready"), "progress": None, "minutes": game.get("minutes", 0), "source": source,
                          **({"fit": fit} if fit else {})})
            how[gid] = {**info, **({"fit": fit} if fit else {})}

        if "shortcut" in sources and root is not None:
            try:
                users = sorted((d for d in (Path(root) / "userdata").iterdir() if d.is_dir()), key=_mtime)
            except OSError:
                users = []
            for user in users:
                config = user / "config"
                for s in self._read(config / "shortcuts.vdf", MAX_LOCALCONFIG, launchers.shortcuts, binary=True) or []:
                    # no stop: a shortcut's target is often a wrapper such as flatpak or a launcher, shared with other programs
                    add("shortcut", s["appid"], s, url=launchers.shortcut_url(s["appid"]),
                        cover=launchers.grid_art(config / "grid", s["appid"]), cover_base=config / "grid")
        if "epic" in sources:
            newer = set()
            # the rebuilt launcher leaves the old manifests behind when it moves the games over, so its list comes first
            for data, images in launchers.eglv2_roots():
                log = data / "installations.jsonl"
                installs = self._read(log, MAX_EGL_LOG, launchers.eglv2_installs)
                if not installs:
                    installs = self._read(log.with_name(log.name + ".prev"), MAX_EGL_LOG, launchers.eglv2_installs) or []
                catalog_file = data / "cache" / "prod" / "catalog-cache.json"
                catalog = (self._read(catalog_file, MAX_EGL_CATALOG, launchers.eglv2_catalog) or {}) if installs else {}
                for game in installs:
                    item = catalog.get(game["catalog"])
                    if game["key"] in newer or not launchers.epic_is_game(item) or not Path(game["dir"]).is_dir():
                        continue
                    newer.add(game["key"])
                    if item and str(item.get("title") or "").strip():
                        game = {**game, "name": str(item["title"]).strip()[:200]}
                    add("epic", game["key"], game, url=game["url"], stop=Path(game["dir"]), catalog=game["catalog"],
                        eglv2=str(catalog_file), cover=launchers.eglv2_cover(item, images), cover_base=images)
            for folder in launchers.epic_folders():
                try:
                    files = sorted(folder.glob("*.item"))
                except OSError:
                    continue
                for file in files:
                    game = self._read(file, MAX_MANIFEST, launchers.epic_manifest)
                    if game and game["key"] not in newer:
                        add("epic", game["key"], game, url=game["url"], stop=Path(game["dir"]) if game["dir"] else None, catalog=game["catalog"])
        if "gog" in sources:
            for gid, values in launchers.gog_registry().items():
                game = launchers.gog_game(gid, values)
                if game:
                    add("gog", game["key"], game, gog=game, stop=Path(game["dir"]), gog_id=game["key"])
        if "xbox" in sources:
            now = time.monotonic()
            if not self.xbox_at or now - self.xbox_at >= LIST_EVERY:
                self.xbox_roots, self.xbox_at = launchers.xbox_folders(), now
            for top in self.xbox_roots:
                try:
                    folders = sorted(d for d in Path(top).iterdir() if d.is_dir())
                except OSError:
                    continue
                for folder in folders:
                    content = folder / "Content"
                    app = self._read(content / "appxmanifest.xml", MAX_MANIFEST, launchers.appx_manifest)
                    if not app:
                        continue
                    name = app["name"] or self._read(content / "MicrosoftGame.config", MAX_MANIFEST, launchers.game_config_name) or folder.name
                    logo = next((p for p in (launchers.logo_file(content, l) for l in app["logos"]) if p), None)
                    add("xbox", app["family"], {"name": name}, fit="logo", appx=f"{app['family']}!{app['app']}", stop=content,
                        cover=logo, cover_base=content, family=app["family"])
        if "heroic" in sources:
            for top in launchers.heroic_folders():
                found = (self._read(top / "legendaryConfig" / "legendary" / "installed.json", MAX_LOCALCONFIG, launchers.heroic_epic) or []) \
                    + (self._read(top / "sideload_apps" / "library.json", MAX_LOCALCONFIG, launchers.heroic_sideload) or [])
                gog = top / "gog_store" / "installed.json"
                if gog.is_file():
                    titles = top / "gog_store" / "library.json"
                    found += self._read(gog, MAX_LOCALCONFIG, lambda text: launchers.heroic_gog(
                        text, titles.read_text("utf-8", errors="replace") if titles.is_file() and titles.stat().st_size <= MAX_LOCALCONFIG else "")) or []
                for game in found:
                    extra = {"gog_id": game["key"]} if game["runner"] == "gog" else \
                        {"legendary": top / "legendaryConfig" / "legendary" / "metadata" / f"{game['key']}.json"} if game["runner"] == "legendary" else {}
                    add("heroic", f"{game['runner']}.{game['key']}", game, url=launchers.heroic_url(game["key"], game["runner"]),
                        stop=Path(game["dir"]) if game["dir"] and Path(game["dir"]).is_absolute() else None, **extra)
        if "lutris" in sources:
            for top in launchers.lutris_folders():
                db = top / "pga.db"
                if not db.is_file():
                    continue
                for game in launchers.lutris_games(db):
                    add("lutris", game["key"], game, url=f"lutris:rungameid/{game['key']}", stop=Path(game["dir"]) if game["dir"] else None,
                        cover=launchers.lutris_art(top, game["slug"]), cover_base=top)
        for lib in libraries:
            for program in lib["programs"]:
                target = program["path"]
                uri = launchers.is_uri(target)
                path = None if uri else launchers.expand(target)
                cover = Path(covers) / program["cover"] if program["cover"] else None
                add("custom", program["id"], program, fit=None if cover else "logo", url=target if uri else None, program=path,
                    stop=path, exact=True, process=program["process"], cover=cover, cover_base=covers, icon=None if cover or uri else (str(path), program["process"]))
        return games, how

    def cache(self, root, appid):
        try:
            files = [d / "config" / "librarycache" / f"{appid}.json" for d in (Path(root) / "userdata").iterdir() if d.is_dir()]
        except OSError:
            return None
        files = [f for f in files if f.is_file()]
        # the account that used this PC last
        return self._read(max(files, key=_mtime), MAX_LOCALCONFIG, library_cache) if files else None

    def running(self, root):
        if sys.platform == "win32":
            try:
                import winreg

                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
                    found = str(int(winreg.QueryValueEx(key, "RunningAppID")[0]))
            except (ImportError, OSError, ValueError):
                found = "0"
        else:
            found = "0"
            for path in (Path.home() / ".steam" / "registry.vdf", Path(root) / "registry.vdf"):
                if path.is_file():
                    found = self._read(path, MAX_MANIFEST, running_from_registry_vdf) or "0"
                    break
        return found if found != "0" else ""


def _json_then(text, parse):
    try:
        return parse(json.loads(text))
    except ValueError:
        return None


def _mtime(path):
    try:
        return path.stat().st_mtime
    except OSError:
        return 0


def avatar_ok(url):
    """Only Steam's own image hosts, over https: the URL comes from Steam's answer, not from the screen."""
    parts = urlsplit(url)
    return parts.scheme == "https" and (parts.hostname or "").endswith(AVATAR_HOSTS)


def store_page(found, appid):
    """What the game sheet shows of the store's answer: plain text and the addresses of Steam's own images."""
    data = (found.get(appid) or {}).get("data") if isinstance(found.get(appid), dict) else None
    if not isinstance(data, dict):
        return None
    text = lambda v: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", " ", str(v or "")))).strip()
    urls = [s["path_thumbnail"] for s in data.get("screenshots") or [] if isinstance(s, dict) and avatar_ok(str(s.get("path_thumbnail")))][:10]
    score = (data.get("metacritic") or {}).get("score") if isinstance(data.get("metacritic"), dict) else None
    return {
        "text": text(data.get("short_description"))[:600],
        "genres": [text(g.get("description")) for g in data.get("genres") or [] if isinstance(g, dict)][:5],
        "released": text((data.get("release_date") or {}).get("date")) if isinstance(data.get("release_date"), dict) else "",
        "developer": text(", ".join(str(d) for d in data.get("developers") or [])[:120]),
        "score": integer(score) or None, "shots": urls,
    }


def open_url(url):
    if sys.platform == "win32":
        os.startfile(url)
    else:
        xdg.spawn(["open" if sys.platform == "darwin" else "xdg-open", url])


def start_program(path, args="", cwd=None):
    """Starts a program the way the PC's own launcher would: a shortcut, an .exe, a .desktop entry, a macOS app or a script."""
    path, extra = Path(path), shlex.split(args) if args else []
    folder = str(cwd) if cwd and Path(cwd).is_dir() else str(path.parent)
    if sys.platform == "win32":
        os.startfile(str(path), arguments=args, cwd=folder)
    elif sys.platform == "darwin" and path.suffix == ".app" and path.is_dir():
        xdg.spawn(["/usr/bin/open", "-a", str(path), *(["--args", *extra] if extra else [])])
    elif path.suffix == ".desktop" and path.is_file() and sys.platform != "darwin":
        entry = xdg.read_entry(str(path))
        if entry is None:
            raise OSError(str(path))
        if extra or not xdg.which("gio"):
            xdg.spawn(xdg.exec_args(entry, extra), cwd=entry.get("Path") or None)
        else:
            xdg.spawn(["gio", "launch", str(path)])
    elif path.is_file() and os.access(path, os.X_OK):
        xdg.spawn([str(path), *extra], cwd=folder)
    else:
        open_url(str(path))


def start_appx(target):
    subprocess.Popen(["explorer.exe", f"shell:AppsFolder\\{target}"])


def same_name(name):
    return re.sub(r"[^\w]+", " ", re.sub(r"[™®©]", "", name)).strip().casefold()


def merge(steam_games, others):
    """Steam's games and the others in one list, the most recently played first. A game two sources list shows once."""
    seen, out = {}, []
    for game in sorted([{**g, "source": "steam"} for g in steam_games] + others, key=lambda g: RANK[g["source"]]):
        key = same_name(game["name"])
        # a program the user added to a library is theirs to keep, whatever else has the same name
        if game["source"] != "custom":
            if key and key in seen:
                continue
            seen[key] = True
        out.append(game)
    return sorted(out, key=lambda g: (-g["last"], g["name"].casefold()))


def account_of(text):
    """("id", SteamID64) or ("vanity", name) from what the user typed: an id, a profile link or a custom name."""
    text = str(text or "").strip().rstrip("/")
    if STEAMID.fullmatch(text):
        return "id", text
    if m := re.search(r"steamcommunity\.com/profiles/(7656119\d{10})", text):
        return "id", m[1]
    if m := re.search(r"steamcommunity\.com/id/([A-Za-z0-9_-]{2,32})", text):
        return "vanity", m[1]
    if re.fullmatch(r"[A-Za-z0-9_-]{2,32}", text):
        return "vanity", text
    return None, None


class SteamError(Exception):
    def __init__(self, kind):
        super().__init__(kind)
        self.kind = kind


class _Images:
    async def _image(self, url, key):
        if key in self.images:
            return self.images[key]
        if key[0] == "avatar" and not avatar_ok(url):
            return None
        try:
            async with self.http.get(url, allow_redirects=False) as r:
                kind = r.headers.get("Content-Type", "").split(";")[0].strip().lower()
                if r.status != 200 or kind not in ("image/jpeg", "image/png", "image/webp", "image/gif"):
                    found = None
                else:
                    data = await r.content.read(MAX_COVER + 1)
                    found = (data, kind) if len(data) <= MAX_COVER else None
        except BAD:
            return None
        if len(self.images) >= 200:
            self.images.pop(next(iter(self.images)))
        self.images[key] = found
        return found


class Games(_Images, Plugin):
    id = "games"
    name = "games.name"
    description = "games.description"
    icon = "gamepad"
    category = "games"
    interval = 30
    on_demand = True
    settings = [
        field("cdn", "games.covers_online", kind="bool", default=True, help="games.covers_online_help"),
    ]
    widgets = [
        dict(type="games.library", may=["games.launch", "games.stop"], needs=[], label="games.library", icon="gamepad", w=8, h=4, fields=[
            field("tap", "games.on_tap", kind="select", default="sheet", choices=[
                ["sheet", "games.show_the_game"], ["launch", "games.start_the_game"], ["none", "games.nothing"]], help="games.on_tap_help"),
            field("count", "games.games_shown", kind="range", default=12, min=1, max=60, step=1),
            field("layout", "games.layout", kind="variant", default="grid", choices=[
                ["grid", "games.layout_grid"], ["shelf", "games.layout_shelf"]]),
            field("names", "games.show_names", kind="bool", default=False),
            field("launcher", "games.launcher", kind="select", default="", help="games.launcher_help", when="mine=false", choices=[
                ["", "games.all_launchers"], *LAUNCHER_CHOICES]),
            field("mine", "games.use_my_libraries", kind="bool", default=False, help="games.use_my_libraries_help"),
            field("libraries", "games.libraries", kind="gamelibs", url="/p/games", default=[], when="mine"),
            field("games", "games.game", kind="remote", url="/p/games/games", multi=True, default=[], when="mine=false"),
        ]),
        dict(type="games.programs", may=["games.launch", "games.stop"], needs=[], label="games.program_library", icon="app", w=8, h=4, fields=[
            field("tap", "games.on_tap", kind="select", default="launch", choices=[
                ["sheet", "games.show_the_program"], ["launch", "games.start_the_program"], ["none", "games.nothing"]], help="games.on_tap_help"),
            field("count", "games.programs_shown", kind="range", default=12, min=1, max=60, step=1),
            field("layout", "games.layout", kind="variant", default="grid", choices=[
                ["grid", "games.layout_grid"], ["shelf", "games.layout_shelf"]]),
            field("names", "games.show_names", kind="bool", default=True),
            field("libraries", "games.libraries", kind="gamelibs", url="/p/games", programs=True, default=[], help="games.program_libraries_help"),
        ]),
    ]
    stream_deck_support = {"games.library": "keys", "games.programs": "keys"}

    @property
    def presets(self):
        return [button(g["name"], "gamepad", "games.launch", game=g["id"]) for g in [g for g in getattr(self, "games", []) if g["last"]][:6]]

    async def start(self):
        self.library = Library()
        self.root = None
        self.games = []
        self.how = {}
        self.found = None
        self.libraries = launchers.clean_libraries(read_json(self._libraries_file, []))
        self.running = ""
        self.images = {}
        self.store = {}
        self.pages = read_json(self._pages_file, {})
        self.pages = self.pages if isinstance(self.pages, dict) else {}
        self.asking = asyncio.Semaphore(2)
        self.saving = asyncio.Lock()
        self._publish()

    async def configure(self):
        self.images.clear()
        self.store.clear()

    def status(self):
        if not any(self._on(s) for s in ("steam", *SOURCES[1:])):
            return self.t("games.no_launcher_on")
        return None

    def _on(self, pid):
        plugin = self.host.plugins.get(pid)
        return bool(plugin and self.host.enabled(plugin))

    def _steam(self, key):
        plugin = self.host.plugins.get("steam")
        return plugin.config.get(key) if plugin else None

    def _recent(self):
        """The games the Steam account played lately, known only while the Steam extension asks Steam's Web API."""
        return (getattr(self.host.plugins.get("steam"), "recent", None) or []) if self._on("steam") else []

    async def poll(self):
        steam = self._on("steam")
        self.root = await asyncio.to_thread(find_root, self._steam("folder") or "") if steam else None
        # the games added to Steam belong to Steam: off with it, or with its own setting
        sources = [s for s in SOURCES if self._on(s)] + (["shortcut"] if steam and self._steam("shortcuts") is not False else [])
        self.games, self.how, self.running, self.found = await asyncio.to_thread(self._scan, self.root, sources)
        self._publish()

    # The files keep the names they had when the Steam extension held the library: nothing to move on an update.
    @property
    def _libraries_file(self):
        return self.data_dir / "steam-libraries.json"

    @property
    def _covers(self):
        return self.data_dir / "steam-covers"

    @property
    def _pages_file(self):
        return self.data_dir / "steam-pages.json"

    @property
    def _art(self):
        return self.data_dir / "steam-art"

    def _scan(self, root, sources):
        others, how = self.library.others(root, sources, self.libraries, self._covers)
        steam_games = self.library.scan(root) if root is not None else []
        games = merge(steam_games, others)
        kept = {g["id"] for g in games}
        found = {"steam" if g["source"] == "shortcut" else g["source"] for g in others if g["source"] != "custom"} | ({"steam"} if steam_games else set())
        return games, {k: v for k, v in how.items() if k in kept}, self.library.running(root) if root is not None else "", found

    def _publish(self):
        names = {**{g["id"]: g["name"] for g in self._recent()}, **{g["id"]: g["name"] for g in self.games}}
        self.publish({
            "games": len(self.games), "running": names.get(self.running) or self.running, "running_id": self.running,
            "playing": bool(self.running), "last_game": self.games[0]["name"] if self.games and self.games[0]["last"] else "",
        })
        self.publish(self.games, part="library")
        self.publish([{"id": lib["id"], "name": lib["name"], "sources": lib["sources"], "hidden": lib["hidden"],
                       "programs": [f"custom:{p['id']}" for p in lib["programs"]]} for lib in self.libraries], part="libraries")

    def routes(self):
        return [("GET", "games", self._games_route), ("GET", "cover", self._cover), ("GET", "details", self._details),
                ("GET", "libraries", self._libraries_route), ("POST", "libraries", self._save_libraries)]

    async def _libraries_route(self, req):
        # a program's path is only for the editor on this PC
        if req["role"] != "admin":
            raise web.HTTPForbidden()
        return web.json_response({"libraries": self.libraries, "games": self.games})

    async def _save_libraries(self, req):
        if req["role"] != "admin":
            raise web.HTTPForbidden()
        try:
            body = await req.json()
        except ValueError:
            raise web.HTTPBadRequest() from None
        libraries = launchers.clean_libraries(body.get("libraries") if isinstance(body, dict) else None)
        await asyncio.to_thread(self._keep_covers, libraries)
        await asyncio.to_thread(write_json, self._libraries_file, libraries)
        self.libraries = libraries
        await self.poll()
        return web.json_response({"libraries": self.libraries, "games": self.games})

    def _keep_covers(self, libraries):
        """A cover is uploaded as one of DashHub's photos, which go once no page uses them: the library keeps its own copy."""
        wanted = {p["cover"] for lib in libraries for p in lib["programs"] if p["cover"]}
        self._covers.mkdir(parents=True, exist_ok=True)
        for name in wanted:
            mine = self._covers / name
            if not mine.is_file() and (found := photos.find(name)):
                mine.write_bytes(found.read_bytes())
        for path in self._covers.iterdir():
            if path.name not in wanted:
                path.unlink(missing_ok=True)
        for lib in libraries:
            for p in lib["programs"]:
                if p["cover"] and not (self._covers / p["cover"]).is_file():
                    p["cover"] = ""

    async def _games_route(self, req):
        mixed = len({g["source"] for g in self.games}) > 1
        return web.json_response([{"value": g["id"], "label": g["name"], "icon": "gamepad",
                                   **({"group": self.t(f"games.source_{g['source']}")} if mixed else {})}
                                  for g in sorted(self.games, key=lambda g: (RANK[g["source"]], g["name"].casefold()))])

    async def _cover(self, req):
        appid = str(req.query.get("id") or "")
        if appid in self.how:
            return await self._other_cover(self.how[appid])
        # only an installed game or one the account played lately: the route can't read anything else
        if not is_appid(appid) or not any(g["id"] == appid for g in self.games + self._recent()):
            raise web.HTTPNotFound()
        headers = {"Cache-Control": "private, max-age=86400"}
        if self.root is not None:
            path = await asyncio.to_thread(find_cover, self.root, appid)
            if path:
                return web.Response(body=await asyncio.to_thread(path.read_bytes), content_type="image/jpeg", headers=headers)
        if self.config.get("cdn"):
            body = await self._image(CDN.format(appid=appid), ("cdn", appid))
            if body:
                return web.Response(body=body[0], content_type=body[1], headers=headers)
        if self.root is not None:
            path = await asyncio.to_thread(find_cover, self.root, appid, WIDE_NAMES)
            if path:
                return web.Response(body=await asyncio.to_thread(path.read_bytes), content_type="image/jpeg", headers=headers)
        raise web.HTTPNotFound()

    async def _other_page(self, how, lang):
        """A store page for a game Steam doesn't sell: from the launcher's own catalog on this PC first, then, when the user
        allows asking stores, from GOG, Microsoft or Steam. Kept on disk, so it still shows offline."""
        gid = next((k for k, v in self.how.items() if v is how), None)
        if gid is None or not any(g["id"] == gid for g in self.games):
            return None
        key = f"{gid}|{lang}"
        known = self.pages.get(key)
        now = time.time()
        if isinstance(known, dict) and now - known.get("at", 0) < (PAGE_KEEP if known.get("page") else MISS_KEEP):
            return known.get("page")
        found = await asyncio.to_thread(self._local_page, how)
        if self.config.get("cdn") and (not found or not found["text"]):
            async with self.asking:
                online = await self._online_page(gid, how, lang)
            if online:
                found = {**online, **{k: v for k, v in (found or {}).items() if v}}
        elif not self.config.get("cdn") and not found:
            return known.get("page") if isinstance(known, dict) else None
        self.pages[key] = {"at": now, "page": found}
        if len(self.pages) > MAX_PAGES:
            for old in sorted(self.pages, key=lambda k: self.pages[k].get("at", 0))[:len(self.pages) - MAX_PAGES]:
                del self.pages[old]
        async with self.saving:
            await asyncio.to_thread(write_json, self._pages_file, dict(self.pages))
        return found

    def _local_page(self, how):
        if how.get("legendary"):
            return self.library._read(Path(how["legendary"]), MAX_LOCALCONFIG, lambda text: _json_then(text, details.epic_page))
        if how.get("eglv2"):
            items = self.library._read(Path(how["eglv2"]), MAX_EGL_CATALOG, launchers.eglv2_catalog) or {}
            return details.epic_page(items.get(how["catalog"]))
        if how.get("catalog"):
            for cache in launchers.epic_catalog_files():
                items = self.library._read(cache, MAX_EGL_CATALOG, details.epic_catcache, binary=True) or {}
                if how["catalog"] in items:
                    return details.epic_page(items[how["catalog"]])
        return None

    async def _online_page(self, gid, how, lang):
        language = STORE_LANGUAGE.get(lang, "english")
        locale = f"{lang}-{details.MARKETS.get(lang, 'US')}"
        if how.get("gog_id"):
            product = await self._json(details.GOG_PRODUCT.format(id=how["gog_id"], locale=locale))
            game = await self._json(details.GOG_GAME.format(id=how["gog_id"], locale=locale))
            if found := details.gog_page(product, game):
                return found
        if how.get("family"):
            found = await self._json(details.XBOX.format(family=quote(how["family"]), market=details.MARKETS.get(lang, "US"), language=locale.lower()))
            if found := details.xbox_page(found):
                return found
        name = next((g["name"] for g in self.games if g["id"] == gid), "")
        appid = details.steam_match(await self._json(details.steam_search_url(name, language)), name) if name else None
        if not appid:
            return None
        store = await self._store(appid, language) or {}
        return {**details.page(), **store, "cover": CDN.format(appid=appid)}

    async def _json(self, url):
        try:
            async with self.http.get(url, allow_redirects=False) as r:
                data = await r.content.read(MAX_STORE + 1) if r.status == 200 else b""
            return json.loads(data) if 0 < len(data) <= MAX_STORE else None
        except BAD:
            return None

    async def _cached_art(self, url):
        """A cover found online, kept on disk once fetched."""
        file = self._art / hashlib.sha1(url.encode()).hexdigest()
        try:
            data = await asyncio.to_thread(file.read_bytes)
            return data, "image/png" if data.startswith(b"\x89PNG") else "image/webp" if data[8:12] == b"WEBP" else "image/jpeg"
        except OSError:
            pass
        if not self.config.get("cdn") or not details.image_ok(url):
            return None
        found = await self._image(url, ("art", url))
        if found:
            await asyncio.to_thread(self._keep_art, file, found[0])
        return found

    def _keep_art(self, file, data):
        self._art.mkdir(parents=True, exist_ok=True)
        file.write_bytes(data)
        kept = sorted(self._art.iterdir(), key=_mtime)
        for old in kept[:max(0, len(kept) - MAX_ART)]:
            old.unlink(missing_ok=True)

    async def _other_cover(self, how):
        headers = {"Cache-Control": "private, max-age=3600"}

        async def online():
            found = await self._other_page(how, "en")
            return await self._cached_art(found["cover"]) if found and found.get("cover") else None

        # a store poster beats a square logo from the game's files
        if how.get("fit") == "logo" and self.config.get("cdn") and (body := await online()):
            return web.Response(body=body[0], content_type=body[1], headers=headers)
        path, base = how.get("cover"), how.get("cover_base")
        # only the picture the game's own files or the user's settings name, inside the folder it came from
        if path and base and launchers.image_type(path) and await asyncio.to_thread(inside, base, path):
            try:
                if 0 < path.stat().st_size <= MAX_COVER:
                    return web.Response(body=await asyncio.to_thread(path.read_bytes), content_type=launchers.image_type(path), headers=headers)
            except OSError:
                pass
        if how.get("fit") != "logo" and (body := await online()):
            return web.Response(body=body[0], content_type=body[1], headers=headers)
        if how.get("icon"):
            from dashhub.apps import app_icon

            data = await asyncio.to_thread(app_icon, *how["icon"])
            if data:
                kind = "image/svg+xml" if b"<svg" in data[:2048] else "image/jpeg" if data[:3] == b"\xff\xd8\xff" else "image/png"
                return web.Response(body=data, content_type=kind, headers=headers)
        raise web.HTTPNotFound()

    async def _page(self, req):
        """The store page of an installed game, only when the user allowed asking Steam: it sees which game is asked for."""
        appid = str(req.query.get("id") or "")
        if not is_appid(appid) or not any(g["id"] == appid for g in self.games + self._recent()):
            raise web.HTTPNotFound()
        if not self.config.get("cdn"):
            return None
        return await self._store(appid, STORE_LANGUAGE.get(str(req.query.get("lang") or ""), "english"))

    async def _store(self, appid, language):
        key = (appid, language)
        if key not in self.store:
            try:
                async with self.http.get(STORE, params={"appids": appid, "l": language}, allow_redirects=False) as r:
                    data = await r.content.read(MAX_STORE + 1) if r.status == 200 else b""
                page = store_page(json.loads(data), appid) if 0 < len(data) <= MAX_STORE else None
            except BAD:
                page = None
            if page is None:
                return None
            if len(self.store) >= 100:
                self.store.pop(next(iter(self.store)))
            self.store[key] = page
        return self.store[key]

    async def _details(self, req):
        gid = str(req.query.get("id") or "")
        if gid in self.how:
            found = dict(await self._other_page(self.how[gid], str(req.query.get("lang") or "en")[:2]) or {})
            found.pop("cover", None)
            if not self.config.get("cdn"):
                found["shots"] = []
            return web.json_response({k: v for k, v in found.items() if v})
        if not is_appid(gid):
            return web.json_response({})
        store = await self._page(req)
        local = await asyncio.to_thread(self.library.cache, self.root, req.query["id"]) if self.root else None
        page = {**(local or {}), **{k: v for k, v in (store or {}).items() if v}}
        if not self.config.get("cdn") and "achievements" in page:
            page["achievements"] = {**page["achievements"], "list": [{**a, "image": None} for a in page["achievements"]["list"]]}
        return web.json_response(page)

    @action("launch", "games.start_a_game", icon="gamepad", short="games.game", fields=[
        field("game", "games.game", kind="remote", url="/p/games/games", custom=True, help="games.game_help"),
    ])
    async def launch(self, game=""):
        match = await self._installed(game)
        how = self.how.get(match["id"])
        if how is not None:
            await self._launch_other(how)
            return
        # the URL is built from the manifest's own number, never from the request's text
        url = f"steam://rungameid/{int(match['id'])}"
        try:
            await asyncio.to_thread(open_url, url)
        except (OSError, RuntimeError):
            raise RuntimeError(self.t("games.steam_did_not_start")) from None
        self.refresh()
        # Steam marks the game as running a few seconds after it starts
        asyncio.get_running_loop().call_later(10, self.refresh)

    async def _launch_other(self, how):
        """Only what this PC's files or the user's settings say for that game: nothing from the request but its id."""
        try:
            if how.get("url"):
                await asyncio.to_thread(open_url, how["url"])
            elif how.get("appx"):
                await asyncio.to_thread(start_appx, how["appx"])
            elif how.get("gog"):
                found = await asyncio.to_thread(launchers.gog_launch, how["gog"])
                if not found or not found[0].is_file():
                    raise RuntimeError(self.t("games.program_missing"))
                await asyncio.to_thread(start_program, *found)
            elif how.get("program"):
                if not how["program"].exists():
                    raise RuntimeError(self.t("games.program_missing"))
                await asyncio.to_thread(start_program, how["program"], "", how["program"].parent)
        except (OSError, ValueError):
            raise RuntimeError(self.t("games.game_did_not_start")) from None

    @action("stop", "games.stop_a_game", icon="stop", short="games.game", fields=[
        field("game", "games.game", kind="remote", url="/p/games/games", custom=True, help="games.game_help"),
    ])
    async def end_game(self, game=""):
        match = await self._installed(game)
        how = self.how.get(match["id"])
        folder = how.get("stop") if how is not None else self.library.dirs.get(match["id"])
        exact = bool(how and how.get("exact"))
        if how and how.get("process"):
            if not await asyncio.to_thread(stop_named, how["process"]):
                raise RuntimeError(self.t("games.game_not_running"))
        elif not folder or not await asyncio.to_thread(stop_game, folder, exact):
            raise RuntimeError(self.t("games.game_not_running"))
        asyncio.get_running_loop().call_later(3, self.refresh)

    async def _installed(self, game):
        wanted = str(game or "").strip()
        if not self.games:
            await self.poll()
        match = next((g for g in self.games if g["id"] == wanted), None) or \
            next((g for g in self.games if wanted and g["name"].casefold() == wanted.casefold()), None)
        if not match:
            raise RuntimeError(self.t("games.game_not_installed"))
        return match

    def _deck_url(self, sid):
        return f"http://127.0.0.1:{self.host.settings['port']}/p/games/cover?id={quote(str(sid), safe='')}"

    def games_of(self, w):
        """What a library widget shows: the games of the libraries it names, or every game, or the ones it picked."""
        library = self.host.state.get("games_library") or []
        chosen = {str(x) for x in w.get("libraries") or []}
        if w.get("type") == "games.programs":
            return launchers.pick(library, self.libraries, chosen, programs_only=True)
        if w.get("mine"):
            return launchers.pick(library, self.libraries, chosen)
        picked = {str(g.get("value", g)) if isinstance(g, dict) else str(g) for g in w.get("games") or []}
        return [g for g in library if (not picked or g["id"] in picked) and (not w.get("launcher") or g["source"] == w["launcher"])]

    def stream_deck(self, w, wide, high):
        s, keys = self.host.state.get("games") or {}, wide * high
        games = self.games_of(w)[:max(1, int(keyart.number(w.get("count")) or 12))]
        if not games:
            return keyart.away("app" if w.get("type") == "games.programs" else "gamepad")
        faces = []
        for g in games[:keys]:
            running, src = g["id"] == s.get("running_id"), keyart.image(self._deck_url(g["id"]))
            mark = "gamepad" if running else "download" if g["state"] != "ready" else None
            face = {"t": "cover", "src": src, "over": mark} if src else {**keyart.say(g["name"], 1)[0], "icon": mark or "gamepad"}
            faces.append({**face, "fill": "on" if running else None,
                          "do": None if running or w.get("tap") == "none" else [{"do": "games.launch", "game": g["id"]}]})
        return {"faces": faces}


class Steam(_Images, Plugin):
    id = "steam"
    name = "steam.name"
    description = "steam.description"
    icon = "steam"
    interval = 30
    on_demand = True
    setup_help = "steam.api_key_help"
    retired = ("sources", "cdn")
    settings = [
        field("key", "steam.api_key", kind="secret", help="steam.api_key_help"),
        field("account", "steam.account", setup=True, help="steam.account_help"),
        field("notify", "steam.banner_when_a_friend_starts_a_game", kind="bool", default=False, help="steam.banner_help"),
        field("shortcuts", "steam.shortcuts", kind="bool", default=True, help="steam.shortcuts_help"),
        field("folder", "steam.steam_folder", help="steam.steam_folder_help", advanced=True),
    ]
    widgets = [
        dict(type="steam.friends", may=[], needs=["key"], label="steam.friends", icon="group", w=4, h=4, fields=[
            field("offline", "steam.show_offline_friends", kind="bool", default=False),
        ]),
    ]
    stream_deck_support = {"steam.friends": "simple"}
    presets = [
        preset("steam.library", "steam", "games.library", w=8, h=4, launcher="steam"),
        preset("steam.friends_online", "group", "value", text="{steam.friends_online}", label="steam.friends_online", icon="group"),
    ]

    async def start(self):
        self.root = None
        self.problem = None
        self.api_problem = None
        self.steamid = None
        self.vanity = {}
        self.friend_ids = []
        self.friends = []
        self.recent = []
        self.friends_at = self.list_at = self.retry_at = 0.0
        self.avatars = {}
        self.images = {}
        self.seen_games = None
        self._publish()
        self.host.kick("games")

    async def stop(self):
        self.host.kick("games")

    async def configure(self):
        self.steamid = None
        self.friends_at = self.list_at = self.retry_at = 0.0
        self.friend_ids, self.friends, self.recent = [], [], []
        self.seen_games = None
        self.api_problem = None
        self.images.clear()
        self.host.kick("games")

    def wanted(self):
        return bool(self.config.get("notify") and self.config.get("key"))

    def status(self):
        if self.problem == "not_found":
            return self.t("steam.steam_not_found")
        if self.api_problem:
            return self.t({"account": "steam.enter_your_account", "vanity": "steam.account_not_found", "auth": "steam.key_refused",
                           "private": "steam.friends_list_private", "off": "steam.steam_isnt_answering"}.get(self.api_problem, "steam.steam_isnt_answering"))
        return None

    async def poll(self):
        self.root = await asyncio.to_thread(find_root, self.config.get("folder") or "")
        self.problem = "not_found" if self.root is None else None
        if str(self.config.get("key") or "").strip():
            await self._web()
        else:
            self.api_problem, self.friends, self.recent = None, [], []
        self._publish()

    async def _web(self):
        if time.monotonic() < self.retry_at:
            return
        try:
            if not self.steamid:
                self.steamid = await self._account()
            now = time.monotonic()
            if now - self.list_at >= LIST_EVERY or not self.list_at:
                found = await self._api("ISteamUser/GetFriendList/v1/", steamid=self.steamid, relationship="friend")
                self.friend_ids = [f["steamid"] for f in (found.get("friendslist") or {}).get("friends") or []
                                   if isinstance(f, dict) and STEAMID.fullmatch(str(f.get("steamid")))][:1000]
                try:
                    games = await self._api("IPlayerService/GetRecentlyPlayedGames/v1/", steamid=self.steamid, count=10)
                    self.recent = [{"id": str(g["appid"]), "name": str(g.get("name") or ""), "minutes_2w": integer(g.get("playtime_2weeks")),
                                    "minutes": integer(g.get("playtime_forever"))}
                                   for g in (games.get("response") or {}).get("games") or [] if isinstance(g, dict) and g.get("appid")]
                except SteamError as e:
                    if e.kind != "private":
                        raise
                    self.recent = []
                self.list_at = now
                self.friends_at = 0.0
            if now - self.friends_at >= FRIENDS_EVERY or not self.friends_at:
                players = []
                for i in range(0, len(self.friend_ids), 100):
                    found = await self._api("ISteamUser/GetPlayerSummaries/v2/", steamids=",".join(self.friend_ids[i:i + 100]))
                    players += (found.get("response") or {}).get("players") or []
                self._friends(players)
                self.friends_at = now
            self.api_problem = None
        except SteamError as e:
            self.api_problem = e.kind
            if e.kind != "off":
                self.friends, self.recent = [], []
            # a refused key or an unknown account waits for new settings, anything else is asked again in a minute
            self.retry_at = float("inf") if e.kind in ("auth", "vanity", "account") else time.monotonic() + FRIENDS_EVERY

    def _friends(self, players):
        friends, avatars = [], {}
        for p in players:
            if not isinstance(p, dict) or not STEAMID.fullmatch(str(p.get("steamid"))):
                continue
            sid = p["steamid"]
            state = PERSONA.get(integer(p.get("personastate")), "online")
            game = str(p.get("gameextrainfo") or "").strip()[:120] or None
            url = p.get("avatarmedium") or p.get("avatar")
            if isinstance(url, str) and url.startswith(("https://", "http://")):
                avatars[sid] = url
            friends.append({"id": sid, "name": str(p.get("personaname") or "?").strip()[:60], "state": "in_game" if game else state,
                            "game": game, "game_id": str(p.get("gameid") or "") or None, "avatar": sid in avatars,
                            "since": integer(p.get("lastlogoff")) or None})
        order = {"in_game": 0, "online": 1, "busy": 2, "away": 3, "snooze": 4, "offline": 5}
        friends.sort(key=lambda f: (order[f["state"]], f["name"].casefold()))
        self._announce(friends)
        self.friends, self.avatars = friends, avatars

    def _announce(self, friends):
        games = {f["id"]: f["game"] for f in friends if f["game"]}
        if self.seen_games is not None and self.config.get("notify"):
            for f in friends:
                if f["game"] and self.seen_games.get(f["id"]) != f["game"]:
                    self.notify(self.t("steam.friend_is_playing", name=f["name"], game=f["game"]))
        self.seen_games = games

    async def _account(self):
        kind, value = account_of(self.config.get("account"))
        if kind is None:
            raise SteamError("account")
        if kind == "id":
            return value
        if value not in self.vanity:
            found = await self._api("ISteamUser/ResolveVanityURL/v1/", vanityurl=value)
            sid = str((found.get("response") or {}).get("steamid") or "")
            self.vanity[value] = sid if (found.get("response") or {}).get("success") == 1 and STEAMID.fullmatch(sid) else None
        if not self.vanity[value]:
            raise SteamError("vanity")
        return self.vanity[value]

    async def _api(self, method, **params):
        key = str(self.config.get("key") or "").strip()
        if not re.fullmatch(r"[A-Za-z0-9]{8,64}", key):
            raise SteamError("auth")
        try:
            async with self.http.get(f"{API}/{method}", params={"key": key, "format": "json", **params}, allow_redirects=False) as r:
                # Steam answers 403 for a wrong key, and 401 for a friends list or game details that aren't public
                if r.status == 403 or (r.status == 401 and not method.startswith(PRIVATE_METHODS)):
                    raise SteamError("auth")
                if r.status == 401:
                    raise SteamError("private")
                if r.status != 200:
                    raise SteamError("off")
                found = await r.json(content_type=None)
        except SteamError:
            raise
        except BAD:
            # never the exception's text: it holds the address, and the address holds the key
            raise SteamError("off") from None
        if not isinstance(found, dict):
            raise SteamError("off")
        return found

    def _publish(self):
        online = [f for f in self.friends if f["state"] != "offline"]
        key = bool(str(self.config.get("key") or "").strip())
        self.publish({"found": self.root is not None, "api": key, "connected": key and not self.api_problem,
                      "friends_online": len(online), "friends_in_game": sum(1 for f in online if f["game"])})
        self.publish(self.friends, part="friends")
        self.publish(self.recent, part="recent")

    def routes(self):
        return [("GET", "avatar", self._avatar)]

    async def _avatar(self, req):
        url = self.avatars.get(str(req.query.get("id") or ""))
        if not url:
            raise web.HTTPNotFound()
        body = await self._image(url, ("avatar", url))
        if not body:
            raise web.HTTPNotFound()
        return web.Response(body=body[0], content_type=body[1], headers={"Cache-Control": "private, max-age=3600"})

    def stream_deck(self, w, wide, high):
        s, keys = self.host.state.get("steam") or {}, wide * high
        friends = [f for f in self.host.state.get("steam_friends") or [] if w.get("offline") or f["state"] != "offline"]
        if not s.get("connected") or not friends:
            return keyart.away("group")
        if keys == 1:
            return {"faces": [keyart.big(str(s.get("friends_online") or 0), icon="group")]}
        shown = friends if len(friends) <= keys else friends[:keys - 1]
        avatar = lambda f: f"http://127.0.0.1:{self.host.settings['port']}/p/steam/avatar?id={quote(str(f['id']), safe='')}"  # noqa: E731
        return {"faces": [keyart.member({"name": f["name"], "avatar": avatar(f) if f.get("avatar") else None,
                                         "speaking": f["state"] == "in_game"}) for f in shown]
                + ([keyart.big(f"+{len(friends) - len(shown)}")] if len(shown) < len(friends) else [])}


class _Launcher:
    """One launcher as an extension of its own: on, its games are in the library and it offers a library of only them."""

    def __init_subclass__(cls):
        cls.name, cls.description, cls.icon = f"{cls.id}.name", f"{cls.id}.description", cls.id
        cls.presets = [preset(f"{cls.id}.library", cls.id, "games.library", w=8, h=4, launcher=cls.id)]

    async def start(self):
        self.host.kick("games")

    async def stop(self):
        self.host.kick("games")

    def status(self):
        engine = self.host.plugins.get("games")
        if not engine or not self.host.enabled(engine):
            return "warn", self.t("games.library_is_off")
        found = getattr(engine, "found", None)
        return self.t("games.nothing_from", name=self.t(self.name)) if found is not None and self.id not in found else None


class Epic(_Launcher, Plugin):
    id = "epic"


class Heroic(_Launcher, Plugin):
    id = "heroic"


if HERE["gog"]:
    class Gog(_Launcher, Plugin):
        id = "gog"


if HERE["xbox"]:
    class Xbox(_Launcher, Plugin):
        id = "xbox"


if HERE["lutris"]:
    class Lutris(_Launcher, Plugin):
        id = "lutris"

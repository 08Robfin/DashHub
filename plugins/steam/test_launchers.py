import asyncio
import importlib.util
import json
import os
import struct
import subprocess
import sys
import tempfile
import time
import zlib
from pathlib import Path
from types import SimpleNamespace

from aiohttp import web

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
spec = importlib.util.spec_from_file_location("steam_plugin", HERE / "plugin.py", submodule_search_locations=[str(HERE)])
steam = importlib.util.module_from_spec(spec)
sys.modules["steam_plugin"] = steam
spec.loader.exec_module(steam)
launchers = steam.launchers

PNG = b"\x89PNG\r\n\x1a\nart"


def bvdf(tree):
    out = b""
    for key, value in tree.items():
        name = key.encode() + b"\x00"
        if isinstance(value, dict):
            out += b"\x00" + name + bvdf(value)
        elif isinstance(value, int):
            out += b"\x02" + name + struct.pack("<i", value)
        else:
            out += b"\x01" + name + value.encode() + b"\x00"
    return out + b"\x08"


def shortcuts_file(*entries):
    return bvdf({"shortcuts": {str(i): e for i, e in enumerate(entries)}}) + b"\x08"


def epic_item(app, name, **extra):
    return json.dumps({"FormatVersion": 0, "AppName": app, "DisplayName": name, "CatalogNamespace": "ns1", "CatalogItemId": "item1",
                       "InstallLocation": "C:\\Games\\" + name, "InstallSize": 25_000_000_000, "AppCategories": ["public", "games", "applications"],
                       "MainGameAppName": app, "bIsIncompleteInstall": False, **extra})


APPX = '''<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10">
  <Identity Name="Microsoft.624F8B84B80" Publisher="CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US" Version="1.0.0.0"/>
  <Properties><DisplayName>{name}</DisplayName><Logo>Assets\\StoreLogo.png</Logo></Properties>
  <Applications>
    <Application Id="Game" Executable="gamelaunchhelper.exe">
      <uap:VisualElements DisplayName="{name}" Square150x150Logo="Assets\\Square150.png" Square44x44Logo="Assets\\Square44.png"/>
    </Application>
  </Applications>
</Package>'''

GAME_CONFIG = '''<?xml version="1.0"?><Game configVersion="1"><ShellVisuals DefaultDisplayName="Forza Horizon 5" /></Game>'''


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data) if isinstance(data, bytes) else path.write_text(data, "utf-8")
    return path


def parser_tests(home):
    tree = launchers.parse_binary_vdf(bvdf({"Root": {"Name": "é", "N": -5, "Sub": {}}}))
    assert tree == {"root": {"name": "é", "n": -5, "sub": {}}}, tree
    full = shortcuts_file({"appid": -100, "AppName": "Heroic Game", "Exe": '"/usr/bin/flatpak"', "StartDir": '"/home/me/"', "LastPlayTime": 1700000000},
                          {"appid": 5, "AppName": "Hidden", "Exe": "x", "IsHidden": 1},
                          {"AppName": "Old Shortcut", "Exe": '"C:\\Games\\old.exe"'},
                          {"appid": 7, "AppName": "", "Exe": "nameless"})
    assert launchers.parse_binary_vdf(full[:-9]) is None and launchers.shortcuts(full[:20]) is None and launchers.shortcuts(b"") == []
    found = launchers.shortcuts(full)
    legacy = zlib.crc32(b'"C:\\Games\\old.exe"Old Shortcut') | 0x80000000
    assert found == [{"appid": 2**32 - 100, "name": "Heroic Game", "exe": "/usr/bin/flatpak", "dir": "/home/me/", "last": 1700000000},
                     {"appid": legacy, "name": "Old Shortcut", "exe": "C:\\Games\\old.exe", "dir": None, "last": 0}], found
    assert launchers.shortcut_url(2**32 - 100) == f"steam://rungameid/{((2**32 - 100) << 32) | 0x02000000}"

    grid = home / "grid"
    write(grid / "77.jpg", b"wide")
    assert launchers.grid_art(grid, 77).name == "77.jpg"
    write(grid / "77p.png", PNG)
    assert launchers.grid_art(grid, 77).name == "77p.png" and launchers.grid_art(grid, 78) is None

    game = launchers.epic_manifest(epic_item("Fortnite", "Fortnite"))
    assert game == {"key": "Fortnite", "name": "Fortnite", "dir": "C:\\Games\\Fortnite", "size": 25.0, "state": "ready",
                    "url": "com.epicgames.launcher://apps/ns1%3Aitem1%3AFortnite?action=launch&silent=true"}, game
    assert launchers.epic_manifest(epic_item("DLC1", "Pack", MainGameAppName="Fortnite")) is None
    assert launchers.epic_manifest(epic_item("Addon", "Pack", AppCategories=["addons", "games"])) is None
    assert launchers.epic_manifest(epic_item("Tool", "Unreal", AppCategories=["applications"])) is None
    assert launchers.epic_manifest(epic_item("A&b=c", "Bad")) is None and launchers.epic_manifest("{") is None
    assert launchers.epic_manifest(epic_item("Big", "Big", bIsIncompleteInstall=True))["state"] == "updating"
    assert launchers.epic_manifest(epic_item("NoName", ""))["name"] == "NoName"

    info = json.dumps({"gameId": "1207658924", "playTasks": [
        {"category": "document", "type": "FileTask", "path": "manual.pdf"},
        {"category": "game", "type": "FileTask", "path": "bin\\launcher.exe", "arguments": "-x"},
        {"category": "game", "type": "FileTask", "isPrimary": True, "path": "Witcher.exe", "workingDir": "bin", "arguments": "-fast"}]})
    assert launchers.gog_info(info) == ("Witcher.exe", "-fast", "bin") and launchers.gog_info("[]") is None and launchers.gog_info("{") is None
    assert launchers.gog_game("1207658924", {"gameName": "The Witcher", "path": "C:\\GOG\\Witcher"})["name"] == "The Witcher"
    assert launchers.gog_game("1", {"gameName": "DLC", "path": "C:\\x", "dependsOn": "1207658924"}) is None
    assert launchers.gog_game("x1", {"gameName": "A", "path": "C:\\x"}) is None and launchers.gog_game("2", {"gameName": "A"}) is None
    gog_dir = home / "GOG" / "Witcher"
    write(gog_dir / "goggame-1207658924.info", info)
    exe, args, cwd = launchers.gog_launch({"key": "1207658924", "dir": str(gog_dir)})
    assert (exe, args, cwd) == (gog_dir / "Witcher.exe", "-fast", gog_dir / "bin")
    exe, args, cwd = launchers.gog_launch({"key": "5", "dir": str(gog_dir), "exe": str(gog_dir / "a.exe"), "args": "-w"})
    assert (exe, args, cwd) == (gog_dir / "a.exe", "-w", gog_dir) and launchers.gog_launch({"key": "5", "dir": str(gog_dir)}) is None

    assert launchers.publisher_hash("CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US") == "8wekyb3d8bbwe"
    assert launchers.publisher_hash("CN=Microsoft Windows, O=Microsoft Corporation, L=Redmond, S=Washington, C=US") == "cw5n1h2txyewy"
    app = launchers.appx_manifest(APPX.format(name="Halo Infinite"))
    assert app == {"name": "Halo Infinite", "family": "Microsoft.624F8B84B80_8wekyb3d8bbwe", "app": "Game",
                   "logos": ["Assets\\Square150.png", "Assets\\Square44.png", "Assets\\StoreLogo.png"]}, app
    assert launchers.appx_manifest(APPX.format(name="ms-resource:Name"))["name"] is None
    assert launchers.appx_manifest("<Package/>") is None and launchers.appx_manifest("<x") is None
    assert launchers.game_config_name(GAME_CONFIG) == "Forza Horizon 5" and launchers.game_config_name("<Game/>") is None
    assert launchers.gaming_roots(b"RGBX\x01\x00\x00\x00" + "\\XboxGames\x00".encode("utf-16-le")) == ["\\XboxGames"]
    assert launchers.gaming_roots(b"junk") == []
    assets = home / "xbox" / "Assets"
    for scale in (100, 200, 150):
        write(assets / f"Square150.scale-{scale}.png", PNG + bytes([scale]))
    assert launchers.logo_file(home / "xbox", "Assets\\Square150.png").name == "Square150.scale-200.png"
    assert launchers.logo_file(home / "xbox", "Assets\\Nope.png") is None

    rows = [{"name": "Minecraft", "target": "C:\\Games\\Minecraft.lnk", "cover": "https://example.com/mc.png"},
            {"name": "Minecraft", "target": "C:\\Games\\Minecraft.lnk"}, {"name": "No target", "target": " "},
            {"name": "", "target": '"/opt/games/Celeste/Celeste"'}, "junk"]
    games = launchers.custom_games(rows)
    assert [g["name"] for g in games] == ["Minecraft", "Celeste"] and games[0]["cover"] == "https://example.com/mc.png"
    assert games[0]["key"] == launchers.custom_id("Minecraft", "C:\\Games\\Minecraft.lnk") and len(games[0]["key"]) == 12
    assert launchers.is_uri("heroic://launch/legendary/Fortnite") and launchers.is_uri("steam://rungameid/10")
    assert not launchers.is_uri("C:\\Games\\a.exe") and not launchers.is_uri("C:/Games/a.exe") and not launchers.is_uri("/usr/bin/x")
    assert launchers.image_type("a.PNG") == "image/png" and launchers.image_type("a.exe") is None
    assert steam.same_name("DOOM™ Eternal") == steam.same_name("Doom Eternal") != steam.same_name("Doom")


class Host:
    def __init__(self):
        self.state, self.banners, self.http, self.settings = {}, [], None, {"port": 9000}

    def set_state(self, key, value):
        self.state[key] = json.loads(json.dumps(value))

    def kick(self, *_):
        pass

    def notify(self, *a, **k):
        pass


def ask(**query):
    return SimpleNamespace(remote="192.168.1.20", query=query)


async def body(route, **query):
    return (await route(ask(**query))).body


async def missing(route, **query):
    try:
        await route(ask(**query))
    except web.HTTPNotFound:
        return
    raise AssertionError(f"served {query}")


async def refused(coro, text):
    try:
        await coro
    except RuntimeError as e:
        assert text in str(e), e
        return
    raise AssertionError("no error")


def make_pc(home):
    root = home / "Steam"
    write(root / "steamapps" / "libraryfolders.vdf", '"libraryfolders" { }')
    write(root / "steamapps" / "appmanifest_620.acf", '"AppState" { "appid" "620" "name" "Portal 2" "StateFlags" "4" "LastPlayed" "1700000300" }')
    config = root / "userdata" / "42" / "config"
    write(config / "shortcuts.vdf", shortcuts_file(
        {"appid": -100, "AppName": "Heroic: Fortnite", "Exe": '"/usr/bin/flatpak"', "LastPlayTime": 1700000500},
        {"appid": 300, "AppName": "Fortnite™", "Exe": '"C:\\Epic\\Fortnite.exe"', "LastPlayTime": 1700000100},
        {"appid": 301, "AppName": "Celeste", "Exe": '"/opt/Celeste/Celeste"'}))
    write(config / "grid" / f"{2**32 - 100}p.png", PNG)
    write(home / "secret.png", b"secret")
    os.symlink(home / "secret.png", config / "grid" / "301p.png")

    epic = home / "Epic" / "Manifests"
    write(epic / "A.item", epic_item("Fortnite", "Fortnite"))
    write(epic / "B.item", epic_item("Sugar", "Hades II", InstallLocation=str(home / "Hades II")))
    write(epic / "C.item", epic_item("Dlc", "Hades II Pack", MainGameAppName="Sugar"))

    gog_dir = home / "GOG" / "Witcher"
    write(gog_dir / "goggame-1207658924.info", json.dumps({"playTasks": [{"category": "game", "type": "FileTask", "isPrimary": True, "path": "Witcher.exe"}]}))
    write(gog_dir / "Witcher.exe", b"MZ")
    gog = {"1207658924": {"gameName": "The Witcher", "path": str(gog_dir)}, "1": {"gameName": "Witcher DLC", "path": "x", "dependsOn": "1207658924"}}

    xbox = home / "XboxGames"
    content = xbox / "Halo Infinite" / "Content"
    write(content / "appxmanifest.xml", APPX.format(name="Halo Infinite"))
    write(content / "Assets" / "Square150.scale-200.png", PNG + b"halo")
    forza = xbox / "Forza Horizon 5" / "Content"
    write(forza / "appxmanifest.xml", APPX.format(name="ms-resource:AppName").replace("624F8B84B80", "SunriseBaseGame"))
    write(forza / "MicrosoftGame.config", GAME_CONFIG)
    write(xbox / "Broken" / "Content" / "appxmanifest.xml", "<x")

    games = home / "My Games"
    marker = games / "ran.txt"
    script = write(games / "Solitaire.sh", f"#!/bin/sh\necho \"$PWD\" > '{marker}'\nsleep 30\n")
    script.chmod(0o755)
    write(games / "solitaire.png", PNG + b"own")
    return root, epic, gog, xbox, script, marker


async def main():
    home = Path(tempfile.mkdtemp())
    parser_tests(home / "parsers")
    root, epic, gog, xbox, script, marker = make_pc(home)
    launchers.epic_folders = lambda: [epic]
    launchers.gog_registry = lambda: gog
    launchers.xbox_folders = lambda: [xbox]
    opened, programs, appx = [], [], []
    steam.open_url = opened.append
    steam.start_appx = appx.append
    real_start = steam.start_program
    steam.start_program = lambda *a: programs.append(a)

    host = Host()
    plugin = steam.Steam(host, HERE)
    rows = [{"name": "Solitaire", "target": str(script), "cover": str(home / "My Games" / "solitaire.png")},
            {"name": "Minecraft", "target": "minecraft://", "cover": "https://example.com/mc.png"},
            {"name": "Portal 2", "target": "C:\\Portal2.exe"}]
    plugin.config = {"folder": str(root), "custom": rows}
    await plugin.start()
    await plugin.poll()
    library = host.state["steam_library"]
    shortcut, celeste = f"shortcut:{2**32 - 100}", "shortcut:301"
    solitaire, minecraft = f"custom:{launchers.custom_id('Solitaire', str(script))}", f"custom:{launchers.custom_id('Minecraft', 'minecraft://')}"
    family = "Microsoft.624F8B84B80_8wekyb3d8bbwe"
    assert [(g["id"], g["source"]) for g in library] == [
        (shortcut, "shortcut"), ("620", "steam"), ("shortcut:300", "shortcut"), (celeste, "shortcut"),
        ("xbox:Microsoft.SunriseBaseGame_8wekyb3d8bbwe", "xbox"), ("epic:Sugar", "epic"), ("xbox:" + family, "xbox"),
        (minecraft, "custom"), (solitaire, "custom"), ("gog:1207658924", "gog")], [(g["id"], g["name"]) for g in library]
    names = {g["id"]: g["name"] for g in library}
    assert names["xbox:Microsoft.SunriseBaseGame_8wekyb3d8bbwe"] == "Forza Horizon 5" and names["epic:Sugar"] == "Hades II"
    assert library[0]["last"] == 1700000500 and library[0]["state"] == "ready" and library[0]["minutes"] == 0
    s = host.state["steam"]
    assert s["found"] and s["games"] == 10 and s["last_game"] == "Heroic: Fortnite"
    assert "flatpak" not in json.dumps(host.state) and str(script) not in json.dumps(host.state)

    options = json.loads(await body(plugin._games_route))
    assert options[0] == {"value": "620", "label": "Portal 2", "icon": "gamepad", "group": "Steam"}
    assert {o["group"] for o in options} == {"Steam", "Added in DashHub", "Added to Steam", "Epic Games", "GOG", "Xbox"}

    assert await body(plugin._cover, id=shortcut) == PNG
    assert await body(plugin._cover, id="xbox:" + family) == PNG + b"halo"
    assert await body(plugin._cover, id=solitaire) == PNG + b"own"
    await missing(plugin._cover, id=celeste)
    await missing(plugin._cover, id="epic:Sugar")
    await missing(plugin._cover, id="shortcut:999")
    fetched = []

    async def image(url, key):
        fetched.append((url, key))
        return b"mc", "image/png"

    plugin._image = image
    assert await body(plugin._cover, id=minecraft) == b"mc" and fetched == [("https://example.com/mc.png", ("custom", "https://example.com/mc.png"))]
    assert json.loads(await body(plugin._details, id=shortcut)) == {}

    await plugin.launch(shortcut)
    await plugin.launch("epic:Sugar")
    await plugin.launch("hades ii")
    await plugin.launch(minecraft)
    assert opened == [launchers.shortcut_url(2**32 - 100), launchers.epic_manifest(epic_item("Sugar", "x"))["url"],
                      launchers.epic_manifest(epic_item("Sugar", "x"))["url"], "minecraft://"], opened
    await plugin.launch("xbox:" + family)
    assert appx == [family + "!Game"]
    await plugin.launch("gog:1207658924")
    gog_dir = Path(gog["1207658924"]["path"])
    assert programs == [(gog_dir / "Witcher.exe", "", gog_dir)], programs
    await plugin.launch(solitaire)
    assert programs[-1] == (script, "", script.parent)
    for bad in ("epic:Fortnite", "custom:nope", "620; rm", "xbox:../x"):
        await refused(plugin.launch(bad), "isn't installed")
    (gog_dir / "Witcher.exe").unlink()
    await refused(plugin.launch("gog:1207658924"), "isn't on this PC")
    await refused(plugin.end_game(shortcut), "isn't running")

    steam.start_program = real_start
    if sys.platform != "win32":
        await plugin.launch("Solitaire")
        for _ in range(50):
            if marker.exists():
                break
            time.sleep(0.1)
        assert marker.read_text().strip() == str(script.parent)
        await plugin.end_game(solitaire)
        await refused(plugin.end_game(solitaire), "isn't running")

    assert plugin._deck_url("cover", shortcut).endswith(f"/p/steam/cover?id=shortcut%3A{2**32 - 100}")

    plugin.config["sources"] = []
    await plugin.poll()
    assert [g["source"] for g in host.state["steam_library"]] == ["steam", "custom", "custom"]
    plugin.config["sources"] = ["gog"]
    await plugin.poll()
    assert sorted(g["source"] for g in host.state["steam_library"]) == ["custom", "custom", "gog", "steam"]

    plugin.config = {"folder": str(home / "no steam"), "custom": rows[:1]}
    await plugin.poll()
    s = host.state["steam"]
    assert not s["found"] and s["games"] == 6 and "wasn't found" in plugin.status()
    await refused(plugin.launch("620"), "isn't installed")
    plugin.config = {"folder": str(home / "no steam"), "sources": []}
    await plugin.poll()
    await refused(plugin.launch("620"), "wasn't found")
    await plugin.stop()


asyncio.run(main())
print("launchers: ok")

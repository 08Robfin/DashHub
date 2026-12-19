import asyncio
import base64
import importlib.util
import json
import os
import sqlite3
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import aiohttp
from aiohttp import web

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
spec = importlib.util.spec_from_file_location("steam_plugin", HERE / "plugin.py", submodule_search_locations=[str(HERE)])
steam = importlib.util.module_from_spec(spec)
sys.modules["steam_plugin"] = steam
spec.loader.exec_module(steam)
details, launchers = steam.details, steam.launchers

JPG = b"\xff\xd8poster"
EPIC_ITEM = {"id": "cat1", "title": "Skyward Ruins", "description": "Climb <b>floating</b> ruins.", "developer": "Cloudmade",
             "creationDate": "2021-05-04T10:00:00Z", "keyImages": [{"type": "DieselGameBox", "url": "https://cdn1.epicgames.com/wide.jpg"},
                                                                   {"type": "DieselGameBoxTall", "url": "https://cdn1.epicgames.com/tall.jpg"}]}
GOG_PRODUCT = {"title": "The Quiet Keep", "release_date": "2019-03-01T00:00:00+0200", "description": {"lead": "Short.", "full": "<p>A keep.</p><p>Quiet.</p>"},
               "screenshots": [{"formatter_template_url": "https://images.gog-statics.com/abc_{formatter}.jpg"}, {"nope": 1}]}
GOG_GAME = {"_links": {"boxArtImage": {"href": "https://images.gog-statics.com/box.jpg"}},
            "_embedded": {"developers": [{"name": "Stillwater"}], "tags": [{"name": "Strategy"}, {"name": "Indie"}]}}
XBOX = {"Products": [{"LocalizedProperties": [{"ProductDescription": "Race on coral.", "DeveloperName": "Reef Studio", "Images": [
    {"ImagePurpose": "BoxArt", "Uri": "//store-images.s-microsoft.com/box"}, {"ImagePurpose": "Poster", "Uri": "//store-images.s-microsoft.com/poster"},
    {"ImagePurpose": "Screenshot", "Uri": "//store-images.s-microsoft.com/shot1"}, {"ImagePurpose": "Screenshot", "Uri": "https://evil.example/x"}]}],
    "MarketProperties": [{"OriginalReleaseDate": "2022-02-02T00:00:00.0000000Z"}], "Properties": {"Categories": ["Racing"]}}]}


def parser_tests():
    assert details.plain("<p>A <b>b</b>&amp;c</p><br/>d") == "A b&c d"
    assert details.image_ok("https://images.gog-statics.com/x.jpg") and details.image_ok("https://cdn.cloudflare.steamstatic.com/a.jpg")
    assert not details.image_ok("http://images.gog-statics.com/x.jpg") and not details.image_ok("https://gog-statics.com.evil.example/x")
    gog = details.gog_page(GOG_PRODUCT, GOG_GAME)
    assert gog == {"text": "A keep. Quiet.", "genres": ["Strategy", "Indie"], "released": "2019-03-01", "developer": "Stillwater", "score": None,
                   "shots": ["https://images.gog-statics.com/abc_ggvgm.jpg"], "cover": "https://images.gog-statics.com/box.jpg"}, gog
    assert details.gog_page({}, None) is None and details.gog_page(GOG_PRODUCT, None)["cover"] is None
    xbox = details.xbox_page(XBOX)
    assert xbox["cover"] == "https://store-images.s-microsoft.com/poster" and xbox["shots"] == ["https://store-images.s-microsoft.com/shot1"]
    assert xbox["text"] == "Race on coral." and xbox["released"] == "2022-02-02" and xbox["genres"] == ["Racing"] and xbox["developer"] == "Reef Studio"
    assert details.xbox_page({"Products": []}) is None and details.xbox_page({"Product": XBOX["Products"][0]})["text"] == "Race on coral."
    epic = details.epic_page({"metadata": EPIC_ITEM})
    assert epic["cover"] == "https://cdn1.epicgames.com/tall.jpg" and epic["text"] == "Climb floating ruins." and epic["released"] == "2021-05-04"
    assert details.epic_page({"description": ""}) is None
    assert details.epic_catcache(base64.b64encode(json.dumps([EPIC_ITEM, {"x": 1}]).encode()))["cat1"]["title"] == "Skyward Ruins"
    assert details.epic_catcache(b"!!") == {}
    search = {"items": [{"type": "app", "name": "Tux Kart", "id": 1}, {"type": "app", "name": "Tux Kart Deluxe™", "id": 2}]}
    assert details.steam_match(search, "Tux Kart Deluxe") == "2" and details.steam_match(search, "Tux") is None and details.steam_match(None, "x") is None


class Host:
    def __init__(self):
        self.state, self.http, self.settings = {}, None, {"port": 9000}
        self.data = Path(os.environ["DASHHUB_DATA"])

    def set_state(self, key, value):
        self.state[key] = json.loads(json.dumps(value))

    def kick(self, *_):
        pass

    def enabled(self, plugin):
        return True

    def launchers(self, folder, *sources):
        """The launcher extensions that are on, as the library finds them. The games added to Steam follow a Steam setting."""
        steam_ext = SimpleNamespace(config={"folder": folder, "shortcuts": "shortcut" in sources})
        self.plugins = {"games": getattr(self, "plugins", {}).get("games"), "steam": steam_ext, **{s: SimpleNamespace() for s in sources if s != "shortcut"}}


async def get(route, **query):
    class Req(dict):
        pass
    req = Req(role="control")
    req.query, req.remote = query, "192.168.1.20"
    return await route(req)


async def main():
    parser_tests()
    calls = []

    async def fake(req):
        calls.append(req.path_qs)
        path = req.path
        if path == "/gog/products/1450000000":
            return web.json_response(GOG_PRODUCT)
        if path == "/gog/v2/games/1450000000":
            return web.json_response(GOG_GAME)
        if path == "/xbox":
            return web.json_response(XBOX)
        if path == "/search":
            term = req.query["term"]
            return web.json_response({"items": [{"type": "app", "name": "Tux Kart Deluxe", "id": 4242}] if term == "Tux Kart Deluxe" else []})
        if path == "/store":
            return web.json_response({"4242": {"success": True, "data": {"short_description": "Karts &amp; penguins.", "genres": [{"description": "Racing"}],
                                                                            "developers": ["Ice"], "release_date": {"date": "1 Jan 2020"}}}})
        if path.startswith("/img/"):
            return web.Response(body=JPG + path.encode(), content_type="image/jpeg")
        raise web.HTTPNotFound()

    app = web.Application()
    app.router.add_get("/{tail:.*}", fake)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    url = f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}"
    details.GOG_PRODUCT = url + "/gog/products/{id}?locale={locale}"
    details.GOG_GAME = url + "/gog/v2/games/{id}?locale={locale}"
    details.XBOX = url + "/xbox?f={family}&m={market}&l={language}"
    details.STEAM_SEARCH = url + "/search?term={term}&l={language}"
    steam.STORE = url + "/store"
    steam.CDN = url + "/img/steam/{appid}.jpg"
    real_ok = details.image_ok
    details.image_ok = lambda u: real_ok(u) or str(u).startswith(url + "/img/")
    GOG_GAME["_links"]["boxArtImage"]["href"] = url + "/img/gogbox.jpg"
    XBOX["Products"][0]["LocalizedProperties"][0]["Images"][1]["Uri"] = url + "/img/xboxposter.jpg"

    home = Path(tempfile.mkdtemp())
    heroic = home / "heroic"
    legendary = heroic / "legendaryConfig" / "legendary"
    (legendary / "metadata").mkdir(parents=True)
    (legendary / "installed.json").write_text(json.dumps({"Sky": {"title": "Skyward Ruins", "install_path": "/g/sky"}}))
    (legendary / "metadata" / "Sky.json").write_text(json.dumps({"app_name": "Sky", "metadata": {**EPIC_ITEM, "keyImages": [
        {"type": "DieselGameBoxTall", "url": url + "/img/epictall.jpg"}]}}))
    gog_store = heroic / "gog_store"
    gog_store.mkdir()
    (gog_store / "installed.json").write_text(json.dumps({"installed": [{"appName": "1450000000", "install_path": "/g/keep"}]}))
    (gog_store / "library.json").write_text(json.dumps({"games": [{"app_name": "1450000000", "title": "The Quiet Keep"}]}))
    lutris = home / "lutris"
    lutris.mkdir()
    con = sqlite3.connect(lutris / "pga.db")
    con.execute("CREATE TABLE games (id INTEGER, name TEXT, slug TEXT, runner TEXT, installed INTEGER, lastplayed INTEGER, playtime REAL, directory TEXT)")
    con.executemany("INSERT INTO games VALUES (?, ?, ?, 'linux', 1, 0, 0, '')", [(3, "Tux Kart Deluxe", "tux-kart"), (4, "Nowhere Game", "nowhere")])
    con.commit()
    con.close()
    content = home / "XboxGames" / "Coral" / "Content"
    content.mkdir(parents=True)
    (content / "appxmanifest.xml").write_text('<Package><Identity Name="Studio.Coral" Publisher="CN=Studio"/><Properties><DisplayName>Coral Racers</DisplayName>'
                                              '<Logo>logo.png</Logo></Properties><Applications><Application Id="Game"/></Applications></Package>')
    (content / "logo.png").write_bytes(b"\x89PNG\r\n\x1a\nlogo")
    launchers.heroic_folders = lambda: [heroic]
    launchers.lutris_folders = lambda: [lutris]
    launchers.xbox_folders = lambda: [home / "XboxGames"]
    launchers.epic_folders = lambda: []
    launchers.eglv2_roots = lambda: []
    launchers.gog_registry = lambda: {}

    host = Host()
    host.http = aiohttp.ClientSession()
    plugin = steam.Games(host, HERE)
    plugin.config = {"cdn": False}
    host.launchers(str(home / "no steam"), *steam.SOURCES)
    await plugin.start()
    await plugin.poll()
    ids = {g["name"]: g["id"] for g in host.state["games_library"]}
    assert set(ids) == {"Skyward Ruins", "The Quiet Keep", "Tux Kart Deluxe", "Nowhere Game", "Coral Racers"}, ids
    page = lambda gid, lang="en": get(plugin._details, id=gid, lang=lang)
    body = lambda r: json.loads(r.body)

    offline = body(await page(ids["Skyward Ruins"]))
    assert offline == {"text": "Climb floating ruins.", "released": "2021-05-04", "developer": "Cloudmade"}, offline
    assert body(await page(ids["The Quiet Keep"])) == {} and calls == []
    try:
        await get(plugin._cover, id=ids["Skyward Ruins"])
        raise AssertionError("asked the internet for a cover with covers off")
    except web.HTTPNotFound:
        pass
    assert (await get(plugin._cover, id=ids["Coral Racers"])).body.endswith(b"logo")
    assert calls == []

    plugin.config["cdn"] = True
    plugin.pages.clear()
    keep = body(await page(ids["The Quiet Keep"], "fr"))
    assert keep["text"] == "A keep. Quiet." and keep["developer"] == "Stillwater" and "cover" not in keep and keep["shots"] == ["https://images.gog-statics.com/abc_ggvgm.jpg"]
    assert any("locale=fr-FR" in c for c in calls)
    coral = body(await page(ids["Coral Racers"]))
    assert coral["text"] == "Race on coral." and coral["genres"] == ["Racing"] and any(c.startswith("/xbox?f=Studio.Coral_") for c in calls)
    kart = body(await page(ids["Tux Kart Deluxe"]))
    assert kart["text"] == "Karts & penguins." and kart["developer"] == "Ice" and kart["genres"] == ["Racing"]
    assert body(await page(ids["Nowhere Game"])) == {}
    asked = len(calls)
    await page(ids["Nowhere Game"])
    assert len(calls) == asked, "a game no store knows was asked again"

    assert (await get(plugin._cover, id=ids["The Quiet Keep"])).body == JPG + b"/img/gogbox.jpg"
    assert (await get(plugin._cover, id=ids["Coral Racers"])).body == JPG + b"/img/xboxposter.jpg"
    assert (await get(plugin._cover, id=ids["Tux Kart Deluxe"])).body == JPG + b"/img/steam/4242.jpg"
    assert (await get(plugin._cover, id=ids["Skyward Ruins"])).body == JPG + b"/img/epictall.jpg"
    assert len(list(plugin._art.iterdir())) == 4

    await host.http.close()
    await runner.cleanup()
    host.http = aiohttp.ClientSession()
    plugin.config["cdn"] = False
    plugin.images.clear()
    again = steam.Games(host, HERE)
    again.config = {"cdn": False}
    await again.start()
    await again.poll()
    assert body(await get(again._details, id=ids["Coral Racers"], lang="en")) == {k: v for k, v in coral.items() if k != "shots"}
    assert (await get(again._cover, id=ids["The Quiet Keep"])).body == JPG + b"/img/gogbox.jpg"
    await host.http.close()


asyncio.run(main())
print("details: ok")

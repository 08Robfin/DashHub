import asyncio
import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
from pathlib import Path

import aiohttp
from aiohttp import web

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
spec = importlib.util.spec_from_file_location("hue_plugin", HERE / "plugin.py")
hue = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hue)
NETS = [{"name": "Ethernet", "ip": "127.0.0.1", "broadcast": None, "network": "127.0.0.0/8", "kind": "lan"},
        {"name": "Tailscale", "ip": "100.64.0.9", "broadcast": None, "network": "100.64.0.0/10", "kind": "tailscale"}]
hue.networks = lambda: NETS
browsed, mdns = [], []


async def fake_browse(net):
    browsed.append(net["name"])
    return mdns if net["name"] == "Tailscale" else []


hue.browse = fake_browse

USER = "s3cr3t-hue-username"


class FakeBridge:
    def __init__(self):
        self.pressed, self.users, self.posts, self.puts, self.found = False, set(), [], [], []
        self.lights = {
            "1": {"name": "Desk", "type": "Extended color light",
                  "state": {"on": True, "bri": 254, "xy": [0.3, 0.3], "ct": 300, "reachable": True}},
            "2": {"name": "Hall", "type": "Dimmable light", "state": {"on": False, "bri": 127, "reachable": True}},
            "3": {"name": "Porch", "type": "Extended color light",
                  "state": {"on": True, "bri": 200, "xy": [0.3, 0.3], "ct": 300, "reachable": False}},
        }
        self.groups = {
            "1": {"name": "Office", "type": "Room", "lights": ["1", "2"], "state": {"any_on": True, "all_on": False}},
            "2": {"name": "Hue Sync", "type": "Entertainment", "lights": ["1"], "state": {"any_on": True}},
        }
        self.scenes = {
            "abc": {"name": "Relax", "type": "GroupScene", "group": "1"},
            "old": {"name": "Leftover", "type": "LightScene", "recycle": True},
        }

    async def discovery(self, _):
        return web.json_response(self.found)

    async def config(self, _):
        return web.json_response({"name": "Living room bridge", "modelid": "BSB002", "bridgeid": "001788FFFE000000"})

    async def pair(self, req):
        self.posts.append(await req.json())
        if not self.pressed:
            return web.json_response([{"error": {"type": 101, "address": "", "description": "link button not pressed"}}])
        self.users.add(USER)
        return web.json_response([{"success": {"username": USER}}])

    async def api(self, req):
        if req.match_info["user"] not in self.users:
            return web.json_response([{"error": {"type": 1, "address": "/", "description": "unauthorized user"}}])
        path = req.match_info["path"]
        if req.method == "PUT":
            body = await req.json()
            self.puts.append((path, body))
            return web.json_response([{"success": {f"/{path}/{k}": v}} for k, v in body.items()])
        if path.startswith("scenes/"):
            return web.json_response(self.scenes[path.split("/")[1]])
        return web.json_response({"lights": self.lights, "groups": self.groups, "scenes": self.scenes}[path])


class Host:
    def __init__(self):
        self.state, self.data, self.http = {}, Path(tempfile.mkdtemp()), aiohttp.ClientSession()

    def set_state(self, key, value):
        self.state[key] = value

    def kick(self, *_):
        pass


async def until(check, seconds=5):
    for _ in range(int(seconds * 50)):
        if check():
            return
        await asyncio.sleep(0.02)
    raise AssertionError("timed out")


async def fails(call, words):
    try:
        await call
    except (ValueError, ConnectionError) as e:
        assert words in str(e).lower(), str(e)
        return
    raise AssertionError("did not fail")


async def main():
    fake = FakeBridge()
    app = web.Application()
    app.router.add_get("/discovery", fake.discovery)
    app.router.add_post("/api", fake.pair)
    app.router.add_get("/api/config", fake.config)
    app.router.add_route("*", "/api/{user}/{path:.+}", fake.api)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = site._server.sockets[0].getsockname()[1]
    hue.DISCOVERY = f"http://127.0.0.1:{port}/discovery"
    hue.PAIR_EVERY = 0.02
    out = io.StringIO()

    class Req:
        query = {}
        get = {"role": "admin"}.get

    class Guest:
        query = {"refresh": "1"}
        get = {"role": "control"}.get

    host = Host()
    plugin = hue.Hue(host, HERE)
    await plugin.start()
    await until(lambda: plugin.problem == "none")
    assert "address" in plugin.status().lower() and not fake.posts

    probe_host = Host()
    probing = hue.Hue(probe_host, HERE)
    probing.config, probing.saved, probing.found, probing.scanned = {"bridge": f"127.0.0.1:{port}"}, {}, [], False
    mdns.append("127.0.0.1")
    browsed.clear()
    listing = json.loads((await probing.detected_route(Req)).body)
    assert browsed == ["Ethernet", "Tailscale"] and probing.scanned
    assert [(d["address"], d["online"]) for d in listing["devices"]] == [(f"127.0.0.1:{port}", True), ("127.0.0.1", False)]
    assert listing["devices"][0] == {"id": "001788FFFE000000", "label": "Living room bridge", "detail": "BSB002", "icon": "sun",
                                     "address": f"127.0.0.1:{port}", "via": "Ethernet", "online": True}
    assert [n["name"] for n in listing["scanned"]] == ["Ethernet", "Tailscale"]
    await probing.detected_route(Guest)
    assert browsed == ["Ethernet", "Tailscale"]
    Req.query = {"refresh": "1"}
    await probing.detected_route(Req)
    assert browsed == ["Ethernet", "Tailscale"] * 2
    Req.query = {}
    mdns.clear()
    await probe_host.http.close()

    fake.found = [{"id": "001788fffe000000", "internalipaddress": f"127.0.0.1:{port}"}]
    with contextlib.redirect_stdout(out):
        plugin = hue.Hue(host, HERE)
        await plugin.start()
        await until(lambda: plugin.problem == "button")
        assert "button" in plugin.status().lower() and not host.state["hue"]["connected"]
        tries = len(fake.posts)
        fake.pressed = True
        await until(lambda: plugin.saved.get("username") == USER)
        assert len(fake.posts) > tries and fake.posts[0]["devicetype"].startswith("dashhub#")
        token = json.loads((host.data / "plugins" / "hue.token.json").read_text("utf-8"))
        assert token == {"bridge": f"127.0.0.1:{port}", "username": USER}
        await plugin.stop()

        posts = len(fake.posts)
        plugin = hue.Hue(host, HERE)
        await plugin.start()
        state = await plugin.poll()
        host.set_state("hue", state)
        assert len(fake.posts) == posts and plugin.status() is None
        assert state["connected"] is True
        assert state["on"] == {"light-1": True, "light-2": False, "light-3": None, "room-1": True}
        assert state["brightness"] == {"light-1": 1.0, "light-2": 0.5, "light-3": None, "room-1": 1.0}
        assert state["reachable"] == {"light-1": True, "light-2": True, "light-3": False}
        assert state["names"] == {"light-1": "Desk", "light-2": "Hall", "light-3": "Porch", "room-1": "Office"}
        assert USER not in json.dumps(host.state)

        lights = json.loads((await plugin.lights_route(None)).body)
        assert [i["value"] for i in lights] == ["light-1", "light-2", "light-3", "room-1"]
        scenes = json.loads((await plugin.scenes_route(None)).body)
        assert scenes == [{"value": "abc", "label": "Relax", "group": "Office", "icon": "star"}]

        await plugin.light("light-1")
        await plugin.light("room-1", mode="on")
        await plugin.light("light-2", mode="off")
        await plugin.brightness(0.5, light="light-2")
        await plugin.brightness(0, light="light-1")
        await plugin.set_brightness("room-1", percent=100)
        await plugin.color("light-1", color="#ff0000")
        await plugin.white("room-1", kelvin=4000)
        await plugin.white("light-1", kelvin=20000)
        await plugin.scene("abc")
        assert fake.puts == [
            ("lights/1/state", {"on": False}),
            ("groups/1/action", {"on": True}),
            ("lights/2/state", {"on": False}),
            ("lights/2/state", {"on": True, "bri": 127}),
            ("lights/1/state", {"on": False}),
            ("groups/1/action", {"on": True, "bri": 254}),
            ("lights/1/state", {"on": True, "xy": [0.7006, 0.2993]}),
            ("groups/1/action", {"on": True, "ct": 250}),
            ("lights/1/state", {"on": True, "ct": 153}),
            ("groups/1/action", {"scene": "abc"}),
        ], fake.puts

        fake.puts.clear()
        await fails(plugin.color("light-2", color="#ff0000"), "white")
        await fails(plugin.white("light-2", kelvin=3000), "white temperature")
        await fails(plugin.color("light-1", color="tomato"), "color")
        await fails(plugin.light("light-9"), "pick")
        await fails(plugin.scene("../config"), "pick")
        assert not fake.puts
        assert hue.xy("#fff") == hue.xy("#ffffff") and hue.xy("oklch(0.380 0.11 20)")[0] > 0.4 and hue.xy("#000") is None

        fake.users.clear()
        await plugin.poll()
        assert not (host.data / "plugins" / "hue.token.json").exists() and plugin.status()
        await until(lambda: plugin.saved.get("username") == USER and plugin.problem == "connecting")
        assert (await plugin.poll())["connected"]

        await runner.cleanup()
        state = await plugin.poll()
        assert state["connected"] is False and plugin.problem == "off"
        assert set(state["on"].values()) == {None} and set(state["brightness"].values()) == {None}
        assert set(state["reachable"].values()) == {None} and state["names"]["light-1"] == "Desk"
        assert "isn't answering" in plugin.status()
        await fails(plugin.light("light-1"), "isn't answering")
        await plugin.stop()
    assert USER not in out.getvalue()
    await host.http.close()


asyncio.run(main())
print("hue: ok")

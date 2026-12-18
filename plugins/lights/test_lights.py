import asyncio
import importlib.util
import json
import os
import socket
import struct
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import aiohttp
from aiohttp import web

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
spec = importlib.util.spec_from_file_location("lights_plugin", HERE / "plugin.py")
lights = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lights)
lights.MDNS = False
lights.WAIT = 0.25
NETS = [{"name": "Wi-Fi", "ip": "127.0.0.1", "broadcast": "127.0.0.2", "network": "127.0.0.0/30", "kind": "lan"},
        {"name": "Tailscale", "ip": "127.0.0.5", "broadcast": "127.0.0.3", "network": "127.0.0.5/32", "kind": "tailscale"}]
lights.networks = lambda: NETS
TOKEN = "s3cr3t-nanoleaf-token"


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Udp(asyncio.DatagramProtocol):
    def __init__(self, answer):
        self.answer, self.got, self.sources = answer, [], []

    def connection_made(self, transport):
        self.transport = transport

    def datagram_received(self, data, addr):
        self.got.append(data)
        self.sources.append(addr[0])
        for reply, to in self.answer(data, addr):
            self.transport.sendto(reply, to)


async def udp(ip, port, answer):
    _, proto = await asyncio.get_running_loop().create_datagram_endpoint(lambda: Udp(answer), local_addr=(ip, port))
    return proto


class Govee:
    def __init__(self, ip, device, sku):
        self.ip, self.device, self.sku, self.sent = ip, device, sku, []
        self.state = {"onOff": 1, "brightness": 40, "color": {"r": 0, "g": 0, "b": 0}, "colorTemInKelvin": 3000}

    def answer(self, data, addr):
        msg = json.loads(data)["msg"]
        if msg["cmd"] == "scan":
            body = {"ip": self.ip, "device": self.device, "sku": self.sku}
        elif msg["cmd"] == "devStatus":
            body = self.state
        else:
            self.sent.append(msg)
            return []
        return [(json.dumps({"msg": {"cmd": msg["cmd"], "data": body}}).encode(), (addr[0], lights.GOVEE_LISTEN))]


class Wiz:
    def __init__(self, mac, module, pilot):
        self.mac, self.module, self.pilot, self.sent = mac, module, pilot, []

    def answer(self, data, addr):
        msg = json.loads(data)
        if msg["method"] == "getPilot":
            return [(json.dumps({"method": "getPilot", "env": "pro", "result": {"mac": self.mac, **self.pilot}}).encode(), addr)]
        if msg["method"] == "getSystemConfig":
            return [(json.dumps({"method": "getSystemConfig", "result": {"mac": self.mac, "moduleName": self.module}}).encode(), addr)]
        self.sent.append(msg["params"])
        return []


class Lifx:
    MAC = bytes.fromhex("d073d5112233")

    def __init__(self):
        self.sent = []

    def answer(self, data, addr):
        kind = struct.unpack_from("<H", data, 32)[0]
        if kind == 101:
            assert data[8:16] == bytes(8) and data[3] & 0x20
            payload = struct.pack("<HHHHhH32sQ", 21845, 65535, 32768, 3500, 0, 65535, b"Kitchen", 0)
            header = struct.pack("<HHI8s6sBB8sHH", 36 + len(payload), 0x1400, 0, self.MAC + b"\0\0", b"", 0, 0, b"", 107, 0)
            return [(header + payload, addr)]
        assert data[8:14] == self.MAC
        self.sent.append((kind, data[36:]))
        return []


def blob(name, colors):
    def text(s):
        raw = s.encode() + b"\0"
        return struct.pack("<H", len(raw)) + raw
    mode = text("Direct") + struct.pack("<iIIIIIIIIH", 0, 0, 0, 0, 0, 0, 0, 0, 1, 1) + struct.pack("<I", 255)
    zone = text("Keys") + struct.pack("<iIIIH", 1, 0, 0, len(colors), 16) + struct.pack("<II", 1, 2) + struct.pack("<II", 0, 1)
    leds = b"".join(text(f"Key {i}") + struct.pack("<I", i) for i in range(len(colors)))
    body = struct.pack("<i", 5) + b"".join(text(s) for s in (name, "", "1.0", "", "HID")) + struct.pack("<Hi", 1, 0) + mode
    body += struct.pack("<H", 1) + zone + struct.pack("<H", len(colors)) + leds
    body += struct.pack("<H", len(colors)) + b"".join(struct.pack("<I", r | g << 8 | b << 16) for r, g, b in colors)
    return struct.pack("<I", 4 + len(body)) + body


class OpenRGB:
    def __init__(self):
        self.devices = [["Corsair K70", [(0, 0, 255), (0, 0, 128)]], ["Corsair K70", [(0, 0, 0), (0, 0, 0)]]]
        self.got, self.names = [], []

    async def serve(self, reader, writer):
        try:
            while True:
                magic, index, kind, size = struct.unpack("<4sIII", await reader.readexactly(16))
                data = await reader.readexactly(size)
                assert magic == b"ORGB"
                self.got.append((kind, index, data))
                if kind == 50:
                    self.names.append(data)
                    writer.write(struct.pack("<4sIII", b"ORGB", 0, 100, 0))
                elif kind == 0:
                    writer.write(struct.pack("<4sIII", b"ORGB", 0, 0, 4) + struct.pack("<I", len(self.devices)))
                elif kind == 1:
                    body = blob(*self.devices[index])
                    writer.write(struct.pack("<4sIII", b"ORGB", index, 1, len(body)) + body)
                elif kind == 1050:
                    n = struct.unpack_from("<H", data, 4)[0]
                    self.devices[index][1] = [(c & 255, c >> 8 & 255, c >> 16 & 255) for c in struct.unpack_from(f"<{n}I", data, 6)]
                await writer.drain()
        except asyncio.IncompleteReadError:
            writer.close()


class Nanoleaf:
    def __init__(self):
        self.pressed, self.puts = False, []
        self.state = {"on": {"value": False}, "brightness": {"value": 60, "max": 100, "min": 0}, "hue": {"value": 0},
                      "sat": {"value": 0}, "ct": {"value": 4000, "max": 6500, "min": 1200}}

    async def new(self, _):
        if not self.pressed:
            return web.Response(status=403)
        return web.json_response({"auth_token": TOKEN})

    async def info(self, req):
        if req.match_info["token"] != TOKEN:
            return web.Response(status=401)
        return web.json_response({"name": "Shapes 4A2B", "serialNo": "S19124C8036", "state": self.state})

    async def put(self, req):
        if req.match_info["token"] != TOKEN:
            return web.Response(status=401)
        body = await req.json()
        self.puts.append(body)
        return web.Response(status=204)


class Host:
    def __init__(self):
        self.state, self.data, self.http = {}, Path(os.environ["DASHHUB_DATA"]), aiohttp.ClientSession()

    def set_state(self, key, value):
        self.state[key] = value

    def kick(self, *_):
        pass


async def fails(call, words):
    try:
        await call
    except (ValueError, ConnectionError) as e:
        assert words in str(e).lower(), str(e)
        return
    raise AssertionError("did not fail")


async def main():
    lights.GOVEE_LISTEN, lights.GOVEE_PORT, scan = free_port(), free_port(), free_port()
    lights.GOVEE_SCAN = [("127.0.0.2", scan), ("127.0.0.3", scan)]
    lights.WIZ_PORT = lights.LIFX_PORT = free_port()
    lights.WIZ_SCAN = [("127.0.0.2", lights.WIZ_PORT), ("127.0.0.3", lights.WIZ_PORT)]
    lifx_port = free_port()
    lights.LIFX_PORT, lights.LIFX_SCAN = lifx_port, [("127.0.0.4", lifx_port)]

    strip, lamp = Govee("127.0.0.2", "1F:80:C5:32:32:36:72:4E", "H6159"), Govee("127.0.0.3", "AA:BB:CC:DD:EE:FF:00:11", "H6008")
    scans = []
    for g in (strip, lamp):
        scans.append(await udp(g.ip, scan, g.answer))
        await udp(g.ip, lights.GOVEE_PORT, g.answer)
    color = Wiz("a8bb50c0ffee", "ESP01_SHRGB1C_31", {"state": True, "dimming": 70, "r": 255, "g": 0, "b": 0})
    dim = Wiz("a8bb50000042", "ESP06_SHDW9_01", {"state": False, "dimming": 10})
    await udp("127.0.0.2", lights.WIZ_PORT, color.answer)
    await udp("127.0.0.3", lights.WIZ_PORT, dim.answer)
    bulb = Lifx()
    await udp("127.0.0.2", lifx_port, bulb.answer)

    leaf = Nanoleaf()
    app = web.Application()
    app.router.add_post("/api/v1/new", leaf.new)
    app.router.add_get("/api/v1/{token}/", leaf.info)
    app.router.add_put("/api/v1/{token}/state", leaf.put)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    leaf_at = f"127.0.0.1:{site._server.sockets[0].getsockname()[1]}"

    rgb = OpenRGB()
    server = await asyncio.start_server(rgb.serve, "127.0.0.1", 0)
    rgb_at = f"127.0.0.1:{server.sockets[0].getsockname()[1]}"

    host = Host()
    plugin = lights.Lights(host, HERE)
    plugin.config.update(addresses=[leaf_at, "127.0.0.9"], openrgb=rgb_at)
    await plugin.start()
    state = await plugin.poll()
    assert "power button" in plugin.status() and leaf_at in plugin.status(), plugin.status()
    leaf.pressed = True
    await plugin.poll()
    state = await plugin.poll()
    host.set_state("lights", state)
    assert json.loads((host.data / "plugins" / "lights.nanoleaf.json").read_text("utf-8")) == {leaf_at: TOKEN}
    assert TOKEN not in json.dumps(state) and TOKEN not in json.dumps(json.loads((await plugin.lights_route(None)).body))
    assert rgb.names == [b"DashHub\0"], rgb.names

    assert state["names"] == {
        "govee-1f-80-c5-32-32-36-72-4e": "Govee H6159 724E", "govee-aa-bb-cc-dd-ee-ff-00-11": "Govee H6008 0011",
        "wiz-a8bb50c0ffee": "WiZ FFEE", "wiz-a8bb50000042": "WiZ 0042", "lifx-d073d5112233": "Kitchen",
        "nanoleaf-s19124c8036": "Shapes 4A2B", "openrgb-corsair-k70": "Corsair K70", "openrgb-corsair-k70-2": "Corsair K70",
    }, state["names"]
    assert state["connected"] and state["on"] == {
        "govee-1f-80-c5-32-32-36-72-4e": True, "govee-aa-bb-cc-dd-ee-ff-00-11": True, "wiz-a8bb50c0ffee": True, "wiz-a8bb50000042": False,
        "lifx-d073d5112233": True, "nanoleaf-s19124c8036": False, "openrgb-corsair-k70": True, "openrgb-corsair-k70-2": False}, state["on"]
    assert state["brightness"]["govee-1f-80-c5-32-32-36-72-4e"] == 0.4 and state["brightness"]["wiz-a8bb50c0ffee"] == 0.7
    assert state["brightness"]["lifx-d073d5112233"] == 0.5 and state["brightness"]["nanoleaf-s19124c8036"] == 0.6
    assert state["brightness"]["openrgb-corsair-k70"] == 1.0 and state["brightness"]["openrgb-corsair-k70-2"] == 0
    assert plugin.status() == plugin.t("lights.isnt_answering", name="127.0.0.9"), plugin.status()
    route = json.loads((await plugin.lights_route(None)).body)
    assert [i["group"] for i in route] == ["Govee", "Govee", "WiZ", "WiZ", "LIFX", "Nanoleaf", "OpenRGB", "OpenRGB"], route
    assert [s.sources for s in scans] == [["127.0.0.1"], ["127.0.0.5"]], [s.sources for s in scans]

    detected = json.loads((await plugin.detected_route(SimpleNamespace(query={}))).body)
    assert detected["scanned"] == [{"name": "Wi-Fi", "ip": "127.0.0.1", "kind": "lan"}, {"name": "Tailscale", "ip": "127.0.0.5", "kind": "tailscale"}]
    assert not detected["scanning"]
    seen = {d["id"]: d for d in detected["devices"]}
    assert seen["govee-1f-80-c5-32-32-36-72-4e"] == {"id": "govee-1f-80-c5-32-32-36-72-4e", "label": "Govee H6159 724E", "detail": "Govee H6159",
                                                      "icon": "lightbulb", "address": "127.0.0.2", "via": "Wi-Fi", "online": True}, seen
    assert seen["govee-aa-bb-cc-dd-ee-ff-00-11"]["via"] == "Tailscale" and seen["wiz-a8bb50000042"]["via"] == "Tailscale"
    assert seen["wiz-a8bb50c0ffee"]["via"] == "Wi-Fi" and seen["wiz-a8bb50c0ffee"]["detail"] == "WiZ ESP01_SHRGB1C_31"
    assert seen["nanoleaf-s19124c8036"]["via"] == "Wi-Fi" and seen["openrgb-corsair-k70"]["online"]
    assert seen["127.0.0.9"] == {"id": "127.0.0.9", "label": "127.0.0.9", "detail": plugin.t("lights.typed"), "icon": "lightbulb",
                                 "address": "127.0.0.9", "via": None, "online": False}, seen["127.0.0.9"]
    assert len(seen) == 9, list(seen)
    await plugin.detected_route(SimpleNamespace(query={"refresh": "1"}, get={"role": "control"}.get))
    assert [s.sources for s in scans] == [["127.0.0.1"], ["127.0.0.5"]], [s.sources for s in scans]
    refreshed = json.loads((await plugin.detected_route(SimpleNamespace(query={"refresh": "1"}, get={"role": "admin"}.get))).body)
    assert refreshed == detected, refreshed
    assert [s.sources for s in scans] == [["127.0.0.1"] * 2, ["127.0.0.5"] * 2], [s.sources for s in scans]
    assert host.state["lights"]["connected"]

    g1, w1, w2, lx, nl, k1, k2 = ("govee-1f-80-c5-32-32-36-72-4e", "wiz-a8bb50c0ffee", "wiz-a8bb50000042", "lifx-d073d5112233",
                                  "nanoleaf-s19124c8036", "openrgb-corsair-k70", "openrgb-corsair-k70-2")
    await plugin.light(g1)
    await plugin.brightness(0.25, light=g1)
    await plugin.color(g1, color="#ff8000")
    await plugin.white(g1, kelvin=10000)
    await plugin.light(w2)
    await plugin.set_brightness(w1, percent=5)
    await plugin.color(w1, color="#00f")
    await plugin.white(w1, kelvin=2700)
    await plugin.brightness(0, light=w1)
    await plugin.light(lx)
    await plugin.color(lx, color="#00ff00")
    await plugin.white(lx, kelvin=4000)
    await plugin.light(nl, mode="on")
    await plugin.brightness(0.5, light=nl)
    await plugin.color(nl, color="#ff0000")
    await plugin.white(nl, kelvin=2700)
    await plugin.brightness(0.5, light=k1)
    await plugin.light(k2)
    await plugin.color(k2, color="#ff0000")
    await asyncio.sleep(0.1)

    assert strip.sent == [
        {"cmd": "turn", "data": {"value": 0}}, {"cmd": "brightness", "data": {"value": 25}},
        {"cmd": "colorwc", "data": {"color": {"r": 255, "g": 128, "b": 0}, "colorTemInKelvin": 0}},
        {"cmd": "colorwc", "data": {"color": {"r": 0, "g": 0, "b": 0}, "colorTemInKelvin": 9000}},
    ], strip.sent
    assert dim.sent == [{"state": True}], dim.sent
    assert color.sent == [{"state": True, "dimming": 10}, {"state": True, "r": 0, "g": 0, "b": 255}, {"state": True, "temp": 2700},
                          {"state": False}], color.sent
    assert bulb.sent == [
        (117, struct.pack("<HI", 0, 0)),
        (102, struct.pack("<BHHHHI", 0, 21845, 65535, 32768, 3500, 0)), (117, struct.pack("<HI", 65535, 0)),
        (102, struct.pack("<BHHHHI", 0, 21845, 0, 32768, 4000, 0)), (117, struct.pack("<HI", 65535, 0)),
    ], bulb.sent
    assert leaf.puts == [{"on": {"value": True}}, {"brightness": {"value": 50}}, {"on": {"value": True}, "hue": {"value": 0}, "sat": {"value": 100}},
                         {"on": {"value": True}, "ct": {"value": 2700}}], leaf.puts
    assert rgb.devices[0][1] == [(0, 0, 128), (0, 0, 128)] and rgb.devices[1][1] == [(255, 0, 0), (255, 0, 0)], rgb.devices
    assert [k for k, i, _ in rgb.got if k in (1050, 1100)] == [1100, 1050] * 3

    await fails(plugin.color(w2, color="#ff0000"), "only shows white")
    await fails(plugin.white(w2, kelvin=3000), "white temperature")
    await fails(plugin.white(k1, kelvin=3000), "white temperature")
    await fails(plugin.color(w1, color="tomato"), "color")
    await fails(plugin.light("hue-1"), "pick")

    plugin.config["brands"] = ["wiz"]
    state = await plugin.poll()
    assert set(state["names"]) == {w1, w2}, state["names"]

    lights.networks = lambda: []
    assert set((await lights.Wiz().poll(plugin, set(), {})).keys()) == {w1, w2}
    lights.networks = lambda: NETS

    plugin.config["brands"] = lights.BRANDS
    await runner.cleanup()
    server.close()
    await plugin.stop()
    plugin = lights.Lights(host, HERE)
    plugin.config.update(addresses=[leaf_at], openrgb="127.0.0.1:1")
    await plugin.start()
    state = await plugin.poll()
    assert nl not in state["names"] and plugin.drivers["nanoleaf"].tokens == {leaf_at: TOKEN}
    plugin.lights[nl] = {"brand": "nanoleaf", "key": nl, "name": "Shapes 4A2B", "address": leaf_at, "color": True, "white": True,
                         "extra": {"base": f"http://{leaf_at}/api/v1/{TOKEN}"}, "state": None}
    await fails(plugin.light(nl), "isn't answering")
    state = await plugin.poll()
    assert state["on"][nl] is None and "Shapes 4A2B" in plugin.status()
    detected = json.loads((await plugin.detected_route(SimpleNamespace(query={}))).body)
    assert [d["id"] for d in detected["devices"] if not d["online"]] == [nl] and len(detected["devices"]) == 6, detected
    await plugin.stop()
    await host.http.close()


asyncio.run(main())
print("lights: ok")

import asyncio
import importlib.util
import os
import socket
import sys
import tempfile
import time
from pathlib import Path

import aiohttp
from aiohttp import web

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
from dashhub import i18n  # noqa: E402
spec = importlib.util.spec_from_file_location("network_plugin", HERE / "plugin.py")
net = importlib.util.module_from_spec(spec)
spec.loader.exec_module(net)
i18n.set_language("en")


class Host:
    def __init__(self):
        self.state, self.data, self.http, self.banners = {}, Path(tempfile.mkdtemp()), aiohttp.ClientSession(), []
        self.deck, self.plugin = {"pages": []}, None

    async def set_config(self, plugin_id, values):
        self.plugin.config.update(values)
        await self.plugin.configure()

    def set_state(self, key, value):
        self.state[key] = value

    def kick(self, *_):
        pass

    def notify(self, app, title, body="", sticky=False, *, approval_id=None, **_):
        self.banners.append(title)


async def until(check, seconds=5):
    for _ in range(int(seconds * 50)):
        if check():
            return
        await asyncio.sleep(0.02)
    raise AssertionError("timed out")


def parsing():
    p = net.parse_ping
    assert p("Envoi d'une requête 'Ping'  1.1.1.1 avec 32 octets de données :\r\n"
             "Réponse de 1.1.1.1 : octets=32 temps=12 ms TTL=57\r\n\r\n"
             "Statistiques Ping pour 1.1.1.1:\r\n    Paquets : envoyés = 1, reçus = 1, perdus = 0 (perte 0%),\r\n"
             "Durée approximative des boucles en millisecondes :\r\n    Minimum = 12ms, Maximum = 12ms, Moyenne = 12ms\r\n") == 12
    assert p("Pinging 8.8.8.8 with 32 bytes of data:\r\nReply from 8.8.8.8: bytes=32 time=23ms TTL=117\r\n") == 23
    assert p("Reply from 127.0.0.1: bytes=32 time<1ms TTL=128\r\n") == 1
    assert p("Antwort von 1.1.1.1: Bytes=32 Zeit=9ms TTL=57") == 9
    assert p("PING 127.0.0.1 (127.0.0.1) 56(84) bytes of data.\n"
             "64 bytes from 127.0.0.1: icmp_seq=1 ttl=64 time=0.045 ms\n\n--- 127.0.0.1 ping statistics ---\n"
             "1 packets transmitted, 1 received, 0% packet loss, time 0ms\nrtt min/avg/max/mdev = 0.045/0.045/0.045/0.000 ms\n") == 0.045
    assert p("64 bytes from 1.1.1.1: seq=0 ttl=57 time=12,5 ms") == 12.5
    for out in ("Pinging 192.0.2.1 with 32 bytes of data:\r\nRequest timed out.\r\n\r\nPing statistics for 192.0.2.1:\r\n"
                "    Packets: Sent = 1, Received = 0, Lost = 1 (100% loss),\r\n",
                "Délai d'attente de la demande dépassé.\r\n    Paquets : envoyés = 1, reçus = 0, perdus = 1 (perte 100%),\r\n",
                "Reply from 192.168.1.10: Destination host unreachable.\r\n    Packets: Sent = 1, Received = 1, Lost = 0 (0% loss),\r\n",
                "PING 192.0.2.1 (192.0.2.1) 56(84) bytes of data.\n\n--- 192.0.2.1 ping statistics ---\n"
                "1 packets transmitted, 0 received, 100% packet loss, time 0ms\n",
                ""):
        assert p(out) is None, out


def window_and_debounce():
    t = net.target("10.0.0.1")
    for v in [5, None, 7, None, 9, 11, 13]:
        net.observe(t, v, 5, 3, 2)
    assert t["history"] == [7, None, 9, 11, 13] and t["sent"] == 5 and t["lost"] == 1 and t["loss"] == 20
    assert t["avg"] == 10 and t["latency"] == 13 and "failed" not in t

    t = net.target("router")
    assert net.observe(t, None, 20, 3, 2) is None and t["status"] == "unknown"
    assert net.observe(t, 4, 20, 3, 2) is None
    assert net.observe(t, 4, 20, 3, 2) == ("unknown", "up") and t["up"] and t["since"]
    assert net.observe(t, None, 20, 3, 2) is None and t["status"] == "up"
    assert net.observe(t, None, 20, 3, 2) is None and t["status"] == "up"
    assert net.observe(t, 4, 20, 3, 2) is None
    assert [net.observe(t, None, 20, 3, 2) for _ in range(3)] == [None, None, ("up", "down")]
    assert t["status"] == "down" and t["up"] is False
    assert net.observe(t, 4, 20, 3, 2) is None and t["status"] == "down"
    assert net.observe(t, 4, 20, 3, 2) == ("down", "up")


def devices():
    d = net.parse_device("NAS AA:BB:CC:DD:EE:FF")
    assert d == {"name": "NAS", "mac": bytes.fromhex("aabbccddeeff"), "broadcast": "255.255.255.255", "port": 9, "host": None}
    d = net.parse_device("PC 01-23-45-67-89-ab 192.168.1.255 7 192.168.1.20")
    assert (d["broadcast"], d["port"], d["host"]) == ("192.168.1.255", 7, "192.168.1.20")
    packet = net.magic(bytes.fromhex("0123456789ab"))
    assert len(packet) == 102 and packet[:6] == b"\xff" * 6 and packet[6:] == bytes.fromhex("0123456789ab") * 16
    for line, why in [("NAS AA:BB:CC:DD:EE", "network.bad_mac"), ("NAS AA:BB:CC:DD:EE:GG", "network.bad_mac"),
                      ("NAS AA:BB-CC:DD:EE:FF", "network.bad_mac"), ("NAS AABBCCDDEEFF0", "network.bad_mac"),
                      ("AA:BB:CC:DD:EE:FF", "network.bad_device"), ("NAS", "network.bad_device"),
                      ("NAS AA:BB:CC:DD:EE:FF nas.local", "network.bad_device"),
                      ("NAS AA:BB:CC:DD:EE:FF 192.168.1.255 70000", "network.bad_device"),
                      ("NAS AA:BB:CC:DD:EE:FF 192.168.1.255 9 -f", "network.bad_device"),
                      ("NAS AA:BB:CC:DD:EE:FF 192.168.1.255 9 nas extra", "network.bad_device")]:
        try:
            net.parse_device(line)
        except ValueError as e:
            assert e.args[0] == why, (line, e)
        else:
            raise AssertionError(line)
    for entry in ("-c 5 1.1.1.1", "http://x", "a b", "https://"):
        try:
            net.target(entry)
        except ValueError:
            continue
        raise AssertionError(entry)


async def speed_test():
    assert net.mbps(1_250_000, 1) == 10 and net.mbps(0, 0) == 0
    seen = {"down": [], "up": [], "fail": False}

    async def down(req):
        size = int(req.query["bytes"])
        seen["down"].append(size)
        if seen["fail"]:
            return web.Response(status=429)
        if size >= 300_000:
            await asyncio.sleep(0.25)
        return web.Response(body=b"0" * size)

    async def up(req):
        seen["up"].append(len(await req.read()))
        return web.Response(text="ok")

    app = web.Application(client_max_size=10_000_000)
    app.router.add_get("/__down", down)
    app.router.add_post("/__up", up)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    net.SPEED = f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}"
    net.DOWN_SIZES, net.UP_SIZES, net.LONG_ENOUGH, net.SPEED_KEEP = (1000, 300_000, 900_000), (1000, 2000, 3000), 0.2, 3

    host = Host()
    plugin = net.Network(host, HERE)
    plugin.config = {"targets": [], "speed_every": "0"}
    host.plugin = plugin
    plugin._monitor = lambda: asyncio.sleep(0)
    await plugin.start()
    speed = lambda: host.state["network_speed"]  # noqa: E731
    assert speed()["running"] is False and speed()["history"] == [] and speed()["down"] is None
    assert not plugin._speed_due(time.time() + 10 ** 6)
    plugin.config["speed_every"] = "1"
    assert plugin._speed_due(time.time())
    plugin.tried = time.time() - 1800
    assert not plugin._speed_due(time.time()) and plugin._speed_due(time.time() + 1800)
    plugin.config["speed_every"] = "24"
    assert not plugin._speed_due(time.time() + 7200)

    await plugin.speedtest()
    assert speed()["running"]
    await plugin.speedtest()
    await plugin.speed_task
    s = speed()
    assert not s["running"] and s["error"] is None and s["down"] > 0 and s["up"] > 0 and s["ping"] >= 0
    assert seen["down"][:5] == [0] * 5 and seen["down"][5:] == [1000, 300_000], seen["down"]
    assert seen["up"] == [1000, 2000, 3000] and len(s["history"]) == 1
    assert set(s["history"][0]) == {"time", "down", "up", "ping"} and s["history"][0]["time"] == s["time"]
    assert not plugin._speed_due(time.time() + 3600)

    for _ in range(3):
        plugin._start_speed(False)
        await plugin.speed_task
    assert len(speed()["history"]) == 3 and host.banners == []
    stored = await plugin.storage.get("speed")
    assert "running" not in stored and stored["history"] == speed()["history"]

    seen["fail"] = True
    await plugin.speedtest()
    await plugin.speed_task
    assert not speed()["running"] and speed()["error"] and speed()["history"] == stored["history"]
    assert host.banners == [speed()["error"]]

    again = net.Network(host, HERE)
    again.config = {"targets": []}
    host.plugin = again
    again._monitor = lambda: asyncio.sleep(0)
    await again.start()
    assert speed()["history"] == stored["history"] and not speed()["running"] and speed()["down"] == stored["down"]
    await plugin.stop()
    await again.stop()
    await host.http.close()
    await runner.cleanup()


async def main():
    parsing()
    window_and_debounce()
    devices()
    await speed_test()

    assert await net.ping("127.0.0.1") is not None
    assert await net.ping("192.0.2.1") is None

    async def ok(_):
        return web.Response(status=404)

    async def boom(_):
        return web.Response(status=503)

    app = web.Application()
    app.router.add_route("*", "/ok", ok)
    app.router.add_route("*", "/boom", boom)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = site._server.sockets[0].getsockname()[1]

    pings = {"router": 3.0}

    async def fake_ping(host, timeout=1):
        return pings.get(host)

    net.ping = fake_ping
    net.WAKE_EVERY = 0.02
    host = Host()
    plugin = net.Network(host, HERE)
    plugin.config = {"targets": ["router", "https://site.example", "nope here"], "every": 1, "window": 20,
                     "down_after": 3, "up_after": 2, "devices": ["NAS AA:BB:CC:DD:EE:FF 127.0.0.1 9 nas", "  ", "Plug 11:22:33:44:55:66",
                                                                 "Bad 11:22:33:44:55"]}
    host.plugin = plugin
    plugin._monitor = lambda: asyncio.sleep(0)
    await plugin.start()
    assert "nope here" in plugin.status() and len(plugin.problems) == 2
    web_t = plugin.targets["https_site_example"]
    for _ in range(3):
        web_t["name"] = f"http://127.0.0.1:{port}/ok"
        await asyncio.gather(*(plugin._probe(t) for t in plugin.targets.values()))
    plugin._publish()
    s = host.state["network"]["targets"]
    assert s["router"]["up"] and s["router"]["status"] == "up" and s["router"]["loss"] == 0
    assert s["https_site_example"]["up"] and s["https_site_example"]["failed"] == 0 and s["https_site_example"]["latency"] > 0

    web_t["name"] = f"http://127.0.0.1:{port}/boom"
    await plugin._probe(web_t)
    web_t["name"] = "http://127.0.0.1:1/closed"
    await plugin._probe(web_t)
    assert web_t["status"] == "up" and host.banners == []
    await plugin._probe(web_t)
    await plugin._probe(plugin.targets["router"])
    plugin._publish()
    s = host.state["network"]["targets"]
    assert s["https_site_example"]["status"] == "down" and s["https_site_example"]["failed"] == 3 and s["https_site_example"]["error"]
    assert "loss" not in s["https_site_example"] and "lost" not in s["https_site_example"]
    assert s["router"]["loss"] == 0 and s["router"]["lost"] == 0 and s["router"]["up"]
    assert host.banners == ["http://127.0.0.1:1/closed is down"]

    pings["router"] = None
    for _ in range(3):
        await plugin._probe(plugin.targets["router"])
    pings["router"] = 2.0
    for _ in range(2):
        await plugin._probe(plugin.targets["router"])
    assert host.banners[-2:] == ["router is down", "router is back up"]

    items = (await plugin.devices_route(None)).text
    assert '"value": "nas"' in items and '"value": "plug"' in items and "bad" not in items

    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as rx:
        rx.bind(("127.0.0.1", 0))
        rx.settimeout(2)
        plugin.devices["nas"]["port"] = rx.getsockname()[1]
        await plugin.wake("nas")
        assert rx.recvfrom(200)[0] == b"\xff" * 6 + bytes.fromhex("aabbccddeeff") * 16
    assert host.state["network"]["wol"]["nas"]["phase"] == "waiting" and host.state["network"]["wol"]["nas"]["waiting"]
    pings["nas"] = 1.0
    await until(lambda: host.state["network"]["wol"]["nas"]["phase"] == "awake")
    assert host.banners[-1] == "NAS is awake" and not host.state["network"]["wol"]["nas"]["waiting"]

    net.WAKE_TIMEOUT = 0.1
    del pings["nas"]
    await plugin.wake("nas")
    await until(lambda: host.state["network"]["wol"]["nas"]["phase"] == "timeout")

    plugin.devices["plug"]["broadcast"] = "127.0.0.1"
    await plugin.wake("plug")
    assert host.state["network"]["wol"]["plug"]["phase"] == "sent" and "plug" not in plugin.waits
    try:
        await plugin.wake("ghost")
    except ValueError:
        pass
    else:
        raise AssertionError("woke a ghost")

    host.deck = {"pages": [{"widgets": [
        {"type": "network.latency", "target": "10.0.0.5"}, {"type": "network.loss", "target": "router"},
        {"type": "network.latency", "target": "bad address"}, {"type": "network.monitor", "targets": ["nas.local", "10.0.0.5"]},
        {"type": "button", "actions": [{"do": "network.wake", "device": "Box", "mac": "AA:AA:AA:AA:AA:AA"},
                                       {"do": "network.wake", "device": "Worse", "mac": "nope"}]}]}]}
    await plugin.poll()
    assert plugin.config["targets"] == ["router", "https://site.example", "nope here", "10.0.0.5", "nas.local"]
    assert "10_0_0_5" in plugin.targets and "nas_local" in plugin.targets and "bad_address" not in plugin.targets
    assert host.state["network"]["names"][-2:] == ["10.0.0.5", "nas.local"]
    assert "box" in plugin.devices and "worse" not in plugin.devices and "box" in (await plugin.devices_route(None)).text
    assert "10.0.0.5" in (await plugin.targets_route(None)).text
    assert "box" not in plugin.config["devices"] and len(plugin.config["targets"]) == 5
    await plugin.poll()
    assert len(plugin.config["targets"]) == 5

    plugin.devices["box"]["broadcast"] = "127.0.0.1"
    await plugin.wake("Box", "AA:AA:AA:AA:AA:AA")
    assert host.state["network"]["wol"]["box"]["phase"] == "sent"
    try:
        await plugin.wake("Worse", "nope")
    except ValueError as e:
        assert "isn't valid" in str(e)
    else:
        raise AssertionError("woke a bad MAC")

    host.deck = {"pages": []}
    await plugin.poll()
    assert "box" not in plugin.devices and "box" not in host.state["network"]["wol"]
    assert plugin.config["targets"][-2:] == ["10.0.0.5", "nas.local"]

    calls = []

    async def counted(host, timeout=1):
        calls.append(host)
        return 1.0

    net.ping = counted
    net.power.asleep = True
    monitor = asyncio.create_task(net.Network._monitor(plugin))
    await asyncio.sleep(0.1)
    assert calls == [], "pinged while the PC shuts down"
    net.power.asleep = False
    await until(lambda: calls)
    monitor.cancel()

    await plugin.stop()
    await runner.cleanup()
    await host.http.close()


asyncio.run(main())
print("network: ok")

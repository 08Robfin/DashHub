import asyncio
import copy
import ipaddress
import re
import socket
import subprocess
import sys
import time

import aiohttp
from aiohttp import web

from dashhub import keyart, power
from dashhub.api import Plugin, action, field, preset
from dashhub.deck import all_actions
from dashhub.xdg import clean_env

FLAGS = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
PING_TIMEOUT = 1
HTTP_TIMEOUT = aiohttp.ClientTimeout(total=5)
WAKE_TIMEOUT = 120
WAKE_EVERY = 3
HOST = re.compile(r"[A-Za-z0-9:][A-Za-z0-9._:%-]*")
MAC = re.compile(r"[0-9A-Fa-f]{2}([:-])(?:[0-9A-Fa-f]{2}\1){4}[0-9A-Fa-f]{2}")
# a number after = or <, then a short unit and a space: "time=12ms", "temps=12 ms", "time<1ms", in any language
TIME = re.compile(r"[=<]\s*(\d+(?:[.,]\d+)?)\s?[^\W\d_]{1,4}(?=\s|$)")
SPEED = "https://speed.cloudflare.com"
SPEED_HEADERS = {"User-Agent": "DashHub speed test"}
SPEED_TIMEOUT = aiohttp.ClientTimeout(total=30)
# Each size runs only while the one before took under LONG_ENOUGH seconds, so a slow line moves little data.
DOWN_SIZES = (1_000_000, 10_000_000, 50_000_000)
UP_SIZES = (1_000_000, 10_000_000, 25_000_000)
LONG_ENOUGH = 2
SPEED_KEEP = 48
SPEED_EVERY = [["0", "network.never"], ["1", "network.every_hour"], ["6", "network.every_6_hours"], ["24", "network.every_day"]]


def slug(text):
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def parse_ping(output):
    m = TIME.search(output)
    return float(m[1].replace(",", ".")) if m else None


async def ping(host, timeout=PING_TIMEOUT):
    if sys.platform == "win32":
        cmd = ["ping", "-n", "1", "-w", str(timeout * 1000), host]
    elif sys.platform == "darwin":
        cmd = ["ping", "-c", "1", "-W", str(timeout * 1000), host]
    else:
        cmd = ["ping", "-c", "1", "-W", str(timeout), host]
    proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
                                                env=clean_env(), creationflags=FLAGS)
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout + 5)
    except asyncio.TimeoutError:
        proc.kill()
        return None
    except BaseException:  # stopped mid ping: end ping.exe with the server rather than leave it behind
        if proc.returncode is None:
            try:
                proc.kill()
            except ProcessLookupError:
                pass
        raise
    return parse_ping(out.decode("oem" if sys.platform == "win32" else "utf-8", errors="replace"))


def target(entry):
    if entry.startswith("https://") and len(entry) > 8:
        kind = "https"
    elif HOST.fullmatch(entry):
        kind = "icmp"
    else:
        raise ValueError("network.bad_target")
    extra = {"lost": 0, "loss": None} if kind == "icmp" else {"failed": 0, "error": None}
    return {"name": entry, "kind": kind, "status": "unknown", "up": False, "since": None, "latency": None,
            "avg": None, "history": [], "sent": 0, "streak": 0, **extra}


def observe(t, latency, window, down_after, up_after, error=None):
    t["history"] = (t["history"] + [latency])[-window:]
    t["streak"] = max(t["streak"], 0) + 1 if latency is not None else min(t["streak"], 0) - 1
    answered = [v for v in t["history"] if v is not None]
    t["latency"] = latency
    t["avg"] = round(sum(answered) / len(answered), 1) if answered else None
    t["sent"] = len(t["history"])
    if t["kind"] == "icmp":
        t["lost"] = t["sent"] - len(answered)
        t["loss"] = round(100 * t["lost"] / t["sent"], 1)
    else:
        t["failed"] = t["sent"] - len(answered)
        t["error"] = error or t["error"]
    before = t["status"]
    after = "up" if t["streak"] >= up_after else "down" if -t["streak"] >= down_after else before
    if after != before:
        t.update(status=after, up=after == "up", since=time.time())
        return before, after
    return None


def parse_device(line):
    words = line.split()
    if len(words) < 2 or len(words) > 5:
        raise ValueError("network.bad_device")
    if not MAC.fullmatch(words[1]):
        raise ValueError("network.bad_mac")
    broadcast, port, host = (words[2:] + ["255.255.255.255", "9", None][len(words) - 2:])[:3]
    try:
        ipaddress.IPv4Address(broadcast)
    except ValueError:
        raise ValueError("network.bad_device") from None
    if not port.isdigit() or not 0 < int(port) < 65536 or (host and not HOST.fullmatch(host)):
        raise ValueError("network.bad_device")
    return {"name": words[0], "mac": bytes.fromhex(re.sub("[:-]", "", words[1])), "broadcast": broadcast,
            "port": int(port), "host": host}


def mbps(size, seconds):
    return round(size * 8 / max(seconds, 1e-6) / 1e6, 1)


def deck_line(name, mac, host):
    line = f"{'-'.join(name.split())} {mac.strip()}"
    return f"{line} 255.255.255.255 9 {host.strip()}" if host and host.strip() else line


def magic(mac):
    return b"\xff" * 6 + mac * 16


def send_magic(d):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        s.sendto(magic(d["mac"]), (d["broadcast"], d["port"]))


ADDRESS = field("target", "network.address", kind="remote", url="/p/network/targets", custom=True)


class Network(Plugin):
    id = "network"
    scope = "network"
    system = True
    on_demand = True
    name = "network.name"
    description = "network.description"
    icon = "wifi"
    settings = [
        field("targets", "network.targets", kind="list", default=["1.1.1.1"], help="network.targets_help"),
        field("every", "network.every", kind="number", default=5),
        field("window", "network.window", kind="number", default=20, advanced=True, help="network.window_help"),
        field("down_after", "network.down_after", kind="number", default=3, advanced=True),
        field("up_after", "network.up_after", kind="number", default=2, advanced=True),
        field("devices", "network.devices", kind="list", default=[], help="network.devices_help"),
        field("speed_every", "network.speed_every", kind="select", default="0", choices=SPEED_EVERY, help="network.speed_every_help"),
    ]
    interval = 30
    presets = [
        preset("network.download_speed", "download", "value", label="network.download", icon="download", text="{system.net_down} Mb/s"),
        preset("network.upload_speed", "upload", "value", label="network.upload", icon="upload", text="{system.net_up} Mb/s"),
        preset("network.speed_history", "speed", "linechart", w=8, h=4, label="network.download_speed", icon="speed",
               path="network_speed.history", labelKey="time", valueKey="down", format="full", unit="Mb/s"),
    ]
    widgets = [
        dict(type="network.monitor", may=[], label="network.monitor", icon="pulse", w=4, h=4, fields=[
            field("targets", "network.addresses", kind="list", source="network.names", help="network.addresses_help")]),
        dict(type="network.latency", may=[], label="network.latency", icon="pulse", w=2, h=2, fields=[ADDRESS]),
        dict(type="network.loss", may=[], label="network.packet_loss", icon="wifi", w=2, h=2, fields=[ADDRESS]),
    ]

    stream_deck_support = {"network.monitor": "simple", "network.latency": "simple", "network.loss": "simple"}

    async def start(self):
        self.targets, self.devices, self.wol, self.waits, self.lines = {}, {}, {}, {}, []
        stored = await self.storage.get("speed", {})
        self.speed = {"down": None, "up": None, "ping": None, "at": None, "time": None, "error": None, "history": [], **stored, "running": False}
        self.tried, self.speed_task = self.speed["at"] or 0, None
        self._publish_speed()
        await self.configure()
        self.task = asyncio.create_task(self._monitor())
        self.speed_loop = asyncio.create_task(self._speed_loop())

    async def stop(self):
        for task in [self.task, self.speed_loop, self.speed_task, *self.waits.values()]:
            if task:
                task.cancel()

    async def configure(self):
        self.problems, targets, devices = [], {}, {}
        for entry in filter(None, map(str.strip, self.config.get("targets") or [])):
            try:
                targets[slug(entry)] = self.targets.get(slug(entry)) or target(entry)
            except ValueError as e:
                self.problems.append(self.t(e.args[0], line=entry))
        for line in filter(None, map(str.strip, self.config.get("devices") or [])):
            try:
                d = parse_device(line)
                devices[slug(d["name"])] = d
            except ValueError as e:
                self.problems.append(self.t(e.args[0], line=line))
        self.lines = self._wanted()[1]
        for line in self.lines:
            try:
                d = parse_device(line)
            except ValueError:
                continue
            devices.setdefault(slug(d["name"]), d)
        self.targets, self.devices = targets, devices
        self.wol = {k: self.wol.get(k) or {"name": d["name"], "phase": None, "waiting": False, "since": None}
                    for k, d in devices.items()}
        self._publish()

    def status(self):
        return (self.problems or [self.error])[0]

    def routes(self):
        return [("GET", "devices", self.devices_route), ("GET", "targets", self.targets_route)]

    async def targets_route(self, _):
        return web.json_response([{"value": t["name"], "label": t["name"], "icon": "wifi"} for t in self.targets.values()])

    def stream_deck(self, w, wide, high):
        known, kind, keys = (self.host.state.get("network") or {}).get("targets") or {}, w.get("type"), wide * high

        def face(x, loss=False):
            icmp, top = x["kind"] == "icmp", x["name"].removeprefix("https://")
            if loss:
                return keyart.big(f"{round(x.get('loss') or 0)} %" if icmp else str(x.get("failed") or 0), top, foot="" if icmp else self.t("network.failed", count="").strip(),
                                  fill=keyart.ALERT if (x.get("loss") if icmp else x.get("failed")) else None)
            return keyart.big("-" if x.get("latency") is None else str(round(x["latency"])), top, foot=self.t("network.ms", ms="").strip(),
                              fill=keyart.ALERT if x["status"] == "down" else None)

        if kind == "network.monitor":
            listed = [known[slug(n)] for n in w.get("targets") or [] if isinstance(n, str) and slug(n) in known] if w.get("targets") else list(known.values())
            listed = sorted(listed, key=lambda x: x["status"] != "down") if keys < len(listed) else listed
            return {"faces": [face(x) for x in listed[:keys]]} if listed else keyart.away("wifi")
        x = known.get(slug(str(w.get("target") or "")))
        if not x:
            return keyart.away("wifi")
        if kind == "network.loss":
            return {"faces": [face(x, True), face(x)][:keys]}
        trail = [v for v in x.get("history") or [] if v is not None]
        return {"faces": [face(x)], "body": {"t": "plot", "series": [trail]}} if keys > 1 and len(trail) > 1 else {"faces": [face(x)]}

    def _wanted(self):
        cfg, found, lines = self.host.deck or {"pages": []}, [], []
        for page in cfg.get("pages", []):
            for w in page.get("widgets", []):
                if str(w.get("type", "")).startswith("network."):
                    found += [w.get("target"), *(w.get("targets") or [])]
        for a in all_actions(cfg):
            if a.get("do") == "network.wake" and a.get("device") and a.get("mac"):
                lines.append(deck_line(a["device"], a["mac"], a.get("host")))
        return [x.strip() for x in dict.fromkeys(found) if isinstance(x, str) and x.strip()], sorted(set(lines))

    async def poll(self):
        found, lines = self._wanted()
        known = {slug(e) for e in self.config.get("targets") or []}
        new = []
        for x in found:
            try:
                target(x)
            except ValueError:
                continue
            if slug(x) not in known:
                known.add(slug(x))
                new.append(x)
        if new:
            await self.host.set_config(self.id, {"targets": [*(self.config.get("targets") or []), *new]})
        elif lines != self.lines:
            await self.configure()

    async def devices_route(self, _):
        return web.json_response([{"value": k, "label": d["name"], "icon": "power"} for k, d in self.devices.items()])

    def _num(self, key, default):
        return max(1, int(self.config.get(key) or default))

    def _publish(self):
        self.publish(copy.deepcopy({"targets": self.targets, "wol": self.wol, "names": [t["name"] for t in self.targets.values()]}))

    async def _monitor(self):
        while True:
            if power.asleep or power.session_ending():  # Windows shows an error box for a ping started while the session ends
                await asyncio.sleep(1)
                continue
            began = time.monotonic()
            try:
                await asyncio.gather(*(self._probe(t) for t in list(self.targets.values())))
                self.error = None
            except Exception as e:
                self.error = str(e) or type(e).__name__
            self._publish()
            await asyncio.sleep(max(1, self._num("every", 5) - (time.monotonic() - began)))

    async def _probe(self, t):
        error = None
        if t["kind"] == "icmp":
            latency = await ping(t["name"])
        else:
            latency, error = await self._fetch(t["name"])
        flip = observe(t, latency, self._num("window", 20), self._num("down_after", 3), self._num("up_after", 2), error)
        if flip and flip[1] == "down":
            self.record("alert", self.t("network.is_down", name=t["name"]), t.get("error") or "")
        elif flip == ("down", "up"):
            self.record("check", self.t("network.is_back", name=t["name"]))

    async def _fetch(self, url):
        began = time.perf_counter()
        try:
            async with self.http.head(url, timeout=HTTP_TIMEOUT) as r:
                if r.status >= 500:
                    return None, f"HTTP {r.status}"
        except (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError) as e:
            return None, str(e) or type(e).__name__
        return round((time.perf_counter() - began) * 1000, 1), None

    @action("wake", "network.wake_a_device", icon="power", short="network.wake_a_device", active="network.wol.{device|lower}.waiting",
            fields=[field("device", "network.device", kind="remote", url="/p/network/devices", custom=True, help="network.device_help"),
                    field("mac", "network.mac", help="network.mac_help"),
                    field("host", "network.host", help="network.host_help")])
    async def wake(self, device=None, mac=None, host=None):
        key = slug(device or "")
        if key not in self.devices:
            await self.configure()
        d = self.devices.get(key)
        if not d:
            if mac:
                line = deck_line(key, mac, host)
                try:
                    parse_device(line)
                except ValueError as e:
                    raise ValueError(self.t(e.args[0], line=line)) from None
            raise ValueError(self.t("network.pick_a_device"))
        if task := self.waits.pop(key, None):
            task.cancel()
        send_magic(d)
        self._phase(key, "sent")
        if d["host"]:
            self._phase(key, "waiting")
            self.waits[key] = asyncio.create_task(self._confirm(key, d))
        else:
            self.record("power", self.t("network.packet_sent", name=d["name"]))

    async def _confirm(self, key, d):
        end = time.monotonic() + WAKE_TIMEOUT
        while time.monotonic() < end:
            try:
                if not power.asleep and await ping(d["host"]) is not None:
                    self._phase(key, "awake")
                    self.record("check", self.t("network.is_awake", name=d["name"]))
                    return
            except OSError:
                pass
            await asyncio.sleep(WAKE_EVERY)
        self._phase(key, "timeout")
        self.record("alert", self.t("network.no_answer", name=d["name"], seconds=WAKE_TIMEOUT))

    def _phase(self, key, phase):
        if key in self.wol:
            self.wol[key] = {**self.wol[key], "phase": phase, "waiting": phase == "waiting", "since": time.time()}
            self._publish()

    def _publish_speed(self):
        self.publish(copy.deepcopy(self.speed), part="speed")

    def _speed_due(self, now):
        hours = int(self.config.get("speed_every") or 0)
        return hours > 0 and not self.speed["running"] and now - self.tried >= max(1, hours) * 3600

    async def _speed_loop(self):
        while True:
            await asyncio.sleep(60)
            if not power.asleep and self._speed_due(time.time()):
                self._start_speed(False)

    def _start_speed(self, manual):
        if self.speed["running"]:
            return
        self.tried = time.time()
        self.speed = {**self.speed, "running": True}
        self._publish_speed()
        self.speed_task = asyncio.create_task(self._speed_test(manual))

    async def _speed_test(self, manual):
        try:
            ping = await self._latency()
            down = await self._rate(DOWN_SIZES, False)
            up = await self._rate(UP_SIZES, True)
        except (aiohttp.ClientError, asyncio.TimeoutError, OSError):
            self.speed = {**self.speed, "running": False, "error": self.t("network.speed_test_failed")}
            if manual:
                self.notify(self.speed["error"])
        else:
            at = time.time()
            point = {"time": time.strftime("%Y-%m-%d %H:%M", time.localtime(at)), "down": down, "up": up, "ping": ping}
            self.speed = {**point, "at": at, "error": None, "history": (self.speed["history"] + [point])[-SPEED_KEEP:], "running": False}
            await self.storage.set("speed", {k: v for k, v in self.speed.items() if k != "running"})
        self._publish_speed()

    async def _latency(self):
        times = []
        for _ in range(5):
            began = time.perf_counter()
            async with self.http.get(f"{SPEED}/__down", params={"bytes": "0"}, headers=SPEED_HEADERS, timeout=HTTP_TIMEOUT) as r:
                r.raise_for_status()
                await r.read()
            times.append((time.perf_counter() - began) * 1000)
        return round(sorted(times)[len(times) // 2], 1)

    async def _transfer(self, size, upload):
        began = time.perf_counter()
        if upload:
            async with self.http.post(f"{SPEED}/__up", data=bytes(size), headers=SPEED_HEADERS, timeout=SPEED_TIMEOUT) as r:
                r.raise_for_status()
                await r.read()
            return size, time.perf_counter() - began
        got = 0
        async with self.http.get(f"{SPEED}/__down", params={"bytes": str(size)}, headers=SPEED_HEADERS, timeout=SPEED_TIMEOUT) as r:
            r.raise_for_status()
            async for chunk in r.content.iter_chunked(65536):
                got += len(chunk)
        return got, time.perf_counter() - began

    async def _rate(self, sizes, upload):
        for size in sizes:
            moved, seconds = await self._transfer(size, upload)
            if seconds >= LONG_ENOUGH:
                break
        return mbps(moved, seconds)

    @action("speedtest", "network.test_the_connection_speed", icon="speed", short="network.speed_test", active="network_speed.running")
    async def speedtest(self):
        self._start_speed(True)

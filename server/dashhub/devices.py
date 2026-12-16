"""The screens of one DashHub, in one list: Cast displays, browsers, Android phones and the Stream Deck.

A server and each PC linked to it keep their own screens. The server gathers every list so that the server's editor
and, when the server allows it, each linked PC can show which device is paired where and which PCs it may control.

A device is named by its kind and its address on the DashHub it is paired to: `c:<ip>` for a Cast display,
`a:<id>` for an Android phone, `b:<ip>` for a browser, `s:<serial>` for a Stream Deck. On the server a device of a
linked PC becomes `<pc id>/<device>`.
"""

import contextvars
import re

from .paths import read_json, write_json

# The device whose press is being run, so that an action meant for a linked PC can check that this device may control it.
acting = contextvars.ContextVar("dashhub_acting_device", default=None)
# The machine a press is meant for, from its widget or its page: "server", "pc:<id>", or None to run as usual.
aim = contextvars.ContextVar("dashhub_aimed_machine", default=None)
MACHINE = re.compile(r"server|pc:[0-9a-f]{8}")
# A page or a widget may also aim at "profile": the machine whose app chose the screen's profile.
TARGET = re.compile(r"server|profile|pc:[0-9a-f]{8}")

KINDS = ("cast", "android", "browser", "streamdeck")
DEVICE = re.compile(r"[cabs]:[\w.:%-]{1,80}")
KEY = re.compile(r"(?:[0-9a-f]{8}/)?[cabs]:[\w.:%-]{1,80}")
MAX = 120


def for_ip(app, ip):
    """The device behind one address on this DashHub, or None for the PC itself and unknown addresses."""
    settings = app.get("settings") or {}
    if not ip or ip in ("127.0.0.1", "::1"):
        return None
    if any(c.get("ip") == ip for c in settings.get("casts") or []):
        return f"c:{ip}"
    companion = app.get("companion")
    uid = companion.wifi_devices().get(ip) if companion else None
    if uid:
        return f"a:{uid}"
    return f"b:{ip}"


def listed(app):
    """The screens paired to this DashHub, as the device lists show them."""
    settings = app["settings"]
    out = []
    for cast in settings.get("casts") or []:
        if isinstance(cast, dict) and cast.get("ip"):
            keeper = (app.get("casts") or {}).get(cast["ip"])
            out.append({"id": f"c:{cast['ip']}", "kind": "cast", "name": cast.get("name") or cast["ip"],
                        "can": "control" if cast.get("commands") is not False else "view",
                        "online": getattr(keeper, "phase", None) == "showing" if keeper else None})
    companion = app.get("companion")
    phones = {}
    if companion:
        for uid in list(companion.devices):
            try:
                view = companion.view(uid, clients=settings.get("clients") or [])
            except (KeyError, TypeError):
                continue
            phones[view.get("address")] = uid
            out.append({"id": f"a:{uid}", "kind": "android", "name": view.get("name") or "Android",
                        "can": view["screen"].get("can", "view"), "online": bool(view.get("online"))})
    for client in settings.get("clients") or []:
        if isinstance(client, dict) and client.get("ip") and client["ip"] not in phones:
            out.append({"id": f"b:{client['ip']}", "kind": "browser", "name": client.get("name") or client["ip"],
                        "can": client.get("can") or "view", "online": None})
    decks = app.get("streamdeck")
    info = getattr(decks, "info", None) if decks else None
    if isinstance(info, dict) and info.get("serial"):
        out.append({"id": f"s:{info['serial']}", "kind": "streamdeck", "name": info.get("name") or "Stream Deck",
                    "can": "control", "online": True})
    return out[:MAX]


def clean_list(devices):
    """A device list a linked PC sent, kept to what the lists show."""
    out = []
    for d in devices if isinstance(devices, list) else []:
        if not isinstance(d, dict) or not DEVICE.fullmatch(str(d.get("id") or "")):
            continue
        kind = d.get("kind") if d.get("kind") in KINDS else "browser"
        out.append({"id": d["id"], "kind": kind, "name": str(d.get("name") or d["id"])[:80],
                    "can": d.get("can") if d.get("can") in ("view", "control") else "view",
                    "online": d["online"] if isinstance(d.get("online"), bool) else None,
                    **({"pages": d["pages"]} if d.get("pages") in ("server", "pc") else {})})
        if len(out) >= MAX:
            break
    return out


class Rules:
    """Which linked PCs each device may control. A device may control every PC unless a rule says it may not."""

    def __init__(self, path):
        self.path = path
        stored = read_json(path, {})
        self.rules = {k: {c: False for c, v in v.items() if v is False}
                      for k, v in (stored if isinstance(stored, dict) else {}).items() if isinstance(v, dict) and KEY.fullmatch(k)}

    def allowed(self, device, cid):
        return device is None or self.rules.get(device, {}).get(cid) is not False

    def set(self, device, cid, allow):
        if not KEY.fullmatch(str(device or "")) or not re.fullmatch(r"[0-9a-f]{8}", str(cid or "")):
            raise ValueError("device")
        denied = self.rules.setdefault(device, {})
        if allow:
            denied.pop(cid, None)
        else:
            denied[cid] = False
        if not denied:
            self.rules.pop(device, None)
        write_json(self.path, self.rules)

    def forget_pc(self, cid):
        """A PC that is removed takes its devices and the rules about it with it."""
        changed = False
        for device in list(self.rules):
            if device.startswith(cid + "/"):
                del self.rules[device]
                changed = True
            elif cid in self.rules[device]:
                del self.rules[device][cid]
                changed = True
                if not self.rules[device]:
                    del self.rules[device]
        if changed:
            write_json(self.path, self.rules)

    def denied(self):
        return {device: sorted(pcs) for device, pcs in self.rules.items()}


class Partners:
    """The linked PC each screen of the server stands beside: what "Auto" means on the pages it shows."""

    def __init__(self, path):
        self.path = path
        stored = read_json(path, {})
        self.map = {k: v for k, v in (stored if isinstance(stored, dict) else {}).items()
                    if DEVICE.fullmatch(k) and isinstance(v, str) and re.fullmatch(r"[0-9a-f]{8}", v)}

    def get(self, device):
        return self.map.get(device) if device else None

    def set(self, device, cid):
        if not DEVICE.fullmatch(str(device or "")) or (cid and not re.fullmatch(r"[0-9a-f]{8}", str(cid))):
            raise ValueError("device")
        if cid:
            self.map[device] = cid
        else:
            self.map.pop(device, None)
        write_json(self.path, self.map)

    def forget_pc(self, cid):
        if cid in self.map.values():
            self.map = {k: v for k, v in self.map.items() if v != cid}
            write_json(self.path, self.map)


def set_can(app, device, can):
    """What one screen of this DashHub may do: see only, or also press. Returns False for a device that is not here."""
    if can not in ("view", "control"):
        raise ValueError("can")
    from .paths import save_settings

    settings = app["settings"]
    kind, _, key = str(device or "").partition(":")
    ip = None
    if kind == "c" and any(c.get("ip") == key for c in settings.get("casts") or []):
        casts = [{**c, "commands": can == "control"} if c.get("ip") == key else c for c in settings["casts"]]
        settings["casts"] = save_settings({"casts": casts})["casts"]
        ip = key
    elif kind == "b" and any(c.get("ip") == key for c in settings.get("clients") or []):
        clients = [{**c, "can": can} if c.get("ip") == key else c for c in settings["clients"]]
        settings["clients"] = save_settings({"clients": clients})["clients"]
        ip = key
    elif kind == "a" and app.get("companion") and key in app["companion"].devices:
        companion = app["companion"]
        client = companion.browser_client(key, settings.get("clients") or [])
        if client is not None:
            clients = [{**c, "can": can} if c is client else c for c in settings["clients"]]
            settings["clients"] = save_settings({"clients": clients})["clients"]
        else:
            companion.patch(key, None, {"can": can})
        ip = companion.view(key, clients=settings.get("clients") or []).get("address")
    else:
        return False
    host = app.get("host")
    if host and ip:
        host.publish("state", dict(host.state), {ip})
        host.publish("deck", host.deck, {ip})
        host.publish("manifest", {}, {ip})
    return True

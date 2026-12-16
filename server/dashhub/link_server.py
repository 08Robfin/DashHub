"""The PCs linked to a DashHub server.

A PC pairs once with a one-time code the owner creates in the server's editor. From then on it keeps a mutually
authenticated TLS connection open to the server. Each linked PC shows up in the editor as an extension of its own,
`pc-<id>`, whose actions are the ones the PC agreed to run. When a widget or an automation runs one of them, the
server sends it over that connection and waits for the PC's answer. Nothing is ever queued: when the PC is off the
action fails at once, the history says so, and it is never run later."""

import asyncio
import contextlib
import datetime
import hashlib
import hmac
import json
import re
import secrets
import time
from collections import deque
from urllib.parse import quote, urlsplit

from aiohttp import WSMsgType, web

from . import devices, i18n, permissions, pki
from .admin_auth import CODE_ALPHABET, Limits
from .api import Plugin
from .paths import read_json, write_json

CODE_MINUTES = 10
ANSWER_SECONDS = 15
CHOICES_SECONDS = 8
NAME = re.compile(r"[^\w .'()-]+", re.UNICODE)
ICON = re.compile(r"[a-z0-9-]{1,40}")
CLIENT_ID = re.compile(r"[0-9a-f]{8}")
MAX_ACTIONS = 400
MAX_PRESS = 50
READINGS_DELAY = 0.3
OVERVIEW_EVERY = 3.0
# Settings a PC can edit for the server as they are. Others read this PC's own pages, apps or state, so they stay on the server.
SHARED_KINDS = {"text", "textarea", "number", "bool", "select", "variant", "range", "secret", "entries", "icon", "multi"}
LOCAL_LINK = re.compile(r"https?://(localhost|127\.0\.0\.1)\b")
PLUGIN_KEYS = ("id", "name", "icon", "description", "builtin", "enabled", "status", "status_level", "status_field", "version",
               "setup_help", "adds", "credits", "settings", "config", "secrets_set")


class RemoteError(RuntimeError):
    """What a screen and the automation history say when a linked PC can't run an action."""


def _name(value, fallback="PC"):
    text = NAME.sub("", str(value or "")).strip()[:40]
    return text or fallback


def _code():
    raw = "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
    return f"{raw[:4]}-{raw[4:]}"


def _digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def _field(field):
    """A field of a remote action, kept to the keys the editor knows."""
    if not isinstance(field, dict) or not isinstance(field.get("key"), str):
        return None
    keep = ("key", "label", "kind", "default", "help", "placeholder", "min", "max", "step", "multi", "unit", "choices", "advanced",
            "fields", "plus", "minus", "zero", "url", "suggest", "showIf", "hideIf")
    out = {k: field[k] for k in keep if k in field}
    out.setdefault("kind", "text")
    out.setdefault("label", out["key"])
    # The server's manifest and the catalogue sent to the other PCs unpack these: one PC's odd shape must not break them for all.
    if "choices" in out:
        out["choices"] = [c for c in out["choices"] if isinstance(c, list) and c] if isinstance(out["choices"], list) else []
    if isinstance(out.get("fields"), list):
        out["fields"] = [f for f in map(_field, out["fields"]) if f]
    else:
        out.pop("fields", None)
    return out


def clean_catalog(items):
    out = []
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict) or not isinstance(item.get("id"), str) or "." not in item["id"] or len(item["id"]) > 80:
            continue
        right = item.get("right") if item.get("right") in permissions.RIGHTS else permissions.right_for(item["id"])
        if right is None:
            continue
        out.append({"id": item["id"], "label": str(item.get("label") or item["id"])[:120], "right": right,
                    "group": str(item.get("group") or "")[:60], "icon": item["icon"] if ICON.fullmatch(str(item.get("icon") or "")) else None,
                    "short": str(item["short"])[:60] if item.get("short") else None,
                    "active": str(item["active"])[:120] if item.get("active") else None, "select": bool(item.get("select")),
                    "fields": [f for f in map(_field, item.get("fields") or []) if f]})
        if len(out) >= MAX_ACTIONS:
            break
    return out


def clean_levels(items):
    out = []
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict) or not isinstance(item.get("id"), str) or "." not in item["id"] or len(item["id"]) > 80:
            continue
        right = permissions.right_for(item["id"])
        if right is None:
            continue
        text = lambda key: str(item[key])[:120] if isinstance(item.get(key), str) and item[key] else None  # noqa: E731
        out.append({"id": item["id"], "label": str(item.get("label") or item["id"])[:120], "right": right,
                    "icon": item["icon"] if ICON.fullmatch(str(item.get("icon") or "")) else None,
                    "value": text("value"), "muted": text("muted"), "tap": text("tap"), "fields": [f for f in map(_field, item.get("fields") or []) if f]})
        if len(out) >= MAX_ACTIONS:
            break
    return out


class RemotePC(Plugin):
    """One linked PC, as the editor and the screens see it."""

    icon = "monitor"
    category = "pcs"
    description = "core.linked_pc_description"

    def __init__(self, host, hub, cid):
        super().__init__(host, None)
        self.hub, self.cid = hub, cid
        self.id = f"pc-{cid}"
        self.builtin = True
        self.config = {}

    @property
    def name(self):
        return self.hub.clients.get(self.cid, {}).get("name") or "PC"

    def status(self):
        return None if self.hub.online(self.cid) else i18n.t("core.pc_is_offline", name=self.name)

    def declared(self, kind):
        found = self.hub.remote_actions(self.cid) if kind == "action" else self.hub.remote_levels(self.cid) if kind == "control" else []
        return {item["id"]: (meta, fn) for item, meta, fn in found}

    def redact(self, key, value):
        if not isinstance(value, dict):
            return value
        return {k: value[k] for k in ("online", "name", "pending", "state") if k in value}


class _Forward:
    """What the server shows, as one linked PC's screens need it: the pages, the readings and the banners.
    It sits with the screens of the server, so the extensions keep their readings fresh while a PC shows them."""

    ip = "link"
    editing = False

    def __init__(self, hub, cid):
        self.hub, self.cid = hub, cid
        self.readings = {}
        self.timer = None

    @property
    def idle(self):
        return not self.hub.watching.get(self.cid, True)

    def put_nowait(self, item):
        event, data = item
        if event == "state" and isinstance(data, dict) and not self.idle:
            private = self.hub.host.private_state_ids
            self.readings.update({k: v for k, v in data.items() if k.partition("_")[0] not in private})
            if self.timer is None and self.readings:
                self.timer = asyncio.get_running_loop().call_later(READINGS_DELAY, self.flush)
        elif event in ("deck", "manifest"):
            self.hub.send_mirror(self.cid)
            self.hub.send_actions(self.cid)
        elif event == "notify" and isinstance(data, dict):
            self.hub.send(self.cid, {"t": "notify", "item": data})

    def flush(self):
        self.timer = None
        readings, self.readings = self.readings, {}
        if readings:
            self.hub.send(self.cid, {"t": "readings", "data": readings})

    def close(self):
        if self.timer is not None:
            self.timer.cancel()
            self.timer = None


class LinkHub:
    def __init__(self, app, folder):
        self.app, self.host = app, app["host"]
        self.folder = folder
        self.path = folder / "clients.json"
        stored = read_json(self.path, {})
        self.clients = stored if isinstance(stored, dict) else {}
        self.codes = {}
        self.sockets = {}
        self.pending = {}
        self.log = deque(maxlen=200)
        self.limits = Limits()
        self.authority = None
        self.rules = devices.Rules(folder / "device_rules.json")
        self.partners = devices.Partners(folder / "screen_pcs.json")
        self.forwards = {}
        # Whether each PC has a screen open (old PCs never say: they count as looking), and what each PC was told last.
        self.watching = {}
        self.told = {}
        self.overviews = {}
        self.mirrors = {}
        self.catalogs = {}
        self.loop_task = None

    # Storage and state

    def save(self):
        write_json(self.path, self.clients)

    def online(self, cid):
        return cid in self.sockets

    def publish(self, cid):
        client = self.clients.get(cid)
        pid = f"pc-{cid}"
        if not client:
            self.host.set_state(pid, None)
            return
        self.host.set_state(pid, {"online": self.online(cid), "name": client.get("name"), "os": client.get("os"),
                                  "lastSeen": client.get("lastSeen"), "pending": client.get("pending"),
                                  "permissions": permissions.clean(client.get("permissions")),
                                  "preset": permissions.preset_of(client.get("permissions")), "state": client.get("state") or {}})

    async def start(self):
        for cid in list(self.clients):
            self.clients[cid].pop("pending", None)
            await self._add_plugin(cid)
        self.host.publish("manifest", {})
        self.loop_task = asyncio.get_running_loop().create_task(self._overview_loop())

    async def stop(self):
        if self.loop_task is not None:
            self.loop_task.cancel()
            self.loop_task = None
        for cid in list(self.forwards):
            self._drop_forward(cid)
        for ws in list(self.sockets.values()):
            with contextlib.suppress(Exception):
                await ws.close(code=1012, message=b"restart")
        for future in self.pending.values():
            if not future.done():
                future.cancel()

    async def _add_plugin(self, cid):
        pid = f"pc-{cid}"
        old = self.host.plugins.get(pid)
        if old:
            await self.host._stop(old)
        plugin = RemotePC(self.host, self, cid)
        self.host.plugins[pid] = plugin
        await self.host._start(plugin)
        self.publish(cid)

    async def _refresh_actions(self, cid):
        pid = f"pc-{cid}"
        for registry, found in ((self.host.actions, self.remote_actions(cid)), (self.host.controls, self.remote_levels(cid))):
            for key in [k for k in registry if k.startswith(pid + ".")]:
                del registry[key]
            for item, meta, fn in found:
                registry[f"{pid}.{item['id']}"] = (meta, fn)
        self.host.publish("manifest", {})

    def remote_actions(self, cid):
        """The actions of one PC as the host registers them: each one sends the request to the PC."""
        client = self.clients.get(cid) or {}
        rights = permissions.clean(client.get("permissions"))
        pid = f"pc-{cid}"
        out = []
        for item in client.get("catalog") or []:
            fields = []
            for f in item["fields"]:
                f = dict(f)
                if f.get("kind") == "remote" and isinstance(f.get("url"), str):
                    f["url"] = f"/api/admin/server/pcs/{cid}/choices?u={quote(f['url'], safe='')}"
                fields.append(f)
            label = f"{client.get('name') or 'PC'} · {item['label']}"
            meta = {"kind": "action", "id": item["id"], "label": label, "fields": fields, "icon": item.get("icon"),
                    "short": item.get("short"), "iconOn": None, "select": item.get("select", False),
                    "active": f"{pid}.state.{item['active']}" if item.get("active") else None,
                    "hidden": not rights.get(item["right"], False), "right": item["right"], "target": pid}

            def run(_do=item["id"], **params):
                return self.relay(cid, _do, params)

            out.append((item, meta, run))
        return out

    def remote_levels(self, cid):
        """The levels of one PC as the host registers them: setting one asks the PC, which checks its rights."""
        client = self.clients.get(cid) or {}
        rights = permissions.clean(client.get("permissions"))
        pid = f"pc-{cid}"
        out = []
        for item in client.get("levels") or []:
            meta = {"kind": "control", "id": item["id"], "label": f"{client.get('name') or 'PC'} · {item['label']}", "fields": item["fields"],
                    "icon": item.get("icon"), "hidden": not rights.get(item["right"], False), "target": pid,
                    "value": f"{pid}.state.{item['value']}" if item.get("value") else None,
                    "muted": f"{pid}.state.{item['muted']}" if item.get("muted") else None,
                    "tap": f"{pid}.{item['tap']}" if item.get("tap") else None}

            async def set_level(value, _id=item["id"], **params):
                await self.relay(cid, "link.control", {"control": _id, "value": value, "widget": params})

            out.append((item, meta, set_level))
        return out

    async def remove(self, cid, *, notify=True):
        client = self.clients.pop(cid, None)
        if not client:
            return False
        self.save()
        self.rules.forget_pc(cid)
        self.partners.forget_pc(cid)
        self._drop_forward(cid)
        ws = self.sockets.pop(cid, None)
        if ws is not None:
            if notify:
                await ws.send_json({"t": "revoked"})
            await ws.close()
        plugin = self.host.plugins.pop(f"pc-{cid}", None)
        if plugin:
            await self.host._stop(plugin)
        self.host.set_state(f"pc-{cid}", None)
        self.host.publish("manifest", {})
        self._note(cid, client.get("name"), "", "removed")
        return True

    def rename(self, cid, name):
        if cid not in self.clients:
            return False
        self.clients[cid]["name"] = _name(name, self.clients[cid].get("name") or "PC")
        self.save()
        self.publish(cid)
        asyncio.get_running_loop().create_task(self._refresh_actions(cid))
        return True

    def summary(self):
        out = []
        for cid, client in self.clients.items():
            rights = permissions.clean(client.get("permissions"))
            catalog = client.get("catalog") or []
            out.append({"id": cid, "plugin": f"pc-{cid}", "name": client.get("name"), "os": client.get("os"), "online": self.online(cid),
                        "lastSeen": client.get("lastSeen"), "paired": client.get("paired"), "version": client.get("version"),
                        "permissions": rights, "preset": permissions.preset_of(rights), "commands": client.get("commands") or [],
                        "pending": client.get("pending"), "actions": len(catalog),
                        "allowed": sum(1 for item in catalog if rights.get(item["right"])),
                        "grants": permissions.clean_grants(client.get("grants")), "pages": client.get("pages") or "server",
                        "devices": client.get("devices") or []})
        return sorted(out, key=lambda c: (not c["online"], (c["name"] or "").lower()))

    def _note(self, cid, name, do, result, detail=""):
        self.log.appendleft({"at": time.time(), "pc": cid, "name": name or "PC", "do": do, "result": result, "detail": str(detail)[:200]})

    # Pairing

    def new_code(self, grants=None):
        """A one-time code, with what the PC that uses it may do here, chosen when the link is made."""
        now = time.time()
        self.codes = {k: v for k, v in self.codes.items() if v[0] > now}
        code = _code()
        self.codes[_digest(code)] = (now + CODE_MINUTES * 60, permissions.clean_grants(grants))
        return code, now + CODE_MINUTES * 60

    def take_code(self, code):
        """The grants the code was made with, or None for a wrong or expired code."""
        given = str(code or "").strip().upper().replace(" ", "")
        if len(given) == 8:
            given = f"{given[:4]}-{given[4:]}"
        now = time.time()
        for key, (expires, grants) in list(self.codes.items()):
            if expires <= now:
                self.codes.pop(key, None)
            elif hmac.compare_digest(key, _digest(given)):
                self.codes.pop(key, None)
                return grants
        return None

    def pair(self, code, name, os_name, csr):
        cid = secrets.token_hex(4)
        while cid in self.clients:
            cid = secrets.token_hex(4)
        cert, fp = self.authority.sign_request(csr, cid)
        grants = self.take_code(code)
        if grants is None:
            raise PermissionError("code")
        self.clients[cid] = {"name": _name(name), "os": str(os_name or "")[:20], "fingerprint": fp, "paired": time.time(),
                             "lastSeen": None, "catalog": [], "permissions": permissions.clean({}), "commands": [], "state": {},
                             "grants": grants, "devices": []}
        self.save()
        self._note(cid, self.clients[cid]["name"], "", "paired")
        return cid, cert

    def client_for(self, fp):
        return next((cid for cid, c in self.clients.items() if fp and hmac.compare_digest(c.get("fingerprint", ""), fp)), None)

    # The connection with each PC

    async def serve(self, req, cid):
        ws = web.WebSocketResponse(heartbeat=20, max_msg_size=4_000_000)
        await ws.prepare(req)
        old = self.sockets.get(cid)
        if old is not None:
            await old.close()
        self.sockets[cid] = ws
        client = self.clients[cid]
        client["lastSeen"] = time.time()
        print(f"Linked PC {client.get('name')} connected.", flush=True)
        try:
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    continue
                try:
                    data = msg.json()
                except ValueError:
                    continue
                if isinstance(data, dict):
                    await self._received(cid, data)
        finally:
            if self.sockets.get(cid) is ws:
                del self.sockets[cid]
                self._drop_forward(cid)
                self.watching.pop(cid, None)
                self.told.pop(cid, None)
                self.tell_watched()
                if cid in self.clients:
                    self.clients[cid]["lastSeen"] = time.time()
                    self.save()
                    self.publish(cid)
                    self.host.publish("manifest", {})
                    print(f"Linked PC {self.clients[cid].get('name')} went offline.", flush=True)
            for rid, future in list(self.pending.items()):
                if getattr(future, "cid", None) == cid and not future.done():
                    future.set_exception(RemoteError(i18n.t("core.pc_went_offline", name=client.get("name") or "PC")))
        return ws

    async def _received(self, cid, data):
        client = self.clients.get(cid)
        if client is None:
            return
        kind = data.get("t")
        client["lastSeen"] = time.time()
        if kind == "hello":
            client["name"] = _name(data.get("name"), client.get("name") or "PC")
            client["os"] = str(data.get("os") or client.get("os") or "")[:20]
            client["version"] = str(data.get("version") or "")[:30]
            client["pages"] = data.get("pages") if data.get("pages") in ("server", "pc") else "server"
        if kind in ("hello", "devices") and "devices" in data:
            client["devices"] = devices.clean_list(data.get("devices"))
            if kind == "devices":
                self.save()
        if kind == "bye":  # the PC unlinked itself
            asyncio.get_running_loop().create_task(self.remove(cid, notify=False))
            return
        if kind == "watching":
            on = data.get("on") is True
            if on and not self.watching.get(cid, True):
                self._send_readings(cid)
            self.watching[cid] = on
            self.host.kick()
            self.tell_watched()
            return
        if kind in ("press", "control", "fetch", "manage", "deck", "automation", "plugins"):
            asyncio.get_running_loop().create_task(self._answer(cid, data))
            return
        if kind in ("hello", "catalog") and "catalog" in data:
            client["catalog"] = clean_catalog(data.get("catalog"))
        if kind in ("hello", "permissions") and "levels" in data:
            client["levels"] = clean_levels(data.get("levels"))
        if kind in ("hello", "permissions") and "permissions" in data:
            client["permissions"] = permissions.clean(data.get("permissions"))
            client["commands"] = [_name(c, "") for c in data.get("commands") or [] if _name(c, "")][:50]
        if kind in ("hello", "state", "permissions"):
            shared = data.get("state") if isinstance(data.get("state"), dict) else client.get("state") or {}
            client["state"] = permissions.shared_state(shared) if client["permissions"].get("status") else {}
        if kind in ("hello", "pending"):
            pending = data.get("pending")
            client["pending"] = pending if isinstance(pending, dict) and isinstance(pending.get("what"), str) else None
        if kind == "result":
            future = self.pending.pop(str(data.get("id")), None)
            if future and not future.done():
                future.set_result(data)
            return
        if kind == "choices":
            future = self.pending.pop(str(data.get("id")), None)
            if future and not future.done():
                future.set_result(data)
            return
        if kind in ("hello", "catalog", "permissions"):
            self.save()
            await self._refresh_actions(cid)
        self.publish(cid)
        if kind == "hello":
            self._start_forward(cid)

    async def _ask(self, cid, message, timeout):
        ws = self.sockets.get(cid)
        if ws is None:
            raise ConnectionError
        rid = secrets.token_hex(6)
        future = asyncio.get_running_loop().create_future()
        future.cid = cid
        self.pending[rid] = future
        try:
            await ws.send_json({**message, "id": rid})
            async with asyncio.timeout(timeout):
                return await future
        finally:
            self.pending.pop(rid, None)

    async def relay(self, cid, do, params):
        client = self.clients.get(cid)
        name = (client or {}).get("name") or "PC"
        label = next((item["label"] for item in (client or {}).get("catalog") or [] if item["id"] == do), do)
        if client is None:
            raise RemoteError(i18n.t("core.pc_not_linked"))
        device = devices.acting.get()
        if not self.rules.allowed(device, cid):
            self._note(cid, name, do, "refused_device", self.device_name(device))
            raise RemoteError(i18n.t("core.device_may_not_control", device=self.device_name(device), name=name))
        if not self.online(cid):
            self._note(cid, name, do, "offline")
            raise RemoteError(i18n.t("core.pc_offline_not_replayed", name=name))
        if not permissions.allowed(client.get("permissions"), do, params):
            self._note(cid, name, do, "refused")
            raise RemoteError(i18n.t("core.pc_refused_action", name=name, action=label))
        try:
            answer = await self._ask(cid, {"t": "run", "do": do, "params": params}, ANSWER_SECONDS)
        except (ConnectionError, ConnectionResetError):
            self._note(cid, name, do, "offline")
            raise RemoteError(i18n.t("core.pc_offline_not_replayed", name=name)) from None
        except TimeoutError:
            self._note(cid, name, do, "timeout")
            raise RemoteError(i18n.t("core.pc_did_not_answer", name=name)) from None
        errors = [str(e)[:300] for e in answer.get("errors") or []]
        if answer.get("refused"):
            self._note(cid, name, do, "refused")
            raise RemoteError(i18n.t("core.pc_refused_action", name=name, action=label))
        self._note(cid, name, do, "failed" if errors else "ok", "; ".join(errors))
        if errors:
            raise RemoteError(f"{name}: " + "; ".join(errors))
        return {"client": [c for c in answer.get("client") or [] if isinstance(c, dict) and c.get("type") in ("toast", "open")], "errors": []}

    async def choices(self, cid, url):
        client = self.clients.get(cid)
        if client is None or not url.startswith("/p/") or ".." in url:
            raise web.HTTPNotFound()
        plugin = url.split("/")[2]
        rights = permissions.clean(client.get("permissions"))
        if not any(item["id"].startswith(plugin + ".") and rights.get(item["right"]) for item in client.get("catalog") or []):
            raise web.HTTPForbidden()
        if not self.online(cid):
            raise web.HTTPServiceUnavailable(text=i18n.t("core.pc_is_offline", name=client.get("name") or "PC"))
        try:
            answer = await self._ask(cid, {"t": "choices", "url": url}, CHOICES_SECONDS)
        except (ConnectionError, TimeoutError):
            raise web.HTTPServiceUnavailable(text=i18n.t("core.pc_did_not_answer", name=client.get("name") or "PC")) from None
        return answer.get("data")


    # What each linked PC receives besides the actions it runs: the server's pages for its screens, the readings
    # those pages need, and the list of every device of the setup.

    def send(self, cid, message):
        ws = self.sockets.get(cid)
        if ws is None or ws.closed:
            return
        task = asyncio.get_running_loop().create_task(ws.send_json(message))
        task.add_done_callback(lambda t: t.cancelled() or t.exception())

    def mirror_message(self, cid):
        client = self.clients.get(cid) or {}
        if not permissions.clean_grants(client.get("grants"))["show"]:
            return {"t": "mirror", "deck": None}
        host = self.host
        return {"t": "mirror", "deck": host.deck,
                "enabled": sorted(pid for pid, plugin in host.plugins.items() if host.enabled(plugin)),
                "actions": sorted(host.actions), "controls": sorted(host.controls)}

    def send_mirror(self, cid):
        message = self.mirror_message(cid)
        if self.mirrors.get(cid) != message:
            self.mirrors[cid] = message
            self.send(cid, message)

    def actions_message(self, cid):
        """For a PC that edits the server's pages: the actions it may pick there, labelled as the server's editor shows
        them (the PC's own come from its own catalogue), and the server's time zone for the schedules."""
        from .automations import clock_state
        from .host import Host

        grants = permissions.clean_grants((self.clients.get(cid) or {}).get("grants"))
        if not (grants["show"] and grants["edit"]):
            return {"t": "actions", "groups": [], "zone": None}
        groups = []
        for plugin in self.host.plugins.values():
            if plugin.id == f"pc-{cid}" or not self.host.enabled(plugin):
                continue
            loc = plugin.folder / "locales" if plugin.folder else None
            found = [{**Host._meta(meta, loc), "id": f"{plugin.id}.{key}"} for key, (meta, _) in plugin.declared("action").items() if not meta.get("hidden")]
            if found:
                groups.append({"id": plugin.id, "name": i18n.t(plugin.name, loc), "icon": plugin.icon, "actions": found})
        clock = clock_state(datetime.datetime.now())
        return {"t": "actions", "groups": groups, "zone": {"zone": clock["zone"], "utc": clock["utc"]}}

    def send_actions(self, cid):
        message = self.actions_message(cid)
        if self.catalogs.get(cid) != message:
            self.catalogs[cid] = message
            self.send(cid, message)

    def _start_forward(self, cid):
        self._drop_forward(cid)
        forward = _Forward(self, cid)
        self.forwards[cid] = forward
        self.host.clients.add(forward)
        self.send_mirror(cid)
        self.send_actions(cid)
        self._send_readings(cid)
        self.overviews.pop(cid, None)
        self.send_overview(cid)
        self.told.pop(cid, None)
        self.tell_watched()

    def _send_readings(self, cid):
        private = self.host.private_state_ids
        self.send(cid, {"t": "readings", "data": {k: v for k, v in self.host.state.items() if k.partition("_")[0] not in private}})

    def tell_watched(self):
        """Tell each PC whether a screen anywhere looks at the readings, so an unwatched PC rests instead of polling for nobody."""
        on = any(getattr(c, "ip", None) != "link" for c in self.host.clients) or any(self.watching.get(cid, True) for cid in self.sockets)
        for cid in list(self.sockets):
            if self.told.get(cid) != on:
                self.told[cid] = on
                self.send(cid, {"t": "watched", "on": on})

    def _drop_forward(self, cid):
        forward = self.forwards.pop(cid, None)
        if forward is not None:
            forward.close()
            self.host.clients.discard(forward)
        self.mirrors.pop(cid, None)
        self.catalogs.pop(cid, None)
        self.overviews.pop(cid, None)

    def device_name(self, key):
        """A device as people know it, for the history and the refusals."""
        if not key:
            return ""
        owner, _, device = key.rpartition("/")
        if owner and not device:
            return (self.clients.get(owner) or {}).get("name") or "PC"
        found = devices.listed(self.app) if not owner else (self.clients.get(owner) or {}).get("devices") or []
        return next((d["name"] for d in found if d["id"] == device), device)

    def overview(self, viewer=None):
        """Every screen of the setup, where it is paired and which PCs it may not control."""
        pcs = [{"id": cid, "name": c.get("name") or "PC", "os": c.get("os"), "online": self.online(cid),
                "pages": c.get("pages") or "server", "devices": c.get("devices") or [],
                "grants": permissions.clean_grants(c.get("grants"))} for cid, c in self.clients.items()]
        pcs.sort(key=lambda p: (p["id"] != viewer, not p["online"], p["name"].lower()))
        out = {"server": {"name": self.app["settings"].get("server_name") or "DashHub Server", "devices": devices.listed(self.app)},
               "pcs": pcs, "denied": self.rules.denied(), "partners": dict(self.partners.map)}
        if viewer is not None:
            out["me"] = viewer
            out["grants"] = permissions.clean_grants((self.clients.get(viewer) or {}).get("grants"))
        return out

    def send_overview(self, cid):
        grants = permissions.clean_grants((self.clients.get(cid) or {}).get("grants"))
        message = {"t": "overview", **self.overview(cid)} if grants["see_devices"] else {"t": "overview", "grants": grants}
        if grants["show"] and not grants["see_devices"]:
            message["server"] = {"name": self.app["settings"].get("server_name") or "DashHub Server"}
        if self.overviews.get(cid) != message:
            self.overviews[cid] = message
            self.send(cid, message)

    async def _overview_loop(self):
        while True:
            await asyncio.sleep(OVERVIEW_EVERY)
            for cid in list(self.sockets):
                with contextlib.suppress(Exception):
                    self.send_overview(cid)
            with contextlib.suppress(Exception):
                self.tell_watched()

    def set_grants(self, cid, grants):
        client = self.clients.get(cid)
        if client is None:
            return False
        client["grants"] = permissions.clean_grants({**permissions.clean_grants(client.get("grants")), **(grants or {})})
        self.save()
        self.send_mirror(cid)
        self.send_actions(cid)
        self.send_overview(cid)
        self.host.publish("manifest", {})
        return True

    # What a linked PC asks of the server

    async def _answer(self, cid, data):
        rid = data.get("id")
        try:
            out = await self._handle(cid, data)
        except PermissionError as e:
            out = {"ok": False, "refused": True, "error": str(e) or i18n.t("core.manage_not_allowed")}
        except (ValueError, KeyError, TypeError):
            out = {"ok": False, "error": i18n.t("core.manage_not_allowed")}
        except Exception as e:
            out = {"ok": False, "error": str(e)[:300] or type(e).__name__}
        ws = self.sockets.get(cid)
        if ws is not None and not ws.closed:
            with contextlib.suppress(Exception):
                await ws.send_json({"t": "reply", "id": rid, **out})

    async def _handle(self, cid, data):
        client = self.clients[cid]
        grants = permissions.clean_grants(client.get("grants"))
        kind = data.get("t")
        device = data.get("device")
        if kind in ("press", "control") and device and not (isinstance(device, str) and devices.DEVICE.fullmatch(device)):
            return {"refused": True}  # a device the rules could not name must not pass as the server itself
        # Without a device, the PC acts as itself (its own screen, its automations): its grants decide, not the server's.
        acting = f"{cid}/{device or ''}"
        if kind == "press":
            if not grants["control"]:
                return {"refused": True}
            actions = [a for a in data.get("actions") or [] if isinstance(a, dict)][:MAX_PRESS]
            token = devices.acting.set(acting)
            try:
                result = await self.host.run(actions)
            finally:
                devices.acting.reset(token)
            return {"ok": not result["errors"], "client": result["client"], "errors": result["errors"]}
        if kind == "control":
            widget = data.get("widget") if isinstance(data.get("widget"), dict) else {}
            named = str(widget.get("control") or "")
            if not grants["control"] or (named not in self.host.controls and not named.startswith("pc-")):
                return {"refused": True}
            token = devices.acting.set(acting)
            try:
                await self.host.set_control(widget, float(data.get("value") or 0))
            except (OSError, RuntimeError) as e:
                return {"errors": [str(e)[:300]]}
            finally:
                devices.acting.reset(token)
            return {"ok": True}
        if kind == "fetch":
            return await self._fetch(grants, str(data.get("url") or ""))
        if kind == "manage":
            return self._manage(cid, grants, data)
        if kind == "automation":
            # The server's automations, as a PC that edits its pages sees them: their history, and a run on request.
            automations = self.app["automations"]
            if not grants["show"] or not grants["edit"]:
                raise PermissionError(i18n.t("core.edit_not_allowed"))
            if data.get("op") == "activity":
                return {"ok": True, "data": automations.activity()}
            auto = automations.find(str(data.get("aid") or ""))
            if data.get("op") != "run" or not grants["control"]:
                raise PermissionError(i18n.t("core.edit_not_allowed"))
            if auto is None:
                return {"ok": False, "missing": True}
            return {"ok": True, "data": await automations.manual(auto)}
        if kind == "deck":
            if not grants["show"] or not grants["edit"] or not isinstance(data.get("deck"), dict):
                raise PermissionError(i18n.t("core.edit_not_allowed"))
            try:
                self.host.set_deck(data["deck"])
            except ValueError as e:
                return {"ok": False, "error": str(e)}
            self._note(cid, client.get("name"), "", "edited")
            return {"ok": True}
        if kind == "plugins":
            return await self._plugins(cid, grants, data)
        raise ValueError(kind)

    async def _plugins(self, cid, grants, data):
        """The server's extensions, for the Extensions window of a linked PC. Only an Admin PC changes them."""
        op = data.get("op")
        admin = grants["edit"] and grants["manage_pcs"]
        if op == "list":
            if not grants["show"]:
                raise PermissionError(i18n.t("core.edit_not_allowed"))
            out = []
            for entry in self.host.manifest(True)["plugins"]:
                if entry["id"].startswith("pc-") or entry.get("load_error"):
                    continue
                entry = {k: entry[k] for k in PLUGIN_KEYS if k in entry}
                own = f"/p/{entry['id']}/"
                entry["settings"] = [{**f, "server_only": True} if f.get("kind", "text") not in SHARED_KINDS
                                     and not (f.get("kind") == "remote" and str(f.get("url") or "").startswith(own)) else f
                                     for f in entry.get("settings") or []]
                entry["opens_here"] = bool(LOCAL_LINK.search(entry.get("status") or ""))
                if not admin:
                    # Saved values hold keys, addresses and accounts as plain text, and a local link can carry a key.
                    for key in ("settings", "config", "secrets_set"):
                        entry.pop(key, None)
                    if entry["opens_here"]:
                        entry.update(status=None, status_level=None, status_field=None)
                out.append(entry)
            return {"ok": True, "data": {"plugins": out, "admin": admin}}
        if not admin:
            raise PermissionError(i18n.t("core.server_extensions_admin_only"))
        if op == "fetch":
            # The lists a setting offers answer the owner's editor only, which an Admin PC stands for here.
            # Only those lists: the admin role must not open the extension's other routes.
            url = str(data.get("url") or "")
            path = urlsplit(url).path
            plugin = self.host.plugins.get(path.split("/")[2]) if path.count("/") == 3 else None
            if plugin is None or not any(f.get("kind") == "remote" and urlsplit(str(f.get("url") or "")).path == path for f in plugin.settings):
                return {"status": 404}
            return await self._fetch(grants, url, "admin")
        pid = str(data.get("pid") or "")
        plugin = self.host.plugins.get(pid)
        if plugin is None or pid.startswith("pc-"):
            return {"ok": False, "missing": True}
        if op == "enable" and not plugin.builtin:
            await self.host.set_enabled(pid, data.get("on") is True)
        elif op == "config" and isinstance(data.get("values"), dict):
            await self.host.set_config(pid, data["values"])
        else:
            raise ValueError(op)
        self._note(cid, self.clients[cid].get("name"), pid, "edited")
        return {"ok": True}

    async def _fetch(self, grants, url, role=None):
        """The data a widget of a server extension reads, for a PC that shows the server's pages. It runs the
        extension's own handler, as a screen of the server with the rights this PC has here would."""
        path = urlsplit(url).path
        parts = path.split("/")
        plugin = self.host.plugins.get(parts[2]) if path.startswith("/p/") and len(parts) == 4 and ".." not in url else None
        if not grants["show"] or plugin is None or plugin.id.startswith("pc-") or not self.host.enabled(plugin):
            return {"status": 404}
        handler = next((h for method, name, h in plugin.routes() if method == "GET" and name == parts[3]), None)
        if handler is None:
            return {"status": 404}
        from aiohttp.test_utils import make_mocked_request

        req = make_mocked_request("GET", url, app=self.app, match_info={"pid": parts[2], "name": parts[3]})
        role = role or ("control" if grants["control"] else "view")
        req["role"] = req["see"] = role
        req["commands"] = grants["control"]
        try:
            response = await handler(req)
        except web.HTTPException as e:
            return {"status": e.status}
        except Exception:
            return {"status": 502}
        if getattr(response, "content_type", "") != "application/json" or response.status != 200:
            return {"status": getattr(response, "status", 502) if getattr(response, "status", 200) != 200 else 415}
        try:
            return {"status": 200, "data": json.loads(response.body)}
        except (TypeError, ValueError):
            return {"status": 502}

    def _manage(self, cid, grants, data):
        op = data.get("op")
        if op == "rule":
            device, pc = str(data.get("device") or ""), str(data.get("pc") or "")
            # A PC always decides for its own screens, and only it does. The server's screens need the right to manage devices.
            if "/" in device and not device.startswith(cid + "/"):
                raise PermissionError(i18n.t("core.device_setting_belongs_to_pc"))
            if "/" not in device and not grants["manage_devices"]:
                raise PermissionError(i18n.t("core.manage_not_allowed"))
            if pc not in self.clients:
                raise ValueError(pc)
            self.rules.set(device, pc, data.get("allow") is True)
        elif op == "can":
            if not grants["manage_devices"]:
                raise PermissionError(i18n.t("core.manage_not_allowed"))
            device = str(data.get("device") or "")
            if "/" in device:
                raise PermissionError(i18n.t("core.device_setting_belongs_to_pc"))
            if not devices.set_can(self.app, device, data.get("can")):
                raise ValueError(device)
        elif op == "partner":
            # The machine a screen of the server acts on when its pages say Auto. A PC's own screens are not the server's to set.
            if not grants["manage_devices"]:
                raise PermissionError(i18n.t("core.manage_not_allowed"))
            device, pc = str(data.get("device") or ""), str(data.get("pc") or "")
            if "/" in device:
                raise PermissionError(i18n.t("core.device_setting_belongs_to_pc"))
            if pc and pc not in self.clients:
                raise ValueError(pc)
            # Only a screen paired here gets a machine: a PC must not fill the list with addresses nobody allowed yet.
            if pc and device not in {d["id"] for d in devices.listed(self.app)}:
                raise ValueError(device)
            self.partners.set(device, pc)
            self.host.publish("deck", self.host.deck)
        elif op in ("rename_pc", "remove_pc", "grants"):
            pc = str(data.get("pc") or "")
            if not grants["manage_pcs"] or (op != "rename_pc" and pc == cid):
                raise PermissionError(i18n.t("core.manage_not_allowed"))
            if pc not in self.clients:
                raise ValueError(pc)
            if op == "rename_pc":
                self.rename(pc, data.get("name"))
            elif op == "grants":
                self.set_grants(pc, data.get("grants") if isinstance(data.get("grants"), dict) else {})
            else:
                asyncio.get_running_loop().create_task(self.remove(pc))
        else:
            raise ValueError(op)
        self.host.publish("manifest", {})
        for other in list(self.sockets):
            self.send_overview(other)
        return {"ok": True}

"""The PCs linked to a DashHub server.

A PC pairs once with a one-time code the owner creates in the server's editor. From then on it keeps a mutually
authenticated TLS connection open to the server. Each linked PC shows up in the editor as an extension of its own,
`pc-<id>`, whose actions are the ones the PC agreed to run. When a widget or an automation runs one of them, the
server sends it over that connection and waits for the PC's answer. Nothing is ever queued: when the PC is off the
action fails at once, the history says so, and it is never run later."""

import asyncio
import contextlib
import hashlib
import hmac
import re
import secrets
import time
from collections import deque
from urllib.parse import quote

from aiohttp import WSMsgType, web

from . import i18n, permissions, pki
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
    if isinstance(out.get("fields"), list):
        out["fields"] = [f for f in map(_field, out["fields"]) if f]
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
        if kind != "action":
            return {}
        return {item["id"]: (meta, fn) for item, meta, fn in self.hub.remote_actions(self.cid)}

    def redact(self, key, value):
        if not isinstance(value, dict):
            return value
        return {k: value[k] for k in ("online", "name", "pending", "state") if k in value}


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

    async def stop(self):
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
        for key in [k for k in self.host.actions if k.startswith(pid + ".")]:
            del self.host.actions[key]
        for item, meta, fn in self.remote_actions(cid):
            self.host.actions[f"{pid}.{item['id']}"] = (meta, fn)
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

    async def remove(self, cid, *, notify=True):
        client = self.clients.pop(cid, None)
        if not client:
            return False
        self.save()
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
                        "allowed": sum(1 for item in catalog if rights.get(item["right"]))})
        return sorted(out, key=lambda c: (not c["online"], (c["name"] or "").lower()))

    def _note(self, cid, name, do, result, detail=""):
        self.log.appendleft({"at": time.time(), "pc": cid, "name": name or "PC", "do": do, "result": result, "detail": str(detail)[:200]})

    # Pairing

    def new_code(self):
        now = time.time()
        self.codes = {k: v for k, v in self.codes.items() if v > now}
        code = _code()
        self.codes[_digest(code)] = now + CODE_MINUTES * 60
        return code, now + CODE_MINUTES * 60

    def take_code(self, code):
        given = str(code or "").strip().upper().replace(" ", "")
        if len(given) == 8:
            given = f"{given[:4]}-{given[4:]}"
        now = time.time()
        for key, expires in list(self.codes.items()):
            if expires <= now:
                self.codes.pop(key, None)
            elif hmac.compare_digest(key, _digest(given)):
                self.codes.pop(key, None)
                return True
        return False

    def pair(self, code, name, os_name, csr):
        cid = secrets.token_hex(4)
        while cid in self.clients:
            cid = secrets.token_hex(4)
        cert, fp = self.authority.sign_request(csr, cid)
        if not self.take_code(code):
            raise PermissionError("code")
        self.clients[cid] = {"name": _name(name), "os": str(os_name or "")[:20], "fingerprint": fp, "paired": time.time(),
                             "lastSeen": None, "catalog": [], "permissions": permissions.clean({}), "commands": [], "state": {}}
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
        if kind in ("hello", "catalog") and "catalog" in data:
            client["catalog"] = clean_catalog(data.get("catalog"))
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

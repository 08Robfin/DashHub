import asyncio
import html
import ipaddress
import json
import re
import sys
import time
import traceback

from aiohttp import web

from .. import deck, i18n
from ..host import Host
from ..paths import raw_settings
from ..apps import installed_apps

LOCAL = {"127.0.0.1", "::1"}
PC_ONLY = {"/edit", "/setup", "/app"}
READ_ONLY = {"GET", "HEAD"}
ROLES = ("none", "view", "control")
RESTART = "restart"
VIRTUAL = re.compile(r"vEthernet|WSL|Hyper-V|VirtualBox|VMware|Loopback|docker|veth|virbr", re.I)
ICON_TYPES = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"}
EXT_TYPES = {".js", ".css", ".svg", ".png", ".webp"}
NO_CACHE = {"Cache-Control": "no-cache"}
CLOCK_SYNC_INTERVAL = 20


def _private(ip):
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return isinstance(address, ipaddress.IPv4Address) and address.is_private and not address.is_loopback


def access(settings, ip):
    if ip in LOCAL:
        return "admin"
    if ip and any(cast["ip"] == ip for cast in settings["casts"]):
        return "control"
    for client in settings["clients"]:
        if isinstance(client, dict) and client.get("ip") == ip:
            return client["can"] if client.get("can") in ROLES else "none"
    if settings["others"] != "none" and _private(ip):
        return settings["others"]
    return "none"


def lens(settings, ip):
    """How a client is shown the PC: the role its data is filtered for, and whether it gets the agents' commands.
    A device the owner never added gets view-style data and no commands, even when `others` lets it in."""
    role = access(settings, ip)
    if ip in LOCAL:
        return role, True
    screen = next((s for s in (*settings["casts"], *settings["clients"]) if isinstance(s, dict) and s.get("ip") == ip), None)
    if screen is None:
        return ("view" if role != "none" else role), False
    return role, screen.get("commands") is not False


def _refused(app, ip):
    if not _private(ip):
        return
    refused = app["refused"]
    refused.pop(ip, None)
    refused[ip] = time.time()
    while len(refused) > 16:
        refused.pop(next(iter(refused)))


REFUSED_PAGE = """<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="5"><title>DashHub</title>
<style>html{{color-scheme:dark}}body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#08070d;color:#d8d0cd;
font:15px/1.35 "Google Sans","Segoe UI",Roboto,system-ui,sans-serif}}main{{max-width:420px;margin:24px;padding:24px;border-radius:14px;background:#1a191f}}
h1{{margin:0 0 12px;font-size:22px;font-weight:500;line-height:1.15}}p{{margin:0 0 12px}}b{{font-weight:500}}
code{{padding:2px 8px;border-radius:8px;background:#27252e;font:15px ui-monospace,"Cascadia Mono",Consolas,monospace}}small{{color:#a0978f;font-size:13px}}</style></head>
<body><main><h1>{title}</h1><p>{how}</p><p><code>{ip}</code></p><small>{retry}</small></main></body></html>"""


def refused_page(ip):
    text = {"title": i18n.t("core.refused_title"), "how": i18n.t("core.refused_how"), "retry": i18n.t("core.refused_retry"), "ip": str(ip), "lang": i18n.current()}
    return web.HTTPForbidden(text=REFUSED_PAGE.format(**{k: html.escape(v) for k, v in text.items()}), content_type="text/html",
                             headers={"Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'"})


def guard(settings):
    hosts = {f"{h}:{settings['port']}" for h in ("127.0.0.1", "localhost", settings["pc_ip"])}

    @web.middleware
    async def middleware(req, handler):
        role = access(settings, req.remote)
        # Speakers on the network fetch the built-in sounds without being allowed as screens.
        if role == "none" and not (req.method == "GET" and req.path.startswith("/sounds/") and _private(req.remote)):
            _refused(req.app, req.remote)
            if req.method == "GET" and req.path == "/":
                raise refused_page(req.remote)
            raise web.HTTPForbidden()
        if req.host not in hosts:
            raise web.HTTPForbidden()
        origin = req.headers.get("Origin")
        if origin and origin.removeprefix("http://") not in hosts:
            raise web.HTTPForbidden()
        if req.method != "GET" and not origin and req.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin", "none"):
            raise web.HTTPForbidden()
        if role != "admin" and (req.path in PC_ONLY or req.path.startswith("/api/admin/")):
            raise web.HTTPForbidden()
        if role == "view" and req.method not in READ_ONLY:
            raise web.HTTPForbidden()
        req["role"] = role
        req["see"], req["commands"] = lens(settings, req.remote)
        try:
            return await handler(req)
        except (web.HTTPException, ConnectionError):
            raise
        except Exception:
            print(f"{req.method} {req.path} failed:\n{traceback.format_exc()}", flush=True)
            raise web.HTTPInternalServerError() from None

    return middleware


def _host(req) -> Host:
    return req.app["host"]


def _widget(req):
    widget = deck.find(_host(req).deck, req.match_info["wid"])
    if not widget:
        raise web.HTTPNotFound()
    return widget


def _sse(event, data):
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n".encode()


async def _installed(app):
    if "apps" not in app:
        try:
            app["apps"] = await asyncio.to_thread(installed_apps)
        except (OSError, RuntimeError) as e:
            print(f"Installed apps unavailable: {e}", flush=True)
            return []
    return app["apps"]


def _managed_event(event, **details):
    print("DASHHUB " + json.dumps({"event": event, **details}), file=sys.__stdout__, flush=True)


def _announce(app, event):
    if not app["managed"]:
        return
    running = app["settings"]
    line = {"event": event, "port": running["port"], "url": f"http://127.0.0.1:{running['port']}/app",
            "hub_url": running["hub_url"], "lang": i18n.current(), "autostart": raw_settings()["autostart"]}
    _managed_event(**line)

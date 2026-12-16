"""Where DashHub runs: this computer, or a DashHub server that runs without a screen.

On a server: the sign-in page of the editor, the pairing and the connection of linked PCs, and the editor's server
panel. On a PC: the "Linked server" panel, where the owner pairs the PC and decides what the server may do here."""

import asyncio
import html
import os
import time
from urllib.parse import quote, urlsplit

from aiohttp import web

from .. import devices, i18n, permissions, pki
from ..admin_auth import COOKIE, MIN_PASSWORD, SESSION_DAYS, network_allowed
from ..link_client import parse_link

routes = web.RouteTableDef()


def scope():
    value = os.environ.get("DASHHUB_ADMIN_FROM", "lan").strip().lower()
    return value if value in ("lan", "any", "local") else "lan"


def _server(req):
    if not req.app["settings"].get("_server"):
        raise web.HTTPNotFound()
    return req.app["link_hub"], req.app["admin_auth"]


def _client(req):
    client = req.app.get("link_client")
    if client is None:
        raise web.HTTPNotFound()
    return client


def secure_url(req, path):
    host = urlsplit(f"http://{req.host}").hostname or req.app["settings"]["pc_ip"]
    host = f"[{host}]" if ":" in host else host
    return f"https://{host}:{req.app['tls_port']}{path}"


async def _json(req):
    try:
        body = await req.json()
    except ValueError:
        raise web.HTTPBadRequest() from None
    if not isinstance(body, dict):
        raise web.HTTPBadRequest()
    return body


# Health, for Docker and systemd: says only that the server answers.

@routes.get("/healthz")
async def healthz(_):
    return web.Response(text="ok", headers={"Cache-Control": "no-store"})


# The sign-in page of a server's editor

LOGIN_PAGE = """<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><title>{title} · DashHub</title>
<style>
:root{{--ground:oklch(14% .012 290);--surface:oklch(21% .012 290);--raised:oklch(27% .014 290);--text:oklch(88% .012 40);
--muted:oklch(70% .015 50);--accent:oklch(72% .13 250);--danger:oklch(72% .14 25);--line:oklch(34% .014 290)}}
*{{box-sizing:border-box}}html{{color-scheme:dark}}
body{{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--ground);color:var(--text);
font:15px/1.45 "Google Sans","Segoe UI",Roboto,system-ui,sans-serif}}
main{{width:min(400px,calc(100% - 32px));margin:24px 0;padding:28px 24px;border-radius:16px;background:var(--surface)}}
h1{{margin:0 0 8px;font-size:22px;font-weight:500;line-height:1.2}}
p{{margin:0 0 18px;color:var(--muted)}}
label{{display:block;margin:0 0 6px;font-weight:500}}
input{{width:100%;min-height:44px;margin:0 0 16px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;
background:var(--raised);color:var(--text);font:inherit}}
input:focus-visible,button:focus-visible{{outline:2px solid var(--accent);outline-offset:2px}}
button{{width:100%;min-height:44px;border:0;border-radius:10px;background:var(--accent);color:oklch(18% .02 260);font:inherit;font-weight:500;cursor:pointer}}
.error{{margin:0 0 16px;padding:10px 12px;border-radius:10px;background:oklch(30% .06 25);color:oklch(90% .03 25)}}
small{{display:block;margin-top:18px;color:var(--muted);font-size:13px}}
code{{font:14px ui-monospace,"Cascadia Mono",Consolas,monospace}}
</style></head>
<body><main><h1>{title}</h1><p>{intro}</p>{error}
<form method="post" action="/api/login" autocomplete="on">
<input type="hidden" name="next" value="{next}">
{fields}
<button type="submit">{button}</button>
</form><small>{footer}</small></main></body></html>"""


def _field(name, label, kind="password", auto="current-password", extra=""):
    return (f'<label for="{name}">{html.escape(label)}</label>'
            f'<input id="{name}" name="{name}" type="{kind}" autocomplete="{auto}" required {extra}>')


def login_page(auth, next_path="/edit", error=""):
    setup = not auth.configured
    t = i18n.t
    if setup:
        fields = (_field("code", t("core.server_setup_code"), "text", "one-time-code", 'spellcheck="false" autocapitalize="characters"')
                  + _field("password", t("core.server_setup_password"), auto="new-password", extra=f'minlength="{MIN_PASSWORD}"')
                  + _field("confirm", t("core.server_setup_confirm"), auto="new-password", extra=f'minlength="{MIN_PASSWORD}"'))
        text = {"title": t("core.server_setup_title"), "intro": t("core.server_setup_how"), "button": t("core.server_setup_button"),
                "footer": t("core.server_setup_footer")}
    else:
        fields = _field("password", t("core.server_login_password"), extra="autofocus")
        text = {"title": t("core.server_login_title"), "intro": t("core.server_login_intro"), "button": t("core.server_login_button"),
                "footer": t("core.server_login_footer")}
    safe_next = next_path if next_path.startswith("/") and not next_path.startswith("//") else "/edit"
    body = LOGIN_PAGE.format(lang=i18n.current(), fields=fields, next=html.escape(safe_next, quote=True),
                             error=f'<p class="error" role="alert">{html.escape(error)}</p>' if error else "",
                             **{k: html.escape(v) for k, v in text.items()})
    return body


def _page(body, status=200):
    return web.Response(text=body, status=status, content_type="text/html",
                        headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
                                 "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"})


@routes.get("/login")
async def login_get(req):
    _, auth = _server(req)
    if not req.secure:
        raise web.HTTPFound(secure_url(req, "/login"))
    if not network_allowed(req.remote, scope()):
        return _page(login_page(auth, error=i18n.t("core.server_login_network")), 403)
    return _page(login_page(auth, req.query.get("next", "/edit")))


def _session_cookie(resp, token):
    resp.set_cookie(COOKIE, token, max_age=SESSION_DAYS * 86400, path="/", secure=True, httponly=True, samesite="Strict")


@routes.post("/api/login")
async def login_post(req):
    _, auth = _server(req)
    if not req.secure:
        raise web.HTTPForbidden()
    form = await req.post() if req.content_type != "application/json" else await _json(req)
    wants_json = req.content_type == "application/json"
    next_path = str(form.get("next") or "/edit")
    next_path = next_path if next_path.startswith("/") and not next_path.startswith("//") else "/edit"
    ip = req.remote

    def fail(message, status):
        if wants_json:
            return web.json_response({"ok": False, "error": message}, status=status)
        return _page(login_page(auth, next_path, message), status)

    if not network_allowed(ip, scope()):
        return fail(i18n.t("core.server_login_network"), 403)
    wait = auth.limits.blocked(ip)
    if wait:
        return fail(i18n.t("core.server_login_locked", minutes=max(1, wait // 60)), 429)
    password = str(form.get("password") or "")
    try:
        if not auth.configured:
            if password != str(form.get("confirm", password)):
                return fail(i18n.t("core.server_setup_mismatch"), 400)
            token = auth.setup(form.get("code"), password)
            (req.app["server_folder"] / "setup-code.txt").unlink(missing_ok=True)
        else:
            token = auth.login(password)
    except ValueError:
        return fail(i18n.t("core.server_setup_short", n=MIN_PASSWORD), 400)
    except PermissionError:
        auth.limits.failed(ip)
        return fail(i18n.t("core.server_setup_wrong_code" if not auth.configured else "core.server_login_wrong"), 403)
    auth.limits.succeeded(ip)
    print(f"Editor signed in from {ip}.", flush=True)
    resp = web.json_response({"ok": True}) if wants_json else web.HTTPSeeOther(next_path)
    _session_cookie(resp, token)
    if wants_json:
        return resp
    raise resp


@routes.post("/api/logout")
async def logout(req):
    if req.app["settings"].get("_server"):
        req.app["admin_auth"].close_session(req.cookies.get(COOKIE))
    resp = web.json_response({"ok": True})
    resp.del_cookie(COOKIE, path="/")
    return resp


# Pairing and connection of the PCs (server)

@routes.get("/link/ca")
async def link_ca(req):
    hub, _ = _server(req)
    if not req.secure:
        raise web.HTTPNotFound()
    return web.Response(text=hub.authority.ca_pem(), content_type="application/x-pem-file", headers={"Cache-Control": "no-store"})


@routes.post("/link/pair")
async def link_pair(req):
    hub, _ = _server(req)
    ip = req.remote
    if not req.secure or not network_allowed(ip, scope()):
        raise web.HTTPForbidden()
    if hub.limits.blocked(ip):
        raise web.HTTPTooManyRequests()
    body = await _json(req)
    csr = body.get("csr")
    if not isinstance(csr, str) or len(csr) > 8000:
        raise web.HTTPBadRequest()
    try:
        cid, cert = hub.pair(body.get("code"), body.get("name"), body.get("os"), csr)
    except PermissionError:
        hub.limits.failed(ip)
        raise web.HTTPForbidden() from None
    except ValueError:
        raise web.HTTPBadRequest() from None
    hub.limits.succeeded(ip)
    await hub._add_plugin(cid)
    hub.host.publish("manifest", {})
    print(f"Paired PC {hub.clients[cid]['name']} from {ip}.", flush=True)
    return web.json_response({"id": cid, "cert": cert, "name": hub.clients[cid]["name"]})


@routes.get("/link/ws")
async def link_ws(req):
    hub, _ = _server(req)
    if not req.secure:
        raise web.HTTPNotFound()
    cid = hub.client_for(pki.peer_fingerprint(req.transport))
    if cid is None:
        ws = web.WebSocketResponse()
        await ws.prepare(req)
        await ws.close(code=4003, message=b"unknown")
        return ws
    return await hub.serve(req, cid)


# The server panel of the editor

def _addresses(req):
    names, ips = pki.local_names(req.app.get("extra_names", ()))
    return [n for n in (*ips, *names) if n != "localhost" and not n.startswith("127.")]


@routes.get("/api/admin/hosting")
async def hosting(req):
    settings = req.app["settings"]
    if not settings.get("_server"):
        return web.json_response({"mode": "local", "link": _client(req).snapshot()})
    hub, auth = _server(req)
    port, tls = settings["port"], req.app["tls_port"]
    address = settings["pc_ip"]
    return web.json_response({
        "mode": "server", "address": address, "port": port, "tls_port": tls, "addresses": _addresses(req),
        "display_url": f"http://{address}:{port}/", "editor_url": f"https://{address}:{tls}/edit",
        "fingerprint": hub.authority.ca_fingerprint(), "pcs": hub.summary(), "sessions": auth.count(), "scope": scope(),
        "log": list(hub.log)[:50], "docker": os.path.exists("/.dockerenv"), "rights": list(permissions.RIGHTS),
        "sensitive": list(permissions.SENSITIVE_RIGHTS), "grants": list(permissions.GRANTS), "overview": hub.overview()})


@routes.post("/api/admin/hosting/pair")
async def hosting_pair(req):
    hub, _ = _server(req)
    code, expires = hub.new_code()
    settings = req.app["settings"]
    host = urlsplit(f"https://{req.host}").hostname if req.secure else settings["pc_ip"]
    host = host if host and host not in ("localhost",) and not host.startswith("127.") else settings["pc_ip"]
    shown = f"[{host}]" if ":" in host else host
    link = f"https://{shown}:{req.app['tls_port']}/link#ca={hub.authority.ca_fingerprint()}&code={quote(code)}"
    return web.json_response({"code": code, "link": link, "expires": expires, "fingerprint": hub.authority.ca_fingerprint()})


@routes.patch("/api/admin/hosting/pcs/{cid}")
async def hosting_rename(req):
    hub, _ = _server(req)
    body = await _json(req)
    if not hub.rename(req.match_info["cid"], body.get("name")):
        raise web.HTTPNotFound()
    return web.json_response({"ok": True})


@routes.delete("/api/admin/hosting/pcs/{cid}")
async def hosting_remove(req):
    hub, _ = _server(req)
    if not await hub.remove(req.match_info["cid"]):
        raise web.HTTPNotFound()
    return web.json_response({"ok": True})


@routes.put("/api/admin/hosting/pcs/{cid}/grants")
async def hosting_grants(req):
    hub, _ = _server(req)
    body = await _json(req)
    if not isinstance(body.get("grants"), dict) or not hub.set_grants(req.match_info["cid"], body["grants"]):
        raise web.HTTPNotFound()
    return web.json_response({"ok": True, "overview": hub.overview()})


@routes.put("/api/admin/hosting/rules")
async def hosting_rules(req):
    hub, _ = _server(req)
    body = await _json(req)
    if str(body.get("pc")) not in hub.clients:
        raise web.HTTPNotFound()
    try:
        hub.rules.set(str(body.get("device") or ""), str(body["pc"]), body.get("allow") is True)
    except ValueError:
        raise web.HTTPBadRequest() from None
    for cid in list(hub.sockets):
        hub.send_overview(cid)
    return web.json_response({"ok": True, "overview": hub.overview()})


@routes.put("/api/admin/hosting/devices/can")
async def hosting_device_can(req):
    hub, _ = _server(req)
    body = await _json(req)
    try:
        found = devices.set_can(req.app, str(body.get("device") or ""), body.get("can"))
    except ValueError:
        raise web.HTTPBadRequest() from None
    if not found:
        raise web.HTTPNotFound()
    for cid in list(hub.sockets):
        hub.send_overview(cid)
    return web.json_response({"ok": True, "overview": hub.overview()})


@routes.get("/api/admin/server/pcs/{cid}/choices")
async def hosting_choices(req):
    hub, _ = _server(req)
    return web.json_response(await hub.choices(req.match_info["cid"], req.query.get("u", "")))


@routes.post("/api/admin/hosting/password")
async def hosting_password(req):
    _, auth = _server(req)
    body = await _json(req)
    try:
        token = auth.change_password(body.get("current"), body.get("password"))
    except PermissionError:
        return web.json_response({"ok": False, "error": i18n.t("core.server_login_wrong")}, status=403)
    except ValueError:
        return web.json_response({"ok": False, "error": i18n.t("core.server_setup_short", n=MIN_PASSWORD)}, status=400)
    resp = web.json_response({"ok": True})
    if req.secure:
        _session_cookie(resp, token)
    return resp


@routes.post("/api/admin/hosting/sessions/close")
async def hosting_close_sessions(req):
    _, auth = _server(req)
    auth.close_all()
    resp = web.json_response({"ok": True})
    resp.del_cookie(COOKIE, path="/")
    return resp


# The "Linked server" panel of a PC's editor

@routes.post("/api/admin/link/pair")
async def link_client_pair(req):
    client = _client(req)
    body = await _json(req)
    try:
        return web.json_response(await client.pair(body.get("link"), str(body.get("name") or "").strip()[:40]))
    except ValueError:
        return web.json_response({"ok": False, "error": i18n.t("core.link_bad_link")}, status=400)
    except PermissionError as e:
        key = "core.link_too_many_tries" if str(e) == "limit" else "core.link_bad_code"
        return web.json_response({"ok": False, "error": i18n.t(key)}, status=403)
    except Exception as e:
        name = type(e).__name__
        key = "core.link_wrong_server" if "SSL" in name or "fingerprint" in str(e) else "core.link_unreachable"
        print(f"Pairing with the DashHub server failed: {name}: {e}", flush=True)
        return web.json_response({"ok": False, "error": i18n.t(key)}, status=502)


@routes.put("/api/admin/link/permissions")
async def link_client_permissions(req):
    client = _client(req)
    body = await _json(req)
    rights = permissions.PRESETS.get(body.get("preset")) if body.get("preset") else body.get("permissions")
    if not isinstance(rights, dict):
        raise web.HTTPBadRequest()
    await client.set_permissions(rights)
    return web.json_response(client.snapshot())


@routes.put("/api/admin/link/commands")
async def link_client_commands(req):
    client = _client(req)
    body = await _json(req)
    await client.set_commands(body.get("commands"))
    return web.json_response(client.snapshot())


@routes.put("/api/admin/link/delay")
async def link_client_delay(req):
    client = _client(req)
    body = await _json(req)
    try:
        client.set_delay(int(body.get("delay")))
    except (TypeError, ValueError):
        raise web.HTTPBadRequest() from None
    return web.json_response(client.snapshot())


@routes.put("/api/admin/link/pages")
async def link_client_pages(req):
    client = _client(req)
    body = await _json(req)
    if body.get("pages") not in ("server", "pc"):
        raise web.HTTPBadRequest()
    client.set_pages(body["pages"])
    return web.json_response(client.snapshot())


@routes.post("/api/admin/link/manage")
async def link_client_manage(req):
    """Change a device or a linked PC from this PC, when the server lets this PC do it."""
    client = _client(req)
    body = await _json(req)
    change = {k: body[k] for k in ("op", "device", "pc", "allow", "can", "name", "grants") if k in body}
    before = client.overview
    try:
        await client.manage(change)
    except PermissionError as e:
        return web.json_response({"ok": False, "error": str(e)}, status=403)
    except (ConnectionError, TimeoutError):
        return web.json_response({"ok": False, "error": i18n.t("core.server_no_answer")}, status=503)
    for _ in range(10):  # the server sends the new list along with its answer
        if client.overview is not before:
            break
        await asyncio.sleep(0.1)
    return web.json_response(client.snapshot())


@routes.post("/api/admin/link/cancel")
async def link_client_cancel(req):
    client = _client(req)
    client.cancel_power(by="pc")
    return web.json_response(client.snapshot())


@routes.delete("/api/admin/link")
async def link_client_unlink(req):
    client = _client(req)
    await client.unlink()
    return web.json_response(client.snapshot())


@routes.get("/api/admin/link")
async def link_client_get(req):
    return web.json_response(_client(req).snapshot())


def server_banner(app):
    """What the log says when a server starts: where the screens and the editor are, and the setup code the first time."""
    settings, auth, hub = app["settings"], app["admin_auth"], app["link_hub"]
    address, port, tls = settings["pc_ip"], settings["port"], app["tls_port"]
    lines = ["", "DashHub server is running.", f"  Screens and Cast: http://{address}:{port}/", f"  Editor:           https://{address}:{tls}/edit",
             f"  Certificate fingerprint (SHA-256): {hub.authority.ca_fingerprint()}"]
    code = auth.setup_code()
    if code:
        path = app["server_folder"] / "setup-code.txt"
        path.write_text(code + "\n", "ascii")
        try:
            path.chmod(0o600)
        except OSError:
            pass
        lines += [f"  First time: open the editor and enter this setup code: {code}", f"  (also saved in {path})"]
    else:
        (app["server_folder"] / "setup-code.txt").unlink(missing_ok=True)
    print("\n".join(lines) + "\n", flush=True)
    return time.time()

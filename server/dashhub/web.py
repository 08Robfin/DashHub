"""Serveur web de DashHub.

Seuls le Hub et ce PC peuvent s'y connecter. L'éditeur et tout ce qui modifie
la configuration ne répondent qu'en local (127.0.0.1).
"""
import asyncio
import ipaddress
import json
import os
import re
import sys
import threading
import time

import psutil
from aiohttp import web

from . import deck, i18n, power
from .automations import Automations
from .cast import CastKeeper, discover
from .host import Host
from .paths import ICONS, LOG, WEB, free_port, load_settings, local_ip, port_free, raw_settings, save_settings

if sys.platform == "win32":
    from .builtin.windows import app_icon, browse_program, installed_apps, process_list, running_apps
else:  # le choix d'applis et leurs icônes ne sont proposés que sous Windows
    def app_icon(*_):
        return None

    def browse_program():
        return ""

    def installed_apps():
        return []

    def running_apps():
        return []

    def process_list():
        return []

LOCAL = {"127.0.0.1", "::1"}
PC_ONLY = {"/edit", "/setup", "/app"}  # éditeur et assistant: ce PC seulement
RESTART = "restart"
VIRTUAL = re.compile(r"vEthernet|WSL|Hyper-V|VirtualBox|VMware|Loopback|docker|veth|virbr", re.I)
ICON_TYPES = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"}
EXT_TYPES = {".js", ".css", ".svg", ".png", ".webp"}
NO_CACHE = {"Cache-Control": "no-cache"}

routes = web.RouteTableDef()


def guard(settings):
    hosts = {f"{h}:{settings['port']}" for h in ("127.0.0.1", "localhost", settings["pc_ip"])}

    @web.middleware
    async def middleware(req, handler):
        local = req.remote in LOCAL
        if not local and req.remote != settings["hub_ip"]:
            raise web.HTTPForbidden()
        if req.host not in hosts:  # contre le DNS rebinding
            raise web.HTTPForbidden()
        origin = req.headers.get("Origin")
        if origin and origin.removeprefix("http://") not in hosts:  # contre une page web tierce ouverte sur ce PC
            raise web.HTTPForbidden()
        if req.method != "GET" and not origin and req.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin", "none"):
            raise web.HTTPForbidden()
        if not local and (req.path in PC_ONLY or req.path.startswith("/api/admin/")):
            raise web.HTTPForbidden()
        return await handler(req)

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


# ---------- Écran (Hub et PC) ----------

@routes.get("/")
async def hub_page(_):
    return web.FileResponse(WEB / "index.html", headers=NO_CACHE)


@routes.get("/api/events")
async def events(req):
    host = _host(req)
    resp = web.StreamResponse(headers={"Content-Type": "text/event-stream", **NO_CACHE})
    await resp.prepare(req)
    queue = asyncio.Queue()
    host.clients.add(queue)
    host.kick()
    try:
        await resp.write(_sse("time", time.time()))  # l'heure de ce PC: l'écran cale son horloge dessus
        index = WEB / "index.html"  # la date de compilation: l'écran se recharge quand elle change
        await resp.write(_sse("build", index.stat().st_mtime if index.exists() else 0))
        await resp.write(_sse("deck", host.deck) + _sse("state", host.state))
        while True:
            try:
                event, data = await asyncio.wait_for(queue.get(), 20)
                if event is None:  # arrêt du serveur
                    break
                await resp.write(_sse(event, data))
            except asyncio.TimeoutError:
                await resp.write(_sse("time", time.time()))  # garde la connexion ouverte et recale l'horloge de l'écran
    except (ConnectionResetError, asyncio.CancelledError):
        pass
    finally:
        host.clients.discard(queue)
    return resp


@routes.get("/api/ping")
async def ping(_):
    return web.Response(text="ok", headers=NO_CACHE)  # le Hub vérifie ici que le PC répond encore


@routes.get("/api/manifest")
async def manifest(req):
    return web.json_response(_host(req).manifest(admin=req.remote in LOCAL))


@routes.post("/api/press/{wid}")
async def press(req):
    """?gesture=tap|hold|double (ou l'ancien ?hold=1). Un geste sans actions à lui lance celles de l'appui court."""
    host, widget = _host(req), _widget(req)
    gesture = req.query.get("gesture") or ("hold" if req.query.get("hold") else "tap")
    if gesture == "tap" and widget.get("cycle"):
        host.advance(widget)
    chosen = widget.get({"hold": "holdActions", "double": "doubleActions"}.get(gesture, "actions"))
    return web.json_response(await host.run(chosen or widget.get("actions")))


@routes.post("/api/control/{wid}")
async def control(req):
    host, widget = _host(req), _widget(req)
    if widget.get("control") not in host.controls:
        raise web.HTTPNotFound()
    await host.set_control(widget, (await req.json())["value"])
    return web.json_response({"ok": True})


@routes.post("/api/tap/{wid}")
async def tap(req):
    """Toucher l'icône d'un curseur lance l'action associée au contrôle (couper le son, en général)."""
    host, widget = _host(req), _widget(req)
    entry = host.controls.get(widget.get("control"))
    if not entry or not entry[0].get("tap"):
        raise web.HTTPNotFound()
    return web.json_response(await host.run([{**widget, "do": entry[0]["tap"]}]))


@routes.post("/api/do/{wid}")
async def widget_do(req):
    host, widget = _host(req), _widget(req)
    body = await req.json()
    if not host.widget_may(widget, body.get("do", "")):
        raise web.HTTPForbidden()
    return web.json_response(await host.run([body]))


@routes.get("/ext/{pid}/{file}")
async def extension_file(req):
    host = _host(req)
    plugin = host.plugins.get(req.match_info["pid"])
    name = os.path.basename(req.match_info["file"])
    if not plugin or not plugin.folder or not host.enabled(plugin) or os.path.splitext(name)[1] not in EXT_TYPES:
        raise web.HTTPNotFound()
    path = plugin.folder / name
    if not path.is_file():
        raise web.HTTPNotFound()
    return web.FileResponse(path, headers=NO_CACHE)


@routes.route("*", "/p/{pid}/{name}")
async def extension_route(req):
    host = _host(req)
    plugin = host.plugins.get(req.match_info["pid"])
    if plugin and host.enabled(plugin):
        for method, name, handler in plugin.routes():
            if method == req.method and name == req.match_info["name"]:
                return await handler(req)
    raise web.HTTPNotFound()


# ---------- Éditeur et assistant (ce PC seulement) ----------

@routes.get("/app")
async def app_entry(_):
    """Ce qu'ouvre la fenêtre de l'appli: l'assistant au premier lancement, l'éditeur ensuite."""
    raise web.HTTPFound("/edit" if raw_settings()["onboarded"] else "/setup")


@routes.get("/edit")
async def edit_page(_):
    return web.FileResponse(WEB / "edit.html", headers=NO_CACHE)


@routes.get("/setup")
async def setup_page(_):
    return web.FileResponse(WEB / "setup.html", headers=NO_CACHE)


def _ipv4(value):
    try:
        return isinstance(ipaddress.ip_address(value), ipaddress.IPv4Address)
    except ValueError:
        return False


def _interfaces():
    """Les adresses IPv4 de ce PC sur un réseau local (sans la boucle locale ni les adresses de secours)."""
    out = []
    for name, addrs in psutil.net_if_addrs().items():
        for a in addrs:
            if a.family.name == "AF_INET" and not a.address.startswith(("127.", "169.254.")) and not VIRTUAL.search(name):
                out.append({"name": name, "ip": a.address})
    return out


def _settings_view(app):
    running = app["settings"]
    return {"settings": raw_settings(), "running": {"port": running["port"], "pc_ip": running["pc_ip"], "hub_ip": running["hub_ip"]},
            "language": i18n.current(), "languages": i18n.LANGUAGES, "system_language": i18n.system_language(),
            "managed": app["managed"], "log": str(LOG)}


@routes.get("/api/admin/settings")
async def get_settings(req):
    return web.json_response(_settings_view(req.app))


@routes.put("/api/admin/settings")
async def put_settings(req):
    """Enregistre les réglages. Ceux qui touchent au réseau du serveur demandent un redémarrage (renvoyé dans restart)."""
    body = await req.json()
    app, running = req.app, req.app["settings"]
    patch, errors = {}, []
    if "hub_ip" in body:
        if body["hub_ip"] and not _ipv4(body["hub_ip"]):
            errors.append(i18n.t("Adresse du Nest Hub invalide."))
        patch["hub_ip"] = body["hub_ip"] or ""
    if "pc_ip" in body:
        if body["pc_ip"] not in ("", "auto") and not _ipv4(body["pc_ip"]):
            errors.append(i18n.t("Adresse du PC invalide."))
        patch["pc_ip"] = body["pc_ip"] or "auto"
    if "port" in body:
        port = int(body["port"]) if str(body["port"]).isdigit() else 0
        if not 1024 <= port <= 65535:
            errors.append(i18n.t("Le port doit être un nombre entre 1024 et 65535."))
        elif port != running["port"] and not port_free(port):
            errors.append(i18n.t("Le port {port} est déjà utilisé par une autre appli.", port=port))
        patch["port"] = port
    if "language" in body:
        if body["language"] not in ("auto", *i18n.LANGUAGES):
            errors.append(i18n.t("Langue inconnue."))
        patch["language"] = body["language"]
    for key in ("onboarded", "autostart"):
        if key in body:
            patch[key] = bool(body[key])
    if errors:
        return web.json_response({"errors": errors}, status=400)
    saved = save_settings(patch)
    if "language" in patch:
        i18n.set_language(saved["language"])
        if not saved["onboarded"]:
            # pendant l'assistant, les pages sont encore celles par défaut: on les recrée dans la langue choisie
            _host(req).set_deck(deck.default())
        _host(req).publish("manifest", {})  # les écrans rechargent leurs textes
    if "hub_ip" in patch and patch["hub_ip"] != running["hub_ip"]:
        running["hub_ip"] = patch["hub_ip"]  # le filtre d'accès lit cette valeur à chaque requête
        app["cast"].stop()
        app["cast"] = CastKeeper(running["hub_ip"], running["hub_url"])
        app["cast"].start()
    _announce(app, "settings")
    resolved_pc = saved["pc_ip"] if saved["pc_ip"] != "auto" else local_ip(saved["hub_ip"] or "192.168.0.1")
    restart = saved["port"] != running["port"] or resolved_pc != running["pc_ip"]
    return web.json_response({**_settings_view(app), "restart": restart})


@routes.post("/api/admin/restart")
async def restart_route(req):
    """Relance le serveur dans le même processus (nouveau port, nouvelle adresse). Répond avant de s'arrêter."""
    req.app["exit"] = RESTART
    asyncio.get_running_loop().call_later(0.3, req.app["stop"].set)
    return web.json_response({"ok": True, "port": raw_settings()["port"]})


@routes.get("/api/admin/network")
async def network(req):
    hub = req.app["settings"]["hub_ip"]
    return web.json_response({"detected": local_ip(hub or "192.168.0.1"), "interfaces": _interfaces()})


@routes.get("/api/admin/port")
async def port_check(req):
    value = req.query.get("port", "")
    if value == "random":
        return web.json_response({"port": free_port(), "free": True})
    port = int(value) if value.isdigit() else 0
    current = port == req.app["settings"]["port"]
    return web.json_response({"port": port, "free": 1024 <= port <= 65535 and (current or port_free(port)), "current": current})


@routes.get("/api/admin/discover")
async def discover_route(_):
    try:
        return web.json_response({"devices": await asyncio.to_thread(discover, 5)})
    except Exception as e:
        return web.json_response({"devices": [], "error": str(e) or type(e).__name__})


@routes.post("/api/admin/cast")
async def cast_route(req):
    """recast ou uncast sur le Hub enregistré, ou essai sur une autre adresse (pendant l'assistant)."""
    body = await req.json()
    app = req.app
    if body.get("hub_ip") and body["hub_ip"] != app["settings"]["hub_ip"]:
        if not _ipv4(body["hub_ip"]):
            raise web.HTTPBadRequest(text=i18n.t("Adresse du Nest Hub invalide."))
        trial = CastKeeper(body["hub_ip"], app["settings"]["hub_url"])
        ok = await asyncio.to_thread(trial.recast)
        trial.stop()
        return web.json_response({"ok": ok, "error": trial.last_error})
    keeper = app["cast"]
    ok = await asyncio.to_thread(keeper.uncast if body.get("action") == "uncast" else keeper.recast)
    return web.json_response({"ok": ok, "error": keeper.last_error})


def _agents_plugin(req):
    plugin = _host(req).plugins.get("agents")
    if not plugin or not hasattr(plugin, "hook_status"):
        raise web.HTTPNotFound()
    return plugin


@routes.get("/api/admin/agents/hooks")
async def agents_hooks(req):
    plugin = _agents_plugin(req)
    return web.json_response(await asyncio.to_thread(plugin.hook_status, raw_settings()["port"]))


@routes.post("/api/admin/agents/install")
async def agents_install(req):
    plugin = _agents_plugin(req)
    try:
        body = await req.json()
    except ValueError:
        raise web.HTTPBadRequest()
    if not isinstance(body, dict):
        raise web.HTTPBadRequest()
    agents = body.get("agents", list(plugin.hook_agents))
    remove, statusline = body.get("remove", False), body.get("statusline")
    if (not isinstance(agents, list) or not agents or len(agents) > len(plugin.hook_agents)
            or any(agent not in plugin.hook_agents for agent in agents)
            or not isinstance(remove, bool) or (statusline is not None and not isinstance(statusline, bool))):
        raise web.HTTPBadRequest()
    port = raw_settings()["port"]
    errors = await asyncio.to_thread(plugin.change_hooks, dict.fromkeys(agents), port, remove=remove, statusline=statusline)
    hooks = await asyncio.to_thread(plugin.hook_status, port)
    return web.json_response({"ok": not errors, "hooks": hooks, "errors": errors})


@routes.put("/api/admin/deck")
async def put_deck(req):
    try:
        _host(req).set_deck(await req.json())
    except ValueError as e:
        raise web.HTTPBadRequest(text=str(e))
    return web.json_response({"ok": True})


@routes.post("/api/admin/run")
async def admin_run(req):
    return web.json_response(await _host(req).run((await req.json()).get("actions", [])))


@routes.post("/api/admin/automation/{aid}/run")
async def automation_run(req):
    auto = req.app["automations"].find(req.match_info["aid"])
    if not auto:
        raise web.HTTPNotFound()
    return web.json_response(await _host(req).run(auto.get("actions")))


@routes.put("/api/admin/plugin/{pid}")
async def put_plugin(req):
    host, pid = _host(req), req.match_info["pid"]
    if pid not in host.plugins:
        raise web.HTTPNotFound()
    body = await req.json()
    if "config" in body:
        await host.set_config(pid, body["config"])
    if "enabled" in body:
        await host.set_enabled(pid, bool(body["enabled"]))
    return web.json_response({"ok": True})


@routes.get("/api/admin/apps")
async def apps(req):
    if "apps" not in req.app:
        req.app["apps"] = await asyncio.to_thread(installed_apps)
    return web.json_response({"running": await asyncio.to_thread(running_apps), "installed": req.app["apps"]})


@routes.get("/api/admin/app-icon")
async def app_icon_route(req):
    data = await asyncio.to_thread(app_icon, req.query.get("path", ""), req.query.get("process", ""))
    if not data:
        raise web.HTTPNotFound()
    return web.Response(body=data, content_type="image/png", headers={"Cache-Control": "max-age=86400"})


@routes.get("/api/admin/processes")
async def processes(_):
    return web.json_response(await asyncio.to_thread(process_list))


@routes.post("/api/admin/browse")
async def browse(_):
    """Ouvre la fenêtre Windows de choix de fichier sur ce PC et renvoie le programme choisi."""
    path = await asyncio.to_thread(browse_program)
    return web.json_response({"path": path, "process": os.path.basename(path) if path and path.lower().endswith(".exe") else ""})


@routes.get("/api/admin/icons")
async def icons(_):
    return web.json_response(sorted(p.name for p in ICONS.glob("*") if p.suffix.lower() in ICON_TYPES))


@routes.post("/api/admin/icon")
async def upload_icon(req):
    name = re.sub(r"[^\w.-]", "_", os.path.basename(req.query.get("name", "")))
    if os.path.splitext(name)[1].lower() not in ICON_TYPES:
        raise web.HTTPBadRequest(text=i18n.t("Format d'image non pris en charge."))
    data = await req.read()
    if len(data) > 1_000_000:
        raise web.HTTPBadRequest(text=i18n.t("Image trop lourde (1 Mo au plus)."))
    (ICONS / name).write_bytes(data)
    return web.json_response({"name": name})


# ---------- Démarrage ----------

def _announce(app, event):
    """Prévient l'appli de bureau qui a lancé le serveur (une ligne JSON sur la sortie standard)."""
    if not app["managed"]:
        return
    running = app["settings"]
    line = {"event": event, "port": running["port"], "url": f"http://127.0.0.1:{running['port']}/app",
            "hub_url": running["hub_url"], "lang": i18n.current(), "autostart": raw_settings()["autostart"]}
    print("DASHHUB " + json.dumps(line), file=sys.__stdout__, flush=True)


def _listen_stdin(state):
    """Commandes de l'appli de bureau: recast, uncast, quit. Fin de l'entrée standard = l'appli est partie: on s'arrête.

    state["app"] et state["loop"] suivent le serveur en cours, qui change à chaque redémarrage sur place.
    """
    def handle(command):
        app = state["app"]
        if command in ("recast", "uncast"):
            keeper = app["cast"]
            asyncio.get_running_loop().run_in_executor(None, keeper.recast if command == "recast" else keeper.uncast)
        elif command == "quit":
            app["exit"] = "quit"
            app["stop"].set()

    def read():
        for line in sys.stdin:
            state["loop"].call_soon_threadsafe(handle, line.strip())
        state["closed"] = True
        state["loop"].call_soon_threadsafe(handle, "quit")

    threading.Thread(target=read, daemon=True, name="stdin").start()


async def _close_streams(app):
    """Termine les flux d'événements ouverts: sinon l'arrêt attend qu'ils se ferment d'eux-mêmes (jusqu'à une minute)."""
    for queue in list(app["host"].clients):
        queue.put_nowait((None, None))


def _on_power(app, loop, event):
    """Veille ou arrêt: le Hub passe à l'horloge de nuit sans alerte. Réveil: on revérifie le cast tout de suite."""
    if event == "sleep":
        loop.call_soon_threadsafe(app["host"].publish, "power", {"state": "sleep"})
    else:
        app["cast"].wake.set()


async def _watch_address(app):
    """Adresse automatique: au démarrage de Windows le réseau arrive parfois après DashHub, et le DHCP peut la changer.
    Quand elle change, le serveur redémarre sur place avec la bonne, et le Hub est remis dessus."""
    while True:
        await asyncio.sleep(10)
        if raw_settings()["pc_ip"] not in ("", "auto"):
            continue
        current = await asyncio.to_thread(local_ip, app["settings"]["hub_ip"] or "192.168.0.1")
        if current != app["settings"]["pc_ip"] and current != "127.0.0.1":
            print(f"Adresse du PC changée: {app['settings']['pc_ip']} -> {current}, redémarrage.", flush=True)
            app["exit"] = RESTART
            app["stop"].set()
            return


async def _lifecycle(app):
    await app["host"].start()
    app["automations"].start()
    app["cast"].start(force=app["recast"])
    power.watch(lambda event: _on_power(app, app["loop"], event))
    watcher = asyncio.create_task(_watch_address(app))
    yield
    watcher.cancel()
    await app["automations"].stop()
    app["cast"].stop()
    await app["host"].stop()


def make_app(settings, managed=False):
    ICONS.mkdir(parents=True, exist_ok=True)
    settings["hub_url"] = f"http://{settings['pc_ip']}:{settings['port']}/"
    app = web.Application(middlewares=[guard(settings)], client_max_size=2_000_000)
    app["settings"] = settings
    app["managed"] = managed
    app["host"] = Host(settings)
    app["automations"] = Automations(app["host"])
    app["cast"] = CastKeeper(settings["hub_ip"], settings["hub_url"])
    app["stop"] = asyncio.Event()
    app["exit"] = None
    app.add_routes(routes)
    if (WEB / "assets").exists():
        app.router.add_static("/assets", WEB / "assets")
    app.router.add_static("/icons", ICONS)
    app.cleanup_ctx.append(_lifecycle)
    app.on_shutdown.append(_close_streams)
    return app


async def _run(state):
    settings = load_settings()
    i18n.set_language(settings["language"])
    app = make_app(settings, state["managed"])
    app["loop"] = asyncio.get_running_loop()
    # après un redémarrage avec une nouvelle adresse, le Hub affiche encore l'ancienne page: on la recharge
    app["recast"] = state.get("hub_url") not in (None, settings["hub_url"])
    state["hub_url"] = settings["hub_url"]
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        # 0.0.0.0: le démarrage ne plante pas si l'IP n'est pas encore attribuée au login. Le filtre est dans guard().
        await web.TCPSite(runner, "0.0.0.0", settings["port"]).start()
    except OSError:
        await runner.cleanup()
        port = free_port()  # port pris entre-temps par une autre appli: on en change plutôt que de ne pas démarrer
        print(f"Port {settings['port']} occupé, passage au port {port}.", flush=True)
        save_settings({"port": port})
        return RESTART
    state["app"], state["loop"] = app, asyncio.get_running_loop()
    if state["managed"] and not state.get("listening"):
        state["listening"] = True
        _listen_stdin(state)
    _announce(app, "ready")
    print(f"DashHub écoute sur le port {settings['port']}.", flush=True)
    try:
        await app["stop"].wait()
    finally:
        await runner.cleanup()
    return app["exit"]


def serve(managed=False):
    """Lance le serveur, et le relance sur place quand les réglages réseau changent.

    managed: lancé par l'appli de bureau, qui lit les annonces sur la sortie standard et envoie ses commandes sur l'entrée.
    """
    state = {"managed": managed}
    while True:
        try:
            result = asyncio.run(_run(state))
        except KeyboardInterrupt:
            return
        if result != RESTART or state.get("closed"):
            return

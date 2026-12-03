"""Cœur de DashHub: charge les extensions, tient l'état, diffuse aux écrans, exécute les actions."""
import asyncio
import importlib.util
import inspect
import sys
import time
import traceback
from contextvars import ContextVar

import aiohttp

from . import deck, i18n
from .api import Plugin
from .logic import OPS
from .paths import DATA, PLUGINS, USER_PLUGINS, read_json, save_disabled, write_json

_depth = ContextVar("depth", default=0)
_budget = ContextVar("budget", default=None)
MAX_ACTIONS = 500  # par appui ou par lancement: une répétition de répétitions ne s'emballe pas
VARS = DATA / "vars.json"
STATES = DATA / "states.json"


class Host:
    def __init__(self, settings):
        self.settings = settings
        self.data = DATA
        self.deck = deck.load()
        self.state = {"vars": _dict(read_json(VARS, {})), "states": _dict(read_json(STATES, {}))}
        self.clients = set()
        self.plugins = {}
        self.actions = {}
        self.controls = {}
        self.tasks = {}
        self.kicks = {}
        self.disabled = set(settings.get("disabled", []))
        self.notify_sink = None  # l'extension notifications s'y branche
        self.http = None

    # ----- extensions -----

    def discover(self):
        from .builtin import BUILTIN

        for cls in BUILTIN:
            self._add(cls, None)
        folders = [f for root in (PLUGINS, USER_PLUGINS) if root.exists() for f in sorted(root.iterdir())]
        for folder in folders:
            file = folder / "plugin.py"
            if not file.exists() or any(p.folder and p.folder.name == folder.name for p in self.plugins.values()):
                continue
            try:
                name = f"dashhub_ext_{folder.name}"
                spec = importlib.util.spec_from_file_location(name, file, submodule_search_locations=[str(folder)])
                module = importlib.util.module_from_spec(spec)
                sys.modules[name] = module
                spec.loader.exec_module(module)
                for cls in vars(module).values():
                    if isinstance(cls, type) and issubclass(cls, Plugin) and cls.__module__ == name:
                        self._add(cls, folder)
            except ImportError as e:
                # une extension liée à un autre système (Windows seulement, par exemple) est simplement absente ici
                print(f"Extension {folder.name} indisponible sur ce système: {e}", flush=True)
            except Exception:
                print(f"Extension {folder.name} illisible:\n{traceback.format_exc()}", flush=True)

    def _add(self, cls, folder):
        plugin = cls(self, folder)
        plugin.builtin = folder is None
        plugin.config = {f["key"]: f.get("default") for f in cls.settings}
        plugin.config.update(read_json(DATA / "plugins" / f"{cls.id}.json", {}))
        self.plugins[cls.id] = plugin

    def enabled(self, plugin):
        return plugin.builtin or plugin.id not in self.disabled

    async def start(self):
        self.http = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8))
        self.discover()
        for plugin in self.plugins.values():
            if self.enabled(plugin):
                await self._start(plugin)

    async def stop(self):
        for plugin in list(self.plugins.values()):
            await self._stop(plugin)
        await self.http.close()

    async def _start(self, plugin):
        plugin.error = None
        try:
            await plugin.start()
        except Exception as e:
            plugin.error = str(e) or type(e).__name__
            print(f"{plugin.id}: démarrage impossible:\n{traceback.format_exc()}", flush=True)
            return
        for kind, registry in (("action", self.actions), ("control", self.controls)):
            for key, (meta, fn) in plugin.declared(kind).items():
                registry[f"{plugin.id}.{key}"] = (meta, fn)
        if plugin.interval:
            self.kicks[plugin.id] = asyncio.Event()
            self.tasks[plugin.id] = asyncio.create_task(self._poll(plugin))

    async def _stop(self, plugin):
        task = self.tasks.pop(plugin.id, None)
        if task:
            task.cancel()
        for registry in (self.actions, self.controls):
            for key in [k for k in registry if k.startswith(plugin.id + ".")]:
                del registry[key]
        try:
            await plugin.stop()
        except Exception:
            pass
        for key in [k for k in self.state if k == plugin.id or k.startswith(plugin.id + "_")]:
            del self.state[key]
            self.publish("state", {key: None})

    async def _poll(self, plugin):
        kick = self.kicks[plugin.id]
        while True:
            if plugin.always or self.clients:
                try:
                    state = await plugin.poll()
                    plugin.error = None
                    if state is not None:
                        self.set_state(plugin.id, state)
                except Exception as e:
                    if plugin.error is None:  # une seule ligne dans le journal par panne
                        print(f"{plugin.id}: {e!r}", flush=True)
                    plugin.error = str(e) or type(e).__name__
            try:
                await asyncio.wait_for(kick.wait(), plugin.interval)
            except asyncio.TimeoutError:
                pass
            kick.clear()

    def kick(self, plugin_id=None):
        for pid, event in self.kicks.items():
            if plugin_id in (None, pid):
                event.set()

    async def set_enabled(self, plugin_id, on):
        plugin = self.plugins[plugin_id]
        if plugin.builtin or on == self.enabled(plugin):
            return
        (self.disabled.discard if on else self.disabled.add)(plugin_id)
        save_disabled(self.disabled)
        await (self._start(plugin) if on else self._stop(plugin))
        self.publish("manifest", {})

    async def set_config(self, plugin_id, values):
        plugin = self.plugins[plugin_id]
        for f in plugin.settings:
            key = f["key"]
            if key in values and not (f["kind"] == "secret" and values[key] == ""):  # secret vide: on garde l'ancien
                plugin.config[key] = values[key]
        write_json(DATA / "plugins" / f"{plugin_id}.json", plugin.config)
        if self.enabled(plugin):
            await plugin.configure()
            self.kick(plugin_id)
        self.publish("manifest", {})

    @staticmethod
    def _presets(plugin):
        """Boutons préfaits: un par action qui a un libellé court, plus ceux que l'extension déclare."""
        out = []
        for key, (meta, _) in plugin.declared("action").items():
            if meta.get("short"):
                defaults = {f["key"]: f["default"] for f in meta["fields"] if "default" in f}
                icon = meta.get("icon") or plugin.icon
                widget = {"type": "button", "w": 2, "h": 2, "label": meta["short"], "icon": icon,
                          "actions": [{"do": f"{plugin.id}.{key}", **defaults}]}
                if meta.get("iconOn"):
                    widget["iconOn"] = meta["iconOn"]
                out.append({"label": meta["short"], "icon": icon, "kind": "button", "widget": widget})
        return out + [dict(p) for p in plugin.presets]

    @staticmethod
    def _meta(meta, folder):
        out = {**meta, "label": i18n.t(meta["label"], folder), "fields": [i18n.translate_field(f, folder) for f in meta["fields"]]}
        if meta.get("short"):
            out["short"] = i18n.t(meta["short"], folder)
        return out

    def manifest(self, admin):
        out = []
        for p in self.plugins.values():
            on = self.enabled(p)
            loc = p.folder / "locales" if p.folder else None
            entry = {
                "id": p.id, "name": i18n.t(p.name, loc), "icon": p.icon, "description": i18n.t(p.description, loc),
                "category": p.category or p.id, "builtin": p.builtin, "enabled": on, "status": p.status() if on else None,
                "actions": [{**self._meta(m, loc), "id": f"{p.id}.{k}"} for k, (m, _) in p.declared("action").items()] if on else [],
                "controls": [{**self._meta(m, loc), "id": f"{p.id}.{k}"} for k, (m, _) in p.declared("control").items()] if on else [],
                "widgets": [i18n.translate_widget(w, loc) for w in p.widgets] if on else [],
                "presets": [i18n.translate_widget(x, loc) for x in self._presets(p)] if on else [],
                "strings": i18n.catalog(loc) if on and loc else {},
                "script": f"/ext/{p.id}/widget.js" if on and p.folder and (p.folder / "widget.js").exists() else None,
                "style": f"/ext/{p.id}/widget.css" if on and p.folder and (p.folder / "widget.css").exists() else None,
            }
            if admin:
                entry["settings"] = [i18n.translate_field(f, loc) for f in p.settings]
                entry["config"] = {f["key"]: ("" if f["kind"] == "secret" else p.config.get(f["key"])) for f in p.settings}
                entry["secrets_set"] = [f["key"] for f in p.settings if f["kind"] == "secret" and p.config.get(f["key"])]
            out.append(entry)
        return {"plugins": out, "ops": OPS, "lang": i18n.current(), "languages": i18n.LANGUAGES}

    # ----- état et diffusion -----

    def publish(self, event, data):
        for queue in self.clients:
            queue.put_nowait((event, data))

    def set_state(self, key, value):
        if self.state.get(key) != value:
            self.state[key] = value
            self.publish("state", {key: value})

    def set_var(self, name, value):
        self.set_state("vars", {**self.state["vars"], name: value})
        write_json(VARS, self.state["vars"])

    def advance(self, widget):
        """Bouton à états en boucle: passe à l'état suivant (0 est l'apparence par défaut)."""
        states = dict(self.state["states"])
        states[widget["id"]] = (states.get(widget["id"], 0) + 1) % (len(widget.get("rules") or []) + 1)
        self.set_state("states", states)
        write_json(STATES, states)

    def notify(self, app, title, body="", sticky=False, *, approval_id=None):
        now = time.time()
        item = {"id": f"x{now}", "app": app, "title": title, "body": body, "time": now, "sticky": sticky}
        if approval_id:
            item["approval_id"] = approval_id
        if self.notify_sink:
            self.notify_sink(item)
        else:
            self.publish("notify", item)

    def set_deck(self, cfg):
        self.deck = deck.clean(cfg)
        deck.save(self.deck)
        self.publish("deck", self.deck)
        self.kick()

    # ----- actions -----

    async def run(self, actions):
        """Exécute une liste d'actions. Renvoie celles que l'écran doit faire lui-même, et les erreurs."""
        out = {"client": [], "errors": []}
        depth = _depth.get()
        if depth > 8:
            out["errors"].append(i18n.t("Trop d'actions imbriquées."))
            return out
        token = _depth.set(depth + 1)
        budget = _budget.set([MAX_ACTIONS]) if depth == 0 else None
        try:
            for a in actions or []:
                if a.get("off"):
                    continue
                left = _budget.get()
                left[0] -= 1
                if left[0] < 0:
                    out["errors"].append(i18n.t("Trop d'actions d'un coup ({max} au plus).", max=MAX_ACTIONS))
                    break
                entry = self.actions.get(a.get("do"))
                if not entry:
                    out["errors"].append(i18n.t("Action indisponible: {action}", action=a.get("do")))
                    continue
                meta, fn = entry
                keys = [f["key"] for f in meta["fields"]] + meta.get("legacy", [])
                params = {k: a[k] for k in keys if k in a}
                try:
                    result = fn(**params)
                    if inspect.isawaitable(result):
                        result = await result
                    if isinstance(result, dict):
                        out["client"] += result.get("client", [])
                        out["errors"] += result.get("errors", [])
                except Exception as e:
                    plugin = self.plugins.get(a["do"].split(".")[0])
                    loc = plugin.folder / "locales" if plugin and plugin.folder else None
                    out["errors"].append(f"{i18n.t(meta['label'], loc)}: {e or type(e).__name__}")
        finally:
            _depth.reset(token)
            if budget is not None:
                _budget.reset(budget)
        if depth == 0:
            out["errors"] = list(dict.fromkeys(out["errors"]))  # une répétition ne répète pas la même erreur
            self.kick()
        return out

    async def set_control(self, widget, value):
        meta, fn = self.controls[widget.get("control")]
        params = {f["key"]: widget[f["key"]] for f in meta["fields"] if f["key"] in widget}
        await fn(value=min(max(float(value), 0.0), 1.0), **params)

    def widget_may(self, widget, do):
        """Un widget d'extension ne peut lancer que les actions de sa propre extension."""
        return do in self.actions and do.split(".")[0] == widget["type"].split(".")[0]


def _dict(value):
    return value if isinstance(value, dict) else {}

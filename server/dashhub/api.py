import inspect

from . import i18n


def field(key, label, kind="text", default=None, choices=None, help=None, **extra):
    out = {"key": key, "label": label, "kind": kind, **extra}
    if default is not None:
        out["default"] = default
    if choices is not None:
        out["choices"] = [c if isinstance(c, (list, tuple)) else [c, str(c)] for c in choices]
    if help:
        out["help"] = help
    return out


def action(id, label, fields=(), active=None, icon=None, short=None, icon_on=None, hidden=False):
    def wrap(fn):
        fn._dh = {"kind": "action", "id": id, "label": label, "fields": list(fields), "active": active, "icon": icon,
                  "short": short, "iconOn": icon_on, "hidden": hidden}
        return fn
    return wrap


def button(label, icon, do, icon_on=None, **params):
    widget = {"type": "button", "w": 2, "h": 2, "label": label, "icon": icon, "actions": [{"do": do, **params}]}
    if icon_on:
        widget["iconOn"] = icon_on
    return {"label": label, "icon": icon, "kind": "button", "widget": widget}


def preset(title, glyph, type, /, w=2, h=2, **props):
    return {"label": title, "icon": glyph, "kind": "widget", "widget": {"type": type, "w": w, "h": h, **props}}


def slider(label, icon, control, w=2, h=6, **params):
    return {"label": label, "icon": icon, "kind": "slider",
            "widget": {"type": "slider", "w": w, "h": h, "label": label, "icon": icon, "control": control, **params}}


def control(id, label, fields=(), value=None, muted=None, tap=None, icon=None):
    def wrap(fn):
        fn._dh = {"kind": "control", "id": id, "label": label, "fields": list(fields),
                  "value": value, "muted": muted, "tap": tap, "icon": icon}
        return fn
    return wrap


class Plugin:
    id = ""
    name = ""
    icon = "puzzle"
    description = ""
    interval = None
    always = False
    category = None
    presets = ()
    settings = ()
    widgets = ()

    def __init__(self, host, folder):
        self.host = host
        self.folder = folder
        self.config = {}
        self.error = None


    async def start(self):
        pass

    async def stop(self):
        pass

    async def poll(self):
        pass

    async def configure(self):
        pass

    def status(self):
        return self.error

    def routes(self):
        return []


    @property
    def http(self):
        return self.host.http

    @property
    def data_dir(self):
        path = self.host.data / "plugins"
        path.mkdir(parents=True, exist_ok=True)
        return path

    def t(self, text, **values):
        return i18n.t(text, self.folder / "locales" if self.folder else None, **values)

    def publish(self, state, part=None):
        self.host.set_state(f"{self.id}_{part}" if part else self.id, state)

    def refresh(self):
        self.host.kick(self.id)

    def notify(self, title, body="", app=None, sticky=False, *, approval_id=None):
        self.host.notify(app or self.t(self.name), title, body, sticky, approval_id=approval_id)

    def declared(self, kind):
        out = {}
        for _, fn in inspect.getmembers(self, inspect.ismethod):
            meta = getattr(fn, "_dh", None)
            if meta and meta["kind"] == kind:
                out[meta["id"]] = (meta, fn)
        return out

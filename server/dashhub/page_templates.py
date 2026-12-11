from . import deck, i18n

# Each entry fills a 16 by 10 half-cell grid. A disabled integration leaves
# its spot available for a clock or system meter.
TEMPLATES = {
    "focus": ("timer", (
        ("pomodoro", 0, 0, 10, 7, {}),
        ("clock", 10, 0, 6, 4, {}),
        ("reminders.list", 10, 4, 6, 6, {}),
        ("media.player", 0, 7, 10, 3, {"design": "bar"}),
    )),
    "agenda": ("calendar", (
        ("calendar.agenda", 0, 0, 10, 10, {}),
        ("calendar.month", 10, 0, 6, 6, {}),
        ("reminders.list", 10, 6, 6, 4, {}),
    )),
    "code": ("terminal", (
        ("github.prs", 0, 0, 10, 6, {}),
        ("agents.sessions", 0, 6, 10, 4, {}),
        ("github.repository", 10, 0, 6, 6, {"feed": "actions"}),
        ("github.stars", 10, 6, 6, 4, {}),
    )),
    "team": ("group", (
        ("trello.board", 0, 0, 8, 8, {}),
        ("slack.mentions", 8, 0, 8, 8, {}),
        ("mail.unread", 0, 8, 8, 2, {}),
        ("clock", 8, 8, 8, 2, {"date": False}),
    )),
    "games": ("gamepad", (
        ("steam.library", 0, 0, 11, 8, {}),
        ("steam.friends", 11, 0, 5, 6, {}),
        ("rings", 11, 6, 5, 4, {"metrics": ["cpu", "gpu"]}),
        ("slider", 0, 8, 11, 2, {"control": "windows.volume", "label": "core.pc_sound", "direction": "h"}),
    )),
    "music": ("music", (
        ("media.player", 0, 0, 10, 8, {}),
        ("media.lyrics", 10, 0, 6, 10, {}),
        ("slider", 0, 8, 10, 2, {"control": "windows.volume", "label": "core.pc_sound", "direction": "h"}),
    )),
    "cinema": ("film", (
        ("jellyfin.now", 0, 0, 9, 8, {}),
        ("jellyfin.shelf", 9, 0, 7, 10, {}),
        ("slider", 0, 8, 9, 2, {"control": "brightness.level", "display": "all", "label": "core.brightness", "direction": "h"}),
    )),
    "status": ("globe", (
        ("websites.status", 0, 0, 9, 6, {}),
        ("graph", 0, 6, 9, 4, {"path": "system.cpu", "label": "core.cpu", "max": 100, "unit": "%"}),
        ("clock", 9, 0, 7, 4, {}),
        ("rings", 9, 4, 7, 6, {"metrics": ["ram", "disk"]}),
    )),
    "maker": ("layers", (
        ("printers.status", 0, 0, 10, 7, {}),
        ("timer", 10, 0, 6, 4, {"mode": "up"}),
        ("reminders.list", 10, 4, 6, 6, {}),
        ("slider", 0, 7, 10, 3, {"control": "brightness.level", "display": "all", "label": "core.brightness", "direction": "h"}),
    )),
    "home": ("home", (
        ("homeassistant.activity", 0, 0, 9, 10, {}),
        ("weather.days", 9, 0, 7, 6, {}),
        ("clock", 9, 6, 7, 4, {}),
    )),
    "low_light": ("sun", (
        ("slider", 0, 0, 8, 6, {"control": "brightness.level", "display": "all", "label": "core.brightness"}),
        ("slider", 8, 0, 8, 6, {"control": "windows.volume", "label": "core.pc_sound"}),
        ("clock", 0, 6, 16, 4, {"date": False}),
    )),
}


def build(key, host):
    icon, slots = TEMPLATES[key]
    enabled = {m["type"] for p in host.plugins.values() if host.enabled(p) for m in p.widgets}
    controls = {f"{p.id}.{k}" for p in host.plugins.values() if host.enabled(p) for k in p.declared("control")}
    fallbacks = iter((kind, props) for kind, props in (
        ("clock", {"date": False}),
        ("rings", {"metrics": ["cpu", "ram"]}),
        ("graph", {"path": "system.cpu", "label": "core.cpu", "max": 100, "unit": "%"}),
        ("timer", {"mode": "down", "minutes": 25}),
    ) if not any(slot[0] == kind for slot in slots))
    widgets, optional = [], set()
    for kind, x, y, width, height, props in slots:
        missing = kind.split(".")[0] if "." in kind and kind not in enabled else None
        if props.get("control") and props["control"] not in controls:
            missing = props["control"].split(".")[0]
        if missing:
            plugin = host.plugins.get(missing)
            optional.add(i18n.t(plugin.name, plugin.folder / "locales" if plugin.folder else None) if plugin else missing)
            kind, props = next(fallbacks)
        if "label" in props:
            props = {**props, "label": i18n.t(props["label"])}
        widgets.append({"type": kind, "id": deck.new_id(), "x": x, "y": y, "w": width, "h": height, **props})
    page = deck.page(f"core.page_template_{key}", icon, widgets)
    return {"id": key, "page": page, "optional": sorted(optional)}


def starter(key, host):
    page = build(key, host)["page"]
    profile = {"id": deck.new_id(), "name": page["name"], "icon": page["icon"], "pages": [page["id"]]}
    return {**deck.empty(), "pages": [page], "profiles": [profile], "defaultProfile": profile["id"]}

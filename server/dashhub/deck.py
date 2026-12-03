"""Configuration des pages et des widgets (data/deck.json)."""
import os
import uuid

from . import i18n
from .paths import DATA, read_json, write_json

FILE = DATA / "deck.json"


def new_id():
    return uuid.uuid4().hex[:8]


def load():
    cfg = read_json(FILE, None)
    if not cfg:
        cfg = default()
        save(cfg)
    return clean(cfg)


def save(cfg):
    write_json(FILE, cfg)


def clean(cfg):
    """Complète ce qui manque pour que l'interface n'ait pas à tout vérifier."""
    if not isinstance(cfg, dict) or not isinstance(cfg.get("pages"), list) or not cfg["pages"]:
        raise ValueError(i18n.t("Il faut au moins une page."))
    cfg.setdefault("theme", {}).setdefault("accent", "#6b1a22")
    idle = cfg.setdefault("idle", {})
    idle.setdefault("seconds", 90)
    idle.setdefault("level", 0.2)
    for page in cfg["pages"]:
        page.setdefault("id", new_id())
        page.setdefault("name", "Page")
        page.setdefault("icon", "grid")
        page.setdefault("cols", 8)
        page.setdefault("rows", 5)
        for widget in page.setdefault("widgets", []):
            widget.setdefault("id", new_id())
    return cfg


def find(cfg, wid):
    for page in cfg["pages"]:
        for widget in page["widgets"]:
            if widget["id"] == wid:
                return widget
    return None


def all_actions(cfg):
    """Toutes les actions configurées, y compris celles imbriquées dans des conditions."""
    def walk(actions):
        for a in actions or []:
            yield a
            yield from walk(a.get("then"))
            yield from walk(a.get("else"))
    for page in cfg["pages"]:
        for widget in page["widgets"]:
            yield from walk(widget.get("actions"))


def default():
    """Les pages d'une installation neuve. Chaque page garde la musique à portée de main."""
    start = os.path.join(os.environ.get("ProgramData", r"C:\ProgramData"), "Microsoft", "Windows", "Start Menu", "Programs")
    user = os.path.join(os.environ.get("APPDATA", ""), "Microsoft", "Windows", "Start Menu", "Programs")

    def w(kind, x, y, width, height, **props):
        if "label" in props:  # les libellés sont écrits une fois, dans la langue choisie au premier lancement
            props["label"] = i18n.t(props["label"])
        return {"id": new_id(), "type": kind, "x": x, "y": y, "w": width, "h": height, **props}

    def key(x, y, label, icon, action, width=2, height=2, icon_on=None):
        extra = {"iconOn": icon_on} if icon_on else {}
        return w("button", x, y, width, height, label=label, icon=icon, actions=[action], **extra)

    def app(x, y, label, icon, shortcut, process, width=2, height=2):
        # une appli absente de ce PC ne reçoit pas de bouton: la case reste libre plutôt que de porter un bouton qui échoue
        if not os.path.isfile(shortcut):
            return None
        return key(x, y, label, icon, {"do": "windows.app", "path": shortcut, "process": process, "mode": "open"}, width, height)

    def slider(x, y, channel, label, icon, width, height, mix="monitoring"):
        return w("slider", x, y, width, height, control="sonar.volume", channel=channel, mix=mix, label=label, icon=icon)

    def settings(x, y, label, icon, page, height=2):
        return key(x, y, label, icon, {"do": "windows.settings", "page": page}, height=height)

    def hold(x, y, label, what):
        # rien au simple toucher: il faut un appui long pour éteindre ou redémarrer
        return w("button", x, y, 4, 2, label=label, icon="power", actions=[], holdActions=[{"do": "windows.power", "what": what}])

    def mute(x, y):
        return key(x, y, "Muet", "mic", {"do": "discord.mute"}, icon_on="mic-off")

    def deafen(x, y):
        return key(x, y, "Sourdine", "headphones", {"do": "discord.deafen"}, icon_on="headphones-off")

    def micro(x, y):
        return key(x, y, "Micro", "mic-wave", {"do": "sonar.mute", "channel": "chatCapture", "mix": "both"}, icon_on="mic-off")

    def terminal(x, y):
        return key(x, y, "Terminal", "terminal", {"do": "windows.open", "target": "wt.exe"})

    def key_combo(x, y, label, icon, keys, width=2, height=2):
        return key(x, y, label, icon, {"do": "keyboard.hotkey", "keys": keys}, width, height)

    def discord_volume(x, y, width, height):
        # le volume de sortie de Discord lui-même: marche avec ou sans SteelSeries Sonar
        return w("slider", x, y, width, height, control="discord.output", label="Discord", icon="headphones")

    steam = (os.path.join(start, "Steam", "Steam.lnk"), "Steam.exe")
    code = (os.path.join(start, "Visual Studio Code", "Visual Studio Code.lnk"), "Code.exe")
    brave = (os.path.join(start, "Brave.lnk"), "brave.exe")

    # Accueil: la musique et ses paroles, l'heure, la météo, la batterie, et de quoi gérer Discord
    home = [
        w("clock", 0, 0, 6, 3),
        w("weather.now", 0, 3, 4, 2),
        w("battery.list", 4, 3, 2, 2),
        mute(0, 5), deafen(2, 5),
        discord_volume(4, 5, 2, 5),
        w("discord.voice", 0, 7, 4, 3, compact=True),
        w("media.player", 6, 0, 10, 5),
        w("media.lyrics", 6, 5, 10, 5),
    ]
    # Discord et jeu: le salon, les messages, les volumes de partie, et la musique
    play = [
        w("discord.voice", 0, 0, 5, 6),
        w("discord.channel", 5, 0, 6, 6),
        w("media.player", 11, 0, 5, 6),
        mute(0, 6), deafen(2, 6),
        key(4, 6, "Quitter", "phone-off", {"do": "discord.leave"}, width=1),
        slider(5, 6, "game", "Jeu", "gamepad", 6, 2),
        slider(11, 6, "chatCapture", "Micro", "mic", 5, 2),
        app(0, 8, "Steam", "gamepad", *steam),
        key_combo(2, 8, "Game Bar", "layers", "win+g"),
        key(4, 8, "Capture", "camera", {"do": "windows.screenshot"}, width=1),
        slider(5, 8, "chatRender", "Chat", "chat", 6, 2),
        w("battery.list", 11, 8, 2, 2),
        w("clock", 13, 8, 3, 2),
    ]
    # Musique: la pochette en grand, les paroles, l'heure, et Discord en petit
    music = [
        w("media.player", 0, 0, 7, 10, design="cover"),
        w("media.lyrics", 7, 0, 9, 6),
        slider(7, 6, "media", "Média", "music", 9, 2),
        w("clock", 7, 8, 5, 2),
        mute(12, 8), deafen(14, 8),
    ]
    # Travail: les sessions Claude et Codex, les applis de dev, un minuteur de concentration
    work = [
        w("agents.sessions", 0, 0, 8, 6),
        w("agents.usage", 8, 0, 4, 4),
        w("clock", 12, 0, 4, 2),
        w("timer", 12, 2, 4, 2, label="Focus", minutes=25, mode="down"),
        mute(8, 4), deafen(10, 4),
        w("system.stats", 12, 4, 4, 2, metrics=["cpu", "ram"]),
        app(0, 6, "VS Code", "app", *code), terminal(2, 6),
        app(4, 6, "Brave", "globe", *brave),
        key(6, 6, "Veille", "moon", {"do": "windows.sleep"}),
        w("media.player", 0, 8, 8, 2, design="bar"),
        w("notifications.list", 8, 6, 8, 4),
    ]
    # Mixage: un curseur par canal, comme les molettes d'un Stream Deck +
    mixer = [
        slider(0, 0, "master", "Général", "volume", 2, 10),
        slider(2, 0, "game", "Jeu", "gamepad", 2, 10),
        slider(4, 0, "chatRender", "Chat", "chat", 2, 10),
        slider(6, 0, "chatCapture", "Micro", "mic", 2, 10),
        slider(8, 0, "media", "Média", "music", 2, 10),
        w("media.player", 10, 0, 6, 4),
        key(10, 4, "Casque", "headphones", {"do": "sonar.mute", "channel": "master", "mix": "monitoring"}, icon_on="headphones-off"),
        micro(12, 4),
        deafen(14, 4),
        w("slider", 10, 6, 6, 2, control="windows.volume", label="Son du PC", icon="volume"),
        discord_volume(10, 8, 6, 2),
    ]
    # PC: les gestes Windows de tous les jours, l'état de la machine, et la musique
    pc = [
        w("slider", 0, 0, 2, 6, control="windows.volume", label="Son du PC", icon="volume"),
        key(2, 0, "Verrouiller", "lock", {"do": "windows.lock"}),
        key(4, 0, "Veille", "moon", {"do": "windows.sleep"}),
        key(6, 0, "Écran éteint", "monitor", {"do": "windows.screen_off"}),
        key(8, 0, "Capture", "camera", {"do": "windows.screenshot"}),
        key(2, 2, "Explorateur", "folder", {"do": "windows.explorer"}),
        key(4, 2, "Tâches", "cpu", {"do": "windows.task_manager"}),
        key(6, 2, "Bureau", "grid", {"do": "windows.desktop"}),
        settings(8, 2, "Paramètres", "settings", ""),
        hold(2, 4, "Redémarrer, appui long", "restart"),
        hold(6, 4, "Éteindre, appui long", "shutdown"),
        w("clock", 10, 0, 6, 2),
        w("system.stats", 10, 2, 6, 4, metrics=["cpu", "ram", "gpu", "vram", "disk"]),
        w("media.player", 0, 6, 10, 4),
        w("value", 10, 6, 6, 2, label="Allumé depuis", icon="clock", text="{system.uptime}"),
        w("battery.list", 10, 8, 6, 2),
    ]

    def page(name, icon, widgets):
        return {"id": new_id(), "name": i18n.t(name), "icon": icon, "cols": 8, "rows": 5, "widgets": [x for x in widgets if x]}

    return {
        "theme": {"accent": "#6b1a22"},
        "idle": {"seconds": 90, "level": 0.2},
        "pages": [page("Accueil", "home", home), page("Discord et jeu", "gamepad", play), page("Musique", "music", music),
                  page("Travail", "terminal", work), page("Mixage", "sliders", mixer), page("PC", "monitor", pc)],
    }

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
        raise ValueError(i18n.t("core.you_need_at_least_one_page"))
    cfg.setdefault("theme", {}).setdefault("accent", "#6b1a22")
    idle = cfg.setdefault("idle", {})
    idle.setdefault("seconds", 90)
    idle.setdefault("level", 0.2)
    for page in cfg["pages"]:
        page.setdefault("id", new_id())
        page.setdefault("name", i18n.t("core.page"))
        page.setdefault("icon", "grid")
        page.setdefault("cols", 8)
        page.setdefault("rows", 5)
        for widget in page.setdefault("widgets", []):
            widget.setdefault("id", new_id())
    autos = cfg.get("automations")
    cfg["automations"] = [a for a in autos if isinstance(a, dict)] if isinstance(autos, list) else []
    for auto in cfg["automations"]:
        auto.setdefault("id", new_id())
        auto.setdefault("name", i18n.t("core.automation"))
        auto.setdefault("enabled", True)
        if not isinstance(auto.get("trigger"), dict):
            auto["trigger"] = {}
        auto["trigger"].setdefault("kind", "time")
        auto.setdefault("actions", [])
    return cfg


def find(cfg, wid):
    for page in cfg["pages"]:
        for widget in page["widgets"]:
            if widget["id"] == wid:
                return widget
    return None


def all_actions(cfg):
    """Toutes les actions configurées, y compris celles imbriquées (conditions, répétitions, gestes, automatisations)."""
    def walk(actions):
        for a in actions or []:
            yield a
            for key in ("then", "else", "actions"):
                yield from walk(a.get(key))
            for branch in a.get("branches") or []:
                yield from walk(branch.get("then"))
    for page in cfg["pages"]:
        for widget in page["widgets"]:
            for key in ("actions", "holdActions", "doubleActions"):
                yield from walk(widget.get(key))
    for auto in cfg.get("automations", []):
        yield from walk(auto.get("actions"))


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

    def state(name, when, **look):
        """Un état de bouton: son apparence quand la condition `when` (chemin, opérateur, valeur) est vraie."""
        path, op, *value = when
        for k in ("name", "label"):
            if k in look and "{" not in look[k]:
                look[k] = i18n.t(look[k])
        return {"name": i18n.t(name), "conds": [{"path": path, "op": op, **({"value": value[0]} if value else {})}], "join": "and", **look}

    # Discord: la touche dit ce qu'elle règle, et son état dit où on en est (micro coupé, sourdine)
    def mic(x, y, height=2):
        return w("button", x, y, 2, height, label="core.mic", icon="mic", actions=[{"do": "discord.mute"}],
                 rules=[state("core.off", ("discord.mute", "true"), label="core.mic_off", icon="mic-off", active=True)])

    def headset(x, y, height=2, width=2):
        return w("button", x, y, width, height, label="core.headset", icon="headphones", actions=[{"do": "discord.deafen"}],
                 rules=[state("core.deafened", ("discord.deaf", "true"), label="core.deafened", icon="headphones-off", active=True)])

    def leave(x, y, width=1, height=2):
        # seulement en vocal, avec le nom du salon. Absente, sa place revient à la touche voisine.
        return w("button", x, y, width, height, label="core.leave", icon="phone-off", actions=[{"do": "discord.leave"}],
                 showWhen={"path": "discord.channel", "op": "true"})

    def in_voice(widget):
        # le salon vocal ne s'affiche que quand on y est: hors vocal, le voisin s'agrandit
        return {**widget, "showWhen": {"path": "discord.channel", "op": "true"}}

    def sonar_mute(x, y, channel, label, icon, icon_off, muted_label, mix="monitoring"):
        path = f"sonar.{'monitoring' if mix == 'both' else mix}.{channel}.muted"
        return w("button", x, y, 2, 2, label=label, icon=icon, actions=[{"do": "sonar.mute", "channel": channel, "mix": mix}],
                 rules=[state("core.off", (path, "true"), label=muted_label, icon=icon_off, active=True)])

    def play(x, y, width=2, height=2):
        # comme sur un casque: un appui lance ou met en pause, deux appuis passent au titre suivant, un appui long revient au précédent
        return w("button", x, y, width, height, label="core.music", icon="play", actions=[{"do": "media.toggle"}],
                 doubleActions=[{"do": "media.next"}], holdActions=[{"do": "media.prev"}],
                 rules=[state("core.playing", ("media.playing", "true"), label="{media.title}", icon="pause", active=True)])

    def capture(x, y, width=2, height=2):
        # un appui: la capture d'une zone. Un appui long: tout l'écran, enregistré dans Images.
        return w("button", x, y, width, height, label="core.screenshot", icon="camera", actions=[{"do": "windows.screenshot"}],
                 holdActions=[{"do": "keyboard.hotkey", "keys": "win+printscreen"}])

    def game_bar(x, y):
        # un appui ouvre la Game Bar. Un appui long garde les 30 dernières secondes de jeu en vidéo.
        return w("button", x, y, 2, 2, label="core.game_bar", icon="layers", actions=[{"do": "keyboard.hotkey", "keys": "win+g"}],
                 holdActions=[{"do": "keyboard.hotkey", "keys": "win+alt+g"}])

    def pc_sound(x, y):
        return w("button", x, y, 2, 2, label="core.pc_sound", icon="volume", actions=[{"do": "windows.mute"}],
                 rules=[state("core.off", ("windows.muted", "true"), label="core.sound_off", icon="volume-off", active=True)])

    def hold(x, y, label, what, icon="power"):
        # rien au simple toucher: le texte dit qu'il faut maintenir, pour ne jamais éteindre le PC par mégarde
        return w("button", x, y, 4, 2, label=label, icon=icon, actions=[], holdActions=[{"do": "windows.power", "what": what}])

    def terminal(x, y):
        return key(x, y, "core.terminal", "terminal", {"do": "windows.open", "target": "wt.exe"})

    def discord_volume(x, y, width, height):
        # le volume de sortie de Discord lui-même: marche avec ou sans SteelSeries Sonar
        return w("slider", x, y, width, height, control="discord.output", label="core.discord", icon="headphones")

    steam = (os.path.join(start, "Steam", "Steam.lnk"), "Steam.exe")
    code = (os.path.join(start, "Visual Studio Code", "Visual Studio Code.lnk"), "Code.exe")
    brave = (os.path.join(start, "Brave.lnk"), "brave.exe")

    # Accueil: l'heure, la météo, la musique et ses paroles, et Discord à portée de doigt.
    # Hors vocal, l'horloge reprend la place du salon. Sans musique, le lecteur prend aussi celle des paroles.
    home = [
        w("clock", 0, 0, 6, 3),
        in_voice(w("discord.voice", 0, 3, 6, 2, compact=True)),
        w("weather.now", 0, 5, 4, 2),
        w("battery.list", 4, 5, 2, 2),
        mic(0, 7, 3), headset(2, 7, 3),
        discord_volume(4, 7, 2, 3),
        w("media.player", 6, 0, 10, 5),
        {**w("media.lyrics", 6, 5, 10, 5), "showWhen": {"path": "media.has", "op": "true"}},
    ]
    # Discord et jeu: le salon et ses messages, les volumes de partie, la musique.
    # Hors vocal, les messages prennent la place du salon, et le Casque celle de Quitter.
    game = [
        in_voice(w("discord.voice", 0, 0, 5, 6)),
        w("discord.channel", 5, 0, 6, 6),
        w("media.player", 11, 0, 5, 6),
        mic(0, 6), headset(2, 6), leave(4, 6),
        slider(5, 6, "game", "core.game", "gamepad", 6, 2),
        slider(11, 6, "chatCapture", "core.mic", "mic", 5, 2),
        app(0, 8, "Steam", "gamepad", *steam),
        game_bar(2, 8),
        capture(4, 8, width=1),
        slider(5, 8, "chatRender", "core.chat", "chat", 6, 2),
        w("battery.list", 11, 8, 2, 2),
        w("clock", 13, 8, 3, 2),
    ]
    # Musique: la pochette en grand, les paroles, le volume, l'heure, et Discord en petit
    music = [
        w("media.player", 0, 0, 7, 10, design="cover"),
        w("media.lyrics", 7, 0, 9, 6),
        slider(7, 6, "media", "core.media", "music", 9, 2),
        w("clock", 7, 8, 5, 2),
        mic(12, 8), headset(14, 8),
    ]
    # Travail: les sessions Claude et Codex, leur usage, les applis de dev, un minuteur de concentration
    work = [
        w("agents.sessions", 0, 0, 8, 6),
        w("agents.usage", 8, 0, 4, 4),
        w("clock", 12, 0, 4, 2),
        w("timer", 12, 2, 4, 2, label="core.focus", minutes=25, mode="down"),
        mic(8, 4), headset(10, 4),
        w("rings", 12, 4, 4, 2, metrics=["cpu", "ram"]),
        app(0, 6, "VS Code", "app", *code), terminal(2, 6),
        app(4, 6, "Brave", "globe", *brave),
        play(6, 6),
        w("media.player", 0, 8, 8, 2, design="bar"),
        w("notifications.list", 8, 6, 8, 4),
    ]
    # Mixage: un curseur par canal (toucher l'icône coupe le canal), et les coupures les plus utiles en touches
    mixer = [
        slider(0, 0, "master", "core.master", "volume", 2, 10),
        slider(2, 0, "game", "core.game", "gamepad", 2, 10),
        slider(4, 0, "chatRender", "core.chat", "chat", 2, 10),
        slider(6, 0, "chatCapture", "core.mic", "mic", 2, 10),
        slider(8, 0, "media", "core.media", "music", 2, 10),
        w("media.player", 10, 0, 6, 4),
        sonar_mute(10, 4, "master", "core.headset", "headphones", "headphones-off", "core.headset_off"),
        sonar_mute(12, 4, "chatCapture", "core.mic", "mic", "mic-off", "core.mic_off", mix="both"),
        headset(14, 4),
        w("slider", 10, 6, 6, 2, control="windows.volume", label="core.pc_sound", icon="volume"),
        discord_volume(10, 8, 6, 2),
    ]
    # PC: les gestes Windows de tous les jours, l'état de la machine, et la musique
    pc = [
        w("slider", 0, 0, 2, 6, control="windows.volume", label="core.pc_sound", icon="volume"),
        key(2, 0, "core.lock", "lock", {"do": "windows.lock"}),
        key(4, 0, "core.sleep", "moon", {"do": "windows.sleep"}),
        key(6, 0, "core.screen_off_2", "monitor", {"do": "windows.screen_off"}),
        capture(8, 0),
        key(2, 2, "core.file_explorer", "folder", {"do": "windows.explorer"}),
        key(4, 2, "core.task_manager_2", "cpu", {"do": "windows.task_manager"}),
        pc_sound(6, 2),
        settings(8, 2, "core.settings", "settings", ""),
        hold(2, 4, "core.hold_to_restart", "restart"),
        hold(6, 4, "core.hold_to_shut_down", "shutdown"),
        w("clock", 10, 0, 6, 2),
        w("rings", 10, 2, 6, 4, metrics=["cpu", "ram", "gpu", "disk"]),
        w("media.player", 0, 6, 10, 4),
        w("value", 10, 6, 6, 2, label="core.uptime", icon="clock", text="{system.uptime}"),
        w("battery.list", 10, 8, 6, 2),
    ]

    def page(name, icon, widgets):
        return {"id": new_id(), "name": i18n.t(name), "icon": icon, "cols": 8, "rows": 5, "widgets": [x for x in widgets if x]}

    return {
        "theme": {"accent": "#6b1a22"},
        "idle": {"seconds": 90, "level": 0.2},
        "pages": [page("core.home_2", "home", home), page("core.discord_and_gaming", "gamepad", game), page("core.music", "music", music),
                  page("core.work", "terminal", work), page("core.mixer", "sliders", mixer), page("core.pc", "monitor", pc)],
        "automations": [],
    }

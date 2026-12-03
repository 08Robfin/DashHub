"""API des extensions DashHub.

Une extension est un dossier plugins/<nom>/ avec un fichier plugin.py qui définit
une sous-classe de Plugin. Elle peut publier un état (des variables), déclarer des
actions pour les boutons, des contrôles pour les curseurs, et fournir des widgets
(widget.js, à côté de plugin.py). Voir docs/EXTENSIONS.md.
"""
import inspect

from . import i18n


def field(key, label, kind="text", default=None, choices=None, help=None, **extra):
    """Décrit un champ de formulaire que l'éditeur affiche.

    kind: text, textarea, number, bool, select, secret, keys, app, path, page, actions, list.
    choices: liste de [valeur, libellé] pour select.
    """
    out = {"key": key, "label": label, "kind": kind, **extra}
    if default is not None:
        out["default"] = default
    if choices is not None:
        out["choices"] = [c if isinstance(c, (list, tuple)) else [c, str(c)] for c in choices]
    if help:
        out["help"] = help
    return out


def action(id, label, fields=(), active=None, icon=None, short=None, icon_on=None, hidden=False):
    """Déclare une méthode comme action de bouton.

    active: chemin de variable qui dit si le bouton est allumé, par exemple
    "sonar.{mix}.{channel}.muted". Les accolades reprennent les champs de l'action.
    short: libellé court. S'il est donné, un bouton préfait apparaît dans la bibliothèque de l'éditeur.
    icon_on: icône du bouton préfait quand il est allumé. hidden: action réservée aux widgets, cachée dans l'éditeur.
    """
    def wrap(fn):
        fn._dh = {"kind": "action", "id": id, "label": label, "fields": list(fields), "active": active, "icon": icon,
                  "short": short, "iconOn": icon_on, "hidden": hidden}
        return fn
    return wrap


def button(label, icon, do, icon_on=None, **params):
    """Bouton préfait pour la bibliothèque de l'éditeur: un clic l'ajoute déjà réglé."""
    widget = {"type": "button", "w": 2, "h": 2, "label": label, "icon": icon, "actions": [{"do": do, **params}]}
    if icon_on:
        widget["iconOn"] = icon_on
    return {"label": label, "icon": icon, "kind": "button", "widget": widget}


def preset(title, glyph, type, /, w=2, h=2, **props):
    """Widget préfait quelconque pour la bibliothèque (une jauge déjà réglée, par exemple). title et glyph sont le nom et l'icône dans la bibliothèque."""
    return {"label": title, "icon": glyph, "kind": "widget", "widget": {"type": type, "w": w, "h": h, **props}}


def slider(label, icon, control, w=2, h=6, **params):
    """Curseur préfait pour la bibliothèque de l'éditeur."""
    return {"label": label, "icon": icon, "kind": "slider",
            "widget": {"type": "slider", "w": w, "h": h, "label": label, "icon": icon, "control": control, **params}}


def control(id, label, fields=(), value=None, muted=None, tap=None, icon=None):
    """Déclare une méthode comme réglage continu (curseur). Elle reçoit value entre 0 et 1.

    value et muted sont des chemins de variables. tap est l'action lancée quand on touche l'icône.
    """
    def wrap(fn):
        fn._dh = {"kind": "control", "id": id, "label": label, "fields": list(fields),
                  "value": value, "muted": muted, "tap": tap, "icon": icon}
        return fn
    return wrap


class Plugin:
    id = ""             # identifiant court, préfixe des actions et des variables
    name = ""           # nom affiché dans l'éditeur
    icon = "puzzle"
    description = ""
    interval = None     # secondes entre deux appels à poll(), None pour ne pas sonder
    always = False      # True: sonder même quand aucun écran n'est connecté
    category = None     # id d'une autre extension: ses éléments sont rangés avec les siens dans la bibliothèque
    presets = ()        # boutons et curseurs préfaits: button(...) et slider(...)
    settings = ()       # champs de réglage (field(...)) affichés dans l'éditeur
    widgets = ()        # widgets fournis par widget.js: dict(type, label, icon, w, h, fields)

    def __init__(self, host, folder):
        self.host = host
        self.folder = folder
        self.config = {}    # valeurs des réglages
        self.error = None

    # ----- à redéfinir -----

    async def start(self):
        """Appelé au démarrage et quand l'extension est activée."""

    async def stop(self):
        """Appelé à l'arrêt et quand l'extension est désactivée."""

    async def poll(self):
        """Renvoie l'état à publier sous state[self.id], ou None pour ne rien changer."""

    async def configure(self):
        """Appelé quand les réglages changent."""

    def status(self):
        """Phrase courte affichée dans l'éditeur (connexion, erreur), ou None."""
        return self.error

    def routes(self):
        """Routes HTTP propres à l'extension: [("GET", "art", handler)], servies sous /p/<id>/."""
        return []

    # ----- services -----

    @property
    def http(self):
        return self.host.http

    @property
    def data_dir(self):
        path = self.host.data / "plugins"
        path.mkdir(parents=True, exist_ok=True)
        return path

    def t(self, text, **values):
        """Traduit un texte de l'extension dans la langue choisie (voir locales/ dans son dossier)."""
        return i18n.t(text, self.folder / "locales" if self.folder else None, **values)

    def publish(self, state, part=None):
        """Publie l'état de l'extension. part range un gros morceau à part (variable <id>_<part>) pour ne pas le renvoyer à chaque changement."""
        self.host.set_state(f"{self.id}_{part}" if part else self.id, state)

    def refresh(self):
        """Demande un nouveau poll() tout de suite."""
        self.host.kick(self.id)

    def notify(self, title, body="", app=None, sticky=False, *, approval_id=None):
        """sticky: le bandeau reste affiché plus longtemps (une demande qui attend une réponse)."""
        self.host.notify(app or self.t(self.name), title, body, sticky, approval_id=approval_id)

    def declared(self, kind):
        out = {}
        for _, fn in inspect.getmembers(self, inspect.ismethod):
            meta = getattr(fn, "_dh", None)
            if meta and meta["kind"] == kind:
                out[meta["id"]] = (meta, fn)
        return out

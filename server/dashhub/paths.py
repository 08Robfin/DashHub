"""Emplacements et réglages de DashHub.

En développement, tout vit dans le dépôt (data/). Dans l'appli installée, le code et l'interface sont
dans le paquet, et les données de l'utilisateur dans son dossier d'applications (ou là où pointe --data).
"""
import json
import os
import random
import socket
import sys
from pathlib import Path

FROZEN = getattr(sys, "frozen", False)
# le code et l'interface: à côté de l'exécutable une fois empaqueté, la racine du dépôt sinon
BUNDLE = Path(getattr(sys, "_MEIPASS", "")) if FROZEN else Path(__file__).resolve().parents[2]


APP_ID = "com.dashhub.desktop"


def _arg(name):
    if name in sys.argv[:-1]:
        return sys.argv[sys.argv.index(name) + 1]
    return None


def _data_dir():
    chosen = _arg("--data") or os.environ.get("DASHHUB_DATA")
    if chosen:
        return Path(chosen)
    if not FROZEN:
        return BUNDLE / "data"
    # le même dossier que celui que l'appli de bureau passe avec --data (son identifiant Tauri)
    if sys.platform == "win32":
        return Path(os.environ.get("APPDATA", Path.home())) / APP_ID
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / APP_ID
    return Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / APP_ID


DATA = _data_dir()
PLUGINS = BUNDLE / "plugins"
USER_PLUGINS = DATA / "extensions"  # extensions ajoutées par l'utilisateur, à côté de celles fournies
WEB = BUNDLE / "web" / "dist"
ICONS = DATA / "icons"
SETTINGS = DATA / "settings.json"
LOG = DATA / "dashhub.log"

# pc_ip "auto": l'adresse de ce PC sur le réseau, recalculée à chaque démarrage
DEFAULTS = {"hub_ip": "", "pc_ip": "auto", "port": 0, "language": "auto", "onboarded": False, "autostart": True, "disabled": []}
PORTS = range(40000, 49000)  # assez haut pour éviter les outils de développement courants


def read_json(path, default):
    try:
        return json.loads(path.read_text("utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path, value):
    """Écriture atomique: pas de fichier tronqué si le PC s'éteint au mauvais moment."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=1), "utf-8")
    tmp.replace(path)


def raw_settings():
    """Les réglages tels qu'enregistrés, sans résoudre « auto »."""
    stored = read_json(SETTINGS, None)
    settings = {**DEFAULTS, **(stored or {})}
    if stored is not None and "onboarded" not in stored:
        settings["onboarded"] = bool(stored.get("hub_ip"))  # installation d'avant l'assistant: déjà configurée
    if not settings["port"]:
        settings["port"] = free_port()
    if stored != settings:
        write_json(SETTINGS, settings)
    return settings


def save_settings(patch):
    settings = {**raw_settings(), **patch}
    write_json(SETTINGS, settings)
    return settings


def load_settings():
    """Les réglages prêts à l'emploi: l'adresse du PC est résolue."""
    settings = raw_settings()
    if settings["pc_ip"] in ("", "auto"):
        settings["pc_ip"] = local_ip(settings["hub_ip"] or "192.168.0.1")
    return settings


def local_ip(toward):
    """Adresse de ce PC sur le réseau qui mène à `toward`. N'envoie aucun paquet."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect((toward, 9))
            return s.getsockname()[0]
        except OSError:
            return "127.0.0.1"


def port_free(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("0.0.0.0", int(port)))
            return True
        except (OSError, ValueError, OverflowError):
            return False


def free_port():
    """Un port libre tiré au hasard: peu de chances de croiser une autre appli."""
    for _ in range(200):
        port = random.choice(PORTS)
        if port_free(port):
            return port
    return 47615


def save_disabled(disabled):
    save_settings({"disabled": sorted(disabled)})

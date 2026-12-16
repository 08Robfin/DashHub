import json
import os
import random
import socket
import sys
from pathlib import Path

FROZEN = getattr(sys, "frozen", False)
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
    if sys.platform == "win32":
        return Path(os.environ.get("APPDATA", Path.home())) / APP_ID
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / APP_ID
    return Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / APP_ID


def _server_mode():
    return "--server" in sys.argv or os.environ.get("DASHHUB_MODE", "").strip().lower() == "server"


# "Where to host": this computer (the default, nothing changes) or a DashHub server that runs without a screen.
SERVER = _server_mode()
SERVER_PORT = 8770
DATA = _data_dir()
PLUGINS = BUNDLE / "plugins"
USER_PLUGINS = DATA / "extensions"
WEB = BUNDLE / "web" / "dist"
ICONS = DATA / "icons"
SETTINGS = DATA / "settings.json"
LOG = DATA / "dashhub.log"

DEFAULTS = {"hub_ip": "", "pc_ip": "auto", "port": 0, "language": "en", "onboarded": False, "autostart": True, "disabled": [], "opted": [],
            "clients": [], "others": "none", "casts": [], "keyboard": "auto", "api_limits": {}, "seen_version": "", "editor_accent": "system"}
KEYBOARDS = ("auto", "azerty", "qwerty", "qwertz")
PORTS = range(40000, 49000)


def read_json(path, default):
    try:
        return json.loads(path.read_text("utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=1), "utf-8")
    tmp.replace(path)


def _env_port(name, fallback):
    try:
        port = int(os.environ.get(name, "") or _arg("--" + name.lower().removeprefix("dashhub_").replace("_", "-")) or fallback)
    except ValueError:
        return fallback
    return port if 0 < port < 65536 else fallback


def server_ports(settings):
    """The two ports of a DashHub server: plain HTTP for the screens and Cast devices, HTTPS for the editor and the PCs."""
    return settings["port"], _env_port("DASHHUB_TLS_PORT", settings["port"] + 1)


def raw_settings():
    stored = read_json(SETTINGS, None)
    settings = {**DEFAULTS, **(stored or {})}
    if SERVER:
        settings["onboarded"] = True
        settings["autostart"] = False
        settings["port"] = _env_port("DASHHUB_PORT", stored.get("port") if stored and stored.get("port") else SERVER_PORT)
    if stored is not None and "onboarded" not in stored:
        settings["onboarded"] = bool(stored.get("hub_ip"))
    if stored is not None and "casts" not in stored:
        settings["casts"] = [{"ip": settings["hub_ip"], "name": "", "show": ""}] if settings["hub_ip"] else []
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
    settings = raw_settings()
    if SERVER and os.environ.get("DASHHUB_ADDRESS", "").strip():
        settings["pc_ip"] = os.environ["DASHHUB_ADDRESS"].strip()
    if settings["pc_ip"] in ("", "auto"):
        settings["pc_ip"] = local_ip(settings["hub_ip"] or "192.168.0.1")
    settings["_server"] = SERVER
    return settings


def local_ip(toward):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        for target in (toward, "192.168.0.1"):
            try:
                s.connect((target, 9))
                return s.getsockname()[0]
            except OSError:
                continue
    return "127.0.0.1"


def port_free(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("0.0.0.0", int(port)))
            return True
        except (OSError, ValueError, OverflowError):
            return False


def free_port():
    for _ in range(200):
        port = random.choice(PORTS)
        if port_free(port):
            return port
    return 47615


def save_disabled(disabled, opted=()):
    save_settings({"disabled": sorted(disabled), "opted": sorted(opted)})

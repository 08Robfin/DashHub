"""Ligne d'état pour Claude Code: transmet les niveaux d'usage à DashHub et affiche une ligne courte.

Claude Code lance ce script et lui donne un JSON sur l'entrée standard. Le port de DashHub est en argument.
"""
import json
import sys
import urllib.request
from pathlib import Path

try:  # le libellé de la semaine suit la langue de DashHub, en français si le noyau est introuvable
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "server"))
    from dashhub import i18n, paths

    i18n.set_language(paths.read_json(paths.SETTINGS, {}).get("language", "auto"))
    WEEK = i18n.t("agents.7_d", Path(__file__).parent / "locales")
except Exception:
    WEEK = "agents.7_d"

raw = sys.stdin.read()
port = sys.argv[1] if len(sys.argv) > 1 else "47615"
try:
    request = urllib.request.Request(f"http://127.0.0.1:{port}/p/agents/statusline", raw.encode("utf-8"), {"Content-Type": "application/json"})
    urllib.request.urlopen(request, timeout=1)
except Exception:
    pass  # DashHub éteint: la ligne d'état s'affiche quand même

try:
    data = json.loads(raw)
    parts = [(data.get("model") or {}).get("display_name", "")]
    limits = data.get("rate_limits") or {}
    for key, label in (("five_hour", "agents.5_h"), ("seven_day", WEEK)):
        if key in limits:
            parts.append(f"{label}: {round(limits[key]['used_percentage'])} %")
    print("  ".join(p for p in parts if p))
except Exception:
    pass

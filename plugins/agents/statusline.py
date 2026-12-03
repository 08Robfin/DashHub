import json
import os
import sys
import urllib.request
from pathlib import Path


def language():
    try:
        chosen = json.loads((Path(__file__).resolve().parents[1] / "settings.json").read_text("utf-8")).get("language", "auto")
    except (OSError, ValueError, AttributeError):
        chosen = "auto"
    return chosen if chosen != "auto" else (os.environ.get("LC_ALL") or os.environ.get("LC_MESSAGES") or os.environ.get("LANG") or "")[:2]


raw = sys.stdin.read()
port = sys.argv[1] if len(sys.argv) > 1 else "47615"
try:
    request = urllib.request.Request(f"http://127.0.0.1:{port}/p/agents/statusline", raw.encode("utf-8"), {"Content-Type": "application/json"})
    urllib.request.urlopen(request, timeout=1)
except Exception:
    pass

try:
    data = json.loads(raw)
    parts = [(data.get("model") or {}).get("display_name", "")]
    limits = data.get("rate_limits") or {}
    week = "7 j" if language() == "fr" else "7 d"
    for key, label in (("five_hour", "5 h"), ("seven_day", week)):
        if key in limits:
            parts.append(f"{label}: {round(limits[key]['used_percentage'])} %")
    print("  ".join(p for p in parts if p))
except Exception:
    pass

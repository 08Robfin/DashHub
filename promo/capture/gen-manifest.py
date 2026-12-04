"""Dump the Hub manifest in English without starting any plugin (no Discord, no hooks touched)."""
import json, os, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp(prefix="dashhub-promo-")
sys.path.insert(0, str(ROOT / "server"))
from dashhub import i18n  # noqa: E402
from dashhub.host import Host  # noqa: E402

i18n.set_language("en")
host = Host({})
host.discover()
for plugin in host.plugins.values():
    plugin.status = lambda: None  # status() needs a started plugin
out = {**host.manifest(admin=False), "access": "control"}
for entry in out["plugins"]:
    if entry["id"] == "sonar":
        entry["name"] = i18n.t("sonar.steelseries_sonar", host.plugins["sonar"].folder / "locales")  # the Windows name, also on a Linux build machine
Path(__file__).with_name("manifest.en.json").write_text(json.dumps(out, ensure_ascii=False))
print(len(out["plugins"]), "plugins:", ", ".join(p["id"] for p in out["plugins"]))

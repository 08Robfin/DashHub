"""Relie Claude Code et Codex à DashHub avec leurs hooks locaux.

python plugins/agents/install.py              ajoute les hooks (une sauvegarde est faite avant)
python plugins/agents/install.py --statusline  ajoute aussi la ligne d'état, si tu n'en as pas déjà une
python plugins/agents/install.py --remove      retire tout ce que ce script a ajouté
python plugins/agents/install.py --dry-run     montre ce qui serait ajouté, sans rien écrire
python plugins/agents/install.py --agent codex  ne configure que Codex
"""
import argparse
import json
import os
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))
from dashhub import i18n  # noqa: E402

LOCALES = Path(__file__).parent / "locales"
CLAUDE_SETTINGS = Path.home() / ".claude" / "settings.json"
CODEX_HOOKS = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex") / "hooks.json"
EVENTS = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure",
          "PermissionRequest", "PermissionDenied", "Notification", "Stop", "StopFailure", "SessionEnd"]
MARK = "/p/agents/"


def setting(key, default):
    from dashhub.paths import SETTINGS  # le dossier de données en cours: celui de l'appli installée, ou data/ en développement

    try:
        return json.loads(SETTINGS.read_text("utf-8")).get(key, default)
    except (OSError, ValueError):
        return default


def runner(script):
    """Commande qui lance un script de cette extension: python en développement, l'exécutable de l'appli une fois installée."""
    if getattr(sys, "frozen", False):
        return '"' + Path(sys.executable).as_posix() + '" --script agents/' + script
    return 'python -I "' + Path(__file__).with_name(script).resolve().as_posix() + '"'


def port():
    return setting("port", 47615)


def t(text, **values):
    return i18n.t(text, LOCALES, **values)


def ours(handler):
    command = str(handler.get("command", ""))
    return MARK in command or "approval_hook.py" in command and ("--script agents/" in command or str(ROOT).replace("\\", "/") in command)


def update_hooks(settings, desired, remove):
    hooks = settings.setdefault("hooks", {})
    for event, handler in desired.items():
        groups = []
        for group in hooks.get(event, []):
            handlers = [h for h in group.get("hooks", []) if not ours(h)]
            if handlers:
                groups.append({**group, "hooks": handlers})
        if not remove:
            groups.append({"hooks": [handler]})
        if groups:
            hooks[event] = groups
        else:
            hooks.pop(event, None)
    if not hooks:
        settings.pop("hooks")


def install(agent, args):
    path = CLAUDE_SETTINGS if agent == "claude" else CODEX_HOOKS
    source = path.read_text("utf-8-sig").strip() if path.exists() else ""
    settings = json.loads(source) if source else {}
    before = json.dumps(settings, sort_keys=True)
    desired = {}
    if agent == "claude":
        curl = "curl.exe" if sys.platform == "win32" else "curl"
        command = f'{curl} -s -m 2 -X POST -H "Content-Type: application/json" --data-binary @- http://127.0.0.1:{port()}{MARK}claude'
        desired = {event: {"type": "command", "command": command, "async": True, "timeout": 5} for event in EVENTS}
    desired["PermissionRequest"] = {
        "type": "command", "command": f'{runner("approval_hook.py")} {agent} {port()}', "timeout": 55,
    }
    update_hooks(settings, desired, args.remove)
    if agent == "claude":
        update_statusline(settings, args)
    if json.dumps(settings, sort_keys=True) == before:
        return print(t("{path} : rien à changer.", path=path))
    if args.dry_run:
        print(f"{path} : {t('retrait des hooks DashHub') if args.remove else desired['PermissionRequest']['command']}")
        return
    if path.exists():
        stamp = f"{time.strftime('%Y%m%d-%H%M%S')}-{time.time_ns() % 1_000_000_000:09d}"
        backup = path.with_name(f"{path.name}.avant-dashhub-{stamp}")
        shutil.copy2(path, backup)
        print(t("Sauvegarde : {backup}", backup=backup))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(settings, indent=2, ensure_ascii=False) + "\n", "utf-8")
    print(t("{path} : hooks DashHub retirés." if args.remove else "{path} : hooks DashHub installés.", path=path))
    if agent == "codex" and not args.remove:
        print(t("Valide le nouveau hook avec /hooks dans Codex CLI ou dans Paramètres > Hooks sur Codex Desktop."))


def update_statusline(settings, args):
    line = str((settings.get("statusLine") or {}).get("command", ""))
    mine = "statusline.py" in line and "agents" in line
    if args.remove and mine:
        settings.pop("statusLine", None)
    elif args.statusline and not args.remove:
        if line and not mine:
            print(t("Tu as déjà une ligne d'état. Je ne la remplace pas."))
        else:
            settings["statusLine"] = {"type": "command", "command": f'{runner("statusline.py")} {port()}'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--agent", choices=("claude", "codex", "all"), default="all")
    parser.add_argument("--remove", action="store_true")
    parser.add_argument("--statusline", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    i18n.set_language(setting("language", "auto"))
    for agent in ("claude", "codex") if args.agent == "all" else (args.agent,):
        install(agent, args)


if __name__ == "__main__":
    main()

"""Self-check for the translation files: python server/test_i18n.py

Every language has the same keys as French, every key starts with its namespace, every t("...") in the code names a key
that exists, and every key is used somewhere in the code.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LIT = re.compile(r'''"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`([^`$\\\n]*)`''')
CALL = re.compile(r"\bt\(([^()]*)")

# (dossier de traductions, fichiers de code qui s'en servent, clés visibles depuis ce code)
web = sorted((ROOT / "web/src/i18n/fr").glob("*.json"))
groups = [([ROOT / "server/dashhub/locales"], list((ROOT / "server/dashhub").rglob("*.py")))]
groups += [([p / "locales"], list(p.rglob("*.py")) + list(p.rglob("*.js"))) for p in sorted((ROOT / "plugins").iterdir()) if (p / "locales").is_dir()]
errors = []
# le web et les extensions partagent une seule table dans le navigateur: un préfixe n'appartient qu'à un seul dossier
for ns in {f.stem for f in web} & ({p.name for p in (ROOT / "plugins").iterdir()} | {"core"}):
    errors.append(f"web/src/i18n/*/{ns}.json uses the prefix of an extension or of the server")


def read(path):
    return json.loads(path.read_text("utf-8"))


def literals(files):
    for f in files:
        src = f.read_text("utf-8")
        yield f, [next(g for g in m.groups() if g is not None) for m in LIT.finditer(src)], CALL.findall(src)


catalogs = {}  # chemin du fichier fr -> clés
for fr in web + [ROOT / "server/dashhub/locales/fr.json"] + sorted(ROOT.glob("plugins/*/locales/fr.json")):
    keys = read(fr)
    ns = fr.stem if fr.parent.name == "fr" else ("core" if fr.parts[-3] == "dashhub" else fr.parts[-3])
    catalogs[fr] = set(keys)
    for k in keys:
        if not k.startswith(ns + "."):
            errors.append(f"{fr.relative_to(ROOT)}: {k} should start with {ns}.")
    langs = [fr.parents[1] / lang / fr.name for lang in ("en",)] if fr.parent.name == "fr" else [fr.with_name("en.json")]
    for other in langs:
        if not other.exists():
            errors.append(f"{other.relative_to(ROOT)} is missing")
            continue
        theirs = set(read(other))
        for k in sorted(set(keys) - theirs):
            errors.append(f"{other.relative_to(ROOT)}: missing {k}")
        for k in sorted(theirs - set(keys)):
            errors.append(f"{other.relative_to(ROOT)}: {k} is not in French")

web_keys = set().union(*(catalogs[f] for f in web))
core_keys = catalogs[ROOT / "server/dashhub/locales/fr.json"]
plugin_keys = set().union(*(k for f, k in catalogs.items() if "plugins" in f.parts))
scopes = [(list((ROOT / "web/src").rglob("*.ts*")), web_keys | plugin_keys), (list((ROOT / "server/dashhub").rglob("*.py")), core_keys)]
scopes += [(files, set(read(folders[0] / "fr.json")) | core_keys | web_keys) for folders, files in groups[1:]]

sources = ""
for files, known in scopes:
    for f, lits, calls in literals(files):
        sources += f.read_text("utf-8")
        if f.name in ("i18n.ts", "i18n.py"):
            continue
        for call in calls:
            for m in LIT.finditer(call):
                s = next(g for g in m.groups() if g is not None)
                if re.fullmatch(r"[a-z]+\.[a-z0-9_]+", s) and s not in known:
                    errors.append(f"{f.relative_to(ROOT)}: unknown key {s}")
                elif re.search(r"[À-ÿ]|[A-Za-z]\s+[A-Za-z]", s) and not s.startswith(("http", "{")):
                    errors.append(f"{f.relative_to(ROOT)}: text instead of a key in t(): {s!r}")

for fr, keys in catalogs.items():
    for k in sorted(k for k in keys if not re.search(f"[\"'`]{re.escape(k)}[\"'`]", sources)):
        errors.append(f"{fr.relative_to(ROOT)}: {k} is never used")

print("\n".join(errors) or f"ok: {sum(len(k) for k in catalogs.values())} keys")
sys.exit(1 if errors else 0)

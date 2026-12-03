"""Traductions.

Le code n'écrit que des clés: t("core.page"). Chaque langue a un fichier locales/<langue>.json qui associe
chaque clé à son texte. Une clé absente d'une langue prend le texte français (fr.json).
Le noyau a ses fichiers dans server/dashhub/locales/ (clés en core.), chaque extension dans plugins/<id>/locales/
(clés préfixées par l'id de l'extension).
Pour ajouter une langue: la déclarer dans LANGUAGES, puis ajouter les fichiers <code>.json.
"""
import locale
import os
import sys
from pathlib import Path

from .paths import read_json

SOURCE = "fr"
LANGUAGES = {"fr": "Français", "en": "English"}
CORE = Path(__file__).resolve().parent / "locales"

_lang = SOURCE
_catalogs = {}


def system_language():
    """La langue de l'interface du système, réduite à une langue gérée (anglais à défaut)."""
    code = ""
    if sys.platform == "win32":
        try:
            import ctypes

            code = locale.windows_locale.get(ctypes.windll.kernel32.GetUserDefaultUILanguage(), "")
        except Exception:
            code = ""
    if not code:
        code = os.environ.get("LC_ALL") or os.environ.get("LC_MESSAGES") or os.environ.get("LANG") or ""
    if not code:
        try:
            code = locale.getlocale()[0] or ""
        except ValueError:
            code = ""
    short = code.replace("-", "_").split("_")[0].lower()
    return short if short in LANGUAGES else "en"


def resolve(setting):
    return setting if setting in LANGUAGES else system_language()


def set_language(setting):
    global _lang
    _lang = resolve(setting)
    _catalogs.clear()
    return _lang


def current():
    return _lang


def catalog(folder=None):
    """Les traductions d'un dossier (celui du noyau par défaut) pour la langue courante, complétées par le français."""
    folder = Path(folder) if folder else CORE
    key = str(folder)
    if key not in _catalogs:
        _catalogs[key] = {**read_json(folder / f"{SOURCE}.json", {}), **read_json(folder / f"{_lang}.json", {})}
    return _catalogs[key]


def t(text, folder=None, **values):
    """Traduit une clé, puis remplace les {noms} par leurs valeurs. Un texte qui n'est pas une clé revient tel quel."""
    if not isinstance(text, str) or not text:
        return text
    out = catalog(folder).get(text) or (catalog().get(text) if folder else None) or text
    return out.format(**values) if values else out


TEXT_KEYS = ("label", "help", "description", "short", "plus", "minus", "zero", "placeholder")


def translate_field(f, folder=None):
    """Copie traduite d'une description de champ (libellé, aide, choix)."""
    out = {k: (t(v, folder) if k in TEXT_KEYS else v) for k, v in f.items()}
    if "choices" in f:
        out["choices"] = [[value, t(label, folder)] for value, label in f["choices"]]
    if "fields" in f:
        out["fields"] = [translate_field(x, folder) for x in f["fields"]]
    return out


def translate_widget(w, folder=None):
    """Copie traduite d'un widget préfait ou d'une description de widget."""
    out = {k: (t(v, folder) if k in ("label", "text") else v) for k, v in w.items()}
    if "fields" in w:
        out["fields"] = [translate_field(x, folder) for x in w["fields"]]
    if "widget" in w:
        out["widget"] = translate_widget(w["widget"], folder)
    return out


def strings(folders):
    """Toutes les traductions de l'interface pour la langue courante: le noyau puis les extensions."""
    out = {}
    for folder in folders:
        out.update(catalog(folder / "locales") if folder else {})
    return out

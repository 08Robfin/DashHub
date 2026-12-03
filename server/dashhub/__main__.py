"""Point d'entrée du serveur.

python -m dashhub              serveur, et affichage sur le Nest Hub
python -m dashhub --managed    lancé par l'appli de bureau: annonces sur la sortie standard, journal dans le dossier de données
python -m dashhub --data DIR   dossier de données à utiliser (réglages, pages, icônes)
python -m dashhub --script agents/approval_hook.py ARGS   lance un script d'une extension fournie (pour les hooks)
"""
import sys

from .paths import LOG


def run_script():
    """Lance un script d'une extension fournie, comme le ferait python. Sert aux hooks quand Python n'est pas installé."""
    import runpy

    from .paths import PLUGINS

    i = sys.argv.index("--script")
    path = (PLUGINS / sys.argv[i + 1]).resolve()
    if PLUGINS.resolve() not in path.parents or path.suffix != ".py" or not path.is_file():
        sys.exit(f"Script inconnu: {sys.argv[i + 1]}")
    sys.argv = [str(path), *sys.argv[i + 2:]]
    runpy.run_path(str(path), run_name="__main__")


def main():
    if "--script" in sys.argv:
        return run_script()
    managed = "--managed" in sys.argv
    if managed:
        # la sortie standard est réservée aux annonces pour l'appli de bureau: le reste part dans le journal
        LOG.parent.mkdir(parents=True, exist_ok=True)
        if LOG.exists() and LOG.stat().st_size > 1_000_000:
            LOG.replace(LOG.with_suffix(".old.log"))
        sys.stdout = sys.stderr = open(LOG, "a", encoding="utf-8", buffering=1)
    from .web import serve

    serve(managed)


if __name__ == "__main__":
    main()

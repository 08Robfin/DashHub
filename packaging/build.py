"""Construit le serveur empaqueté et le dépose dans l'appli de bureau.

python packaging/build.py             compile web/ (pnpm build), puis le serveur (PyInstaller)
python packaging/build.py --skip-web  réutilise web/dist tel quel

Résultat: desktop/src-tauri/resources/server/dashhub-server(.exe), prêt pour cargo tauri build.
Prérequis: python -m pip install -r server/requirements.txt pyinstaller, et pnpm pour web/.
"""
import argparse
import json
import os
import tempfile
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "packaging" / "build"
TARGET = ROOT / "desktop" / "src-tauri" / "resources" / "server"


def run(cmd, cwd):
    print("+", " ".join(map(str, cmd)), flush=True)
    subprocess.run(cmd, cwd=cwd, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--skip-web", action="store_true", help="ne recompile pas web/")
    args = parser.parse_args()

    if not args.skip_web:
        pnpm = shutil.which("pnpm")
        if not pnpm:
            sys.exit("pnpm introuvable: installe-le, ou compile web/ toi-même et passe --skip-web.")
        if not (ROOT / "web" / "node_modules").exists():
            run([pnpm, "install", "--frozen-lockfile"], ROOT / "web")
        run([pnpm, "build"], ROOT / "web")

    command = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean",
               "--distpath", BUILD / "dist", "--workpath", BUILD / "work",
               ROOT / "packaging" / "dashhub-server.spec"]
    repo = os.environ.get("DASHHUB_UPDATE_REPOSITORY")
    keys = os.environ.get("DASHHUB_UPDATE_PUBLIC_KEYS")
    # Keep the trust roots immutable in the application bundle, never in user settings.
    if sys.platform == "win32" and (repo or keys):
        sys.path.insert(0, str(ROOT / "server"))
        from dashhub.update_security import REPOSITORY, public_keys
        if not repo or not keys or not REPOSITORY.fullmatch(repo):
            parser.error("Provide a public release OWNER/REPO and the update public key(s)")
        public_keys(keys)
        platform = os.environ.get("DASHHUB_UPDATE_PLATFORM", "windows-x64")
        if platform not in ("windows-x64", "windows-arm64"):
            parser.error("Unrecognized updater platform")
        with tempfile.TemporaryDirectory() as work:
            config = Path(work) / "dashhub-update-config.json"
            config.write_text(json.dumps({"repository": repo, "keys": keys, "platform": platform}), encoding="utf-8")
            os.environ["DASHHUB_UPDATE_BUILD_CONFIG"] = str(config)
            try:
                run(command, ROOT)
            finally:
                os.environ.pop("DASHHUB_UPDATE_BUILD_CONFIG", None)
    else:
        os.environ.pop("DASHHUB_UPDATE_BUILD_CONFIG", None)
        run(command, ROOT)

    shutil.rmtree(TARGET, ignore_errors=True)
    shutil.copytree(BUILD / "dist" / "dashhub-server", TARGET, symlinks=True)
    exe = TARGET / ("dashhub-server.exe" if sys.platform == "win32" else "dashhub-server")
    assert exe.exists(), f"{exe} manque après la compilation"
    size = sum(f.stat().st_size for f in TARGET.rglob("*") if f.is_file())
    print(f"Serveur prêt: {exe} ({size / 1e6:.0f} Mo)")


if __name__ == "__main__":
    main()

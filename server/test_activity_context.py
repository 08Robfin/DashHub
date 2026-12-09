import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "plugins" / "activity"))
import context


def window(app, title="", *, pid=0, fullscreen=False):
    return SimpleNamespace(app=app, title=title, pid=pid, window_id="one", fullscreen=fullscreen)


class ActivityContextTests(unittest.TestCase):
    def setUp(self):
        self.resolver = context.ContextResolver()

    def test_common_editor_resolves_project_and_language_without_an_ide_extension(self):
        result = self.resolver.resolve(window("Code.exe", "main.py - widget - Visual Studio Code"), {})
        self.assertEqual((result["app"], result["app_id"], result["category"]), ("Visual Studio Code", "code", "development"))
        self.assertEqual((result["project"], result["language"], result["editor"]), ("widget", "Python", "Visual Studio Code"))
        self.assertFalse(result["file"])
        self.assertNotIn("main.py", str(result))

    def test_unknown_ide_reports_unknown(self):
        result = self.resolver.resolve(window("someapp", "private.py - Secret Project"), {})
        self.assertEqual(result["category"], "other")
        self.assertEqual(result["project"], "")
        self.assertEqual(result["language"], "")
        self.assertNotIn("Secret", str(result))

    def test_only_advanced_mode_with_explicit_file_history_records_basename(self):
        w = window("Cursor.exe", r"C:\Users\someone\main.ts - demo - Cursor")
        for config in ({"mode": "standard", "file_history": True}, {"mode": "advanced"}, {"mode": "advanced", "file_history": "false"}):
            self.assertEqual(self.resolver.resolve(w, config)["file"], "")
        result = self.resolver.resolve(w, {"mode": "advanced", "file_history": True})
        self.assertEqual(result["file"], "main.ts")
        self.assertNotIn("Users", str(result))
        result = self.resolver.resolve(w, {"mode": "essential", "file_history": True})
        self.assertEqual(result["language"], "")
        self.assertEqual(result["project"], "")

    def test_rules_and_exclusions(self):
        w = window("Chrome.exe", "Private tab")
        result = self.resolver.resolve(w, {"rules": ["chr*=Study", "chrome=wrong"]})
        self.assertEqual(result["category"], "study")
        self.assertIsNone(self.resolver.resolve(w, {"exclude_apps": ["Google Chrome"]}))
        self.assertIsNone(self.resolver.resolve(w, {"rules": [{"app": "chrome", "category": "gaming"}], "exclude_categories": ["GAM*"]}))
        self.assertIsNone(self.resolver.resolve(window("code", "index.js - secret - Visual Studio Code"),
                                              {"mode": "essential", "exclude_projects": ["sec*"]}))

    def test_fullscreen_is_not_a_game_but_manual_rules_work(self):
        win = window("LibreOffice", fullscreen=True)
        self.assertEqual(self.resolver.resolve(win, {})["game"], "")
        self.assertEqual(self.resolver.resolve(win, {"rules": ["libreoffice=gaming"]})["game"], "LibreOffice")
        self.assertFalse(self.resolver.resolve(window("steam", fullscreen=True), {})["game"])

    def test_bounded_git_resolution_and_branch_switch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "project"
            (root / ".git").mkdir(parents=True)
            head = root / ".git" / "HEAD"
            head.write_text("ref: refs/heads/main\n", encoding="utf-8")
            (root / "sub").mkdir()
            (root / "sub" / "app.ts").touch()
            w = window("zed", f"{root / 'sub' / 'app.ts'} - Zed")
            first = self.resolver.resolve(w, {})
            self.assertEqual((first["project"], first["branch"], first["language"]), ("project", "main", "TypeScript"))
            head.write_text("ref: refs/heads/feature/dark-mode\n", encoding="utf-8")
            self.assertEqual(self.resolver.resolve(w, {})["branch"], "feature/dark-mode")
            self.assertNotIn(tmp, str(first))

    def test_steam_manifest_identifies_game_and_uses_stable_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            library = Path(tmp) / "steamapps"
            game = library / "common" / "UnusualGame"
            game.mkdir(parents=True)
            (library / "appmanifest_42.acf").write_text('"AppState" { "appid" "42" "name" "Unusual Game" "installdir" "UnusualGame" }', encoding="utf-8")
            with patch.object(self.resolver, "_process", return_value=(str(game / "binary"), "")):
                result = self.resolver.resolve(window("binary", pid=42), {})
            self.assertEqual((result["game"], result["app_id"], result["category"]), ("Unusual Game", "steam:42", "gaming"))
            self.assertNotIn(tmp, str(result))

    def test_public_workspace_title_does_not_import_full_home_path(self):
        result = self.resolver.resolve(window("code", "settings.json - /home/person/secret - Visual Studio Code"), {})
        self.assertEqual(result["project"], "secret")
        self.assertNotIn("/home", str(result))

    def test_editor_families_and_generic_opt_in(self):
        for app, title, editor, language in (
            ("pycharm64", "metronome – src/beat.py", "PyCharm", "Python"),
            ("devenv", "instrument - app.cpp - Microsoft Visual Studio", "Visual Studio", "C++"),
            ("xcode", "music - Player.swift", "Xcode", "Swift"),
            ("Notepad++.exe", "main.rs - Notepad++", "Notepad++", "Rust"),
            ("kitty", "nvim index.js", "Neovim", "JavaScript"),
            ("godot", "Bento - Godot", "Godot", ""),
        ):
            with self.subTest(app=app):
                result = self.resolver.resolve(window(app, title), {})
                self.assertEqual((result["category"], result["editor"], result["language"]), ("development", editor, language))
        generic = self.resolver.resolve(window("SomeEditor", "shell.sh"), {"rules": ["someeditor=development"]})
        self.assertEqual((generic["editor"], generic["project"], generic["language"]), ("SomeEditor", "", "Shell"))
        terminal = self.resolver.resolve(window("kitty", "Untrusted title ending in app.py"), {})
        self.assertEqual((terminal["category"], terminal["language"], terminal["file"]), ("system", "", ""))

    def test_local_gog_and_xbox_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for platform, slug, name, marker, content in (
                ("GOG Games", "gog:10", "Ten", "goggame-10.info", '{"gameId":10,"name":"Ten"}'),
                ("XboxGames", "xbox:fictional.ten", "Ten", "Content/MicrosoftGame.config",
                 '<Game><Identity Name="Fictional.Ten"/><ShellVisuals DisplayName="Ten"/></Game>'),
                ("Battle.net", "battle.net:d3", "Diablo III", ".build.info", "Active!DEC:1|Product!STRING:0\n1|d3\n"),
            ):
                with self.subTest(platform=platform):
                    folder = root / platform / "Folder"
                    path = folder / marker
                    path.parent.mkdir(parents=True)
                    path.write_text(content, encoding="utf-8")
                    with patch.object(self.resolver, "_process", return_value=(str(folder / "Content" / "Game.exe"), "")):
                        self.resolver.clear()
                        result = self.resolver.resolve(window("Game.exe", pid=42), {})
                        self.assertEqual((result["app_id"], result["game"]), (slug, name))

    def test_bounded_metadata_caches(self):
        with patch("context.psutil.Process") as process:
            process.return_value.exe.return_value = os.path.join("missing", "unknown")
            for pid in range(1, context.PROCESS_LIMIT * 2):
                self.resolver.resolve(window("unknown", pid=pid), {})
        self.assertLessEqual(len(self.resolver.processes), context.PROCESS_LIMIT)


if __name__ == "__main__":
    unittest.main()

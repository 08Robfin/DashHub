"""Native macOS contract tests. Never inject real input or modify the general clipboard."""
import asyncio
import importlib.util
import plistlib
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

if sys.platform != "darwin":
    print("macOS native tests: skipped on this platform")
    raise SystemExit(0)

import objc
from AppKit import NSPasteboard
from PIL import Image
from dashhub.macos import input as minput, layout as maclayout, permissions as macpermissions, hardware as machardware
from dashhub.builtin import BUILTIN
from dashhub.macos import builtin as macos

ROOT = Path(__file__).resolve().parents[1]


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_input():
    native = maclayout.mapping()
    assert native and all(key in native for key in ("a", "c", "z"))
    assert minput.KEYS["a"] == 0 and minput.KEYS["y"] == 16 and minput.KEYS["t"] == 17
    with mock.patch.object(minput, "AXIsProcessTrusted", return_value=False), mock.patch.object(minput, "_post") as post:
        try:
            minput.hotkey("cmd+c")
        except PermissionError:
            pass
        else:
            raise AssertionError("Input must fail closed without Accessibility")
        post.assert_not_called()
    with mock.patch.object(minput, "require_access"), mock.patch.object(maclayout, "mapping", return_value={"c": (8, ())}), mock.patch.object(minput, "_post") as post:
        minput.hotkey("cmd+c")
        assert post.call_count == 4
        post.reset_mock()
        minput.type_text("é😀")
        assert post.call_count == 4
    with mock.patch.object(minput, "require_access"), mock.patch.object(maclayout, "mapping", return_value={"a": (12, ()), "1": (18, ("shift",))}), mock.patch.object(minput, "_key") as key:
        minput.hotkey("cmd+a")
        assert key.call_args_list[1].args[0] == 12
        key.reset_mock()
        minput.hotkey("cmd+1")
        assert key.call_args_list[1].args[0] == minput.MODS["shift"][0]
        assert key.call_args_list[2].args[0] == 18


def test_permissions():
    status = macpermissions.status()
    assert status["macos"] and isinstance(status["accessibility"], bool)
    assert status["network"] is None and status["automation"] is None
    with mock.patch.object(macpermissions.subprocess, "run") as run:
        try:
            macpermissions.open_pane("unknown")
        except ValueError:
            pass
        else:
            raise AssertionError("Unexpected permission pane accepted")
        run.assert_not_called()
        macpermissions.open_pane("accessibility")
        assert run.call_args.args[0][0] == "/usr/bin/open"


def test_apps():
    assert {"windows", "keyboard", "mouse"} <= {cls.id for cls in BUILTIN}
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "Example.app"
        (path / "Contents").mkdir(parents=True)
        (path / "Contents" / "Info.plist").write_bytes(plistlib.dumps({"CFBundleIdentifier": "com.example.Test", "CFBundleName": "Example"}))
        assert macos.process_of(path) == "com.example.test"
        assert macos._entry(path)["name"] == "Example"
    assert macos.installed_apps(), "No macOS system applications discovered"
    with mock.patch.object(macos, "_script", return_value="42|false|20"):
        assert macos.volume_state() == (0.42, False, 0.2)
    with mock.patch.object(macos, "_script") as script:
        macos.set_volume(5)
        script.assert_called_once_with("set volume output volume 100")
    with mock.patch.object(macos, "_script", return_value="missing value|missing value|20"):
        assert macos.volume_state() == (None, None, 0.2)
        try:
            macos._master_volume()
        except RuntimeError:
            pass
        else:
            raise AssertionError("Unsupported hardware must not report a fake volume")
    with mock.patch.object(macos, "volume_state", side_effect=[(0.5, False, 0.4), (0.5, False, 0.0), (0.5, False, 0.0), (0.5, False, 0.4)]), mock.patch.object(macos, "_script") as script:
        assert macos._master_volume(mute=True, microphone=True) == (0.0, True)
        assert macos._master_volume(mute=False, microphone=True) == (0.4, False)
        assert script.call_args_list == [mock.call("set volume input volume 0"), mock.call("set volume input volume 40")]


def test_clipboard():
    plugin = load("mac_clipboard_test", ROOT / "plugins/clipboard/plugin.py")
    backend = plugin.MacOS()
    with objc.autorelease_pool(), tempfile.TemporaryDirectory() as temp:
        board = NSPasteboard.pasteboardWithUniqueName()
        backend.board = SimpleNamespace(generalPasteboard=lambda: board)
        try:
            backend.clear()
            first = backend.seq()
            backend.set_text("DashHub é 😀")
            assert backend.seq() != first
            assert backend.text() == "DashHub é 😀"
            assert plugin.kind(backend.formats()) == "text"
            path = Path(temp) / "test.png"
            Image.new("RGB", (4,4)).save(path)
            backend.set_image(str(path))
            assert plugin.kind(backend.formats()) == "image"
            backend.set_files([str(path)])
            assert plugin.kind(backend.formats()) == "files"
            assert len(backend.files()) == 1
        finally:
            board.releaseGlobally()


def test_media():
    media = load("mac_media_test", ROOT / "plugins/media/macos.py")
    sep = media.SEPARATOR
    data = media.parse("Spotify", sep.join(["playing","Song","Artist","120000","15.5",""]))
    assert data["dur"] == 120 and data["pos"] == 15.5 and data["playing"]
    assert media.parse("Music", sep.join(["paused","Song","Artist","120","2",""]))["dur"] == 120
    assert media.parse("Music", "") is None
    async def verify():
        backend = media.Backend(None)
        for app, command in (("Music", "stop"), ("Spotify", "pause")):
            with mock.patch.object(backend, "read", new_callable=mock.AsyncMock, return_value={"app": app}), mock.patch.object(media, "tell") as tell:
                await backend.stop(app)
                tell.assert_called_once_with(app, command)
        with mock.patch.object(media, "running", return_value=[]), mock.patch.object(media, "tell") as tell:
            assert await backend.read("Music") is None
            tell.assert_not_called()
    asyncio.run(verify())


test_input()
test_permissions()
assert isinstance(machardware.controllers(), list)
test_apps()
test_clipboard()
test_media()
print("macOS native tests: ok")

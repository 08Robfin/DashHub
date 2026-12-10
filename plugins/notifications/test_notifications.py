import asyncio
import importlib.util
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ.setdefault("DASHHUB_DATA", tempfile.mkdtemp())

spec = importlib.util.spec_from_file_location("notifications_plugin", HERE / "plugin.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

for app_id in ("Microsoft.WindowsTerminal_8wekyb3d8bbwe!App", "com.squirrel.Discord.Discord", r"{6D809377-6AF0-444B}\app\x.exe"):
    assert mod.APP_ID.fullmatch(app_id), app_id
for app_id in ("a,/select", 'a"b', "", "x" * 301):
    assert not mod.APP_ID.fullmatch(app_id), app_id


class FakeHost:
    def __init__(self):
        self.data = Path(os.environ["DASHHUB_DATA"])
        self.state, self.taps, self.sent = {}, {}, []
        self.notify_sink = None

    def publish(self, key, value):
        self.sent.append((key, value))

    def set_state(self, key, value):
        self.state[key] = value

    def tap(self, item, actions):
        self.taps[str(item["id"])] = actions
        item["tap"] = True


async def main():
    host = FakeHost()
    p = mod.Notifications(host, HERE)
    await p.start()
    p.app_ids["7"] = "com.squirrel.Discord.Discord"
    p._arrive({"id": 7, "app": "Discord", "title": "Hi", "body": "", "time": 1})
    assert "7" not in host.taps
    p.config["open_app"] = True
    p._arrive({"id": 7, "app": "Discord", "title": "Hi", "body": "", "time": 2})
    p._arrive({"id": 8, "app": "Other", "title": "No id", "body": "", "time": 3})
    assert host.taps == {"7": [{"do": "notifications.open_app", "id": "7"}]} and p.history[-2]["tap"]
    with mock.patch.object(mod.subprocess, "Popen") as popen, mock.patch.object(mod.sys, "platform", "win32"):
        p.open_app("7")
        p.open_app("8")
        p.app_ids["9"] = "a,/select"
        p.open_app("9")
        assert popen.call_args_list == [mock.call(["explorer.exe", "shell:AppsFolder\com.squirrel.Discord.Discord"])]
    await p.stop()

    # Windows: the action center is read again only when its store on disk changed, or after RECHECK seconds.
    win = mod.Notifications(FakeHost(), HERE)
    await win.start()
    reads, stamp = [], ["a"]

    async def toasts(kind):
        reads.append(kind)
        return [SimpleNamespace(id=n) for n in range(len(reads))]

    listener = SimpleNamespace(request_access_async=mock.AsyncMock(), get_notifications_async=toasts)
    item = lambda n: {"id": n.id, "app": "App", "title": str(n.id), "body": "", "time": n.id}
    with mock.patch.object(mod.sys, "platform", "win32"), mock.patch.object(mod, "_stamp", lambda: stamp[0]), \
            mock.patch.object(mod, "UserNotificationListener", SimpleNamespace(current=listener), create=True), \
            mock.patch.object(mod, "NotificationKinds", SimpleNamespace(TOAST=1), create=True), mock.patch.object(win, "_read", item):
        await win.poll()
        await win.poll()
        assert len(reads) == 1
        stamp[0] = "b"
        state = await win.poll()
        assert len(reads) == 2 and state["list"][-1]["id"] == 1
        win.read_at -= mod.RECHECK
        await win.poll()
        assert len(reads) == 3
        stamp[0] = None
        await win.poll()
        await win.poll()
        assert len(reads) == 5

    # macOS must keep the internal notifications sink without calling D-Bus.
    mac_host = FakeHost()
    mac = mod.Notifications(mac_host, HERE)
    with mock.patch.object(mod.sys, "platform", "darwin"), mock.patch.object(mac, "_poll_dbus", new_callable=mock.AsyncMock) as dbus_poll:
        await mac.start()
        assert mac_host.notify_sink is not None
        mac_host.notify_sink({"id": "mac-1", "app": "Agent", "title": "Ready", "body": "", "time": 4})
        state = await mac.poll()
        assert state["list"][-1]["id"] == "mac-1"
        assert ("notify", state["list"][-1]) in mac_host.sent
        dbus_poll.assert_not_awaited()
        await mac.stop()
        assert mac_host.notify_sink is None


asyncio.run(main())
print("notifications: ok")

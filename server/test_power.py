"""Windows session end: no program starts once Windows ends the session, and the server stops in order.

The window messages are fed to power.on_message directly, so this runs on any OS. What only a real
Windows PC shows is the shutdown screen itself: no "Application Error" box for ping.exe,
dashhub-server.exe or spotify_cli.exe.
"""
import asyncio
import subprocess
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "plugins"))

from dashhub import power  # noqa: E402

TRUE = [sys.executable, "-c", "pass"]


def blocked(start):
    try:
        start()
    except OSError as e:
        return "ending the session" in str(e)
    return False


async def main():
    power.guard_spawns()
    power.guard_spawns()  # a second call keeps one guard
    assert getattr(subprocess.Popen._execute_child, "_dashhub_guard", False)
    assert subprocess.run(TRUE).returncode == 0, "the guard blocks programs on an ordinary day"

    events = []
    power._listener = events.append

    # Windows asks whether the session may end: nothing starts from then on, asyncio included.
    assert power.on_message(power.WM_QUERYENDSESSION, 0) is True
    assert power.ending and power.asleep and events == ["sleep"]
    assert blocked(lambda: subprocess.run(TRUE)), "a program started while Windows ends the session"
    try:
        await asyncio.create_subprocess_exec(*TRUE)
        raise AssertionError("asyncio started a program while Windows ends the session")
    except OSError:
        pass

    # The network monitor and the Spotify app answer an error rather than start their program.
    import importlib.util
    plugins = Path(__file__).resolve().parent.parent / "plugins"
    spec = importlib.util.spec_from_file_location("network_plugin", plugins / "network" / "plugin.py")
    net = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(net)
    try:
        await net.ping("127.0.0.1")
        raise AssertionError("ping started while Windows ends the session")
    except OSError:
        pass
    from spotify import desktop
    try:
        await desktop.run(Path(sys.executable), "me")
        raise AssertionError("spotify_cli started while Windows ends the session")
    except desktop.DesktopError:
        pass

    # A cancelled shutdown lets programs start again.
    assert power.on_message(power.WM_ENDSESSION, 0) == 0
    assert not power.ending and not power.asleep and events[-1] == "wake"
    assert subprocess.run(TRUE).returncode == 0

    # The session really ends: the server is told to stop, and Windows waits until it says it has.
    power.on_message(power.WM_QUERYENDSESSION, 0)
    done = []

    def server_stops():
        while events[-1] != "end":
            time.sleep(0.01)
        time.sleep(0.2)  # extensions stopping
        done.append(time.monotonic())
        power.finished()

    threading.Thread(target=server_stops, daemon=True).start()
    began = time.monotonic()
    assert power.on_message(power.WM_ENDSESSION, 1) == 0
    returned = time.monotonic()
    assert done and done[0] <= returned, "Windows was let go before the server stopped"
    assert returned - began < power.END_WAIT, "the stop waited for the whole delay"

    # A server that hangs does not hold the shutdown for more than END_WAIT.
    power.END_WAIT = 0.3
    began = time.monotonic()
    power.on_message(power.WM_ENDSESSION, 1)
    assert 0.25 < time.monotonic() - began < 2

    # A ping cut off by the server stopping does not leave ping.exe behind.
    power.ending = False
    started = []
    real = asyncio.create_subprocess_exec

    async def slow(*args, **kwargs):
        proc = await real(sys.executable, "-c", "import time; time.sleep(30)", stdout=subprocess.PIPE)
        started.append(proc)
        return proc

    net.asyncio.create_subprocess_exec = slow
    try:
        task = asyncio.create_task(net.ping("127.0.0.1"))
        while not started:
            await asyncio.sleep(0.01)
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        await asyncio.wait_for(started[0].wait(), 5)
    finally:
        net.asyncio.create_subprocess_exec = real
    assert started[0].returncode is not None, "ping kept running after the server stopped"

    assert power.on_message(0x0001, 0) is None, "other messages go to Windows"
    print("Windows session end: no program starts, the server stops in order.")


asyncio.run(main())

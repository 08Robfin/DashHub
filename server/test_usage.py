import asyncio
import os
import sys
import tempfile
import time
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
sys.path.insert(0, str(HERE))

from dashhub import usage as usage_module  # noqa: E402
from dashhub.automations import Automations  # noqa: E402
from dashhub.paths import PLUGINS  # noqa: E402
from dashhub.usage import Usage  # noqa: E402


def plugin(pid, on_demand=True, reads=None, wanted=False, folder=PLUGINS):
    return SimpleNamespace(id=pid, on_demand=on_demand, reads=reads, builtin=folder is None, folder=folder / pid if folder else None,
                           wanted=lambda: wanted)


def widget(kind, **props):
    return {"id": kind, "type": kind, **props}


def host_with(cfg, *plugins):
    kicked = []
    host = SimpleNamespace(deck=cfg, plugins={p.id: p for p in plugins}, clients=set(), enabled=lambda p: True,
                           kick=lambda pid=None: kicked.append(pid))
    host.kicked = kicked
    return host


def deck(*widgets, automations=(), sequences=(), profiles=()):
    return {"pages": [{"widgets": list(widgets)}], "automations": list(automations), "sequences": list(sequences), "profiles": list(profiles)}


def used_by(cfg, *extra):
    host = host_with(cfg, plugin("system"), plugin("media"), plugin("sonar"), plugin("spotify"), plugin("obs", on_demand=False), *extra)
    watcher = Usage(host)
    watcher.refresh()
    return watcher, host


watcher, _ = used_by(deck(widget("media.player"), widget("text", text="{spotify.title} now")))
assert watcher.used == {"media", "spotify"} and not watcher.everything
assert watcher.words >= {"media", "spotify", "title"}

watcher, _ = used_by(deck(widget("gauge", path="system.cpu")))
assert watcher.used == {"system"}

watcher, _ = used_by(deck(automations=[{"id": "a", "trigger": {"kind": "when", "conds": [{"path": "media.playing", "op": "true"}]}, "actions": []}]))
assert watcher.used == {"media"}

watcher, _ = used_by(deck(automations=[{"id": "a", "trigger": {"kind": "time"}, "actions": [{"do": "flow.if", "path": "system.cpu", "op": ">", "value": 9,
                                                                                              "then": [{"do": "sonar.mute"}], "else": []}]}]))
assert watcher.used == {"system", "sonar"}

watcher, _ = used_by(deck(sequences=[{"id": "s", "name": "S", "actions": [{"do": "flow.repeat", "actions": [{"do": "spotify.next"}]}]}]))
assert watcher.used == {"spotify"}

watcher, _ = used_by(deck(widget("button", rules=[{"conds": [{"path": "media.title", "op": "contains", "value": "x"}]}])))
assert watcher.used == {"media"}

watcher, _ = used_by(deck(widget("button", actions=[{"do": "flow.set"}]), profiles=[{"id": "p", "apps": ["game.exe"]}]))
assert watcher.used == {"system"}, "profiles follow the foreground window, which the system extension reports"

watcher, _ = used_by(deck(widget("rings")))
assert watcher.used >= {"system"} and watcher.reads("system", "gpu_temp") and not watcher.reads("sonar", "volume")

watcher, _ = used_by(deck(widget("button", actions=[{"do": "flow.set"}])))
assert watcher.used == set() and not watcher.reads("system", "gpu_temp") and not watcher.reads("system", "gpu_temp", strict=True)
host = host_with(deck(widget("gauge", path="system.gpu_temp")), plugin("system"))
watcher = Usage(host)
watcher.refresh()
assert watcher.reads("system", "gpu_temp", strict=True)
assert Usage(host).reads("system", "gpu_temp", strict=True), "nothing is known before the first refresh, so everything is read"

battery = plugin("battery", on_demand=False, reads=("sonar",))
watcher, _ = used_by(deck(), battery)
assert watcher.used == {"sonar"}, "an extension that keeps polling keeps the extensions it reads"
listener = plugin("listener", on_demand=True, reads=("media",))
watcher, _ = used_by(deck(widget("listener.card")), listener)
assert watcher.used == {"listener", "media"}
watcher, _ = used_by(deck(), listener)
assert watcher.used == set(), "an extension nobody uses does not keep the ones it reads"

ambient = plugin("ambient", wanted=True)
watcher, _ = used_by(deck(), ambient)
assert watcher.used == {"ambient"}

installed = plugin("custom", on_demand=False, folder=Path(tempfile.gettempdir()) / "extensions")
watcher, host = used_by(deck(), installed)
assert watcher.everything and all(watcher.wants(p) for p in host.plugins.values()), "an installed extension may read any state"
declared = plugin("custom", on_demand=False, reads=(), folder=Path(tempfile.gettempdir()) / "extensions")
watcher, _ = used_by(deck(), declared)
assert not watcher.everything
watcher, _ = used_by(deck(widget("custom.card")), plugin("custom", on_demand=False, reads=(), folder=Path(tempfile.gettempdir()) / "extensions"))
assert watcher.everything, "a widget from an installed extension may read any state"
watcher, _ = used_by(deck(), plugin("mcp", on_demand=False, reads=("*",)))
assert watcher.everything

watcher, host = used_by(deck(widget("media.player")))
media, sonar = host.plugins["media"], host.plugins["sonar"]
assert watcher.wants(media) and not watcher.wants(sonar) and watcher.wants(host.plugins["obs"])
host.clients.add(asyncio.Queue())
next(iter(host.clients)).editing = True
assert watcher.wants(sonar), "the editor lists every state key"
host.clients.clear()
assert not watcher.wants(sonar)
host.kicked.clear()
watcher.touch("sonar")
assert watcher.wants(sonar) and host.kicked == ["sonar"], "an action from outside the deck wakes the extension at once"
watcher.touch("sonar")
assert host.kicked == ["sonar"]
watcher.holds["sonar"] = time.monotonic() - 1
assert not watcher.wants(sonar)
watcher.touch("obs")
assert "obs" not in watcher.holds


async def check_debounce():
    cfg = deck(widget("media.player"))
    host = host_with(cfg, plugin("system"), plugin("media"), plugin("sonar"))
    watcher = Usage(host)
    watcher.refresh()
    refreshed = []
    original = watcher.refresh
    watcher.refresh = lambda: (refreshed.append(1), original())[1]
    host.kicked.clear()
    began = time.monotonic()
    for n in range(6):
        host.deck = deck(widget("media.player"), *[widget("sonar.mixer") for _ in range(n % 2 + 1)], widget("gauge", path="system.cpu"))
        watcher.changed()
        await asyncio.sleep(0.005)
    assert not refreshed, "a burst of edits waits"
    while not refreshed and time.monotonic() - began < 2:
        await asyncio.sleep(0.01)
    assert len(refreshed) == 1 and time.monotonic() - began < 1, "one recompute, and quickly"
    assert sorted(host.kicked) == ["sonar", "system"] and watcher.used == {"media", "sonar", "system"}
    await asyncio.sleep(usage_module.DEBOUNCE + 0.1)
    assert len(refreshed) == 1, "nothing recomputes without an edit"
    host.deck = deck()
    watcher.changed()
    await asyncio.sleep(usage_module.DEBOUNCE + 0.1)
    assert len(refreshed) == 2 and watcher.used == set()


async def check_automations_idle():
    host = SimpleNamespace(deck={"automations": [{"id": "a", "enabled": False, "trigger": {"kind": "when"}}]}, state={})
    runner = Automations(host)
    runner.armed["a"] = runner.seen["a"] = True
    now = __import__("datetime").datetime.now()
    waiting = asyncio.create_task(runner._rest(now))
    await asyncio.sleep(0.4)
    assert not waiting.done(), "nothing enabled needs a tick, so the loop sleeps until the deck changes"
    assert not runner.armed and not runner.seen
    runner.wake.set()
    await asyncio.wait_for(waiting, 1)

    host.deck = {"automations": [{"id": "t", "enabled": True, "trigger": {"kind": "time", "at": "08:00"}}]}
    stamp = now.replace(second=30, microsecond=0)
    began = time.monotonic()
    waiting = asyncio.create_task(runner._rest(stamp))
    await asyncio.sleep(0.2)
    assert not waiting.done()
    runner.wake.set()
    await asyncio.wait_for(waiting, 1)
    assert time.monotonic() - began < 1

    host.deck = {"automations": [{"id": "w", "enabled": True, "trigger": {"kind": "when"}}], "checks": "fast"}
    began = time.monotonic()
    await asyncio.wait_for(runner._rest(now), 2)
    assert 0.2 < time.monotonic() - began < 0.5, "a condition keeps its fast check"


asyncio.run(check_debounce())
asyncio.run(check_automations_idle())
print("usage: ok")

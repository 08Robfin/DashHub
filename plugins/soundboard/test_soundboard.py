import asyncio
import importlib.util
import os
import sys
import tempfile
from pathlib import Path

if sys.platform == "darwin":
    raise SystemExit(0)

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ.setdefault("DASHHUB_DATA", tempfile.mkdtemp())
spec = importlib.util.spec_from_file_location("soundboard_plugin", HERE / "plugin.py")
soundboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(soundboard)

started = []


async def fake_play(path, device, volume):
    done = asyncio.get_running_loop().create_future()
    entry = {"file": path.name, "device": device, "volume": volume, "done": done, "stopped": 0}
    started.append(entry)

    def stop():
        entry["stopped"] += 1
        done.done() or done.set_result(True)

    return stop, done


soundboard.play = fake_play


class Computer:
    async def audio_devices(self, kind=None):
        return [{"value": "cable", "label": "Virtual cable"}]


class Host:
    def __init__(self):
        self.state, self.data, self.plugins, self.notes = {}, Path(os.environ["DASHHUB_DATA"]), {"windows": Computer()}, []

    def set_state(self, key, value):
        self.state[key] = value

    def notify(self, app, title, *_, **__):
        self.notes.append(title)


async def refused(call):
    try:
        await call
    except ValueError:
        return True
    return False


async def main():
    host = Host()
    plugin = soundboard.Soundboard(host, HERE)
    folder = Path(tempfile.mkdtemp())
    plugin.config = {"device": "cable", "monitor": "headset", "folder": str(folder)}
    for name in ("horn.mp3", "Clap.wav", "notes.txt"):
        (folder / name).write_bytes(b"x")
    await plugin.start()
    state = lambda: host.state["soundboard"]

    class Req:
        query = {"first": "none"}

    assert [s["value"] for s in __import__("json").loads((await plugin._sounds(Req)).text)] == ["Clap.wav", "horn.mp3"]
    outputs = __import__("json").loads((await plugin._outputs(Req)).text)
    assert outputs[0] == {"value": "", "label": "Nowhere else"} and outputs[1]["value"] == "cable"

    await plugin.play("horn.mp3", 50)
    assert [(s["device"], s["volume"]) for s in started] == [("cable", 0.5), ("headset", 0.5)]
    assert state() == {"busy": True, "playing": {"horn.mp3": True}}
    for entry in started:
        entry["done"].set_result(True)
    await asyncio.sleep(0.01)
    assert state() == {"busy": False, "playing": {}} and [s["stopped"] for s in started] == [1, 1]

    started.clear()
    await plugin.play("horn.mp3", device="speakers")
    assert [s["device"] for s in started] == ["speakers", "headset"]
    await plugin.play("horn.mp3")
    await asyncio.sleep(0.01)
    assert len(started) == 2 and all(s["stopped"] == 1 for s in started) and not state()["busy"]

    started.clear()
    plugin.config["monitor"] = ""
    await plugin.play("horn.mp3", again="restart")
    await plugin.play("horn.mp3", again="restart")
    assert len(started) == 2 and started[0]["stopped"] == 1 and started[1]["stopped"] == 0
    await plugin.play("horn.mp3", again="overlap")
    await plugin.play(str(folder / "Clap.wav"))
    assert len(started) == 4 and state()["playing"] == {"horn.mp3": True, str(folder / "Clap.wav"): True}
    await plugin.stop_all()
    await asyncio.sleep(0.01)
    assert not plugin.playing and not state()["busy"] and [s["stopped"] for s in started] == [1, 1, 1, 1]

    started.clear()
    plugin.config["monitor"] = "headset"
    await plugin.play("Clap.wav")
    for entry in started:
        entry["done"].set_result(False)
    await asyncio.sleep(0.01)
    assert host.notes == ["The soundboard can't play Clap.wav."] and not state()["busy"]

    started.clear()
    real, soundboard.play = soundboard.play, None

    async def second_output_missing(path, device, volume):
        if device == "headset":
            raise FileNotFoundError(device)
        return await real(path, device, volume)

    soundboard.play = second_output_missing
    try:
        await plugin.play("horn.mp3")
        raise AssertionError("a missing output must fail the action")
    except FileNotFoundError:
        assert state()["playing"] == {"horn.mp3": True}
    await plugin.stop_all()
    assert started[0]["stopped"] == 1 and not state()["busy"]
    plugin.config["device"] = "headset"
    try:
        await plugin.play("horn.mp3")
    except FileNotFoundError:
        assert not plugin.playing and not state()["busy"]

    for call in (plugin.play(""), plugin.play("missing.mp3"), plugin.play("sub/none.mp3")):
        assert await refused(call)
    print("soundboard ok")


asyncio.run(main())

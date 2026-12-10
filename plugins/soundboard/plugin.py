import asyncio
import sys
from pathlib import Path
from subprocess import DEVNULL

from aiohttp import web

from dashhub.api import Plugin, action, button, field

TYPES = {".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac", ".wma", ".opus"}
OUTPUTS = "/p/soundboard/outputs?first="

if sys.platform == "win32":
    from winsdk.windows.devices.enumeration import DeviceInformation
    from winsdk.windows.media.core import MediaSource
    from winsdk.windows.media.playback import MediaPlayer
    from winsdk.windows.storage import StorageFile

    RENDER = "\\\\?\\SWD#MMDEVAPI#{}#{{e6327cad-dcec-4949-ae8a-991e976a79d2}}"

    async def play(path, device, volume):
        loop, player = asyncio.get_running_loop(), MediaPlayer()
        done = loop.create_future()

        def finish(ok):
            return lambda *_: loop.call_soon_threadsafe(lambda: done.done() or done.set_result(ok))

        if device:
            player.audio_device = await DeviceInformation.create_from_id_async(RENDER.format(device))
        player.volume = volume
        player.add_media_ended(finish(True))
        player.add_media_failed(finish(False))
        player.source = MediaSource.create_from_storage_file(await StorageFile.get_file_from_path_async(str(path)))
        player.play()
        return lambda: (player.close(), finish(True)()), done

elif sys.platform.startswith("linux"):
    from dashhub.xdg import clean_env

    async def play(path, device, volume):
        args = [f"--device={device}"] if device else []
        proc = await asyncio.create_subprocess_exec("paplay", *args, f"--volume={round(volume * 65536)}", str(path),
                                                    env=clean_env(), stdin=DEVNULL, stdout=DEVNULL, stderr=DEVNULL)

        async def wait():
            return await proc.wait() == 0

        return lambda: proc.returncode is None and proc.kill(), asyncio.ensure_future(wait())

else:
    raise ImportError("The soundboard needs Windows or Linux")


class Soundboard(Plugin):
    id = "soundboard"
    name = "soundboard.name"
    icon = "megaphone"
    description = "soundboard.description"
    settings = [
        field("device", "soundboard.output", kind="remote", url=OUTPUTS + "pc", default="", help="soundboard.output_help"),
        field("monitor", "soundboard.also_play_on", kind="remote", url=OUTPUTS + "none", default="", help="soundboard.also_play_on_help"),
        field("folder", "soundboard.folder", default="", help="soundboard.folder_help"),
    ]
    presets = [button("soundboard.sound", "megaphone", "soundboard.play", sound="", device="", volume=100, again="stop")]

    async def start(self):
        self.playing = {}
        self.folder_path().mkdir(parents=True, exist_ok=True)
        self._publish()

    async def stop(self):
        await self.stop_all()

    def folder_path(self):
        return Path(self.config.get("folder") or self.data_dir / "soundboard").expanduser()

    def _publish(self):
        self.publish({"busy": bool(self.playing), "playing": dict.fromkeys(self.playing, True)})

    def routes(self):
        return [("GET", "sounds", self._sounds), ("GET", "outputs", self._outputs)]

    async def _sounds(self, _req):
        folder = self.folder_path()
        files = sorted((f for f in folder.iterdir() if f.is_file() and f.suffix.lower() in TYPES), key=lambda f: f.name.lower()) if folder.is_dir() else []
        return web.json_response([{"value": f.name, "label": f.stem, "icon": "music"} for f in files])

    async def _outputs(self, req):
        first = {"pc": "soundboard.the_pcs_sound_output", "none": "soundboard.nowhere_else"}.get(req.query.get("first"), "soundboard.the_output_of_the_extension")
        return web.json_response([{"value": "", "label": self.t(first)}, *await self.host.plugins["windows"].audio_devices("output")])

    @action("play", "soundboard.play_a_sound_on_the_pc", icon="megaphone", active="soundboard.playing.{sound}", fields=[
        field("sound", "soundboard.sound", kind="remote", url="/p/soundboard/sounds", custom=True, help="soundboard.sound_help"),
        field("volume", "soundboard.volume", kind="range", default=100, min=0, max=100, step=5, plus="soundboard.percent"),
        field("again", "soundboard.pressed_while_it_plays", kind="select", default="stop",
              choices=[["stop", "soundboard.stop_it"], ["restart", "soundboard.start_it_again"], ["overlap", "soundboard.play_it_over_itself"]]),
        field("device", "soundboard.output", kind="remote", url=OUTPUTS + "same", default="", advanced=True),
    ])
    async def play(self, sound="", volume=100, again="stop", device=""):
        sound = str(sound or "").strip()
        path = Path(sound).expanduser() if Path(sound).is_absolute() else self.folder_path() / Path(sound).name
        if not sound or not path.is_file():
            raise ValueError(self.t("soundboard.this_sound_is_missing"))
        if sound in self.playing and again != "overlap":
            self._stop(sound)
            if again == "stop":
                return
        monitor = self.config.get("monitor")
        outputs = dict.fromkeys([device or self.config.get("device") or "", *([monitor] if monitor else [])])
        level = min(max(float(volume if volume not in (None, "") else 100) / 100, 0), 1)
        handles = self.playing.setdefault(sound, [])
        try:
            for output in outputs:
                handles.append(await play(path, output, level))
                asyncio.ensure_future(self._watch(sound, handles[-1]))
        finally:
            if not handles:
                del self.playing[sound]
            self._publish()

    async def _watch(self, sound, handle):
        stop, done = handle
        ok = await done
        handles = self.playing.get(sound, [])
        if handle in handles:
            handles.remove(handle)
            stop()
            if not ok and not handles:
                self.notify(self.t("soundboard.cant_play_this_file", name=Path(sound).name))
        if not handles:
            self.playing.pop(sound, None)
        self._publish()

    def _stop(self, sound):
        for stop, _ in self.playing.pop(sound, []):
            stop()
        self._publish()

    @action("stop", "soundboard.stop_every_sound", icon="stop", short="soundboard.stop_sounds", active="soundboard.busy")
    async def stop_all(self):
        for sound in list(self.playing):
            self._stop(sound)

    @action("folder", "soundboard.open_the_sounds_folder", icon="folder", short="soundboard.sounds_folder")
    async def open_folder(self):
        return await self.host.run([{"do": "windows.open", "target": str(self.folder_path())}])

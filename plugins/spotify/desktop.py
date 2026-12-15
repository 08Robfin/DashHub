"""Optional adapter for the command-line helper shipped by Spotify Desktop."""
import asyncio
import json
import math
import os
import sys
from pathlib import Path


class DesktopError(Exception):
    pass


READ = {"status", "now-playing"}
CONTROL = {"pause", "play", "next", "previous", "volume"}


def executable():
    if sys.platform == "darwin":
        bundle = Path("Spotify.app/Contents/MacOS/spotify_cli")
        candidates = [Path("/Applications") / bundle, Path.home() / "Applications" / bundle]
    elif sys.platform == "win32":
        candidates = [Path(os.environ[key]) / "Spotify" / "spotify_cli.exe"
                      for key in ("APPDATA", "LOCALAPPDATA", "ProgramFiles") if os.environ.get(key)]
    else:
        return None
    return next((p for p in candidates if p.is_absolute() and p.is_file() and os.access(p, os.X_OK)), None)


async def run(path, command, *args):
    if command not in READ | CONTROL:
        raise DesktopError()
    try:
        process = await asyncio.create_subprocess_exec(
            str(path), command, *args, "--format", "json",
            stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            **({"creationflags": 0x08000000} if sys.platform == "win32" else {}),
        )
    except (OSError, ValueError):
        raise DesktopError() from None
    try:
        out = await asyncio.wait_for(process.stdout.readexactly(1024 * 1024 + 1), timeout=3)
    except asyncio.IncompleteReadError as error:
        out = error.partial
    except (asyncio.TimeoutError, asyncio.CancelledError):
        await terminate(process)
        raise
    if len(out) > 1024 * 1024:
        await terminate(process)
        raise DesktopError()
    try:
        await asyncio.wait_for(process.wait(), timeout=0.5)
    except (asyncio.TimeoutError, asyncio.CancelledError):
        await terminate(process)
        raise
    if process.returncode:
        raise DesktopError()
    try:
        value = json.loads(out)
    except (UnicodeError, ValueError):
        if command in CONTROL:
            return {}
        raise DesktopError() from None
    if not isinstance(value, dict) or value.get("error") or value.get("ok") is False or value.get("success") is False:
        raise DesktopError()
    return value


async def terminate(process):
    if process.returncode is None:
        try:
            process.kill()
        except ProcessLookupError:
            pass
    await process.communicate()


def playback(info):
    def obj(value):
        return value if isinstance(value, dict) else {}

    def label(value):
        return value[:256] if isinstance(value, str) else None

    def num(value, default=0):
        return max(0, value) if type(value) in (int, float) and math.isfinite(value) else default

    item = obj(info.get("item") or info.get("track") or info.get("currently_playing") or info.get("episode"))
    title = label(item.get("name") or item.get("title"))
    artists = item.get("artists")
    artists = artists[:10] if isinstance(artists, list) else [item.get("artist")]
    artists = [label(a.get("name") if isinstance(a, dict) else a) for a in artists]
    album = item.get("album")
    volume = num(info.get("volume"), None)
    volume_pct = num(obj(info.get("device")).get("volume_percent"), None)
    if volume_pct is None and volume is not None and volume <= 1:
        volume_pct = round(volume * 100)
    progress = info.get("progress_ms", info.get("position_ms", info.get("positionMs")))
    is_playing = info.get("is_playing", info.get("isPlaying", info.get("playing")))
    if type(is_playing) is not bool:
        state = str(info.get("playback_status", info.get("status", ""))).lower()
        is_playing = {"playing": True, "paused": False, "stopped": False}.get(state)
    return {
        "is_playing": is_playing, "progress_ms": num(progress),
        "device": {"volume_percent": min(volume_pct, 100)} if volume_pct is not None else {},
        "item": {"name": title, "uri": label(item.get("uri")), "type": "track",
                 "artists": [{"name": a} for a in artists if a],
                 "album": {"name": label(album.get("name") if isinstance(album, dict) else album)},
                 "duration_ms": num(item.get("duration_ms", item.get("durationMs")))} if title else None,
    }

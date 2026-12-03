import json
import re
import sys
import time

from aiohttp import web

from dashhub.api import Plugin, action, field

if sys.platform == "win32":
    from .gsmtc import Backend
else:
    from .mpris import Backend


def _unquote(value):
    value = value.strip()
    if value.startswith('"'):
        try:
            return json.loads(value)
        except ValueError:
            return value.strip('"')
    return value[1:-1].replace("''", "'") if value.startswith("'") and value.endswith("'") else value


def parse_lyricsfile(text):
    lines, line, word = [], None, None
    for raw in text.splitlines():
        m = re.match(r"^(\s*)(- )?(\w+):\s?(.*)$", raw)
        if not m:
            continue
        indent, dash, key, value = len(m.group(1)), bool(m.group(2)), m.group(3), m.group(4)
        if indent == 0 and dash and key == "text":
            line = {"text": _unquote(value), "words": []}
            lines.append(line)
            word = None
        elif line is None:
            continue
        elif indent == 2 and dash and key == "text":
            word = {"text": _unquote(value)}
            line["words"].append(word)
        elif key in ("start_ms", "end_ms") and value.strip().isdigit():
            (word if indent >= 4 and word is not None else line)[key] = int(value)
    out = []
    for line in lines:
        if "start_ms" not in line:
            continue
        words = [[w["start_ms"] / 1000, w.get("end_ms", w["start_ms"]) / 1000, w["text"]] for w in line["words"] if "start_ms" in w]
        out.append([line["start_ms"] / 1000, line["text"].strip(), words])
    return out


class Media(Plugin):
    id = "media"
    name = "media.now_playing"
    icon = "music"
    description = "media.title_cover_art_and_playback_controls"
    interval = 1
    settings = [
        field("prefer", "media.preferred_app", default="Spotify",
              help="media.if_several_apps_are_playing_sound"),
        field("ambient", "media.tint_the_whole_interface_to_match", kind="bool", default=False, quick=True),
        field("offset", "media.lyrics_lead_time", kind="range", default=0.5, min=-2, max=2, step=0.1, quick=True,
              plus="media.s_early", minus="media.s_late", zero="media.no_offset",
              help="media.sound_takes_a_moment_to_come"),
        field("words", "media.word_by_word_lyrics_when_available", kind="bool", default=True, quick=True),
        field("lyrics", "media.look_up_lyrics_on_lrclib_net", kind="bool", default=True, quick=True,
              help="media.only_the_title_and_artist_are"),
    ]
    widgets = [
        dict(type="media.player", label="media.player_text", icon="music", w=8, h=4, fields=[
            field("design", "media.layout", kind="select", default="ambient",
                  choices=[["ambient", "media.ambient_background_from_the_cover_colors"], ["vinyl", "media.vinyl_cover_as_a_spinning_disc"],
                           ["classic", "media.classic_cover_title_buttons"], ["cover", "media.cover_as_background"], ["minimal", "media.cover_and_title_no_buttons"],
                           ["bar", "media.bar_title_and_buttons_no_cover"], ["art", "media.cover_only"]]),
            field("seek", "media.show_the_progress_bar", kind="bool", default=True),
            field("immersive", "media.full_screen_background_in_the_covers", kind="bool", default=True),
            field("expand", "media.open_full_screen_when_the_cover", kind="bool", default=True),
        ]),
        dict(type="media.lyrics", label="media.lyrics_text", icon="type", w=6, h=4, fields=[]),
    ]

    async def start(self):
        self.backend = Backend() if sys.platform == "win32" else Backend(self.http)
        self.last = {}
        self.sent_at = 0
        self.lyrics_cache = {}

    @property
    def prefer(self):
        return self.config.get("prefer") or ""

    async def poll(self):
        try:
            return await self._read()
        except OSError:
            self.backend.reset()
            raise

    async def _read(self):
        found = await self.backend.read(self.prefer)
        if found is None:
            state = {"has": False}
        else:
            pos, dur = found["pos"], found["dur"]
            state = {"has": True, "title": found["title"], "artist": found["artist"], "playing": found["playing"], "at": round(time.time(), 2),
                     "ambient": bool(self.config.get("ambient")), "offset": float(self.config.get("offset") or 0),
                     "pos": round(min(pos, dur) if dur else pos, 1), "dur": round(dur, 1)}
        old = self.last
        expected = old.get("pos", 0) + (time.time() - self.sent_at if old.get("playing") else 0)
        moving = ("pos", "at")
        same = {k: v for k, v in state.items() if k not in moving} == {k: v for k, v in old.items() if k not in moving}
        if same and abs(state.get("pos", 0) - expected) < 1.5:
            return None
        self.last, self.sent_at = state, time.time()
        return state

    async def art(self, _req):
        found = await self.backend.art(self.prefer)
        if not found:
            raise web.HTTPNotFound()
        data, kind = found
        return web.Response(body=data, content_type=kind, headers={"Cache-Control": "max-age=3600"})

    async def lyrics(self, _req):
        m = self.last
        if not self.config.get("lyrics", True) or not m.get("title"):
            return web.json_response({"lines": [], "synced": False})
        key = f"{m['title']}|{m.get('artist')}"
        if key not in self.lyrics_cache:
            self.lyrics_cache = {key: await self._find_lyrics(m["title"], m.get("artist") or "", m.get("dur"))}
        return web.json_response({**self.lyrics_cache[key], "key": key})

    async def _find_lyrics(self, title, artist, duration):
        headers = {"User-Agent": "DashHub (tableau de bord local)"}
        params = {"track_name": title, "artist_name": artist}
        data = None
        try:
            async with self.http.get("https://lrclib.net/api/get", params={**params, **({"duration": round(duration)} if duration else {})}, headers=headers) as r:
                if r.status == 200:
                    data = await r.json()
            if not data:
                async with self.http.get("https://lrclib.net/api/search", params={**params, "track_name": re.split(r" [-(]", title)[0]}, headers=headers) as r:
                    found = await r.json() if r.status == 200 else []
                data = (next((x for x in found if x.get("hasWordSync")), None) or next((x for x in found if x.get("syncedLyrics")), None)
                        or (found[0] if found else None))
        except Exception:
            data = None
        if data and not data.get("hasWordSync") and self.config.get("words", True):
            try:
                async with self.http.get("https://lrclib.net/api/search", params=params, headers=headers) as r:
                    others = await r.json() if r.status == 200 else []
                data = next((x for x in others if x.get("hasWordSync") and abs((x.get("duration") or 0) - (data.get("duration") or 0)) <= 3), data)
            except Exception:
                pass
        if not data:
            return {"lines": [], "synced": False}
        if data.get("hasWordSync") and data.get("lyricsfile") and self.config.get("words", True):
            lines = parse_lyricsfile(data["lyricsfile"])
            if lines:
                return {"lines": lines, "synced": True, "words": True}
        if data.get("syncedLyrics"):
            lines = [[int(a) * 60 + float(b), text.strip()] for a, b, text in re.findall(r"\[(\d+):(\d+(?:\.\d+)?)\](.*)", data["syncedLyrics"])]
            return {"lines": lines, "synced": True}
        return {"lines": [[None, line.strip()] for line in (data.get("plainLyrics") or "").splitlines()], "synced": False}

    def routes(self):
        return [("GET", "art", self.art), ("GET", "lyrics", self.lyrics)]

    @action("toggle", "media.play_or_pause", icon="play", icon_on="pause", short="media.play", active="media.playing")
    async def toggle(self):
        await self.backend.toggle(self.prefer)

    @action("next", "media.next_track", icon="next", short="media.next_text")
    async def next(self):
        await self.backend.next(self.prefer)

    @action("prev", "media.previous_track", icon="prev", short="media.previous")
    async def prev(self):
        await self.backend.prev(self.prefer)

    @action("seek", "media.go_to_a_position", icon="clock", fields=[field("pos", "media.position_in_seconds", kind="number", default=0)])
    async def seek(self, pos=0):
        await self.backend.seek(self.prefer, pos)

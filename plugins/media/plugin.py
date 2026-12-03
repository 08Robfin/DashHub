"""Lecture en cours, via la session média de Windows. Spotify est prioritaire s'il tourne."""
import datetime as dt
import json
import re
import time

from aiohttp import web
from winsdk.windows.media.control import (
    GlobalSystemMediaTransportControlsSessionManager as MediaManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
)
from winsdk.windows.storage.streams import Buffer, InputStreamOptions

from dashhub.api import Plugin, action, field


def _unquote(value):
    value = value.strip()
    if value.startswith('"'):
        try:
            return json.loads(value)
        except ValueError:
            return value.strip('"')
    return value[1:-1].replace("''", "'") if value.startswith("'") and value.endswith("'") else value


def parse_lyricsfile(text):
    """Lit le format lyricsfile de lrclib.net: des lignes, et pour chacune ses mots avec leur début et leur fin.

    Renvoie [[début en secondes, texte, [[début, fin, mot], ...]], ...].
    """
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
            continue  # l'en-tête (version, metadata)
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
    name = "Lecture en cours"
    icon = "music"
    description = "Titre, pochette et commandes de lecture (Spotify, navigateur, lecteurs Windows)."
    interval = 1
    settings = [
        field("prefer", "Appli prioritaire", default="Spotify",
              help="Si plusieurs applis lisent du son, celle dont le nom contient ce texte passe devant."),
        field("ambient", "Teinter toute l'interface selon la pochette", kind="bool", default=False, quick=True),
        field("offset", "Avance des paroles", kind="range", default=0.5, min=-2, max=2, step=0.1, quick=True,
              plus="s d'avance", minus="s de retard", zero="Aucun décalage",
              help="Le son met un instant à sortir, donc DashHub affiche les paroles un peu en avance. "
                   "Si les mots s'allument après la voix, augmente l'avance. S'ils s'allument avant, baisse-la."),
        field("words", "Paroles mot par mot quand elles existent", kind="bool", default=True, quick=True),
        field("lyrics", "Chercher les paroles sur lrclib.net", kind="bool", default=True, quick=True,
              help="Seuls le titre et l'artiste sont envoyés, et seulement quand un écran affiche les paroles."),
    ]
    widgets = [
        dict(type="media.player", label="Lecteur", icon="music", w=8, h=4, fields=[
            field("design", "Présentation", kind="select", default="ambient",
                  choices=[["ambient", "Ambiance: fond aux couleurs de la pochette"], ["vinyl", "Vinyle: pochette en disque qui tourne"],
                           ["classic", "Classique: pochette, titre, boutons"], ["cover", "Pochette en fond"], ["minimal", "Pochette et titre, sans boutons"],
                           ["bar", "Barre: titre et boutons, sans pochette"], ["art", "Pochette seule"]]),
            field("seek", "Afficher la barre de progression", kind="bool", default=True),
            field("immersive", "En grand: fond aux couleurs de la pochette", kind="bool", default=True),
            field("expand", "Ouvrir en grand au toucher de la pochette", kind="bool", default=True),
        ]),
        dict(type="media.lyrics", label="Paroles", icon="type", w=6, h=4, fields=[]),
    ]

    async def start(self):
        self.manager = None
        self.last = {}
        self.sent_at = 0
        self.lyrics_cache = {}

    async def _session(self):
        if self.manager is None:
            self.manager = await MediaManager.request_async()
        prefer = (self.config.get("prefer") or "").lower()
        sessions = list(self.manager.get_sessions())
        chosen = [s for s in sessions if prefer and prefer in s.source_app_user_model_id.lower()]
        return chosen[0] if chosen else self.manager.get_current_session()

    async def poll(self):
        try:
            return await self._read()
        except OSError:
            self.manager = None  # la session Windows a expiré: on en redemande une au prochain tour
            raise

    async def _read(self):
        s = await self._session()
        if s is None:
            state = {"has": False}
        else:
            p = await s.try_get_media_properties_async()
            t = s.get_timeline_properties()
            playing = s.get_playback_info().playback_status == Status.PLAYING
            pos = t.position.total_seconds()
            if playing:  # Windows ne met la position à jour que de temps en temps
                pos += (dt.datetime.now(dt.timezone.utc) - t.last_updated_time).total_seconds()
            dur = t.end_time.total_seconds()
            # at: l'heure de ce PC au moment du relevé. L'écran s'en sert pour savoir où en est le titre, même s'il s'ouvre plus tard.
            state = {"has": True, "title": p.title, "artist": p.artist, "playing": playing, "at": round(time.time(), 2),
                     "ambient": bool(self.config.get("ambient")), "offset": float(self.config.get("offset") or 0),
                     "pos": round(min(pos, dur) if dur else pos, 1), "dur": round(dur, 1)}
        old = self.last
        expected = old.get("pos", 0) + (time.time() - self.sent_at if old.get("playing") else 0)
        moving = ("pos", "at")
        same = {k: v for k, v in state.items() if k not in moving} == {k: v for k, v in old.items() if k not in moving}
        if same and abs(state.get("pos", 0) - expected) < 1.5:
            return None  # l'écran avance la position tout seul entre deux envois
        self.last, self.sent_at = state, time.time()
        return state

    async def art(self, _req):
        s = await self._session()
        p = s and await s.try_get_media_properties_async()
        if not p or p.thumbnail is None:
            raise web.HTTPNotFound()
        stream = await p.thumbnail.open_read_async()
        buf = Buffer(stream.size)
        await stream.read_async(buf, buf.capacity, InputStreamOptions.READ_AHEAD)
        return web.Response(body=bytes(memoryview(buf)), content_type="image/png", headers={"Cache-Control": "max-age=3600"})

    async def lyrics(self, _req):
        """Paroles du titre en cours, synchronisées quand lrclib.net les a."""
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
            if not data:  # titre avec suffixe (Single Version, Remaster...): on cherche plus large
                async with self.http.get("https://lrclib.net/api/search", params={**params, "track_name": re.split(r" [-(]", title)[0]}, headers=headers) as r:
                    found = await r.json() if r.status == 200 else []
                data = (next((x for x in found if x.get("hasWordSync")), None) or next((x for x in found if x.get("syncedLyrics")), None)
                        or (found[0] if found else None))
        except Exception:
            data = None
        if data and not data.get("hasWordSync") and self.config.get("words", True):
            # cette fiche n'a pas le mot par mot: une autre fiche du même titre, de même durée, l'a peut-être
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

    @action("toggle", "Lecture ou pause", icon="play", icon_on="pause", short="Lecture", active="media.playing")
    async def toggle(self):
        s = await self._session()
        if s:
            await s.try_toggle_play_pause_async()

    @action("next", "Titre suivant", icon="next", short="Suivant")
    async def next(self):
        s = await self._session()
        if s:
            await s.try_skip_next_async()

    @action("prev", "Titre précédent", icon="prev", short="Précédent")
    async def prev(self):
        s = await self._session()
        if s:
            await s.try_skip_previous_async()

    @action("seek", "Aller à une position", icon="clock", fields=[field("pos", "Position en secondes", kind="number", default=0)])
    async def seek(self, pos=0):
        s = await self._session()
        if s:
            await s.try_change_playback_position_async(int(max(float(pos), 0) * 10_000_000))

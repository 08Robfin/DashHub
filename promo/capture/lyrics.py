# The song's lyrics, looked up by the Media extension's own code (LRCLIB, Unison, lrc.red, lrcmux).
# Written to capture/.tmp/lyrics.json, which is not in git.
# Usage: python capture/lyrics.py "<title>" "<artist>" <duration seconds>
import asyncio, json, sys
from pathlib import Path

import aiohttp

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "server"), str(ROOT)]
from plugins.media.plugin import Media  # noqa: E402


async def main(title, artist, duration):
    media = object.__new__(Media)
    media.config = {"words": True}
    async with aiohttp.ClientSession() as http:
        media.host = type("Host", (), {"http": http})()
        found = await media._find_lyrics(title, artist, duration)
    out = Path(__file__).parent / ".tmp/lyrics.json"
    out.write_text(json.dumps(found, ensure_ascii=False))
    print(out, "lines:", len(found["lines"]), "synced:", found["synced"], "word sync:", found.get("words"), "source:", (found.get("credit") or {}).get("name"))


asyncio.run(main(sys.argv[1], sys.argv[2], float(sys.argv[3])))

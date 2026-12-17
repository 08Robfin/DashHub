"""Photos for backgrounds and the gallery: files named by their content's hash, so the deck only holds short names and
the same photo on the server and on a linked PC is the same file. Only bitmap formats, never SVG."""

import hashlib
import os
import re
import time

from .paths import DATA

FOLDER = DATA / "photos"
MAX_BYTES = 1_500_000
MAX_FILES = 2000
NAME = re.compile(r"[0-9a-f]{24}\.(?:webp|jpg|png|gif)")
TYPES = {"webp": "image/webp", "jpg": "image/jpeg", "png": "image/png", "gif": "image/gif"}
# A photo uploaded but not saved into a deck yet is kept this long.
GRACE_SECONDS = 86400
PRUNE_EVERY = 3600
_pruned = 0.0


class TooLarge(ValueError):
    pass


class Full(ValueError):
    pass


def kind(data):
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def name_of(data):
    """ValueError for what is not a photo, TooLarge past MAX_BYTES."""
    if len(data) > MAX_BYTES:
        raise TooLarge
    ext = kind(data)
    if ext is None:
        raise ValueError
    return f"{hashlib.sha256(data).hexdigest()[:24]}.{ext}"


def store(data):
    name = name_of(data)
    path = FOLDER / name
    if path.exists():
        os.utime(path)
    else:
        FOLDER.mkdir(parents=True, exist_ok=True)
        if _count() >= MAX_FILES:
            prune(force=True)
            if _count() >= MAX_FILES:
                raise Full
        part = path.with_suffix(".part")
        part.write_bytes(data)
        os.replace(part, path)
    return name


def _count():
    return sum(1 for _ in FOLDER.iterdir())


def find(name):
    path = FOLDER / name if isinstance(name, str) and NAME.fullmatch(name) else None
    return path if path and path.is_file() else None


def named(text):
    return set(NAME.findall(text))


def used():
    """Every deck this machine keeps (its own, the backup, the server's copy on a linked PC, profiles) lives in these files.
    OSError when one can't be read, so nothing is deleted on a partial view."""
    out = set()
    for path in (*DATA.glob("*.json"), *(DATA / "link").glob("*.json")):
        out |= named(path.read_text("utf-8", "replace"))
    return out


def prune(force=False):
    global _pruned
    now = time.time()
    if not force and now - _pruned < PRUNE_EVERY:
        return
    _pruned = now
    try:
        keep = used()
    except OSError:
        return
    for path in FOLDER.glob("*"):
        try:
            if path.name not in keep and now - path.stat().st_mtime > GRACE_SECONDS:
                path.unlink()
        except OSError:
            pass

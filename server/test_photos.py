import asyncio
import base64
import os
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
sys.path.insert(0, str(HERE))

from dashhub import deck, photos  # noqa: E402
from dashhub.mirror import Mirror  # noqa: E402
from dashhub.paths import DATA, write_json  # noqa: E402

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 40
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"y" * 40


def test_store():
    name = photos.store(PNG)
    assert photos.NAME.fullmatch(name) and name.endswith(".png") and photos.find(name).read_bytes() == PNG
    assert photos.store(PNG) == name
    assert photos.store(WEBP).endswith(".webp")
    for bad in (b"<svg xmlns='http://www.w3.org/2000/svg'/>", b"", b"GIF8"):
        try:
            photos.store(bad)
            raise AssertionError(bad)
        except photos.TooLarge:
            raise AssertionError(bad)
        except ValueError:
            pass
    try:
        photos.store(PNG + b"z" * photos.MAX_BYTES)
        raise AssertionError("too large")
    except photos.TooLarge:
        pass
    for forged in ("../deck.json", name.upper(), name + "/", "..\\" + name, None):
        assert photos.find(forged) is None, forged


def test_prune():
    kept, dropped, fresh = photos.store(PNG + b"1"), photos.store(PNG + b"2"), photos.store(PNG + b"3")
    old = time.time() - photos.GRACE_SECONDS - 10
    for name in (kept, dropped):
        os.utime(photos.FOLDER / name, (old, old))
    write_json(DATA / "deck.json", {"pages": [{"widgets": [{"type": "gallery", "photos": [kept]}]}]})
    real = photos.used
    photos.used = lambda: (_ for _ in ()).throw(PermissionError())
    photos.prune(force=True)
    assert photos.find(dropped), "an unreadable deck file must not count as no reference"
    photos.used = real
    photos.prune(force=True)
    assert photos.find(kept) and photos.find(fresh) and not photos.find(dropped)


def test_full():
    cap, photos.MAX_FILES = photos.MAX_FILES, len(list(photos.FOLDER.iterdir()))
    try:
        photos.store(PNG + b"over")
        raise AssertionError("over the cap")
    except photos.Full:
        pass
    finally:
        photos.MAX_FILES = cap


def test_theme():
    page = [{"widgets": []}]
    name = photos.store(PNG)
    assert deck.clean({"pages": page, "theme": {"image": name, "dim": 3}})["theme"] == {"accent": "#6b1a22", "image": name, "dim": 0.8}
    assert deck.clean({"pages": page, "theme": {"image": name, "dim": "x"}})["theme"]["dim"] == 0.3
    assert deck.clean({"pages": page, "theme": {"image": name, "dim": 10 ** 400}})["theme"]["dim"] == 0.8
    assert "image" not in deck.clean({"pages": page, "theme": {"image": "../x.png", "dim": 0.2}})["theme"]
    assert "dim" not in deck.clean({"pages": page, "theme": {"image": "https://e.com/a.png", "dim": 0.2}})["theme"]


def test_fetch_from_server():
    data = PNG + b"from-server"
    name = photos.name_of(data)
    asked = []

    class Client:
        reply = data

        async def request(self, message, timeout):
            asked.append(message)
            return {"ok": True, "data": base64.b64encode(self.reply).decode()}

    mirror = Mirror.__new__(Mirror)
    mirror.client = Client()
    mirror.server_deck = {"theme": {"image": name}, "pages": []}

    async def run():
        assert await mirror.fetch_photo(photos.name_of(PNG + b"elsewhere")) is None and not asked
        mirror.client.reply = PNG + b"swapped"
        assert await mirror.fetch_photo(name) is None and not photos.find(name)
        mirror.client.reply = data
        assert (await mirror.fetch_photo(name)).read_bytes() == data

    asyncio.run(run())


def main():
    test_store()
    test_prune()
    test_full()
    test_theme()
    test_fetch_from_server()
    print("Photos: all checks passed.")


if __name__ == "__main__":
    main()

import asyncio
import os
import sys
import tempfile
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
os.environ.setdefault("DASHHUB_DATA", tempfile.mkdtemp())
sys.path.insert(0, str(HERE))

from dashhub import pulse  # noqa: E402

spawned = []


async def missing(*args, **kwargs):
    spawned.append(args[:2])
    raise FileNotFoundError(args[0])


async def main():
    with mock.patch("asyncio.create_subprocess_exec", missing):
        for _ in range(20):
            try:
                await pulse.default("sink")
            except Exception:
                pass
            await asyncio.sleep(0.01)
        assert len(spawned) <= 2, f"a missing pactl is not spawned again on every read: {spawned}"
        try:
            await pulse.nodes("sinks")
            raise AssertionError("a read without pactl fails")
        except RuntimeError:
            pass
    pulse._watch[0].cancel()


asyncio.run(main())
print("pulse: ok")

"""The event stream refreshes the client clock even while state keeps changing."""

import asyncio
from contextlib import suppress
from types import SimpleNamespace
from unittest.mock import patch

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from dashhub import web as hub


async def _check_clock_under_continuous_updates():
    app = web.Application()
    host = SimpleNamespace(clients=set(), kick=lambda: None, state={}, deck={}, visible=lambda data, role: data)
    app.update(host=host, settings={}, viewers={}, shown={})

    async def events(request):
        request["role"] = "admin"
        return await hub.events(request)

    app.router.add_get("/api/events", events)

    async def publish():
        while True:
            for queue in host.clients:
                queue.put_nowait(("state", {"test": 1}))
            await asyncio.sleep(0.01)

    with patch.object(hub, "CLOCK_SYNC_INTERVAL", 0.05):
        async with TestClient(TestServer(app)) as client:
            response = await client.get("/api/events")
            traffic = asyncio.create_task(publish())
            clocks, states = 0, 0
            try:
                async with asyncio.timeout(1):
                    while clocks < 3:
                        line = await response.content.readline()
                        assert line, "event stream closed"
                        clocks += line == b"event: time\n"
                        states += line == b"event: state\n"
                assert states > 3
            except TimeoutError as error:
                raise AssertionError(f"Received only {clocks} clock events during {states} state updates") from error
            finally:
                traffic.cancel()
                with suppress(asyncio.CancelledError):
                    await traffic


def test_clock_under_continuous_updates():
    asyncio.run(_check_clock_under_continuous_updates())


if __name__ == "__main__":
    test_clock_under_continuous_updates()
    print("Event clock: ok")

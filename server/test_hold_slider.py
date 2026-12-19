import asyncio

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from dashhub import web as hub
from dashhub.host import Host


async def main():
    calls = []

    async def level(value, target):
        calls.append((value, target))

    host = Host({"disabled": [], "opted": []})
    host.controls["test.level"] = ({"fields": [{"key": "target"}]}, level)
    slider = {"control": "test.level", "target": "lamp"}
    host.deck = {"pages": [{"widgets": [
        {"id": "button", "type": "button", "holdSlider": slider},
        {"id": "review", "type": "button", "holdSlider": slider, "review": True},
        {"id": "ordinary", "type": "slider", **slider},
    ]}]}
    app = web.Application()
    app["host"] = host
    app.add_routes(hub.routes)
    async with TestClient(TestServer(app)) as client:
        assert (await client.post("/api/control/button?hold=1", json={"value": 0.4, "target": "other"})).status == 200
        assert (await client.post("/api/control/button", json={"value": 0.5})).status == 404
        assert (await client.post("/api/control/review?hold=1", json={"value": 0.5})).status == 403
        assert (await client.post("/api/control/ordinary?hold=1", json={"value": 0.5})).status == 404
        assert (await client.post("/api/control/ordinary", json={"value": 0.6})).status == 200
    assert calls == [(0.4, "lamp"), (0.6, "lamp")]


asyncio.run(main())

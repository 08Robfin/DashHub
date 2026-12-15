import asyncio
import json

from aiohttp import web

from .. import keyart, streamdeck
from .base import _host

routes = web.RouteTableDef()
NO_STORE = {"Cache-Control": "no-store"}


def _decks(req) -> streamdeck.StreamDecks:
    return req.app["streamdeck"]


async def _body(req):
    try:
        body = await req.json()
    except ValueError:
        raise web.HTTPBadRequest() from None
    if not isinstance(body, dict):
        raise web.HTTPBadRequest()
    return body


def _answer(decks):
    return web.json_response({"ok": True, "status": decks.status()}, headers=NO_STORE)


@routes.get("/api/admin/streamdeck")
async def about(req):
    decks = _decks(req)
    decks.nudge()
    return web.json_response({"models": streamdeck.models(), "support": keyart.SUPPORT, "status": decks.status()}, headers=NO_STORE)


@routes.get("/api/admin/streamdeck/marks")
async def marks(req):
    decks = _decks(req)
    decks.seen()
    return web.json_response({"marks": decks.marks(req.query.get("page", "")), "status": decks.status()}, headers=NO_STORE)


@routes.get("/api/admin/streamdeck/render.png")
async def render(req):
    host, decks = _host(req), _decks(req)
    if req.query.get("id"):
        from .. import deck

        widget = deck.find(host.deck, req.query["id"])
    else:
        try:
            widget = json.loads(req.query.get("w", ""))
        except ValueError:
            widget = None
    if not isinstance(widget, dict):
        raise web.HTTPNotFound()
    return web.Response(body=await asyncio.to_thread(decks.preview, widget), content_type="image/png", headers=NO_STORE)


@routes.post("/api/admin/streamdeck/choice")
async def choice(req):
    decks = _decks(req)
    decks.save(**{"yield": (await _body(req)).get("keep") is True})
    return _answer(decks)


@routes.post("/api/admin/streamdeck/page")
async def page(req):
    decks = _decks(req)
    decks.go(str((await _body(req)).get("id", "")))
    return _answer(decks)


@routes.post("/api/admin/streamdeck/sim")
async def sim(req):
    decks, body = _decks(req), await _body(req)
    for key in ("plugged", "busy", "elgato"):
        if isinstance(body.get(key), bool):
            setattr(decks.sim, key, body[key])
    if isinstance(body.get("on"), bool):
        decks.save(sim=body["on"])
    decks.nudge()
    return _answer(decks)


@routes.post("/api/admin/streamdeck/sim/key")
async def sim_key(req):
    decks, body = _decks(req), await _body(req)
    key = body.get("key")
    if not decks.simulated() or not isinstance(key, int) or not 0 <= key < decks.sim.KEYS:
        raise web.HTTPBadRequest()
    decks.sim.press(key, body.get("down") is True)
    return _answer(decks)

"""Owner-only installation and explicit screen calibration."""
from types import SimpleNamespace

from aiohttp import web

from .base import _host

routes = web.RouteTableDef()


@routes.get("/api/admin/vision/ocr")
async def ocr_status(req):
    install = req.app["ocr_install"]
    info = await install.check() if req.query.get("check") == "1" else install.status()
    return web.json_response(info, headers={"Cache-Control": "no-store"})


@routes.post("/api/admin/vision/ocr")
async def ocr_install(req):
    try:
        body = await req.json()
    except ValueError:
        raise web.HTTPBadRequest() from None
    if not isinstance(body, dict) or body.get("confirmed") is not True:
        raise web.HTTPBadRequest()
    return web.json_response(req.app["ocr_install"].begin(), headers={"Cache-Control": "no-store"})


@routes.post("/api/admin/vision/calibrate")
async def calibrate(req):
    """Only derived numbers/colors reach the editor, never a screenshot."""
    try:
        body = await req.json()
        if not isinstance(body, dict) or body.get("mode") not in {"sample", "color", "gauge"}:
            raise ValueError("invalid calibration mode")
        host = _host(req)
        plugin = SimpleNamespace(id="__vision_calibration", opt_in=True, folder=None,
                                 host=SimpleNamespace(data=host.data, enabled=lambda _: True),
                                 config={"vision_capture": True})
        spec = {"kind": body["mode"], "region": body["region"]}
        for key in ("rgb", "tolerance", "direction", "coverage", "threshold"):
            if key in body:
                spec[key] = body[key]
        reply = await host.vision.read(plugin, {"probe": spec}, monitor=body.get("monitor", 1), hz=8)
        return web.json_response({"result": reply["probe"]}, headers={"Cache-Control": "no-store"})
    except (ValueError, KeyError, TypeError):
        return web.json_response({"error": "invalid_calibration"}, status=400)
    except OSError:
        return web.json_response({"error": "capture_unavailable"}, status=422)
    except RuntimeError as exc:
        # Worker diagnostics (including unsupported Wayland) help the local owner.
        return web.json_response({"error": "capture_unavailable", "message": str(exc)}, status=422)

"""Owner-only installation and explicit screen calibration."""
import asyncio
import base64
import io

from aiohttp import web

from ..vision_packs import OCRPackRequired
from ..vision_studio import create_automation, format_aspect, lookup_monitor, synthetic_plugin
from .base import _host

routes = web.RouteTableDef()
NO_STORE = {"Cache-Control": "no-store"}
CALIBRATION = {"sample", "color", "gauge", "ocr", "digits"}


class PreviewState:
    def __init__(self):
        self.busy = False
        self.last = float("-inf")


PREVIEW_STATE = web.AppKey("vision_preview", PreviewState)


@routes.get("/api/admin/vision/ocr")
async def ocr_status(req):
    install = req.app["ocr_install"]
    info = await install.check() if req.query.get("check") == "1" else install.status()
    return web.json_response(info, headers=NO_STORE)


@routes.post("/api/admin/vision/ocr")
async def ocr_install(req):
    try:
        body = await req.json()
    except ValueError:
        raise web.HTTPBadRequest() from None
    if not isinstance(body, dict) or body.get("confirmed") is not True:
        raise web.HTTPBadRequest()
    return web.json_response(req.app["ocr_install"].begin(), headers=NO_STORE)


def image_preview(monitor):
    """Single low-resolution frame, never written to disk."""
    from ..vision import check_capture_backend
    check_capture_backend()
    import sys
    if sys.platform == "darwin":
        from Quartz import CGPreflightScreenCaptureAccess
        if not CGPreflightScreenCaptureAccess():
            raise PermissionError("Grant DashHub Screen Recording in macOS System Settings")
    import mss
    from PIL import Image
    with mss.MSS() as cap:
        if monitor >= len(cap.monitors):
            raise ValueError("Selected display is unavailable")
        display = cap.monitors[monitor]
        width, height = display["width"], display["height"]
        if width * height > 35_000_000:
            raise ValueError("Display is too large to preview")
        shot = cap.grab(display)
        img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
    img.thumbnail((960, 600), Image.Resampling.BILINEAR)
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=78)
    encoded = base64.b64encode(out.getvalue()).decode("ascii")
    return {"image": "data:image/jpeg;base64," + encoded, "width": width, "height": height,
            "aspect": format_aspect(width, height)}


@routes.post("/api/admin/vision/preview")
async def preview(req):
    # Busy and cooldown checks also prevent a client from turning this into
    # a continuous screenshot stream. Admin role + origin are checked globally.
    try:
        body = await req.json()
        monitor = lookup_monitor(body["monitor"])
    except (ValueError, KeyError, TypeError):
        return web.json_response({"error": "invalid_monitor"}, status=400, headers=NO_STORE)
    now = asyncio.get_running_loop().time()
    state = req.app[PREVIEW_STATE]
    if state.busy or now - state.last < 1:
        return web.json_response({"error": "preview_busy"}, status=429, headers=NO_STORE)
    state.busy = True
    state.last = now
    task = asyncio.create_task(asyncio.to_thread(image_preview, monitor))
    try:
        return web.json_response(await asyncio.shield(task), headers=NO_STORE)
    except asyncio.CancelledError:
        await asyncio.gather(task, return_exceptions=True)
        raise
    except (OSError, ValueError, RuntimeError) as exc:
        return web.json_response({"error": "capture_unavailable", "message": str(exc)},
                                 status=422, headers=NO_STORE)
    finally:
        state.busy = False


@routes.post("/api/admin/vision/calibrate")
async def calibrate(req):
    """Return only the derived result of a deliberate sample."""
    try:
        body = await req.json()
        if not isinstance(body, dict):
            raise ValueError("invalid calibration")
        host = _host(req)
        folder = None
        if "plugin" in body:
            from ..vision_profiles import slot_spec
            name, slot = body["plugin"], body["slot"]
            if not isinstance(name, str) or not isinstance(slot, str):
                raise ValueError("invalid slot")
            extension = host.plugins.get(name)
            if not extension:
                raise ValueError("unknown extension")
            spec = slot_spec(extension, slot, body["region"])
            folder = extension.folder
        else:
            if body.get("mode") not in CALIBRATION:
                raise ValueError("invalid calibration mode")
            spec = {"kind": body["mode"], "region": body["region"]}
            for key in ("rgb", "tolerance", "direction", "coverage", "threshold", "detect"):
                if key in body:
                    spec[key] = body[key]
        probe = synthetic_plugin(host, "__vision_calibration", folder)
        reply = await host.vision.read(probe, {"probe": spec}, monitor=body.get("monitor", 1), hz=8)
        return web.json_response({"result": reply["probe"]}, headers=NO_STORE)
    except OCRPackRequired:
        return web.json_response({"error": "ocr_pack_required"}, status=409, headers=NO_STORE)
    except (ValueError, KeyError, TypeError):
        return web.json_response({"error": "invalid_calibration"}, status=400, headers=NO_STORE)
    except (OSError, RuntimeError) as exc:
        return web.json_response({"error": "capture_unavailable", "message": str(exc)},
                                 status=422, headers=NO_STORE)


@routes.post("/api/admin/vision/automations")
async def create_rule(req):
    host = _host(req)
    try:
        body = await req.json()
        aid = create_automation(host, body)
    except (ValueError, KeyError, TypeError) as exc:
        return web.json_response({"error": str(exc) if isinstance(exc, ValueError) else "invalid_automation"},
                                 status=400, headers=NO_STORE)
    return web.json_response({"id": aid, "deck": host.deck}, status=201, headers=NO_STORE)

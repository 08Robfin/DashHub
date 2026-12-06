"""Local, opt-in vision service. No frame is sent over the network."""
import asyncio
import math
import multiprocessing as mp
import os
import sys
import time
from contextlib import suppress

MAX_REGIONS = 8
MAX_HZ = 20
IDLE_SECONDS = 12
TIMEOUT = 25


def check_capture_backend():
    # Reject unsupported sessions before a worker or a model download is needed.
    if sys.platform.startswith("linux") and (
        os.environ.get("XDG_SESSION_TYPE") == "wayland" or
        (os.environ.get("WAYLAND_DISPLAY") and os.environ.get("XDG_SESSION_TYPE") != "x11")
    ):
        raise RuntimeError("Wayland capture requires a PipeWire portal backend (not yet implemented)")


def normalize_region(region):
    if not isinstance(region, (list, tuple)) or len(region) != 4:
        raise ValueError("region must be (x, y, width, height), normalized to the source")
    x, y, w, h = map(float, region)
    if not all(math.isfinite(v) for v in (x, y, w, h)):
        raise ValueError("region must be finite")
    if min(x, y) < 0 or min(w, h) <= 0 or x + w > 1.00000001 or y + h > 1.00000001:
        raise ValueError("region is outside the source")
    return x, y, w, h


def pixel_region(region, width, height):
    x, y, w, h = normalize_region(region)
    left, top = int(x * width), int(y * height)
    right = min(width, max(left + 1, math.ceil((x + w) * width)))
    bottom = min(height, max(top + 1, math.ceil((y + h) * height)))
    return left, top, right, bottom


def validate_regions(regions, folder):
    if not isinstance(regions, dict) or not 1 <= len(regions) <= MAX_REGIONS:
        raise ValueError("provide between 1 and 8 named regions")
    result = {}
    for key, spec in regions.items():
        if not isinstance(key, str) or not key or len(key) > 80:
            raise ValueError("invalid region name")
        kind = spec.get("kind", "ocr")
        if kind not in ("ocr", "digits", "template", "color"):
            raise ValueError("unknown vision recognition kind")
        threshold = float(spec.get("threshold", .85))
        if not 0 <= threshold <= 1:
            raise ValueError("threshold must be between zero and one")
        item = {"region": normalize_region(spec["region"]), "kind": kind,
                "threshold": threshold, "detect": bool(spec.get("detect", False))}
        if kind == "template":
            if folder is None:
                raise ValueError("template must belong to an extension")
            root = folder.resolve()
            path = (root / spec["image"]).resolve()
            if root not in path.parents or path.suffix.lower() not in (".png", ".jpg", ".jpeg") or not path.is_file():
                raise ValueError("invalid template image")
            if path.stat().st_size > 2_000_000:
                raise ValueError("template file too large")
            item["image"] = str(path)
        if kind == "color":
            rgb = spec["rgb"]
            if len(rgb) != 3 or any(not isinstance(v, int) or not 0 <= v <= 255 for v in rgb):
                raise ValueError("expected an RGB triplet")
            tolerance = int(spec.get("tolerance", 20))
            if not 0 <= tolerance <= 255:
                raise ValueError("invalid color tolerance")
            item.update(rgb=tuple(rgb), tolerance=tolerance)
        result[key] = item
    return result


class VisionService:
    def __init__(self):
        self._lock = asyncio.Lock()
        self._process = self._pipe = self._idle = None
        self._last = {}
        self._closed = False
        self._model_lock = asyncio.Lock()
        self._models = None
        self._model_retry = 0.0

    def _open(self):
        if self._process is not None and self._process.is_alive():
            return
        self._dispose()
        from .vision_worker import run
        ctx = mp.get_context("spawn")
        parent, child = ctx.Pipe()
        proc = ctx.Process(target=run, args=(child,), daemon=True, name="dashhub-vision")
        try:
            proc.start()
        except BaseException:
            parent.close()
            child.close()
            raise
        child.close()
        self._pipe, self._process = parent, proc

    def _dispose(self):
        pipe, proc = self._pipe, self._process
        self._pipe = self._process = None
        if pipe is not None:
            with suppress(OSError, EOFError):
                pipe.close()
        if proc is not None:
            proc.join(.2)
            if proc.is_alive():
                proc.terminate()
                proc.join(1)
            if proc.is_alive():
                proc.kill()
                proc.join(1)
            if not proc.is_alive():
                proc.close()

    def _exchange(self, request):
        self._open()
        try:
            self._pipe.send(request)
            if not self._pipe.poll(TIMEOUT):
                raise TimeoutError("Vision worker timed out")
            response = self._pipe.recv()
        except (OSError, EOFError, TimeoutError):
            self._dispose()
            raise
        if "error" in response:
            raise RuntimeError(response["error"])
        return response["result"]

    async def _expire(self):
        await asyncio.sleep(IDLE_SECONDS)
        async with self._lock:
            await asyncio.to_thread(self._dispose)
            self._idle = None
            self._last.clear()
            # A later worker reloads model files from disk: do not reuse an old
            # verification result after releasing the worker.
            self._models = None

    def _cancel_idle(self):
        if self._idle is not None:
            self._idle.cancel()
            self._idle = None

    async def prepare_ocr(self, plugin):
        """Fetch shared OCR data only after the owner has opted into screen capture."""
        self._authorize(plugin)
        check_capture_backend()
        async with self._model_lock:
            self._authorize(plugin)
            if self._closed:
                raise RuntimeError("Vision service is closed")
            if self._models is None:
                if time.monotonic() < self._model_retry:
                    raise RuntimeError("OCR model download unavailable; retry shortly")
                from .vision_models import cache_dir, ensure_models
                try:
                    self._models = await ensure_models(None, cache_dir(plugin.host.data))
                except Exception as exc:
                    self._model_retry = time.monotonic() + 30
                    raise RuntimeError(f"Cannot prepare local OCR models: {exc}") from exc
            self._authorize(plugin)
            return dict(self._models)

    async def read(self, plugin, regions, monitor=1, hz=5):
        if self._closed:
            raise RuntimeError("Vision service is closed")
        self._authorize(plugin)
        specs = validate_regions(regions, plugin.folder)
        if not isinstance(monitor, int) or not 1 <= monitor <= 32:
            raise ValueError("monitor must be a physical monitor index (1..32)")
        hz = float(hz)
        if not math.isfinite(hz) or not 0 < hz <= MAX_HZ:
            raise ValueError("frequency must be between 0 and 20 Hz")
        check_capture_backend()
        # Color and template matching never load or download OCR models.
        models = await self.prepare_ocr(plugin) if any(s["kind"] in ("ocr", "digits") for s in specs.values()) else None
        while True:
            async with self._lock:
                if self._closed:
                    raise RuntimeError("Vision service is closed")
                self._authorize(plugin)
                now = time.monotonic()
                delay = 1 / hz - (now - self._last.get(plugin.id, -100))
                if delay <= 0:
                    # Rate-limit capture starts, not completion + an extra full period.
                    self._last[plugin.id] = now
                    return await self._read_locked(plugin, monitor, specs, models)
            # Other extensions must be able to use the worker during this extension's cooldown.
            await asyncio.sleep(delay)

    async def _read_locked(self, plugin, monitor, specs, models):
        self._cancel_idle()
        task = asyncio.create_task(asyncio.to_thread(self._exchange, (monitor, specs, models)))
        try:
            result = await asyncio.shield(task)
            self._authorize(plugin)
            return result
        except asyncio.CancelledError:
            # Even repeated cancellations must not release the pipe to another caller
            # while the thread still owns it.
            while not task.done():
                try:
                    await asyncio.shield(task)
                except asyncio.CancelledError:
                    continue
                except Exception:
                    break
            if not task.cancelled():
                task.exception()
            raise
        finally:
            self._idle = asyncio.create_task(self._expire())

    @staticmethod
    def _authorize(plugin):
        host = plugin.host
        if (not plugin.opt_in or not host.enabled(plugin)
                or plugin.config.get("vision_capture") is not True):
            raise PermissionError("Enable this extension and its local screen capture setting first")

    async def close(self):
        self._closed = True
        async with self._lock:
            self._cancel_idle()
            await asyncio.to_thread(self._dispose)
            self._last.clear()


class PluginVision:
    def __init__(self, plugin):
        self.plugin = plugin

    async def prepare_ocr(self):
        await self.plugin.host.vision.prepare_ocr(self.plugin)

    async def read(self, regions, *, monitor=1, hz=5):
        return await self.plugin.host.vision.read(self.plugin, regions, monitor, hz)

    async def watch(self, regions, *, monitor=1, hz=5, changes_only=True):
        previous = None
        while True:
            result = await self.read(regions, monitor=monitor, hz=hz)
            if not changes_only or result != previous:
                previous = result
                yield result

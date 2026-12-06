"""Worker-only dependencies; the server does not import OCR or capture libraries."""
import os
import re
import sys
import time
from collections import OrderedDict
from contextlib import suppress

from .vision import pixel_region

CACHE_LIMIT = 48


class VisionWorker:
    def __init__(self):
        # Restrict numerical libraries before importing them.
        for var in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
            os.environ[var] = "1"
        import cv2
        import numpy as np
        cv2.setNumThreads(1)
        cv2.ocl.setUseOpenCL(False)
        self.cv, self.np = cv2, np
        self.capture = None
        self.ocr = None
        self.cache = OrderedDict()
        self.templates = OrderedDict()

    def _capture(self):
        if self.capture is None:
            if sys.platform.startswith("linux") and (
                os.environ.get("XDG_SESSION_TYPE") == "wayland" or
                (os.environ.get("WAYLAND_DISPLAY") and os.environ.get("XDG_SESSION_TYPE") != "x11")
            ):
                raise RuntimeError("Wayland capture requires a PipeWire portal backend (not yet implemented)")
            if sys.platform == "darwin":
                import Quartz
                if not Quartz.CGPreflightScreenCaptureAccess():
                    raise PermissionError("Grant DashHub Screen Recording in macOS System Settings")
            import mss
            self.capture = mss.mss()
        return self.capture

    def read(self, monitor, specs, models=None):
        capture = self._capture()
        if monitor >= len(capture.monitors):
            raise ValueError("Selected display is unavailable")
        display = capture.monitors[monitor]
        frames = {}
        results = {}
        for name, spec in specs.items():
            box = pixel_region(spec["region"], display["width"], display["height"])
            left, top, right, bottom = box
            if (right-left)*(bottom-top) > 2_000_000:
                raise ValueError("Vision region exceeds the two-megapixel budget")
            if box not in frames:
                shot = capture.grab({"left": display["left"]+left, "top": display["top"]+top,
                                     "width": right-left, "height": bottom-top})
                frames[box] = self.cv.cvtColor(self.np.asarray(shot), self.cv.COLOR_BGRA2BGR)
            image = frames[box]
            key = (monitor, box, repr(spec))
            cached = self.cache.get(key)
            # Exact changes only: avoid missing small HUD changes.
            if cached is not None and self.np.array_equal(image, cached[0]):
                result = cached[1]
                self.cache.move_to_end(key)
            else:
                result = self.recognize(image, spec, models)
                # Retain only small ROI buffers; never keep full frames or video.
                if image.nbytes <= 600_000:
                    self.cache[key] = (image.copy(), result)
                    self.cache.move_to_end(key)
                    if len(self.cache) > CACHE_LIMIT:
                        self.cache.popitem(last=False)
            results[name] = result
        return results

    def recognize(self, image, spec, models=None):
        cv, np = self.cv, self.np
        kind = spec["kind"]
        threshold = spec["threshold"]
        if kind == "color":
            bgr = np.array(spec["rgb"][::-1], dtype=np.int16)
            tol = spec["tolerance"]
            lo, hi = np.maximum(0, bgr-tol).astype(np.uint8), np.minimum(255, bgr+tol).astype(np.uint8)
            fraction = float(cv.countNonZero(cv.inRange(image, lo, hi)) / (image.shape[0]*image.shape[1]))
            return {"value": fraction >= threshold, "confidence": fraction}
        if kind == "template":
            path = spec["image"]
            template = self.templates.get(path)
            if template is None:
                from PIL import Image
                with Image.open(path) as source:
                    if source.width * source.height > 1_000_000:
                        raise ValueError("template dimensions exceed budget")
                    template = cv.cvtColor(np.array(source.convert("RGB")), cv.COLOR_RGB2GRAY)
                self.templates[path] = template
                if len(self.templates) > 24:
                    self.templates.popitem(last=False)
            gray = cv.cvtColor(image, cv.COLOR_BGR2GRAY)
            if any(a > b for a,b in zip(template.shape, gray.shape)):
                return {"value": False, "confidence": 0.0}
            if template.std() < 1:
                raise ValueError("uniform templates are unsupported; use color recognition")
            score = float(cv.minMaxLoc(cv.matchTemplate(gray, template, cv.TM_CCOEFF_NORMED))[1])
            score = min(1.0, max(0.0, score))
            return {"value": score >= threshold, "confidence": score}
        if self.ocr is None:
            if not models or set(models) != {"det", "rec", "cls"}:
                raise RuntimeError("OCR models have not been prepared")
            from rapidocr_onnxruntime import RapidOCR
            self.ocr = RapidOCR(det_model_path=models["det"], rec_model_path=models["rec"],
                                cls_model_path=models["cls"], intra_op_num_threads=1,
                                inter_op_num_threads=1)
        if image.shape[0] < 32:
            scale = 32 / image.shape[0]
            image = cv.resize(image, None, fx=scale, fy=scale, interpolation=cv.INTER_CUBIC)
        detect = spec["detect"]
        result, _ = self.ocr(image, use_det=detect, use_cls=False, use_rec=True)
        if not result:
            return {"value": None, "confidence": 0.0}
        # RapidOCR 1.x: [box, text, score] with detection; [text, score] without.
        pairs = [(row[-2], float(row[-1])) for row in result]
        text = " ".join(str(t) for t, _ in pairs).strip()
        confidence = min(s for _, s in pairs)
        value = text if text and confidence >= threshold else None
        if kind == "digits":
            value = int(text) if value is not None and re.fullmatch(r"[0-9]{1,9}", text) else None
        return {"value": value, "confidence": confidence}

    def close(self):
        if self.capture is not None:
            self.capture.close()


def run(pipe):
    engine = None
    try:
        # Lower priority when possible; the game and main server retain priority.
        with suppress(Exception):
            import psutil
            psutil.Process().nice(psutil.BELOW_NORMAL_PRIORITY_CLASS if sys.platform == "win32" else 5)
        while True:
            try:
                monitor, specs, models = pipe.recv()
            except EOFError:
                break
            try:
                if engine is None:
                    engine = VisionWorker()
                pipe.send({"result": engine.read(monitor, specs, models)})
            except Exception as exc:
                pipe.send({"error": str(exc) or type(exc).__name__})
    finally:
        if engine is not None:
            engine.close()
        pipe.close()

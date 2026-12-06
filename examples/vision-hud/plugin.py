"""Example: read the HUD visible on an opted-in owner's display."""
from dashhub.api import Plugin, field
from dashhub.vision_packs import OCRPackRequired
from dashhub.vision_profiles import VisionCalibrationRequired


class HudExample(Plugin):
    id = "hud-example"
    name = "HUD calibration example"
    icon = "eye"
    opt_in = True
    interval = 0.6
    always = True
    settings = (field("vision_capture", "Allow local screen capture", kind="bool", default=False),)
    vision_zones = {
        "counter": {"label": "Score counter", "kind": "digits", "threshold": .7},
        "indicator": {"label": "Colored HUD indicator", "kind": "color",
                      "rgb": [255, 0, 0], "threshold": .65, "hold_ms": 200},
    }

    async def poll(self):
        if not self.config.get("vision_capture"):
            return {"score": None, "indicator": None, "status": "capture_off"}
        try:
            readings = await self.vision.read_calibrated(hz=2)
        except VisionCalibrationRequired:
            return {"score": None, "indicator": None, "status": "calibrate"}
        except OCRPackRequired:
            return {"score": None, "indicator": None, "status": "install_ocr"}
        return {"score": readings["counter"]["value"], "indicator": readings["indicator"]["value"]}

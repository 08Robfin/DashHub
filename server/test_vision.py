import asyncio
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from dashhub.vision import VisionService, normalize_region, pixel_region, validate_regions


class VisionTests(unittest.TestCase):
    def test_regions(self):
        self.assertEqual(pixel_region((.5, .25, .25, .5), 1920, 1080), (960,270,1440,810))
        for value in [(0,0,0,1), (.9,0,.2,1), (float("nan"),0,1,1)]:
            with self.assertRaises(ValueError):
                normalize_region(value)

    def test_templates_cannot_escape_extension(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            plugin = root / "plugin"
            plugin.mkdir()
            (root / "outside.png").write_bytes(b"test")
            with self.assertRaises(ValueError):
                validate_regions({"x": {"kind":"template", "image":"../outside.png", "region":[0,0,1,1]}}, plugin)

    def test_color_and_template(self):
        import numpy as np
        from PIL import Image
        from dashhub.vision_worker import VisionWorker
        worker = VisionWorker()
        image = np.zeros((80,80,3), dtype=np.uint8)
        image[:,:] = (0,0,255)
        color = {"kind":"color","rgb":(255,0,0),"tolerance":0,"threshold":.95}
        self.assertTrue(worker.recognize(image,color)["value"])
        self.assertIsNone(worker.ocr)
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "icon.png"
            icon = np.zeros((15,15),dtype=np.uint8)
            icon[3:12,7:9] = 255
            icon[7:9,3:12] = 255
            Image.fromarray(icon).save(path)
            frame = np.zeros((80,80,3),dtype=np.uint8)
            frame[10:25,20:35] = icon[:,:,None]
            self.assertTrue(worker.recognize(frame, {"kind":"template","image":str(path),"threshold":.95})["value"])
        worker.close()

    def test_ocr_offline_fixture(self):
        import numpy as np
        from PIL import Image, ImageDraw, ImageFont
        from dashhub.vision_worker import VisionWorker
        image = Image.new("RGB", (200, 80), "white")
        ImageDraw.Draw(image).text((12,8), "123", fill="black", font=ImageFont.load_default(size=48))
        worker = VisionWorker()
        result = worker.recognize(np.asarray(image), {"kind":"digits","threshold":.4,"detect":False})
        self.assertEqual(result["value"],123)
        worker.close()


class VisionLifecycleTests(unittest.IsolatedAsyncioTestCase):
    async def test_permission_and_lazy_worker(self):
        service = VisionService()
        plugin = SimpleNamespace(id="test", opt_in=True, config={}, folder=None,
                                 host=SimpleNamespace(enabled=lambda plugin: True))
        with self.assertRaises(PermissionError):
            await service.read(plugin, {"score":{"region":[0,0,.1,.1]}})
        self.assertIsNone(service._process)
        await service.close()

    async def test_disabled_plugin(self):
        service = VisionService()
        plugin = SimpleNamespace(id="test", opt_in=True, config={"vision_capture":True}, folder=None,
                                 host=SimpleNamespace(enabled=lambda plugin: False))
        with self.assertRaises(PermissionError):
            await service.read(plugin, {"score":{"region":[0,0,.1,.1]}})
        self.assertIsNone(service._process)
        await service.close()


if __name__ == "__main__":
    unittest.main()

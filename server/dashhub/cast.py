import os
import re
import threading
import time
import traceback

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import pychromecast  # noqa: E402
from pychromecast.controllers.dashcast import DashCastController  # noqa: E402
from pychromecast.discovery import discover_chromecasts  # noqa: E402

DASHCAST_ID = "84912283"
CHECK_EVERY = 30


TOUCH = re.compile(r"hub|smart display|link view|wk9", re.I)


def discover(timeout=5):
    devices, browser = discover_chromecasts(timeout=timeout)
    browser.stop_discovery()
    found = [{"name": d.friendly_name, "model": d.model_name or "", "ip": d.host,
              "screen": d.cast_type not in ("audio", "group"), "touch": bool(TOUCH.search(d.model_name or ""))}
             for d in devices if d.host]
    return sorted(found, key=lambda d: (not d["touch"], not d["screen"], d["name"].lower()))


def _drop(dev):
    try:
        dev.disconnect(timeout=0)
    except Exception:
        pass


class CastKeeper:

    def __init__(self, hub_ip, hub_url):
        self.hub_ip = hub_ip
        self.hub_url = hub_url
        self.auto = True
        self.dev = None
        self.last_error = None
        self.wake = threading.Event()
        self.stopped = False
        self.lock = threading.Lock()

    def start(self, force=False):
        self.force_first = force
        if self.hub_ip:
            threading.Thread(target=self._loop, daemon=True, name="cast").start()

    def stop(self):
        self.stopped = True
        self.wake.set()
        if self.dev is not None:
            _drop(self.dev)

    def _device(self):
        dev = self.dev
        if dev is None or not dev.socket_client.is_connected:
            if dev is not None:
                _drop(dev)
            dev = pychromecast.get_chromecast_from_host((self.hub_ip, 8009, None, None, None), tries=1, timeout=8)
            dev.wait(timeout=8)
            self.dev = dev
        return dev

    def cast(self, force=False):
        with self.lock:
            try:
                dev = self._device()
                showing = dev.status is not None and dev.status.app_id == DASHCAST_ID
                if force and showing:
                    dev.quit_app()
                    time.sleep(3)
                if force or not showing:
                    dash = DashCastController()
                    dev.register_handler(dash)
                    dash.load_url(self.hub_url, force=True)
                self.last_error = None
                return True
            except Exception as e:
                self.dev = None
                if self.last_error != str(e):
                    print(f"cast: {traceback.format_exc()}", flush=True)
                self.last_error = str(e) or type(e).__name__
                return False

    def recast(self):
        self.auto = True
        return self.cast(force=True)

    def uncast(self):
        self.auto = False
        with self.lock:
            try:
                self._device().quit_app()
                return True
            except Exception:
                self.dev = None
                return False

    def _loop(self):
        time.sleep(2)
        force = getattr(self, "force_first", False)
        while not self.stopped:
            ok = True
            if self.auto:
                ok = self.cast(force=force)
                force = force and not ok
            self.wake.wait(CHECK_EVERY if ok else 10)
            self.wake.clear()

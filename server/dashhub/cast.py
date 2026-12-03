"""Affichage sur le Nest Hub: met la page par Cast, la remet si elle disparaît, et trouve les appareils du réseau."""
import os
import threading
import time
import traceback

# Pillow charge numpy s'il est installé, et numpy réserve des centaines de Mo par cœur. Un seul fil suffit ici.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import pychromecast  # noqa: E402
from pychromecast.controllers.dashcast import DashCastController  # noqa: E402
from pychromecast.discovery import discover_chromecasts  # noqa: E402

DASHCAST_ID = "84912283"
CHECK_EVERY = 30  # secondes


def discover(timeout=5):
    """Les appareils Cast du réseau local, les Nest Hub (écran tactile) en premier."""
    devices, browser = discover_chromecasts(timeout=timeout)
    browser.stop_discovery()
    found = [{"name": d.friendly_name, "model": d.model_name or "", "ip": d.host, "hub": "hub" in (d.model_name or "").lower()}
             for d in devices if d.host]
    return sorted(found, key=lambda d: (not d["hub"], d["name"].lower()))


def _drop(dev):
    """Ferme une connexion au Hub sans attendre: disconnect lève une erreur quand il ne peut pas attendre la fin."""
    try:
        dev.disconnect(timeout=0)
    except Exception:
        pass


class CastKeeper:
    """Garde la page affichée sur le Hub, dans un fil à part (pychromecast est bloquant)."""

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
        """force: recharger la page même si le Hub l'affiche déjà (l'adresse du serveur a changé)."""
        self.force_first = force
        if self.hub_ip:
            threading.Thread(target=self._loop, daemon=True, name="cast").start()

    def stop(self):
        self.stopped = True
        self.wake.set()
        if self.dev is not None:
            _drop(self.dev)

    def _device(self):
        """Une seule connexion au Hub, gardée ouverte: en recréer une à chaque tour faisait fuir la mémoire."""
        dev = self.dev
        if dev is None or not dev.socket_client.is_connected:
            if dev is not None:
                _drop(dev)
            dev = pychromecast.get_chromecast_from_host((self.hub_ip, 8009, None, None, None), tries=1, timeout=8)
            dev.wait(timeout=8)
            self.dev = dev
        return dev

    def cast(self, force=False):
        """Met la page sur le Hub. Sans force, ne fait rien si elle y est déjà. Renvoie True si tout s'est bien passé."""
        with self.lock:
            try:
                dev = self._device()
                showing = dev.status is not None and dev.status.app_id == DASHCAST_ID
                if force and showing:
                    # une fois la page chargée, DashCast n'écoute plus: il faut le fermer pour recharger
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
                if self.last_error != str(e):  # une seule ligne dans le journal par panne
                    print(f"cast: {traceback.format_exc()}", flush=True)
                self.last_error = str(e) or type(e).__name__
                return False

    def recast(self):
        self.auto = True
        return self.cast(force=True)

    def uncast(self):
        self.auto = False  # sinon la boucle remettrait la page 30 s plus tard
        with self.lock:
            try:
                self._device().quit_app()
                return True
            except Exception:
                self.dev = None
                return False

    def _loop(self):
        time.sleep(2)  # le temps que le serveur écoute
        force = getattr(self, "force_first", False)
        while not self.stopped:
            ok = True
            if self.auto:
                ok = self.cast(force=force)
                force = force and not ok  # on insiste tant que le rechargement forcé n'a pas abouti
            # Hub injoignable (réseau pas encore prêt au démarrage, par exemple): on réessaie plus vite
            self.wake.wait(CHECK_EVERY if ok else 10)
            self.wake.clear()

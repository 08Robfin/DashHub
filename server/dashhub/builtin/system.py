"""Charge du PC: processeur, mémoire, carte graphique, disque, réseau."""
import os
import sys
import time

import psutil

from ..api import Plugin, field, preset

METRICS = [["cpu", "Processeur"], ["ram", "Mémoire"], ["gpu", "Carte graphique"], ["vram", "Mémoire vidéo"],
           ["disk", "Disque système"], ["net", "Réseau"], ["swap", "Fichier d'échange"]]
GB = 2 ** 30


def vram_total():
    """Mémoire de la plus grosse carte graphique, lue dans le registre (valable pour toutes les marques)."""
    base = r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}"
    if sys.platform != "win32":
        return 0
    import winreg

    best = 0
    for i in range(8):
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, f"{base}\\{i:04d}") as key:
                best = max(best, winreg.QueryValueEx(key, "HardwareInformation.qwMemorySize")[0])
        except OSError:
            continue
    return best


class System(Plugin):
    id = "system"
    name = "Matériel"
    icon = "cpu"
    description = "Processeur, mémoire, carte graphique, disque et réseau."
    category = "windows"  # rangé avec Windows dans la bibliothèque
    interval = 2
    presets = [
        preset("Processeur", "cpu", "gauge", w=4, h=2, label="Processeur", path="system.cpu", max=100, unit="%"),
        preset("Mémoire", "cpu", "gauge", w=4, h=2, label="Mémoire", path="system.ram", max=100, unit="%"),
        preset("Carte graphique", "monitor", "gauge", w=4, h=2, label="Carte graphique", path="system.gpu", max=100, unit="%"),
        preset("Mémoire vidéo", "monitor", "gauge", w=4, h=2, label="Mémoire vidéo", path="system.vram", max=100, unit="%"),
        preset("Courbe du processeur", "sliders", "graph", w=4, h=2, label="Processeur", path="system.cpu", max=100, unit="%"),
        preset("Courbe de la carte graphique", "sliders", "graph", w=4, h=2, label="Carte graphique", path="system.gpu", max=100, unit="%"),
        preset("Débit reçu", "globe", "value", label="Reçu", icon="globe", text="{system.net_down} Mb/s"),
        preset("Allumé depuis", "clock", "value", label="Allumé depuis", icon="clock", text="{system.uptime}"),
        preset("Processus", "app", "value", label="Processus", icon="app", text="{system.processes}"),
    ]
    widgets = [dict(type="system.stats", label="Charge du PC", icon="cpu", w=4, h=2, fields=[
        field("metrics", "Mesures affichées", kind="multi", choices=METRICS, default=["cpu", "ram", "vram"]),
    ])]

    async def start(self):
        self.gpu = None
        self.vram_total = vram_total()
        self.net = (time.time(), psutil.net_io_counters())
        psutil.cpu_percent(None)
        try:  # compteurs de performance Windows: fonctionnent pour NVIDIA, AMD et Intel
            import win32pdh

            self.pdh = win32pdh
            query = win32pdh.OpenQuery()
            self.gpu = (query,
                        win32pdh.AddEnglishCounter(query, r"\GPU Adapter Memory(*)\Dedicated Usage"),
                        win32pdh.AddEnglishCounter(query, r"\GPU Engine(*engtype_3D)\Utilization Percentage"))
            win32pdh.CollectQueryData(query)
        except Exception:
            self.gpu = None

    def _since(self, seconds):
        hours, minutes = int(seconds // 3600), int(seconds % 3600 // 60)
        if hours >= 24:
            return self.t("{days} j {hours} h", days=hours // 24, hours=hours % 24)
        return self.t("{hours} h {minutes:02d}", hours=hours, minutes=minutes)

    async def poll(self):
        mem = psutil.virtual_memory()
        now, counters = time.time(), psutil.net_io_counters()
        then, old = self.net
        self.net = (now, counters)
        span = max(now - then, 0.1)
        out = {
            "cpu": round(psutil.cpu_percent(None)),
            "ram": round(mem.percent),
            "ram_used": round(mem.used / GB, 1),
            "ram_total": round(mem.total / GB, 1),
            "disk": round(psutil.disk_usage(os.environ.get("SystemDrive", "C:") + "\\").percent),
            "net_down": round((counters.bytes_recv - old.bytes_recv) * 8 / span / 1e6, 1),
            "net_up": round((counters.bytes_sent - old.bytes_sent) * 8 / span / 1e6, 1),
            "swap": round(psutil.swap_memory().percent),
            "processes": len(psutil.pids()),
            "cores": psutil.cpu_count(),
            "uptime": self._since(now - psutil.boot_time()),
        }
        if self.gpu:
            try:
                query, mem_counter, load_counter = self.gpu
                self.pdh.CollectQueryData(query)
                used = max(self.pdh.GetFormattedCounterArray(mem_counter, self.pdh.PDH_FMT_LARGE).values(), default=0)
                load = sum(self.pdh.GetFormattedCounterArray(load_counter, self.pdh.PDH_FMT_DOUBLE).values())
                out["gpu"] = round(min(load, 100))
                out["vram_used"] = round(used / GB, 1)
                if self.vram_total:
                    out["vram_total"] = round(self.vram_total / GB, 1)
                    out["vram"] = round(used / self.vram_total * 100)
            except Exception:
                pass  # un jeu qui démarre peut faire disparaître un compteur le temps d'un relevé
        return out

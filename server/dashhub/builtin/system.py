"""Charge du PC: processeur, mémoire, carte graphique, disque, réseau."""
import os
import re
import sys
import time

import psutil

from ..api import Plugin, field, preset

METRICS = [["cpu", "core.cpu"], ["ram", "core.memory"], ["gpu", "core.gpu"], ["vram", "core.video_memory"],
           ["disk", "core.system_disk"], ["net", "core.network"], ["swap", "core.page_file"]]
GB = 2 ** 30


def vram_sizes():
    """Mémoire de chaque carte graphique, lue dans le registre (valable pour toutes les marques)."""
    base = r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}"
    if sys.platform != "win32":
        return []
    import winreg

    sizes = []
    for i in range(8):
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, f"{base}\\{i:04d}") as key:
                sizes.append(winreg.QueryValueEx(key, "HardwareInformation.qwMemorySize")[0])
        except OSError:
            continue
    return sizes


LUID = re.compile(r"luid_0x[0-9a-f]+_0x([0-9a-f]+)", re.I)


def adapter(luid):
    """(nom, mémoire vidéo en octets) de la carte graphique qui porte ce luid, lus dans le registre DirectX. None si elle n'y est pas."""
    if sys.platform != "win32":
        return None
    import winreg

    base = r"SOFTWARE\Microsoft\DirectX"
    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, base) as root:
            for i in range(winreg.QueryInfoKey(root)[0]):
                with winreg.OpenKey(root, winreg.EnumKey(root, i)) as key:
                    try:
                        if winreg.QueryValueEx(key, "AdapterLuid")[0] & 0xFFFFFFFF == luid:
                            return winreg.QueryValueEx(key, "Description")[0], winreg.QueryValueEx(key, "DedicatedVideoMemory")[0]
                    except OSError:
                        continue  # une entrée plus ancienne, sans luid
    except OSError:
        pass
    return None


def disks():
    """Les disques fixes (et amovibles), le disque système en premier."""
    system = os.environ.get("SystemDrive", "C:").upper()
    out = []
    for part in psutil.disk_partitions(all=False):
        if {"cdrom", "remote"} & set(part.opts.split(",")):
            continue
        try:
            use = psutil.disk_usage(part.mountpoint)
        except OSError:
            continue  # lecteur vide ou pas prêt
        name = part.mountpoint.rstrip("\\/")
        out.append({"name": name, "percent": round(use.percent), "used": round(use.used / GB), "total": round(use.total / GB),
                    "system": name.upper() == system})
    return sorted(out, key=lambda d: not d["system"])


class System(Plugin):
    id = "system"
    name = "core.hardware"
    icon = "cpu"
    description = "core.cpu_memory_graphics_card_disk_and"
    category = "windows"  # rangé avec Windows dans la bibliothèque
    interval = 2
    presets = [
        preset("core.cpu", "cpu", "gauge", w=4, h=2, label="core.cpu", path="system.cpu", max=100, unit="%"),
        preset("core.memory", "cpu", "gauge", w=4, h=2, label="core.memory", path="system.ram", max=100, unit="%"),
        preset("core.gpu", "monitor", "gauge", w=4, h=2, label="core.gpu", path="system.gpu", max=100, unit="%"),
        preset("core.video_memory", "monitor", "gauge", w=4, h=2, label="core.video_memory", path="system.vram", max=100, unit="%"),
        preset("core.cpu_graph", "sliders", "graph", w=4, h=2, label="core.cpu", path="system.cpu", max=100, unit="%"),
        preset("core.gpu_graph", "sliders", "graph", w=4, h=2, label="core.gpu", path="system.gpu", max=100, unit="%"),
        preset("core.download_speed", "download", "value", label="core.download", icon="download", text="{system.net_down} Mb/s"),
        preset("core.upload_speed", "upload", "value", label="core.upload", icon="upload", text="{system.net_up} Mb/s"),
        preset("core.uptime", "clock", "value", label="core.uptime", icon="clock", text="{system.uptime}"),
        preset("core.processes", "app", "value", label="core.processes", icon="app", text="{system.processes}"),
    ]
    widgets = [dict(type="system.stats", label="core.pc_load", icon="cpu", w=4, h=2, fields=[
        field("metrics", "core.metrics_shown", kind="multi", choices=METRICS, default=["cpu", "ram", "vram"]),
    ])]

    async def start(self):
        self.gpu = None
        self.cards = {}  # luid -> (nom, mémoire vidéo), lus une seule fois
        self.sizes = vram_sizes()
        self.net = (time.time(), psutil.net_io_counters())
        self.speed = (0.0, 0.0)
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
            return self.t("core.days_d_hours_h", days=hours // 24, hours=hours % 24)
        return self.t("core.hours_h_minutes_02d_min", hours=hours, minutes=minutes)

    async def poll(self):
        mem = psutil.virtual_memory()
        now, counters = time.time(), psutil.net_io_counters()
        then, old = self.net
        if now - then >= 0.5:  # deux relevés trop rapprochés donnent un débit faux: on garde le précédent
            span = now - then
            # max(0, ...): les compteurs repartent de zéro quand une carte réseau est réinitialisée
            self.speed = tuple(round(max(0, new - before) * 8 / span / 1e6, 1) for new, before in
                               ((counters.bytes_recv, old.bytes_recv), (counters.bytes_sent, old.bytes_sent)))
            self.net = (now, counters)
        out = {
            "cpu": round(psutil.cpu_percent(None)),
            "ram": round(mem.percent),
            "ram_used": round(mem.used / GB, 1),
            "ram_total": round(mem.total / GB, 1),
            "disk": round(psutil.disk_usage(os.environ.get("SystemDrive", "C:") + "\\").percent),
            "net_down": self.speed[0],
            "net_up": self.speed[1],
            "disks": disks(),
            "swap": round(psutil.swap_memory().percent),
            "processes": len(psutil.pids()),
            "cores": psutil.cpu_count(),
            "uptime": self._since(now - psutil.boot_time()),
        }
        if self.gpu:
            try:
                query, mem_counter, load_counter = self.gpu
                self.pdh.CollectQueryData(query)
                used = {}
                for name, value in self.pdh.GetFormattedCounterArray(mem_counter, self.pdh.PDH_FMT_LARGE).items():
                    used[int(LUID.search(name).group(1), 16)] = value
                load = {}
                for name, value in self.pdh.GetFormattedCounterArray(load_counter, self.pdh.PDH_FMT_DOUBLE).items():
                    luid = int(LUID.search(name).group(1), 16)
                    load[luid] = load.get(luid, 0) + value
                cards = []
                for luid, bytes_used in used.items():
                    if luid not in self.cards:
                        name, total = adapter(luid) or ("GPU", 0)
                        # DirectX retranche un peu de mémoire réservée: on préfère la taille nominale de la carte
                        self.cards[luid] = (name, next((v for v in sorted(self.sizes) if total <= v <= total * 1.1), total or max(self.sizes, default=0)))
                    name, total = self.cards[luid]
                    if name.startswith("Microsoft"):
                        continue  # le pilote d'affichage de base, qui n'est pas une vraie carte
                    card = {"name": name, "gpu": round(min(load.get(luid, 0), 100)), "vram_used": round(bytes_used / GB, 1)}
                    if total:
                        card.update(vram_total=round(total / GB, 1), vram=round(bytes_used / total * 100))
                    cards.append((total, card))
                gpus = [card for _, card in sorted(cards, key=lambda c: -c[0])]  # la plus grosse carte en premier
                if gpus:
                    out["gpus"] = gpus
                    out.update({k: v for k, v in gpus[0].items() if k != "name"})  # gpu, vram...: la première carte, comme avant
            except Exception:
                pass  # un jeu qui démarre peut faire disparaître un compteur le temps d'un relevé
        return out

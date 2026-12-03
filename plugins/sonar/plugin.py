"""SteelSeries Sonar: volumes et coupures par canal, pour le mixage d'écoute et celui du stream."""
import json

import aiohttp

from dashhub.api import Plugin, action, button, control, field, slider

GG_URL = "https://127.0.0.1:6327/subApps"
CHANNELS = [["master", "Général"], ["game", "Jeu"], ["chatRender", "Chat"], ["chatCapture", "Micro"],
            ["media", "Média"], ["aux", "Aux"]]
MIXES = [["monitoring", "Écoute (ce que tu entends)"], ["streaming", "Stream (ce que le stream entend)"]]
CHANNEL = field("channel", "Canal", kind="select", choices=CHANNELS, default="master")
MIX = field("mix", "Mixage", kind="select", choices=MIXES, default="monitoring")


class Sonar(Plugin):
    id = "sonar"
    name = "SteelSeries Sonar"
    icon = "sliders"
    description = "Volume et coupure de chaque canal Sonar (GG doit tourner)."
    interval = 1
    presets = (
        [slider(label, icon, "sonar.volume", channel=channel, mix="monitoring")
         for channel, label, icon in (("master", "Général", "volume"), ("game", "Jeu", "gamepad"), ("chatRender", "Chat", "chat"),
                                      ("media", "Média", "music"), ("aux", "Aux", "plug"), ("chatCapture", "Micro", "mic-wave"))]
        + [button("Couper le micro", "mic-wave", "sonar.mute", icon_on="mic-off", channel="chatCapture", mix="both", op="toggle"),
           button("Couper le casque", "volume", "sonar.mute", icon_on="volume-off", channel="master", mix="monitoring", op="toggle"),
           button("Couper le jeu", "gamepad", "sonar.mute", icon_on="volume-off", channel="game", mix="monitoring", op="toggle"),
           button("Couper le chat", "chat", "sonar.mute", icon_on="volume-off", channel="chatRender", mix="monitoring", op="toggle"),
           button("Couper le média", "music", "sonar.mute", icon_on="volume-off", channel="media", mix="monitoring", op="toggle")]
    )

    async def start(self):
        self.base = None
        self.last = None

    async def _call(self, method, path):
        """Appelle l'API Sonar. Redécouvre l'adresse si Sonar a redémarré."""
        for attempt in range(2):
            if self.base is None or attempt:
                async with self.http.get(GG_URL, ssl=False) as r:
                    self.base = (await r.json())["subApps"]["sonar"]["metadata"]["webServerAddress"]
            try:
                async with self.http.request(method, self.base + path) as r:
                    r.raise_for_status()
                    return await r.json(content_type=None)
            except aiohttp.ClientError:
                if attempt:
                    raise

    async def poll(self):
        streamer = await self._call("GET", "/mode") == "stream"
        data = await self._call("GET", "/volumeSettings/" + ("streamer" if streamer else "classic"))

        def pick(node, mix):
            v = node["stream"][mix] if streamer else node["classic"]
            return {"vol": round(v["volume"], 2), "muted": v["muted"]}

        out = {"streamer": streamer}
        for mix in ("monitoring", "streaming") if streamer else ("monitoring",):
            out[mix] = {"master": pick(data["masters"], mix)}
            for channel, _ in CHANNELS[1:]:
                out[mix][channel] = pick(data["devices"][channel], mix)
        out["both"] = out["monitoring"]  # un bouton réglé sur « les deux » suit l'état de l'écoute
        self.last = out
        return out

    def status(self):
        return self.t("Sonar ne répond pas. SteelSeries GG est-il lancé ?") if self.error else None

    async def _set(self, channel, mix, key, value):
        last = self.last or await self.poll()
        streamer = last["streamer"]
        names = {"volume": "volume" if streamer else "Volume", "mute": "isMuted" if streamer else "Mute"}
        prefix = f"/volumeSettings/streamer/{mix}" if streamer else "/volumeSettings/classic"
        await self._call("PUT", f"{prefix}/{channel}/{names[key]}/{json.dumps(value)}")

    def _mixes(self, mix):
        streamer = bool(self.last and self.last["streamer"])
        wanted = ["monitoring", "streaming"] if mix == "both" else [mix]
        return wanted if streamer else ["monitoring"]

    @action("mute", "Couper ou rétablir un canal", icon="volume-off", active="sonar.{mix}.{channel}.muted", fields=[
        CHANNEL,
        field("mix", "Mixage", kind="select", choices=MIXES + [["both", "Les deux"]], default="monitoring"),
        field("op", "Au toucher", kind="select", choices=[["toggle", "Basculer"], ["on", "Couper"], ["off", "Rétablir"]], default="toggle"),
    ])
    async def mute(self, channel="master", mix="monitoring", op="toggle"):
        mixes = self._mixes(mix)
        current = (self.last or await self.poll())[mixes[0]][channel]["muted"]
        value = (not current) if op == "toggle" else op == "on"
        for m in mixes:
            await self._set(channel, m, "mute", value)

    @action("set_volume", "Régler un volume", icon="volume", fields=[
        CHANNEL, MIX,
        field("value", "Volume en %", kind="number", default=50),
        field("relative", "Ajouter au volume actuel (négatif pour baisser)", kind="bool", default=False),
    ])
    async def set_volume(self, channel="master", mix="monitoring", value=50, relative=False):
        target = float(value) / 100
        if relative:
            target += (self.last or await self.poll())[self._mixes(mix)[0]][channel]["vol"]
        await self._set(channel, self._mixes(mix)[0], "volume", round(min(max(target, 0), 1), 2))

    @control("volume", "Volume d'un canal", icon="volume", fields=[CHANNEL, MIX],
             value="sonar.{mix}.{channel}.vol", muted="sonar.{mix}.{channel}.muted", tap="sonar.mute")
    async def volume(self, value, channel="master", mix="monitoring"):
        await self._set(channel, self._mixes(mix)[0], "volume", round(value, 2))

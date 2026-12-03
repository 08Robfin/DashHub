"""Discord: micro, casque, salon vocal, réglages par personne et messages d'un salon, par l'API locale du client Discord."""
import asyncio
import copy

from aiohttp import web

from dashhub.api import Plugin, action, control, field, slider

from .rpc import Discord as Rpc

LOCAL = {"127.0.0.1", "::1"}
STATUS = {
    "no_app": "Renseigne l'identifiant et le secret de ton application Discord.",
    "connecting": "Connexion à Discord...",
    "need_auth": "Discord attend ton accord dans une fenêtre sur le PC.",
    "closed": "Discord est fermé. Nouvelle tentative dans quelques secondes.",
}
HELP = ("Crée une application sur discord.com/developers/applications, ajoute la redirection "
        "http://localhost dans OAuth2, puis copie ici son identifiant et son secret.")
GUILD = field("guild", "Serveur", kind="remote", url="/p/discord/guilds")
VOICE = field("channel", "Salon vocal", kind="remote", url="/p/discord/channels?kind=voice&guild={guild}")
TEXTS = field("channels", "Salons suivis", kind="remote", multi=True, url="/p/discord/channels?kind=text",
              help="Les salons de tous tes serveurs, rangés par serveur. Ajoutes-en autant que tu veux, de plusieurs serveurs si besoin.")
ROTATE = field("rotate", "Faire défiler les salons tout seul", kind="bool", default=False,
               help="Sinon, touche un salon dans la barre du haut ou fais glisser les messages pour changer.")
EVERY = field("every", "Secondes sur chaque salon", kind="number", default=10,
              help="Pour le défilement automatique. Il s'arrête un moment dès que tu touches l'écran.")


class Discord(Plugin):
    id = "discord"
    name = "Discord"
    icon = "discord"
    description = "Micro, sourdine, salon vocal, volume de chaque personne et messages d'un salon."
    interval = 5
    settings = [
        field("client_id", "Identifiant de l'application (Client ID)", help=HELP),
        field("client_secret", "Secret de l'application (Client Secret)", kind="secret"),
    ]
    presets = [
        slider("Micro Discord", "mic", "discord.input"),
        slider("Sortie Discord", "headphones", "discord.output"),
    ]
    widgets = [
        dict(type="discord.voice", label="Salon vocal", icon="discord", w=6, h=6, fields=[
            field("compact", "Affichage compact (avatars seulement)", kind="bool", default=False),
        ]),
        dict(type="discord.channel", label="Messages de salons", icon="chat", w=6, h=6, fields=[
            TEXTS, ROTATE, EVERY,
            field("media", "Afficher les images, vidéos et aperçus de liens", kind="bool", default=True),
        ]),
    ]

    async def start(self):
        self.rpc = Rpc(self.data_dir / "discord.token.json", self.http, on_change=self._changed,
                       on_notification=lambda app, title, body: self.notify(title, body, app))
        self.rpc.configure(self.config.get("client_id"), self.config.get("client_secret"))
        self._changed()
        self.task = asyncio.create_task(self.rpc.run())

    async def stop(self):
        self.task.cancel()
        if self.rpc.transport:
            self.rpc.transport.close()

    async def configure(self):
        self.rpc.configure(self.config.get("client_id"), self.config.get("client_secret"))

    def _changed(self):
        state = copy.deepcopy(self.rpc.state)  # une copie: sans elle, un changement fait sur place passerait pour « rien de neuf »
        state["input_ratio"], state["output_ratio"] = state["input"] / 100, state["output"] / 100  # pour les curseurs
        self.publish(state.pop("channels"), part="chat")  # les messages à part: ils ne repartent pas à chaque prise de parole
        self.publish(state)

    async def poll(self):
        """Suit les salons choisis dans les widgets « Messages d'un salon »."""
        wanted = set()
        for page in self.host.deck["pages"]:
            for w in page["widgets"]:
                if w["type"] == "discord.channel":
                    wanted.update(c["value"] for c in w.get("channels") or [])
                    if w.get("channel"):  # ancien réglage, à un seul salon
                        wanted.add(w["channel"])
        if wanted != self.rpc.watched:
            await self.rpc.watch(wanted)

    def status(self):
        state = self.rpc.state
        if state["status"] == "error":
            return self.t("Erreur: {error}", error=state.get("error"))
        if state["status"] == "ready":
            tail = "" if state.get("messages") or not self.rpc.watched else " " + self.t("Lecture des messages refusée par Discord.")
            return self.t("Connecté en tant que {user}.", user=state.get("user")) + tail
        return self.t(STATUS.get(state["status"]))

    # ----- listes pour l'éditeur (ce PC seulement) -----

    def routes(self):
        return [("GET", "guilds", self.list_guilds), ("GET", "channels", self.list_channels)]

    async def list_guilds(self, req):
        if req.remote not in LOCAL:
            raise web.HTTPForbidden()
        try:
            guilds = await self.rpc.guilds()
        except Exception as e:
            raise web.HTTPServiceUnavailable(text=self.t("Discord ne répond pas: {error}", error=e))
        return web.json_response([{"value": g["id"], "label": g["name"]} for g in sorted(guilds, key=lambda g: g["name"].lower())])

    async def list_channels(self, req):
        if req.remote not in LOCAL:
            raise web.HTTPForbidden()
        guild = req.query.get("guild")
        kind = 2 if req.query.get("kind") == "voice" else 0
        try:
            if guild:
                guilds = [{"id": guild, "name": ""}]
            elif req.query.get("kind") == "voice":
                return web.json_response([])  # le salon vocal se choisit toujours dans un serveur
            else:  # sans serveur: les salons de tous les serveurs, rangés par serveur
                guilds = sorted(await self.rpc.guilds(), key=lambda g: g["name"].lower())
            found = await asyncio.gather(*(self.rpc.channels(g["id"]) for g in guilds))
        except Exception as e:
            raise web.HTTPServiceUnavailable(text=self.t("Discord ne répond pas: {error}", error=e))
        return web.json_response([{"value": c["id"], "label": c["name"], **({"group": g["name"]} if g["name"] else {})}
                                  for g, channels in zip(guilds, found) for c in channels if c.get("type") == kind])

    # ----- actions -----

    @action("mute", "Couper ou rétablir le micro", icon="mic", icon_on="mic-off", short="Muet", active="discord.mute")
    async def mute(self):
        await self.rpc.set_mute()

    @action("deafen", "Mettre ou retirer la sourdine", icon="headphones", icon_on="headphones-off", short="Sourdine", active="discord.deaf")
    async def deafen(self):
        await self.rpc.set_deaf()

    @action("ptt", "Basculer en appuyer pour parler", icon="keyboard", short="Appuyer pour parler", active="discord.ptt")
    async def ptt(self):
        await self.rpc.set_ptt()

    @action("leave", "Quitter le salon vocal", icon="phone-off", short="Quitter le vocal")
    async def leave(self):
        await self.rpc.leave()

    @action("join", "Rejoindre un salon vocal", icon="volume", short="Rejoindre un salon", fields=[GUILD, VOICE])
    async def join(self, guild="", channel=""):
        if not channel:
            raise ValueError(self.t("choisis un salon vocal dans les réglages du bouton"))
        await self.rpc.join(channel)

    @action("set_volume", "Régler mon volume", hidden=True, fields=[field("side", "Entrée ou sortie"), field("value", "Volume", kind="number")])
    async def set_volume(self, side="input", value=100):
        await self.rpc.set_volume("output" if side == "output" else "input", float(value))

    @action("user_volume", "Régler le volume d'une personne", hidden=True, fields=[field("user", "Personne"), field("volume", "Volume", kind="number")])
    async def user_volume(self, user="", volume=100):
        await self.rpc.set_user(user, volume=float(volume))

    @action("user_mute", "Couper une personne pour moi", hidden=True, fields=[field("user", "Personne"), field("mute", "Couper", kind="bool")])
    async def user_mute(self, user="", mute=True):
        await self.rpc.set_user(user, mute=bool(mute))

    @control("input", "Volume du micro Discord", icon="mic", value="discord.input_ratio", muted="discord.mute", tap="discord.mute")
    async def input(self, value):
        await self.rpc.set_volume("input", value * 100)

    @control("output", "Volume de sortie Discord", icon="headphones", value="discord.output_ratio", muted="discord.deaf", tap="discord.deafen")
    async def output(self, value):
        await self.rpc.set_volume("output", value * 100)

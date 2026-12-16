"""The server's pages on the screens of a linked PC.

When this PC is linked to a DashHub server and its owner picks the server's pages, every screen paired to this PC
(its Cast displays, browsers, Android phones and Stream Deck) shows the pages the server keeps. Nothing else changes
for those screens: they still talk to this PC and keep the access the owner gave them here.

The PC acts as the relay. A press on one of its screens runs on the server, except the actions only this PC can run
(its own media keys, volume, apps), which run here, and the steps that belong to the screen itself (go to a page,
a notification on the screens, a pause). The server sends its readings, so the widgets show the server's lights,
timers and linked PCs. The PC's own pages and automations stay in its data folder, untouched: picking "this PC's
pages" again brings them back as they were.
"""

import asyncio
import copy

from . import deck, devices, i18n

# Run where the press happens: the logic of a sequence and what belongs to the screens.
HERE = {"flow.if", "flow.repeat", "flow.delay", "flow.notify", "flow.pc_notify", "flow.desktop_message", "flow.page",
        "flow.call", "sound.play"}
REQUEST_SECONDS = 20


class Mirror:
    def __init__(self, host, client):
        self.host, self.client = host, client
        self.server_deck = None
        self.enabled = set()
        self.actions = set()
        self.controls = set()
        self.saved = {}
        self.on = False

    # What the server sends

    def receive(self, data):
        cfg = data.get("deck")
        self.server_deck = cfg if isinstance(cfg, dict) and isinstance(cfg.get("pages"), list) else None
        self.enabled = {str(p) for p in data.get("enabled") or [] if isinstance(p, str)}
        self.actions = {str(a) for a in data.get("actions") or [] if isinstance(a, str)}
        self.controls = {str(c) for c in data.get("controls") or [] if isinstance(c, str)}
        self.apply()

    def readings(self, data):
        if not self.on or not isinstance(data, dict):
            return
        for key, value in data.items():
            if not isinstance(key, str) or self.owned(key):
                continue
            if key not in self.saved:
                self.saved[key] = self.host.state.get(key)
            self.host.set_state(key, value)

    def owned(self, key):
        """A reading this PC makes itself: its own extensions win over the server's."""
        plugin = self.host.plugins.get(key.partition("_")[0])
        return bool(plugin and not plugin.id.startswith("pc-") and self.host.enabled(plugin))

    # Turning it on and off

    @property
    def wanted(self):
        return (self.client.linked and self.client.config.get("pages", "server") == "server"
                and self.client.grants.get("show", False) and self.server_deck is not None)

    def apply(self):
        if self.wanted:
            self.host.deck = self.merged()
            self.on = True
        elif self.on:
            self.on = False
            self.host.deck = deck.load()
            for key, value in self.saved.items():
                self.host.set_state(key, value)
            self.saved = {}
        else:
            return
        self.host.publish("deck", self.host.deck)
        self.host.publish("manifest", {})
        automations = getattr(self.host, "automations", None)
        if automations:
            automations.wake.set()
        self.host.kick()

    def merged(self):
        """The server's pages with this PC's own automations, which keep running here and only here."""
        own = deck.load()
        cfg = copy.deepcopy(self.server_deck)
        cfg["automations"] = own.get("automations") or []
        theirs = [s for s in cfg.get("sequences") or [] if isinstance(s, dict)]
        ids = {s.get("id") for s in theirs}
        cfg["sequences"] = theirs + [s for s in own.get("sequences") or [] if isinstance(s, dict) and s.get("id") not in ids]
        try:
            return deck.clean(cfg)
        except Exception:
            return cfg

    def keep_own(self, cfg):
        """The editor of this PC saved while it shows the server's pages: keep its automations, leave the pages alone."""
        own = deck.load()
        own["automations"] = cfg.get("automations") or []
        server_ids = {s.get("id") for s in (self.server_deck or {}).get("sequences") or [] if isinstance(s, dict)}
        own["sequences"] = [s for s in cfg.get("sequences") or [] if isinstance(s, dict) and s.get("id") not in server_ids]
        own = deck.clean(own)
        deck.save(own)
        self.apply()

    # Where an action runs

    def route(self, do):
        """"server", "self" (this PC, named by the server) or None (here, as usual)."""
        do = str(do or "")
        plugin = do.partition(".")[0]
        mine = f"pc-{self.client.config.get('id')}"
        if plugin == mine:
            return "self"
        if plugin.startswith("pc-"):
            return "server"
        if do in HERE:
            return None
        if do in self.actions:
            return "server"
        if do in self.host.actions:
            return None
        return "server"

    def shows(self, plugin):
        """A widget of this extension can be drawn here because the server runs it."""
        return self.on and plugin.id in self.enabled

    async def forward(self, actions):
        try:
            answer = await self.client.request({"t": "press", "actions": actions, "device": devices.acting.get()}, REQUEST_SECONDS)
        except (ConnectionError, asyncio.TimeoutError, TimeoutError):
            return {"client": [], "errors": [i18n.t("core.server_no_answer")]}
        if answer.get("refused"):
            return {"client": [], "errors": [i18n.t("core.server_refused_control")]}
        return {"client": [c for c in answer.get("client") or [] if isinstance(c, dict) and c.get("type") in ("toast", "open")],
                "errors": [str(e)[:300] for e in answer.get("errors") or []]}

    async def control(self, widget, value):
        try:
            answer = await self.client.request({"t": "control", "widget": widget, "value": value, "device": devices.acting.get()},
                                               REQUEST_SECONDS)
        except (ConnectionError, asyncio.TimeoutError, TimeoutError):
            raise OSError(i18n.t("core.server_no_answer")) from None
        if answer.get("refused") or answer.get("errors"):
            raise OSError((answer.get("errors") or [i18n.t("core.server_refused_control")])[0])

    async def fetch(self, url):
        try:
            answer = await self.client.request({"t": "fetch", "url": url}, REQUEST_SECONDS)
        except (ConnectionError, asyncio.TimeoutError, TimeoutError):
            return None, 503
        return answer.get("data"), int(answer.get("status") or 502)

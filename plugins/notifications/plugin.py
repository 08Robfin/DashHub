"""Notifications Windows, plus celles que les autres extensions envoient."""
from winsdk.windows.ui.notifications import KnownNotificationBindings, NotificationKinds
from winsdk.windows.ui.notifications.management import UserNotificationListener

from dashhub.api import Plugin, action, field


class Notifications(Plugin):
    id = "notifications"
    name = "Notifications"
    icon = "bell"
    description = "Affiche les notifications de Windows et des extensions, en bandeau et en liste."
    interval = 2
    always = True  # pour ne rien rater quand l'écran se reconnecte
    settings = [
        field("banner", "Afficher un bandeau à l'arrivée", kind="bool", default=True, quick=True),
        field("seconds", "Durée du bandeau en secondes", kind="number", default=6, quick=True),
        field("mode", "Applis", kind="select", default="all", quick=True,
              choices=[["all", "Toutes"], ["only", "Seulement celles de la liste"], ["except", "Toutes sauf celles de la liste"]]),
        field("apps", "Liste d'applis", kind="list", default=[], source="notifications.apps", quick=True),
    ]
    widgets = [dict(type="notifications.list", label="Notifications", icon="bell", w=6, h=4, fields=[])]

    async def start(self):
        self.seen = None
        self.history = []
        self.apps = set()
        self.host.notify_sink = self.push

    async def stop(self):
        self.host.notify_sink = None

    async def configure(self):
        self.publish(self._state())

    def _allowed(self, item):
        mode, apps = self.config.get("mode", "all"), self.config.get("apps") or []
        return mode == "all" or (item["app"] in apps) == (mode == "only")

    def _state(self):
        return {"list": [n for n in self.history if self._allowed(n)][-15:], "apps": sorted(self.apps),
                "seconds": self.config.get("seconds", 6)}

    def _arrive(self, item):
        self.apps.add(item["app"])
        self.history = (self.history + [item])[-40:]
        if self._allowed(item) and self.config.get("banner", True):
            self.host.publish("notify", item)

    def push(self, item):
        """Notification envoyée par une autre extension."""
        self._arrive(item)
        self.publish(self._state())

    @action("dismiss", "Retirer une notification", hidden=True, fields=[field("id", "Notification")])
    def dismiss(self, id=""):
        self.history = [n for n in self.history if str(n["id"]) != str(id)]
        self.publish(self._state())

    async def poll(self):
        listener = UserNotificationListener.current
        if self.seen is None:
            await listener.request_access_async()
        items = []
        for n in await listener.get_notifications_async(NotificationKinds.TOAST):
            try:
                app = n.app_info.display_info.display_name
            except Exception:
                app = "Windows"
            binding = n.notification.visual.get_binding(KnownNotificationBindings.toast_generic)
            texts = [t.text.strip() for t in binding.get_text_elements() if t.text and t.text.strip()] if binding else []
            items.append({"id": n.id, "app": app, "title": texts[0] if texts else app,
                          "body": " ".join(texts[1:]), "time": n.creation_time.timestamp()})
        items.sort(key=lambda i: i["time"])
        if self.seen is None:  # premier relevé: on remplit l'historique sans bandeau
            self.apps.update(i["app"] for i in items)
            self.history = sorted(items + self.history, key=lambda item: item["time"])[-40:]
        else:
            for item in items:
                if item["id"] not in self.seen:
                    self._arrive(item)
        self.seen = {i["id"] for i in items}
        return self._state()

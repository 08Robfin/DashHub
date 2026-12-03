"""Requêtes HTTP: appeler une adresse depuis un bouton, garder la réponse, l'utiliser dans un Si ou dans la requête suivante."""
import json

from dashhub.api import Plugin, action, field
from dashhub.logic import render, resolve

METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]
KEEP_TEXT = 10_000  # shortcut: le texte brut gardé est tronqué, pour ne pas renvoyer une grosse page à chaque écran
KEEP_JSON = 200_000  # au-delà, le JSON n'est pas gardé en entier: demander un chemin pour n'en garder qu'une valeur

NAME_HELP = "http.after_sending_the_response_is_available"


class Http(Plugin):
    id = "http"
    name = "http.http"
    icon = "globe"
    description = "http.sends_http_requests_keeps_the_response"

    async def start(self):
        self.values = {}

    async def _call(self, method, url, headers, body, name="", path=""):
        """Envoie la requête. Avec un nom, garde la réponse sous http.<nom> et ne lève jamais d'erreur de réponse."""
        state = self.host.state
        url, headers, body, path = (render(x, state) if x else "" for x in (url, headers, body, path))
        try:
            parsed = json.loads(headers) if headers else {}
        except ValueError:
            raise ValueError(self.t("http.headers_must_be_a_json_object"))
        name = (name or "").strip()
        try:
            async with self.http.request(method, url, headers=parsed, data=body or None) as r:
                text, status = await r.text(), r.status
        except Exception as e:
            if not name:
                raise
            self._keep(name, {"status": 0, "ok": False, "error": str(e) or type(e).__name__, "text": "", "json": None, "value": None})
            return None
        try:
            data = json.loads(text)
        except ValueError:
            data = None
        value = resolve(data, path) if path and data is not None else data
        if not name:
            if status >= 400:
                raise RuntimeError(self.t("http.response_status", status=status))
            return text
        self._keep(name, {"status": status, "ok": status < 400, "error": "", "text": text[:KEEP_TEXT],
                          "json": data if len(text) <= KEEP_JSON else None, "value": value})

    def _keep(self, name, response):
        self.values[name] = response
        self.publish(dict(self.values))

    @action("request", "http.send_a_request", icon="globe", fields=[
        field("method", "http.method", kind="select", choices=METHODS, default="GET"),
        field("url", "http.url", help="http.variables_go_between_braces_vars_city"),
        field("headers", "http.headers_json", kind="textarea"),
        field("body", "http.body", kind="textarea"),
        field("name", "http.keep_the_response_under_the_name", help=NAME_HELP),
        field("path", "http.value_to_keep_json_path", help="http.example_data_0_price_it_will"),
    ])
    async def request(self, method="GET", url="", headers="", body="", name="", path=""):
        await self._call(method, url, headers, body, name, path)

    @action("get_json", "http.read_a_json_value_into_a", icon="globe", fields=[
        field("name", "http.variable_name", help="http.the_value_will_be_available_as"),
        field("url", "http.url"),
        field("path", "http.path_in_the_response", help="http.example_data_0_price_leave_empty"),
        field("headers", "http.headers_json", kind="textarea"),
    ])
    async def get_json(self, name="", url="", path="", headers=""):
        data = json.loads(await self._call("GET", url, headers, ""))
        self.values[name or "valeur"] = resolve(data, render(path, self.host.state)) if path else data
        self.publish(dict(self.values))

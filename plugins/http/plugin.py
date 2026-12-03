"""Requêtes HTTP: appeler une adresse depuis un bouton, ou lire une valeur JSON dans une variable."""
import json

from dashhub.api import Plugin, action, field
from dashhub.logic import resolve

METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]


class Http(Plugin):
    id = "http"
    name = "HTTP"
    icon = "globe"
    description = "Envoie des requêtes HTTP et range des valeurs JSON dans des variables."

    async def start(self):
        self.values = {}

    async def _request(self, method, url, headers, body):
        try:
            parsed = json.loads(headers) if headers else {}
        except ValueError:
            raise ValueError(self.t("Les en-têtes doivent être un objet JSON, par exemple {\"Authorization\": \"Bearer ...\"}"))
        async with self.http.request(method, url, headers=parsed, data=body or None) as r:
            text = await r.text()
            if r.status >= 400:
                raise RuntimeError(self.t("réponse {status}", status=r.status))
            return text

    @action("request", "Envoyer une requête", icon="globe", fields=[
        field("method", "Méthode", kind="select", choices=METHODS, default="GET"),
        field("url", "Adresse"),
        field("headers", "En-têtes (JSON)", kind="textarea"),
        field("body", "Corps", kind="textarea"),
    ])
    async def request(self, method="GET", url="", headers="", body=""):
        await self._request(method, url, headers, body)

    @action("get_json", "Lire une valeur JSON dans une variable", icon="globe", fields=[
        field("name", "Nom de la variable", help="La valeur sera lisible sous http.<nom>."),
        field("url", "Adresse"),
        field("path", "Chemin dans la réponse", help="Exemple: data.0.price. Vide pour toute la réponse."),
        field("headers", "En-têtes (JSON)", kind="textarea"),
    ])
    async def get_json(self, name="", url="", path="", headers=""):
        data = json.loads(await self._request("GET", url, headers, ""))
        self.values[name or "valeur"] = resolve(data, path) if path else data
        self.publish(dict(self.values))

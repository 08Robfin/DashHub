"""Requêtes HTTP: appeler une adresse depuis un bouton, garder la réponse, l'utiliser dans un Si ou dans la requête suivante."""
import json

from dashhub.api import Plugin, action, field
from dashhub.logic import render, resolve

METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]
KEEP_TEXT = 10_000  # shortcut: le texte brut gardé est tronqué, pour ne pas renvoyer une grosse page à chaque écran
KEEP_JSON = 200_000  # au-delà, le JSON n'est pas gardé en entier: demander un chemin pour n'en garder qu'une valeur

NAME_HELP = ("Après l'envoi, la réponse est lisible sous http.<nom>.status, .ok, .text, .json et .value. "
             "Utilise-la dans un Si, ou dans l'adresse, les en-têtes et le corps d'une requête suivante, avec {http.<nom>.json.id}. "
             "Avec un nom, une réponse en erreur ne coupe pas l'enchaînement: c'est au Si de la traiter.")


class Http(Plugin):
    id = "http"
    name = "HTTP"
    icon = "globe"
    description = "Envoie des requêtes HTTP, garde la réponse dans des variables et enchaîne les requêtes."

    async def start(self):
        self.values = {}

    async def _call(self, method, url, headers, body, name="", path=""):
        """Envoie la requête. Avec un nom, garde la réponse sous http.<nom> et ne lève jamais d'erreur de réponse."""
        state = self.host.state
        url, headers, body, path = (render(x, state) if x else "" for x in (url, headers, body, path))
        try:
            parsed = json.loads(headers) if headers else {}
        except ValueError:
            raise ValueError(self.t("Les en-têtes doivent être un objet JSON, par exemple {\"Authorization\": \"Bearer ...\"}"))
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
                raise RuntimeError(self.t("réponse {status}", status=status))
            return text
        self._keep(name, {"status": status, "ok": status < 400, "error": "", "text": text[:KEEP_TEXT],
                          "json": data if len(text) <= KEEP_JSON else None, "value": value})

    def _keep(self, name, response):
        self.values[name] = response
        self.publish(dict(self.values))

    @action("request", "Envoyer une requête", icon="globe", fields=[
        field("method", "Méthode", kind="select", choices=METHODS, default="GET"),
        field("url", "Adresse", help="Les variables s'écrivent entre accolades: {vars.ville}."),
        field("headers", "En-têtes (JSON)", kind="textarea"),
        field("body", "Corps", kind="textarea"),
        field("name", "Garder la réponse sous le nom", help=NAME_HELP),
        field("path", "Valeur à garder (chemin JSON)", help="Exemple: data.0.price. Elle sera lisible sous http.<nom>.value. Vide pour ne rien extraire."),
    ])
    async def request(self, method="GET", url="", headers="", body="", name="", path=""):
        await self._call(method, url, headers, body, name, path)

    @action("get_json", "Lire une valeur JSON dans une variable", icon="globe", fields=[
        field("name", "Nom de la variable", help="La valeur sera lisible sous http.<nom>."),
        field("url", "Adresse"),
        field("path", "Chemin dans la réponse", help="Exemple: data.0.price. Vide pour toute la réponse."),
        field("headers", "En-têtes (JSON)", kind="textarea"),
    ])
    async def get_json(self, name="", url="", path="", headers=""):
        data = json.loads(await self._call("GET", url, headers, ""))
        self.values[name or "valeur"] = resolve(data, render(path, self.host.state)) if path else data
        self.publish(dict(self.values))

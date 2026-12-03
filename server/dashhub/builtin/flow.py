"""Enchaînements: conditions, pauses, changement de page."""
import asyncio

from ..api import Plugin, action, button, field
from ..logic import test

OP_LABELS = [["true", "est vrai"], ["false", "est faux"], ["==", "est égal à"], ["!=", "est différent de"],
             [">", "est supérieur à"], ["<", "est inférieur à"], [">=", "est au moins"], ["<=", "est au plus"],
             ["contains", "contient"]]


class Flow(Plugin):
    id = "flow"
    name = "Enchaînements"
    icon = "branch"
    description = "Conditions, pauses et navigation entre les pages."
    presets = [
        button("Page suivante", "chevron-right", "flow.page", page="next"),
        button("Page précédente", "chevron-left", "flow.page", page="prev"),
        button("Aller à une page", "layers", "flow.page", page=""),
    ]

    @action("if", "Si... sinon", icon="branch", fields=[
        field("path", "Variable", kind="path"),
        field("op", "Condition", kind="select", choices=OP_LABELS, default="true"),
        field("value", "Valeur", help="Inutile pour « est vrai » et « est faux »."),
        field("then", "Alors", kind="actions"),
        field("else", "Sinon", kind="actions"),
    ])
    async def if_(self, path="", op="true", value=None, then=None, **rest):
        branch = then if test(self.host.state, path, op, value) else rest.get("else")
        return await self.host.run(branch or [])

    @action("delay", "Attendre", icon="clock", fields=[field("ms", "Durée en millisecondes", kind="number", default=500)])
    async def delay(self, ms=500):
        await asyncio.sleep(min(max(float(ms), 0), 10000) / 1000)

    @action("page", "Aller à une page", icon="layers", fields=[field("page", "Page", kind="page")])
    def page(self, page=None):
        return {"client": [{"do": "flow.page", "page": page}]}

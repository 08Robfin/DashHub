"""Enchaînements: conditions, répétitions, variables, pauses, changement de page."""
import asyncio

from .. import i18n
from ..api import Plugin, action, button, field
from ..logic import convert, render, test_all

OP_LABELS = [["true", "est vrai"], ["false", "est faux"], ["==", "est égal à"], ["!=", "est différent de"],
             [">", "est supérieur à"], ["<", "est inférieur à"], [">=", "est au moins"], ["<=", "est au plus"],
             ["contains", "contient"]]


class Flow(Plugin):
    id = "flow"
    name = "Enchaînements"
    icon = "branch"
    description = "Conditions, pauses, répétitions, variables et navigation entre les pages."
    presets = [
        button("Page suivante", "chevron-right", "flow.page", page="next"),
        button("Page précédente", "chevron-left", "flow.page", page="prev"),
        button("Aller à une page", "layers", "flow.page", page=""),
    ]

    @action("if", "Si... sinon", icon="branch", fields=[
        field("branches", "Si, sinon si", kind="branches", choices=OP_LABELS,
              default=[{"join": "and", "conds": [], "then": []}]),
        field("else", "Sinon", kind="actions"),
    ])
    async def if_(self, branches=None, path="", op="true", value=None, then=None, **rest):
        if branches is None:  # ancienne forme à une seule condition
            branches = [{"conds": [{"path": path, "op": op, "value": value}], "then": then}]
        state = self.host.state
        chosen = next((b.get("then") for b in branches if isinstance(b, dict) and test_all(state, b.get("conds"), b.get("join"))),
                      rest.get("else"))
        return await self.host.run(chosen or [])

    if_._dh["legacy"] = ["path", "op", "value", "then"]  # transmis à l'action sans être affichés dans l'éditeur

    @action("repeat", "Répéter", icon="repeat", fields=[
        field("times", "Nombre de fois", kind="number", default=2),
        field("actions", "Actions", kind="actions"),
    ])
    async def repeat(self, times=2, actions=None):
        out = {"client": [], "errors": []}
        for _ in range(min(max(int(float(times or 1)), 1), 50)):
            result = await self.host.run(actions or [])
            out["client"] += result["client"]
            out["errors"] += result["errors"]
        return out

    @action("set", "Changer une variable", icon="variable", fields=[
        field("name", "Variable"),
        field("op", "Opération", kind="select", default="set",
              choices=[["set", "Donner la valeur"], ["toggle", "Inverser (vrai ou faux)"], ["add", "Ajouter"]]),
        field("value", "Valeur", help="Inutile pour « Inverser ». Un nombre pour « Ajouter ». Une autre variable s'écrit entre accolades: {http.reponse.value}."),
    ])
    def set_(self, name="", op="set", value=""):
        name = str(name).strip()
        if not name:
            raise ValueError(i18n.t("Nom de variable manquant."))
        current = self.host.state["vars"].get(name)
        if op == "toggle":
            new = not current
        elif op == "add":
            step = convert(value if value not in (None, "") else "1")
            if isinstance(step, bool) or not isinstance(step, (int, float)):
                raise ValueError(i18n.t("La valeur à ajouter doit être un nombre."))
            new = (current if isinstance(current, (int, float)) and not isinstance(current, bool) else 0) + step
        else:
            new = convert(render(value, self.host.state)) if isinstance(value, str) else convert(value)
        self.host.set_var(name, new)

    @action("delay", "Attendre", icon="clock", fields=[field("ms", "Durée en millisecondes", kind="number", default=500)])
    async def delay(self, ms=500):
        await asyncio.sleep(min(max(float(ms), 0), 10000) / 1000)

    @action("page", "Aller à une page", icon="layers", fields=[field("page", "Page", kind="page")])
    def page(self, page=None):
        return {"client": [{"do": "flow.page", "page": page}]}

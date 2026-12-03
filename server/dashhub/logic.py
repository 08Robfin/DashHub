"""Variables, conditions et modèles de texte. La même logique existe côté interface (web/src/core/logic.ts)."""
import re

OPS = ["true", "false", "==", "!=", ">", "<", ">=", "<=", "contains"]


def resolve(state, path):
    """Lit une variable par son chemin, par exemple "discord.mute"."""
    node = state
    for part in str(path).split("."):
        if isinstance(node, dict):
            node = node.get(part)
        elif isinstance(node, list) and part.isdigit() and int(part) < len(node):
            node = node[int(part)]
        else:
            return None
    return node


def _number(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def test(state, path, op, value=None):
    v = resolve(state, path)
    if op == "true":
        return bool(v)
    if op == "false":
        return not v
    if op == "contains":
        return str(value).lower() in str(v if v is not None else "").lower()
    a, b = _number(v), _number(value)
    if op in ("==", "!="):
        same = a == b if a is not None and b is not None else str(v).lower() == str(value).lower()
        return same == (op == "==")
    if a is None or b is None:
        return False
    return {">": a > b, "<": a < b, ">=": a >= b, "<=": a <= b}.get(op, False)


def render(template, state):
    """Remplace {chemin.de.variable} dans un texte."""
    def sub(m):
        v = resolve(state, m.group(1))
        return "" if v is None else str(v)
    return re.sub(r"\{([\w.|]+)\}", sub, str(template))

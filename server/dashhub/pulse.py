import json

from .xdg import arun, which

NORM = 65536


def available():
    return which("pactl") is not None


def _level(volume):
    values = [c.get("value", 0) for c in (volume or {}).values() if isinstance(c, dict)]
    return round(sum(values) / len(values) / NORM, 2) if values else 0.0


async def nodes(kind="sinks"):
    data = json.loads(await arun("pactl", "-f", "json", "list", kind) or "[]")
    out = []
    for node in data:
        props = node.get("properties") or {}
        out.append({"name": node.get("name", ""), "description": node.get("description", ""), "volume": _level(node.get("volume")),
                    "muted": bool(node.get("mute")), "monitor": props.get("device.class") == "monitor" or node.get("name", "").endswith(".monitor"),
                    "class": props.get("media.class", ""), "props": props})
    return out


async def default(kind="sink"):
    return (await arun("pactl", f"get-default-{kind}")).strip()


async def set_volume(kind, name, value):
    await arun("pactl", f"set-{kind}-volume", name, f"{round(min(max(float(value), 0.0), 1.0) * 100)}%")


async def set_mute(kind, name, muted):
    await arun("pactl", f"set-{kind}-mute", name, "1" if muted else "0")

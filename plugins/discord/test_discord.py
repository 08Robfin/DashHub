import asyncio
import importlib.util
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
spec = importlib.util.spec_from_file_location("dashhub_ext_discord", HERE / "plugin.py", submodule_search_locations=[str(HERE)])
discord = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = discord
spec.loader.exec_module(discord)

ME = {"id": "1", "username": "me", "global_name": "Me", "avatar": None}
ANA = {"id": "2", "username": "ana", "avatar": None}
BOB = {"id": "3", "username": "bob", "global_name": "Bob", "avatar": "abc"}


class Host:
    def __init__(self):
        self.state, self.data = {}, Path(tempfile.mkdtemp())

    def set_state(self, key, value):
        self.state[key] = value


def vs(user, **voice):
    return {"user": user, "nick": None, "mute": False, "volume": 100, "voice_state": voice}


async def main():
    host = Host()
    plugin = discord.Discord(host, HERE)
    plugin.lobbies, plugin.lobby_at = set(), 0
    rpc = plugin.rpc = discord.Rpc(Path(tempfile.mkdtemp()) / "t.json", None, plugin._changed, lambda *_: None)
    rpc.transport = True
    rpc.state.update(status="ready", user="Me", user_id=ME["id"])
    rpc.me = ME
    calls, chan = [], {}

    async def cmd(name, args=None, evt=None, timeout=15):
        calls.append((name, (args or {}).get("channel_id"), evt))
        if name == "GET_CHANNELS":
            return {"channels": [{"id": "v1", "name": "Squad", "type": 2}, {"id": "t1", "name": "chat", "type": 0}, {"id": "v2", "name": "AFK", "type": 2}]}
        if name == "GET_CHANNEL":
            return {"voice_states": [vs(ANA)] if args["channel_id"] == "v1" else []}
        return chan.get("now") if name == "GET_SELECTED_VOICE_CHANNEL" else {}
    rpc.cmd = cmd
    pub = lambda: host.state["discord"]
    names = lambda: [m["name"] for m in pub()["members"]]

    chan["now"] = {"id": "dm", "name": "", "type": 1, "guild_id": None, "voice_states": [vs(ANA)]}
    await rpc._channel()
    assert pub()["channel"] == "ana" and names() == ["ana", "Me"], pub()
    assert ("SUBSCRIBE", "dm", "SPEAKING_START") in calls
    opened = []
    discord.os.startfile = opened.append
    discord.xdg.spawn = lambda args: opened.append(args[-1])
    await plugin.open_call()
    assert opened == ["discord://-/channels/@me/dm"], opened

    chan["now"] = {"id": "group", "name": None, "type": 3, "guild_id": None, "voice_states": [vs(ANA), vs(BOB)]}
    rpc._event("VOICE_CHANNEL_SELECT", {"channel_id": "group", "guild_id": None})
    await asyncio.sleep(0)
    assert pub()["channel"] == "ana, Bob" and names() == ["ana", "Bob", "Me"], pub()
    assert ("UNSUBSCRIBE", "dm", "VOICE_STATE_CREATE") in calls

    chan["now"] = {"id": "group", "name": "Squad", "type": 3, "guild_id": None, "voice_states": [vs(ANA)]}
    await rpc._channel()
    assert pub()["channel"] == "Squad"

    chan["now"] = {"id": "solo", "name": "", "type": 1, "guild_id": None, "voice_states": []}
    await rpc._channel()
    assert pub()["channel"] == plugin.t("discord.call") and names() == ["Me"]

    chan["now"] = {"id": "g", "name": "General", "type": 2, "guild_id": "9", "voice_states": [vs(BOB, self_mute=True), vs(ME)]}
    await rpc._channel()
    assert pub()["channel"] == "General" and names() == ["Bob", "Me"] and pub()["members"][0]["mute"]
    await plugin.open_call()
    assert opened[-1] == "discord://-/channels/9/g", opened
    rpc._event("SPEAKING_START", {"user_id": ME["id"]})
    rpc._voice({"mute": True, "deaf": False})
    me = pub()["members"][1]
    assert me["speaking"] and me["mute"] and not me["deaf"], me
    rpc._event("VOICE_STATE_UPDATE", vs(ME, self_mute=True))
    assert pub()["members"][1]["speaking"]

    plugin.config["hide_self"] = True
    await plugin.configure()
    assert names() == ["Bob"]
    rpc._event("VOICE_STATE_CREATE", vs(ANA))
    assert names() == ["Bob", "ana"]

    host.deck = {"pages": [{"widgets": [{"type": "discord.lobby", "guild": "9"}]}]}
    await plugin.poll()
    rooms = host.state["discord_lobby"]["9"]
    assert [(r["name"], [m["name"] for m in r["members"]]) for r in rooms] == [("Squad", ["ana"]), ("AFK", [])], rooms
    assert pub()["channel_id"] == "g"
    calls.clear()
    await plugin.poll()
    assert not any(c[0] == "GET_CHANNELS" for c in calls), "lobby refreshed before its interval"

    chan["now"] = None
    await rpc._channel()
    assert pub()["channel"] is None and pub()["members"] == []
    try:
        await plugin.open_call()
        raise AssertionError("opened with no call")
    except ValueError:
        pass


asyncio.run(main())
print("discord: ok")

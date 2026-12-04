import asyncio
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1] / "server"), str(HERE.parent)]
home = tempfile.mkdtemp()
os.environ.update(HOME=home, USERPROFILE=home, DASHHUB_DATA=tempfile.mkdtemp())

from aiohttp import web  # noqa: E402

from agents import plugin as agents  # noqa: E402

agents.APPROVAL_TIMEOUT = 0.6


class Host:
    def __init__(self):
        self.state, self.notes, self.settings, self.data = {}, [], {"port": 1}, Path(os.environ["DASHHUB_DATA"])

    def set_state(self, key, value):
        self.state[key] = value

    def notify(self, *args, **kwargs):
        self.notes.append(args)

    def kick(self, *_):
        pass


class Transport:
    closing = False

    def is_closing(self):
        return self.closing


class Request(dict):
    def __init__(self, body, name="claude-approval", remote="127.0.0.1", transport=None):
        super().__init__(role="admin")
        self.body, self.remote, self.headers, self.content_type = body, remote, {}, "application/json"
        self.match_info, self.transport, self.host, self.query = {"name": name}, transport or Transport(), "127.0.0.1:1", {}

    async def json(self):
        return self.body


EVENT = {"hook_event_name": "PermissionRequest", "session_id": "s1", "tool_name": "Bash", "cwd": "C:/secret/project",
         "tool_input": {"command": "rm -rf build"}}


async def ask(plugin, transport=None):
    task = asyncio.create_task(plugin.approval_hook(Request(dict(EVENT), transport=transport)))
    while not plugin.pending:
        await asyncio.sleep(0.01)
    return task, next(iter(plugin.pending))


async def decide(plugin, rid, choice):
    try:
        await plugin.decide(Request({"id": rid, "choice": choice}, name=""))
        return "ok"
    except web.HTTPConflict:
        return "conflict"


async def main():
    host = Host()
    plugin = agents.Agents(host, HERE)
    await plugin.stop()
    await plugin.start()

    task, rid = await ask(plugin)
    shown = host.state["agents_approvals"][rid]
    assert shown["expires"] >= shown["since"] and shown["cwd"] == "C:/secret/project" and "rm -rf" in shown["detail"]

    results = await asyncio.gather(decide(plugin, rid, "allow"), decide(plugin, rid, "deny"))
    assert sorted(results) == ["conflict", "ok"], results
    reply = await task
    assert b'"behavior": "allow"' in reply.body or b'"behavior": "deny"' in reply.body
    assert host.state["agents_resolved"][rid]["state"] == "answered"
    assert await decide(plugin, rid, "allow") == "conflict"

    task, rid = await ask(plugin)
    reply = await task
    assert reply.body == b"{}" and host.state["agents_resolved"][rid]["state"] == "expired"
    assert await decide(plugin, rid, "allow") == "conflict"

    transport = Transport()
    task, rid = await ask(plugin, transport)
    transport.closing = True
    assert await decide(plugin, rid, "allow") == "conflict"
    reply = await task
    assert reply.body == b"{}" and host.state["agents_resolved"][rid]["state"] == "disconnected"

    task, rid = await ask(plugin)
    assert await decide(plugin, rid, "defer") == "ok"
    assert (await task).body == b"{}" and host.state["agents_resolved"][rid]["state"] == "deferred"

    task, rid = await ask(plugin)
    public = plugin.redact("agents_approvals", host.state["agents_approvals"])[rid]
    assert public["redacted"] and public["detail"] == "" and public["cwd"] == "" and public["expires"]
    assert all(set(o) == {"id", "label"} for o in public["options"])
    sessions = plugin.redact("agents", host.state["agents"])["sessions"]
    assert sessions and all("log" not in s and "cwd" not in s and s["private"] for s in sessions)
    view = Request({}, name="")
    view["role"] = "view"
    for route in (plugin.diff, plugin.subagent, plugin.git):
        try:
            await route(view)
            raise AssertionError("view-only screen read private data")
        except web.HTTPForbidden:
            pass
    await decide(plugin, rid, "deny")
    await task
    await plugin.stop()


asyncio.run(main())
print("approvals: ok")

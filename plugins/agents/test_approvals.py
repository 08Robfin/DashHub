import asyncio
import json
import os
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1] / "server"), str(HERE.parent)]
home = tempfile.mkdtemp()
os.environ.update(HOME=home, USERPROFILE=home, DASHHUB_DATA=tempfile.mkdtemp(), CODEX_HOME=os.path.join(home, ".codex"))

from aiohttp import web  # noqa: E402

from agents import plugin as agents  # noqa: E402

agents.APPROVAL_TIMEOUT = 0.6


class Host:
    def __init__(self):
        self.state, self.notes, self.settings, self.data = {}, [], {"port": 1}, Path(os.environ["DASHHUB_DATA"])

    def set_state(self, key, value):
        self.state[key] = value

    def notify(self, *args, **kwargs):
        self.notes.append((*args, kwargs))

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


async def ask(plugin, transport=None, event=EVENT, name="claude-approval"):
    before = set(plugin.pending)
    task = asyncio.create_task(plugin.approval_hook(Request(dict(event), name=name, transport=transport)))
    while set(plugin.pending) == before:
        await asyncio.sleep(0.01)
    return task, next(iter(set(plugin.pending) - before))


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
    assert plugin.sessions[("claude", "s1")]["status"] == "idle"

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
    await answered_elsewhere(plugin, host)

    wrap = {"tool_name": "mcp__ccd_turn__wrap_up", "tool_input": {"recap": "r", "ask": "Ship it?", "actions": [
        {"action": "commit", "label": "x"}, {"label": "Not yet"}, {"label": " "}, "junk"]}}
    hook(plugin, "claude", "UserPromptSubmit")
    hook(plugin, "claude", "PostToolUse", **wrap)
    hook(plugin, "claude", "Stop")
    s = plugin.sessions[("claude", "s1")]
    assert (s["status"], s["detail"]) == ("waiting", "Ship it?") and host.state["agents"]["attention"] >= 1
    assert host.notes[-1][-1].get("until") == "agents.attention"
    assert host.notes[-1][-1]["open"] == {"plugin": "agents", "params": {"agent": "claude", "id": "s1"}}
    assert s["choices"] == [agents.approvals.i18n.t("agents.app_action_commit", agents.approvals.LOCALES), "Not yet"]
    hook(plugin, "claude", "UserPromptSubmit")
    assert s["status"] == "working" and host.state["agents"]["attention"] == 0 and "ask" not in s and "choices" not in s
    hook(plugin, "claude", "PostToolUse", tool_name="mcp__ccd_turn__wrap_up", tool_input={"recap": "r"})
    hook(plugin, "claude", "Stop")
    assert plugin.sessions[("claude", "s1")]["status"] == "done"

    plugin.config["free_answer"] = False
    question = {**EVENT, "tool_name": "AskUserQuestion", "tool_input": {"questions": [{"question": "Which?", "options": [{"label": "A"}]}]}}
    task, rid = await ask(plugin, event=question)
    assert host.state["agents_approvals"][rid]["other"] is False
    await decide(plugin, rid, "dismiss")
    await task
    await plugin.stop()


def hook(plugin, agent, name, **fields):
    plugin._event(agent, {"hook_event_name": name, "session_id": "s1", **fields})


async def still_waiting(task):
    await asyncio.sleep(0.05)
    return not task.done()


async def settled(host, task, rid, state="elsewhere"):
    reply = await asyncio.wait_for(task, 3)
    assert reply.body == b"{}" and host.state["agents_resolved"][rid]["state"] == state, host.state["agents_resolved"][rid]
    assert rid not in host.state["agents_approvals"]


def stamp(at):
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(at))


async def answered_elsewhere(plugin, host):
    agents.APPROVAL_TIMEOUT = 30
    claude = {**EVENT, "prompt_id": "p1"}

    task, rid = await ask(plugin, event=claude)
    hook(plugin, "claude", "PostToolUse", tool_name="Bash", tool_input={"command": "ls"}, prompt_id="p1")
    hook(plugin, "claude", "Stop", agent_id="sub-1", prompt_id="p1")
    hook(plugin, "claude", "UserPromptSubmit", prompt_id="p1")
    assert await still_waiting(task)
    hook(plugin, "claude", "PostToolUse", tool_name="Bash", tool_input={"command": "rm -rf build"}, prompt_id="p1")
    await settled(host, task, rid)
    assert plugin.sessions[("claude", "s1")]["status"] == "working"

    for name, fields in (("Stop", {"prompt_id": "p1"}), ("UserPromptSubmit", {"prompt_id": "p2"}),
                         ("PostToolUseFailure", {"tool_name": "Bash", "tool_input": {"command": "rm -rf build"}})):
        task, rid = await ask(plugin, event=claude)
        hook(plugin, "claude", name, **fields)
        await settled(host, task, rid)

    task, rid = await ask(plugin, event={**claude, "agent_id": "sub-1"})
    hook(plugin, "claude", "Stop", prompt_id="p1")
    assert await still_waiting(task)
    hook(plugin, "claude", "SubagentStop", agent_id="sub-1")
    await settled(host, task, rid)

    task, rid = await ask(plugin, event=claude)
    hook(plugin, "claude", "SessionEnd")
    await settled(host, task, rid, "disconnected")

    task, rid = await ask(plugin, event={**EVENT, "tool_input": {"command": "x"}}, name="opencode-approval")
    hook(plugin, "opencode", "PermissionReplied")
    await settled(host, task, rid)

    sid = "01a24189-1e2b-7241-b83f-381f90d863e1"
    folder = os.path.join(os.environ["CODEX_HOME"], "sessions", "2026", "12", "04")
    os.makedirs(folder, exist_ok=True)
    rollout = os.path.join(folder, f"rollout-2026-12-04T15-50-35-{sid}.jsonl")

    def write(*lines):
        with open(rollout, "a", encoding="utf-8") as f:
            f.writelines(json.dumps(o) + "\n" for o in lines)
        plugin._codex()

    def event(at, kind, **payload):
        return {"timestamp": stamp(at), "type": "event_msg", "payload": {"type": kind, **payload}}

    now = time.time()
    write({"timestamp": stamp(now - 60), "type": "session_meta", "payload": {"id": sid, "cwd": "C:/p"}}, event(now - 60, "task_started"))
    task, rid = await ask(plugin, event={**EVENT, "session_id": sid, "tool_use_id": "c1"}, name="codex-approval")
    key = ("codex", sid)
    assert plugin.sessions[key]["status"] == "approval"
    write(event(now - 30, "item_completed", item={"type": "CommandExecution"}))
    assert await still_waiting(task) and plugin.sessions[key]["status"] == "approval"
    write(event(now + 5, "item_completed", item={"type": "CommandExecution"}))
    assert await still_waiting(task) and plugin.sessions[key]["status"] == "working"
    write(event(now - 30, "task_complete"))
    assert await still_waiting(task)
    write({"timestamp": stamp(now + 6), "type": "response_item",
           "payload": {"type": "function_call", "name": "request_user_input_async", "call_id": "c2", "arguments": "{}"}},
          event(now + 7, "task_complete", last_agent_message="Which one?"))
    await settled(host, task, rid)
    assert plugin.sessions[key]["status"] == "waiting"
    write(event(now + 8, "task_started"), event(now + 9, "task_complete", error={"message": "boom"}))
    assert plugin.sessions[key]["status"] == "error"

    task, rid = await ask(plugin, event={**EVENT, "session_id": sid}, name="codex-approval")
    write(event(time.time() + 1, "turn_aborted"))
    await settled(host, task, rid)


asyncio.run(main())
print("approvals: ok")

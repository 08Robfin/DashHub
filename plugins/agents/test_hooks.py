import json
import subprocess
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1] / "server"), str(HERE), str(HERE.parent)]

home = tempfile.mkdtemp()
os.environ.update(HOME=home, USERPROFILE=home)
for name in ("CLAUDE_CONFIG_DIR", "CODEX_HOME"):
    os.environ.pop(name, None)

import approval_hook as relay  # noqa: E402
from agents import approvals, conversation, edits, install, sources, tools  # noqa: E402
from agents.plugin import git_check  # noqa: E402

hunk = {"oldStart": 3, "oldLines": 1, "newStart": 3, "newLines": 2, "lines": [" a", "-b", "+c", "+d"]}
[(file, lines)] = edits.from_tool({"file_path": "C:/p/x.py"}, {"structuredPatch": [hunk]})
assert file == "C:/p/x.py" and lines[0] == "@@ -3,1 +3,2 @@" and edits.summary(lines)[:2] == (2, 1)
[(_, lines)] = edits.from_tool({"filePath": "y.ts", "oldString": "a\nb", "newString": "a\nc\nd"})
assert edits.summary(lines)[:2] == (2, 1)
assert edits.summary(edits.from_tool({"path": "n.md", "file_text": "1\n2\n3"})[0][1])[:2] == (3, 0)
assert edits.from_tool({"file_path": "r.py"}) == [] and edits.from_tool({"command": "ls"}) == []
code = 'const patch = "*** Begin Patch\\n*** Update File: a.py\\n@@\\n-x\\n+y\\n*** Add File: b.md\\n+hi\\n*** End Patch";'
assert [(f, edits.summary(l)[:2]) for f, l in edits.from_patch(edits.patch_text(code))] == [("a.py", (1, 1)), ("b.md", (1, 0))]
assert edits.summary(["+" + "x" * 100] * 1000)[3] is True
trimmed = relay.normalize({"tool_response": {"originalFile": "big", "structuredPatch": [hunk], "filePath": "x"},
                           "transcript_path": "t", "session_id": "s"}, "PostToolUse")
assert trimmed["tool_response"] == {"structuredPatch": [hunk], "filePath": "x"} and trimmed["transcript_path"] == "t"

talk = Path(home) / "talk.jsonl"
talk.write_text("\n".join(json.dumps(o) for o in [
    {"type": "user", "message": {"role": "user", "content": "Find the bug"}},
    {"type": "user", "message": {"role": "user", "content": "<system-reminder>hidden</system-reminder>"}},
    {"type": "user", "message": {"role": "user", "content": "Find the bug"}},
    {"type": "assistant", "message": {"role": "assistant", "content": [{"type": "thinking", "thinking": "x"},
        {"type": "tool_use", "id": "t1", "name": "Grep", "input": {"pattern": "dismiss"}}]}},
    {"type": "user", "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "t1", "content": "a.js:3", "is_error": False}]}},
    {"type": "response_item", "payload": {"type": "function_call_output", "call_id": "c1", "output": '{"output": "boom", "metadata": {"exit_code": 2}}'}},
    {"type": "response_item", "payload": {"type": "function_call", "call_id": "c1", "name": "shell", "arguments": '{"command": ["bash", "-lc", "ls -la"]}'}},
    {"type": "response_item", "payload": {"type": "function_call", "call_id": "c2", "name": "write_stdin", "arguments": "{}"}},
    {"type": "response_item", "payload": {"type": "reasoning", "summary": [{"type": "summary_text", "text": "plan"}]}},
    {"type": "response_item", "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "<turn_aborted>x"}]}},
    {"type": "response_item", "payload": {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "Done"}]}},
]), "utf-8")
read = conversation.read(talk)[0]
assert [(e["role"], e["text"], e.get("state")) for e in read] == [
    ("user", "Find the bug", None), ("thinking", "x", None), ("tool", "Searches dismiss", "done"), ("tool", "ls -la", "error"),
    ("thinking", "plan", None), ("assistant", "Done", None)], read
assert read[2]["result"] == "a.js:3" and read[3]["result"] == "boom"

assert tools.describe("Bash", {"command": "npm test", "description": "Run the tests"}) == ("Run the tests", "npm test", "terminal")
assert tools.describe("Edit", {"file_path": "C:\\p\\web\\a.js"}, "C:/p")[0] == "Edits web/a.js"
assert tools.describe("mcp__claude_ai_Docs__read", {"path": "x"})[:2] == ("MCP: Claude Ai Docs read", "x")
assert tools.describe("TodoWrite", {"todos": [{"status": "completed"}, {"status": "in_progress", "content": "B"}]})[:2] == ("1/2 done", "B")
assert tools.describe("apply_patch", "*** Begin Patch\n*** Update File: a.py\n*** Update File: b.py\n*** End Patch")[0] == "Edits 2 files"
assert tools.describe("WebFetch", {"url": "https://x.org/a"})[0] == "x.org" and tools.describe("view_image", {}) is None
assert tools.describe("powershell", {"command": "dir"})[0] == "dir" and tools.describe("read_file", {"absolute_path": "/a/b.c"})[0] == "Reads b.c"
cell = lambda body: f"const r = await Promise.allSettled([{body}]);\ntext(JSON.stringify(r));"
assert tools.describe("exec", cell('tools.write_stdin({session_id: 1}), tools.exec_command({cmd:"npm test", yield_time_ms: 1000})'))[:3:2] == ("npm test", "terminal")
assert tools.describe("exec", cell("tools.exec_command({cmd:`git status`})"))[0] == "git status"
assert tools.describe("exec", cell("cmds.map((cmd) => tools.exec_command({cmd, yield_time_ms: 500}))"))[0] == "Runs a command"
assert tools.describe("exec", cell('tools.web__run({search_query:[{"q":"aiohttp disconnect"}]})'))[:3:2] == ("aiohttp disconnect", "globe")
assert tools.describe("exec", cell("tools.web__run({open:[{ref_id:\"turn0\"}]})"))[0] == "Searches the web"
assert tools.describe("exec", cell("tools.mcp__codex_app__open_in_codex({})"))[2] == "plug"
assert tools.describe("exec", 'await tools.apply_patch("*** Begin Patch\\n*** Update File: C:/p/a.py\\n@@\\n-x\\n+y\\n*** End Patch")', "C:/p")[0] == "Edits a.py"
assert tools.describe("exec", cell("tools.write_stdin({session_id: 1})")) is None and tools.describe("exec", "1 + 1")[0] == "exec"
plan = '{"plan": [{"step": "Read", "status": "completed"}, {"step": "Fix", "status": "in_progress"}]}'
assert tools.describe("update_plan", plan)[:2] == ("1/2 done", "Fix")

story = Path(home) / "story.jsonl"
lines = [{"type": "custom-title", "customTitle": "Mine"},
         {"type": "user", "message": {"role": "user", "content": "<system-reminder>r</system-reminder>Fix   it"}},
         {"type": "ai-title", "aiTitle": "Generated"},
         {"type": "assistant", "message": {"role": "assistant", "model": "m", "usage": {"input_tokens": 10, "cache_read_input_tokens": 39_990}}}]
story.write_text("\n".join(json.dumps(o) for o in lines[1:]) + "\n", "utf-8")
state = conversation.scan(story)
assert conversation.title_of(state) == "Generated" and state["first"] == "Fix it", state
assert conversation.context(state["usage"], state["model"]) == {"used": 40_000, "size": 200_000, "pct": 20}
with open(story, "a", encoding="utf-8") as f:
    f.write(json.dumps(lines[0]) + "\n" + json.dumps({"type": "ai-title", "aiTitle": "Newer"}) + "\n")
state = conversation.scan(story, state)
assert conversation.title_of(state) == "Mine" and conversation.title_of({"first": "Fix it"}) == "Fix it"

asked = [{"question": "Pick?", "header": "", "options": [{"label": "A, B"}, {"label": "C"}], "multiSelect": True},
         {"question": "One?", "header": "", "options": [{"label": "X"}], "multiSelect": False}]
event = {"tool_input": {"questions": []}}
done = approvals.answer("claude", event, asked, {"Pick?": {"labels": ["A, B", "C"], "other": " mine "}, "One?": {"labels": ["X"]}})
assert done["updatedInput"]["answers"] == {"Pick?": '"A, B", C, mine', "One?": "X"} and "lists" not in done
assert approvals.answer("opencode", event, asked, {"Pick?": {"labels": ["C"]}, "One?": {"other": "Y"}})["lists"] == [["C"], ["Y"]]
for bad in ({"Pick?": {"labels": ["Z"]}, "One?": {"labels": ["X"]}}, {"Pick?": {"labels": ["C"]}, "One?": {"labels": ["X"], "other": "Y"}},
            {"Pick?": {"labels": []}, "One?": {"labels": ["X"]}}):
    try:
        approvals.answer("claude", event, asked, bad)
        raise AssertionError(bad)
    except ValueError:
        pass
offered = {"type": "setMode", "mode": "acceptEdits", "destination": "localSettings"}
_, plan = approvals.plan_choices({"permission_suggestions": [offered]})
assert plan["accept"]["updatedPermissions"] == [offered] and plan["default"]["updatedPermissions"][0]["destination"] == "session"
assert approvals.kind_of("claude", {"tool_name": "ExitPlanMode", "tool_input": {"plan": "x"}}) == "plan"
assert approvals.kind_of("codex", {"tool_name": "AskUserQuestion", "tool_input": {"questions": [{"question": "q"}]}}) is None

assert sources.simple_yaml("id: 1\nname: |-\n  Line one\n  two\nuser_named: false\n") == {"id": "1", "name": "Line one\ntwo", "user_named": "false"}

copilot = relay.normalize({"toolName": "bash", "toolArgs": '{"command": "ls"}', "sessionId": "s1", "workdir": "C:/p"},
                          "PermissionRequest")
assert copilot["tool_name"] == "bash" and copilot["tool_input"] == {"command": "ls"}
assert copilot["session_id"] == "s1" and copilot["cwd"] == "C:/p"
agy = relay.normalize({"conversationId": "c1", "workspacePaths": ["D:/w"],
                       "toolCall": {"name": "run_command", "args": {"CommandLine": "dir"}}}, "PreToolUse")
assert agy["tool_input"] == {"command": "dir"} and agy["session_id"] == "c1" and agy["cwd"] == "D:/w"
assert relay.normalize({"status": "error", "conversation_id": "x"}, "Stop")["hook_event_name"] == "StopFailure"
assert relay.normalize({"hook_event_name": "Stop", "cwd": "E:/a"})["session_id"] == "E:/a"

allow = {"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": {"behavior": "allow"}}}
assert relay.reply("copilot", "PermissionRequest", None) == {"permissionDecision": "ask"}
assert relay.reply("copilot", "PermissionRequest", allow) == {"permissionDecision": "allow"}
assert relay.reply("muse", "PermissionRequest", None) is None and relay.reply("muse", "Stop", None) == {}
assert relay.reply("antigravity", "PreToolUse", None) == {"decision": "ask"}
assert relay.reply("claude", "PermissionRequest", allow) == allow and relay.reply("claude", "PermissionRequest", {}) is None
assert relay.reply("cursor", "Stop", None) is None and relay.reply("gemini", "Stop", None) == {}

claude = install.config_path("claude")
claude.parent.mkdir(parents=True)
foreign = {"type": "command", "command": "echo mine"}
claude.write_text(json.dumps({"model": "x", "hooks": {"Stop": [{"hooks": [foreign]}]}}), "utf-8")
port = 8765
assert install.change_hooks(install.AGENTS, port) == {}
status = install.hook_status(port)
assert all(s["state"] == "installed" for s in status.values()), status
assert install.change_hooks(install.AGENTS, port) == {}
assert all(s["state"] == "installed" for s in install.hook_status(port).values())
assert install.hook_status(port + 1)["gemini"]["state"] == "outdated"
assert install.change_hooks(install.AGENTS, port, remove=True) == {}
assert all(s["state"] == "absent" for s in install.hook_status(port).values())
settings = json.loads(claude.read_text("utf-8"))
assert settings == {"model": "x", "hooks": {"Stop": [{"hooks": [foreign]}]}}, settings
mine = {"type": "command", "command": "bash ~/line.sh", "padding": 0}
claude.write_text(json.dumps({"statusLine": mine}), "utf-8")
assert install.change_hooks(["claude"], port, statusline=True) == {}
wrapped = json.loads(claude.read_text("utf-8"))["statusLine"]
assert install.chained_statusline(wrapped) == mine and install.hook_status(port)["claude"]["statusline"] == "dashhub"
assert install.change_hooks(["claude"], port, remove=True) == {}
assert json.loads(claude.read_text("utf-8")) == {"statusLine": mine}

repo = Path(home) / "repo"
repo.mkdir()
for args in (["init", "-q"], ["config", "user.email", "t@t"], ["config", "user.name", "t"]):
    subprocess.run(["git", "-C", str(repo), *args], check=True)
for name in ("a.txt", "b.txt"):
    (repo / name).write_text("1\n", "utf-8")
subprocess.run(["git", "-C", str(repo), "add", "."], check=True)
subprocess.run(["git", "-C", str(repo), "commit", "-qm", "x"], check=True)
(repo / "a.txt").write_text("1\n2\n", "utf-8")
(repo / "c.txt").write_text("new\n", "utf-8")
found = git_check(str(repo), [str(repo / "a.txt"), str(repo / "b.txt")], [])
assert found["files"][str(repo / "a.txt")] == {"state": "modified", "add": 1, "del": 0}, found
assert found["files"][str(repo / "b.txt")]["state"] == "clean" and found["outside"] == ["c.txt"] and not found["shared"], found
assert git_check(str(repo), [str(repo / "a.txt")], [str(repo)])["outside"] is None
# Canonical and original caller paths must identify the same file, and a
# sibling directory with a common prefix is not a shared repository.
canonical = repo.resolve()
for alias in (repo, canonical):
    caller_file = str(alias / "a.txt")
    result = git_check(str(canonical), [caller_file], [str(repo.parent / "repo-other")])
    assert result["files"][caller_file] == {"state": "modified", "add": 1, "del": 0}, result
    assert result["outside"] == ["c.txt"] and not result["shared"], result
assert not install.config_path("hermes").parent.exists()
print("ok")

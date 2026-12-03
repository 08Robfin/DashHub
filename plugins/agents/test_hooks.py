"""Self-check for the agent hooks: python plugins/agents/test_hooks.py (writes only to a temporary home)."""
import json
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1] / "server"), str(HERE)]

home = tempfile.mkdtemp()
os.environ.update(HOME=home, USERPROFILE=home)
for name in ("CLAUDE_CONFIG_DIR", "CODEX_HOME"):
    os.environ.pop(name, None)

import approval_hook as relay  # noqa: E402
import conversation  # noqa: E402
import edits  # noqa: E402
import install  # noqa: E402

# edits: Claude hunks, plain old/new strings, a new file, a Codex patch inside JS code
hunk = {"oldStart": 3, "oldLines": 1, "newStart": 3, "newLines": 2, "lines": [" a", "-b", "+c", "+d"]}
[(file, lines)] = edits.from_tool({"file_path": "C:/p/x.py"}, {"structuredPatch": [hunk]})
assert file == "C:/p/x.py" and lines[0] == "@@ -3,1 +3,2 @@" and edits.summary(lines)[:2] == (2, 1)
[(_, lines)] = edits.from_tool({"filePath": "y.ts", "oldString": "a\nb", "newString": "a\nc\nd"})
assert edits.summary(lines)[:2] == (2, 1)
assert edits.summary(edits.from_tool({"path": "n.md", "file_text": "1\n2\n3"})[0][1])[:2] == (3, 0)
assert edits.from_tool({"file_path": "r.py"}) == [] and edits.from_tool({"command": "ls"}) == []
code = 'const patch = "*** Begin Patch\\n*** Update File: a.py\\n@@\\n-x\\n+y\\n*** Add File: b.md\\n+hi\\n*** End Patch";'
assert [(f, edits.summary(l)[:2]) for f, l in edits.from_patch(edits.patch_text(code))] == [("a.py", (1, 1)), ("b.md", (1, 0))]
assert edits.summary(["+" + "x" * 100] * 1000)[3] is True  # long diffs are cut
trimmed = relay.normalize({"tool_response": {"originalFile": "big", "structuredPatch": [hunk], "filePath": "x"},
                           "transcript_path": "t", "session_id": "s"}, "PostToolUse")
assert trimmed["tool_response"] == {"structuredPatch": [hunk], "filePath": "x"} and trimmed["transcript_path"] == "t"

# sub-agent conversations: Claude blocks and Codex items, host notes hidden, a repeated prompt shown once
talk = Path(home) / "talk.jsonl"
talk.write_text("\n".join(json.dumps(o) for o in [
    {"type": "user", "message": {"role": "user", "content": "Find the bug"}},
    {"type": "user", "message": {"role": "user", "content": "<system-reminder>hidden</system-reminder>"}},
    {"type": "user", "message": {"role": "user", "content": "Find the bug"}},
    {"type": "assistant", "message": {"role": "assistant", "content": [{"type": "thinking", "thinking": "x"},
        {"type": "tool_use", "name": "Grep", "input": {"pattern": "dismiss"}}]}},
    {"type": "user", "message": {"role": "user", "content": [{"type": "tool_result", "content": "a.js:3", "is_error": False}]}},
    {"type": "response_item", "payload": {"type": "function_call", "name": "shell", "arguments": '{"command": ["ls"]}'}},
    {"type": "response_item", "payload": {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "Done"}]}},
]), "utf-8")
assert [(e["role"], e["text"]) for e in conversation.read(talk)[0]] == [
    ("user", "Find the bug"), ("tool", "dismiss"), ("result", "a.js:3"), ("tool", "ls"), ("assistant", "Done")]

# payloads from each agent end up with Claude's field names
copilot = relay.normalize({"toolName": "bash", "toolArgs": '{"command": "ls"}', "sessionId": "s1", "workdir": "C:/p"},
                          "PermissionRequest")
assert copilot["tool_name"] == "bash" and copilot["tool_input"] == {"command": "ls"}
assert copilot["session_id"] == "s1" and copilot["cwd"] == "C:/p"
agy = relay.normalize({"conversationId": "c1", "workspacePaths": ["D:/w"],
                       "toolCall": {"name": "run_command", "args": {"CommandLine": "dir"}}}, "PreToolUse")
assert agy["tool_input"] == {"command": "dir"} and agy["session_id"] == "c1" and agy["cwd"] == "D:/w"
assert relay.normalize({"status": "error", "conversation_id": "x"}, "Stop")["hook_event_name"] == "StopFailure"
assert relay.normalize({"hook_event_name": "Stop", "cwd": "E:/a"})["session_id"] == "E:/a"

# no click never means allow
allow = {"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": {"behavior": "allow"}}}
assert relay.reply("copilot", "PermissionRequest", None) == {"permissionDecision": "ask"}
assert relay.reply("copilot", "PermissionRequest", allow) == {"permissionDecision": "allow"}
assert relay.reply("muse", "PermissionRequest", None) is None and relay.reply("muse", "Stop", None) == {}
assert relay.reply("antigravity", "PreToolUse", None) == {"decision": "ask"}
assert relay.reply("claude", "PermissionRequest", allow) == allow and relay.reply("claude", "PermissionRequest", {}) is None
assert relay.reply("cursor", "Stop", None) is None and relay.reply("gemini", "Stop", None) == {}

# install, keep the user's own hooks, remove
claude = install.config_path("claude")
claude.parent.mkdir(parents=True)
foreign = {"type": "command", "command": "echo mine"}
claude.write_text(json.dumps({"model": "x", "hooks": {"Stop": [{"hooks": [foreign]}]}}), "utf-8")
port = 8765
assert install.change_hooks(install.AGENTS, port) == {}
status = install.hook_status(port)
assert all(s["state"] == "installed" for s in status.values()), status
assert install.change_hooks(install.AGENTS, port) == {}  # a second install changes nothing
assert all(s["state"] == "installed" for s in install.hook_status(port).values())
assert install.hook_status(port + 1)["gemini"]["state"] == "outdated"
assert install.change_hooks(install.AGENTS, port, remove=True) == {}
assert all(s["state"] == "absent" for s in install.hook_status(port).values())
settings = json.loads(claude.read_text("utf-8"))
assert settings == {"model": "x", "hooks": {"Stop": [{"hooks": [foreign]}]}}, settings
assert not install.config_path("hermes").parent.exists()
print("ok")

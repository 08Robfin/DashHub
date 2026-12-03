"""Forward an agent hook to DashHub and answer in that agent's own format.

Usage: approval_hook.py AGENT PORT [EVENT]. EVENT, when given, wins over the name in the payload.
Every agent gets a Claude-shaped payload on the DashHub side, and nothing is ever allowed without a click.
"""
import http.client
import json
import os
import sys

APPROVERS = {"claude", "codex", "copilot", "muse", "opencode"}
ALIASES = {"CommandLine": "command", "FilePath": "file_path", "Path": "path", "Url": "url", "Query": "query",
           "Pattern": "pattern"}


def first(*values):
    return next((value for value in values if value), None)


def normalize(event, name=""):
    """Fill the Claude field names from each agent's own keys, without overwriting the ones already there."""
    call = event.get("toolCall") if isinstance(event.get("toolCall"), dict) else {}
    args = first(event.get("tool_input"), event.get("toolArgs"), call.get("args"))
    if isinstance(args, str):
        try:
            args = json.loads(args)
        except ValueError:
            args = {"command": args}
    if isinstance(args, dict):
        args = {ALIASES.get(key, key): value for key, value in args.items()}
    roots = first(event.get("workspace_roots"), event.get("workspacePaths"))
    cwd = first(event.get("cwd"), event.get("workdir"), roots[0] if isinstance(roots, list) else None, os.getcwd())
    event.update(
        hook_event_name=name or event.get("hook_event_name") or "",
        tool_name=first(event.get("tool_name"), event.get("toolName"), call.get("name")) or "",
        tool_input=args if isinstance(args, dict) else {},
        cwd=cwd,
        # an agent without a session id still gets one session per project
        session_id=str(first(event.get("session_id"), event.get("sessionId"), event.get("conversation_id"),
                             event.get("conversationId"), os.environ.get("GEMINI_SESSION_ID"), cwd)),
    )
    if event["hook_event_name"] == "Stop" and event.get("status") == "error":
        event["hook_event_name"] = "StopFailure"
    # tool output can be a whole file: only Claude's edit hunks are worth sending
    response = event.pop("tool_response", None)
    for bulky in ("tool_output", "toolResult", "transcript_path"):
        event.pop(bulky, None)
    if isinstance(response, dict) and isinstance(response.get("structuredPatch"), list):
        event["tool_response"] = {"structuredPatch": response["structuredPatch"], "filePath": response.get("filePath")}
    return event


def reply(agent, name, result):
    """What the agent expects on stdout, or None to print nothing."""
    output = result.get("hookSpecificOutput") if isinstance(result, dict) else None
    decision = output.get("decision") if isinstance(output, dict) else None
    behavior = decision.get("behavior") if isinstance(decision, dict) else None
    if agent == "copilot":  # Copilot reads silence as a deny
        return {"permissionDecision": behavior or "ask"} if name == "PermissionRequest" else {}
    if agent == "muse":
        return {"permissionDecision": behavior} if behavior else None if name == "PermissionRequest" else {}
    if agent == "antigravity":  # Antigravity reads an empty PreToolUse reply as a deny
        return {"decision": "ask"} if name == "PreToolUse" else {}
    if agent == "gemini":
        return {}
    return result if output else None


def main(agent, port, name=""):
    raw = sys.stdin.buffer.read().decode("utf-8-sig", "replace")
    try:
        event = json.loads(raw) if raw.strip() else {}
    except ValueError:
        event = {}
    # "event" is the mode argument older Claude Code hooks still pass, not an event name
    event = normalize(event if isinstance(event, dict) else {}, "" if name == "event" else name)
    # where the session runs: cli, claude-desktop, or sdk-* for a background run started by another program
    event.setdefault("entrypoint", os.environ.get("CLAUDE_CODE_ENTRYPOINT", ""))
    approval = event["hook_event_name"] == "PermissionRequest" and agent in APPROVERS
    result = None
    connection = http.client.HTTPConnection("127.0.0.1", int(port), timeout=48 if approval else 2)
    try:
        connection.request("POST", f"/p/agents/{agent}-approval" if approval else f"/p/agents/{agent}",
                           json.dumps(event), {"Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status == 200 and approval:
            result = json.load(response)
    except (OSError, ValueError, http.client.HTTPException):
        pass
    finally:
        connection.close()
    output = reply(agent, event["hook_event_name"], result)
    if output is not None:
        print(json.dumps(output))


if __name__ == "__main__":
    main(*sys.argv[1:])

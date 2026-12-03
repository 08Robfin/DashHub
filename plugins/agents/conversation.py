"""Turns a sub-agent transcript (Claude JSONL or Codex session file) into a short list of messages for the Hub."""
import json
import os

MAX_BYTES = 6 << 20   # a longer transcript is read from its end, the first message is kept apart
MAX_ENTRIES = 150
TEXT = 3000
RESULT = 600
# messages the agent's host adds around the real ones
HIDDEN = ("<environment_context>", "<user_instructions>", "<permissions", "# AGENTS.md", "<system-reminder>", "<external_",
          "<command-", "<local-command", "<task-notification>")


def _tool_text(args):
    """One line for a tool call: its command, file or pattern, else its arguments as JSON."""
    if isinstance(args, str):
        try:
            args = json.loads(args)
        except ValueError:
            return args[:300]
    if not isinstance(args, dict):
        return ""
    for key in ("command", "cmd", "file_path", "path", "pattern", "query", "url", "description", "prompt"):
        value = args.get(key)
        if value:
            return (" ".join(value) if isinstance(value, list) else str(value))[:300]
    return json.dumps(args, ensure_ascii=False)[:300]


def _result_text(content):
    if isinstance(content, list):
        content = "\n".join(str(block.get("text", "")) for block in content if isinstance(block, dict))
    return str(content or "").strip()[:RESULT]


def _claude(o):
    message = o.get("message") if isinstance(o.get("message"), dict) else {}
    role, content = message.get("role") or o.get("type"), message.get("content")
    if role not in ("user", "assistant"):
        return
    if isinstance(content, str):
        if content.strip() and not content.lstrip().startswith(HIDDEN):
            yield {"role": role, "text": content[:TEXT]}
        return
    for block in content if isinstance(content, list) else ():
        kind = block.get("type") if isinstance(block, dict) else None
        if kind == "text" and str(block.get("text", "")).strip() and not block["text"].lstrip().startswith(HIDDEN):
            yield {"role": role, "text": block["text"][:TEXT]}
        elif kind == "tool_use":
            yield {"role": "tool", "name": str(block.get("name", ""))[:60], "text": _tool_text(block.get("input"))}
        elif kind == "tool_result":
            yield {"role": "result", "text": _result_text(block.get("content")), "error": bool(block.get("is_error"))}


def _codex(o):
    if o.get("type") != "response_item" or not isinstance(o.get("payload"), dict):
        return
    p = o["payload"]
    kind = p.get("type")
    if kind == "message" and p.get("role") in ("user", "assistant"):
        text = "\n".join(str(c.get("text", "")) for c in p.get("content") or [] if isinstance(c, dict)).strip()
        if text and not text.lstrip().startswith(HIDDEN):
            yield {"role": p["role"], "text": text[:TEXT]}
    elif kind in ("function_call", "custom_tool_call", "local_shell_call"):
        yield {"role": "tool", "name": str(p.get("name") or "shell")[:60],
               "text": _tool_text(p.get("arguments") or p.get("input") or p.get("action"))}
    elif kind in ("function_call_output", "custom_tool_call_output"):
        output = p.get("output")
        if isinstance(output, dict):
            output = output.get("content") or output.get("output")
        yield {"role": "result", "text": _result_text(output)}


def read(path):
    """[{role: user|assistant|tool|result, text, name?, error?}], oldest first, and whether the start was cut."""
    size = os.path.getsize(path)
    with open(path, "rb") as f:
        first = f.readline(1 << 20)
        if size > MAX_BYTES:
            f.seek(size - MAX_BYTES)
            f.readline()  # skip the partial line
        body = f.read()
    entries, opening, said = [], [], set()
    for n, raw in enumerate([first, *body.split(b"\n")] if size > MAX_BYTES else (first + body).split(b"\n")):
        try:
            o = json.loads(raw)
        except ValueError:
            continue
        if not isinstance(o, dict):
            continue
        found = [e for e in (_codex(o) if "payload" in o else _claude(o))
                 if not (e["role"] == "user" and e["text"].strip()[:200] in said or said.add(e["text"].strip()[:200]))]  # a prompt sent twice shows once
        if n == 0 and size > MAX_BYTES:
            opening = found[:1]
        else:
            entries.extend(found)
    cut = len(entries) > MAX_ENTRIES or bool(opening)
    task = opening or [e for e in entries[:3] if e["role"] == "user"][:1]  # what it was asked stays on top
    entries = entries[-MAX_ENTRIES:]
    if task and task[0] not in entries:
        entries = task + entries
    return entries, cut

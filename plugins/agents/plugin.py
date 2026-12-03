"""Claude Code et Codex: état des sessions (travaille, attend une permission, a terminé) et niveaux d'usage.

Les agents transmettent leurs demandes de permission par un hook local (voir install.py).
Les fichiers de session Codex complètent l'état des conversations et les niveaux d'usage.
"""
import asyncio
import glob
import json
import os
import re
import time
import uuid

from aiohttp import web

from dashhub.api import Plugin, field
from dashhub.paths import read_json, write_json
from .approvals import choices, describe
from collections import OrderedDict

from . import edits
from .approval_hook import APPROVERS
from .install import AGENTS, change_hooks, hook_status

LOCAL = {"127.0.0.1", "::1"}
ORDER = ["approval", "waiting", "error", "working", "done", "idle", "ended"]
KEEP = 12 * 3600  # a session and its history stay this long after their last change, unless removed from the Hub
NAMES = {"claude": "Claude", "codex": "Codex", "copilot": "Copilot", "gemini": "Gemini", "cursor": "Cursor",
         "muse": "Muse", "antigravity": "Antigravity", "opencode": "OpenCode", "amp": "Amp", "hermes": "Hermes"}
APPROVAL_TIMEOUT = 45
MAX_DIFFS = 200  # full diffs kept in memory (a few hundred KB in practice, 12 MB at worst), the oldest go first
CODEX_ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$", re.I)
CLAUDE_EVENTS = {
    "SessionStart": "idle", "UserPromptSubmit": "working", "PreToolUse": "working", "PostToolUse": "working",
    "PostToolUseFailure": "working", "PermissionDenied": "working", "PermissionRequest": "approval",
    "Stop": "done", "StopFailure": "error",
}
WINDOWS = {300: "five_hour", 10080: "seven_day"}
TEXTS = {"approval": "Demande une permission", "waiting": "Attend ta réponse", "error": "Erreur", "working": "Travaille",
         "done": "A terminé", "idle": "Au repos", "ended": "Session terminée"}


def project_of(cwd):
    return os.path.basename(str(cwd or "").rstrip("\\/")) or "Session"


def what(event):
    """Résumé court de ce que l'outil veut faire, pour l'afficher à côté de la demande de permission."""
    tool, args = event.get("tool_name", ""), event.get("tool_input") or {}
    if not isinstance(args, dict):
        return str(tool)
    target = args.get("command") or args.get("file_path") or args.get("url") or args.get("pattern") or ""
    return f"{tool}: {str(target)[:90]}" if target else tool


class Agents(Plugin):
    id = "agents"
    name = "Agents IA"
    icon = "bot"
    description = "Sessions en cours, demandes de permission et niveaux d'usage des agents IA."
    interval = 5
    always = True  # pour prévenir même si l'écran vient de se reconnecter
    settings = [
        field("notify_approval", "Prévenir quand une session attend une permission ou une réponse", kind="bool", default=True, quick=True),
        field("notify_done", "Prévenir quand une session a terminé", kind="bool", default=True, quick=True),
        field("codex", "Lire les sessions Codex", kind="bool", default=True),
    ]
    widgets = [
        dict(type="agents.sessions", label="Sessions des agents IA", icon="bot", w=6, h=4, fields=[
            field("only", "Sessions affichées", kind="select", default="all",
                  choices=[["all", "Tous les agents"], *[[agent, name] for agent, name in NAMES.items()]]),
            field("expand", "Ouvrir le détail au toucher", kind="bool", default=True),
        ]),
        dict(type="agents.usage", label="Usage des agents IA", icon="battery", w=4, h=4, fields=[]),
    ]

    async def start(self):
        self.sessions = {}
        self.pending = {}
        self.diffs = OrderedDict()  # id -> full diff, sent only when a step is opened
        self.files = {}      # fichier de session Codex -> position de lecture
        self.codex_usage = (0, None)
        self.store = self.data_dir / "agents.json"
        self.claude_usage = read_json(self.store, {})
        self.hooked = set()

    async def stop(self):
        for pending in self.pending.values():
            if not pending["answer"].done():
                pending["answer"].set_result("defer")
        self.pending.clear()

    def status(self):
        if self.error:
            return self.t("Erreur: {error}", error=self.error)
        if not self.hooked:
            return self.t("Aucun signal des agents pour l'instant.")
        return self.t("Agents reliés: {names}", names=", ".join(NAMES[a] for a in AGENTS if a in self.hooked))

    hook_agents = AGENTS
    hook_status = staticmethod(hook_status)
    change_hooks = staticmethod(change_hooks)

    def routes(self):
        return [("POST", "statusline", self.claude_statusline), ("POST", "decide", self.decide),
                ("GET", "diff", self.diff), ("POST", "dismiss", self.dismiss), ("POST", "usage-reset", self.usage_reset),
                *[("POST", agent, self.agent_hook) for agent in AGENTS],
                *[("POST", f"{agent}-approval", self.approval_hook) for agent in APPROVERS]]

    # ----- sessions -----

    def _set(self, session, status, detail="", quiet=False):
        if (session["status"], session["detail"]) == (status, detail):
            return
        previous = session["status"]
        session.update(status=status, detail=detail, since=time.time())
        text = self.t(TEXTS[status]) + (f": {detail}" if detail else "")
        self._log(session, {"text": text, "status": status})
        if quiet or previous == status:
            return
        who, where = NAMES[session["agent"]], session["project"]
        if status == "approval" and self.config.get("notify_approval", True):
            self.notify(self.t("{who} attend une permission", who=who), f"{where}: {detail}" if detail else where, who, sticky=True)
        elif status == "waiting" and self.config.get("notify_approval", True):
            self.notify(self.t("{who} attend ta réponse", who=who), where, who, sticky=True)
        elif status == "error":
            self.notify(self.t("{who} s'est arrêté sur une erreur", who=who), where, who)
        elif status == "done" and previous == "working" and self.config.get("notify_done", True):
            self.notify(self.t("{who} a terminé", who=who), where, who)

    @staticmethod
    def _log(session, entry):
        session["log"] = (session.get("log", []) + [{"t": round(time.time()), **entry}])[-40:]

    def _edit(self, session, file, lines):
        """One file change: +N -M in the steps, the full diff kept aside until someone opens it."""
        added, removed, text, cut = edits.summary(lines)
        name = os.path.basename(file.replace("\\", "/").rstrip("/")) or file
        diff_id = uuid.uuid4().hex[:16]
        self.diffs[diff_id] = {"file": file, "diff": text, "truncated": cut}
        while len(self.diffs) > MAX_DIFFS:
            self.diffs.popitem(last=False)
        session.update(detail=f"{name} +{added} −{removed}", since=time.time())
        self._log(session, {"status": "edit", "text": name, "file": file[-300:], "add": added, "del": removed, "diff": diff_id})

    async def dismiss(self, req):
        """Removes a session from the list. It comes back on its next event, with a fresh history."""
        origin = req.headers.get("Origin")
        if origin and origin != f"http://{req.host}":
            raise web.HTTPForbidden()
        try:
            body = await req.json()
            key = (body["agent"], body["id"])
            if not all(isinstance(part, str) for part in key):
                raise ValueError()
        except (ValueError, KeyError, TypeError):
            raise web.HTTPBadRequest()
        for pending in self.pending.values():
            if pending["key"] == key and not pending["answer"].done():
                pending["answer"].set_result("defer")  # the agent asks in its own window instead
        gone = self.sessions.pop(key, None)
        for entry in (gone or {}).get("log", []):
            self.diffs.pop(entry.get("diff"), None)
        self._emit()
        return web.json_response({"ok": bool(gone)})

    async def usage_reset(self, req):
        """Forgets the saved usage reading of one agent. The quota itself belongs to the provider and stays as it is."""
        origin = req.headers.get("Origin")
        if origin and origin != f"http://{req.host}":
            raise web.HTTPForbidden()
        try:
            agent = (await req.json())["agent"]
        except (ValueError, KeyError, TypeError):
            raise web.HTTPBadRequest()
        if agent == "claude":
            self.claude_usage = {}
            write_json(self.store, {})
        elif agent == "codex":
            # an empty reading dated now: older lines in the session files are not read back, the next message brings a new one
            self.codex_usage = (time.strftime("%Y-%m-%dT%H:%M:%S.999Z", time.gmtime()), {})
        else:
            raise web.HTTPBadRequest()
        self._emit()
        return web.json_response({"ok": True})

    async def diff(self, req):
        found = self.diffs.get(req.query.get("id", ""))
        if not found:
            raise web.HTTPNotFound()
        return web.json_response(found)

    def _emit(self):
        now = time.time()
        for key, s in list(self.sessions.items()):
            if now - s["since"] > KEEP:
                del self.sessions[key]
        approvals = {}
        for pending in self.pending.values():
            if not pending["answer"].done():
                approvals.setdefault(pending["key"], []).append(pending["public"])
        sessions = []
        for key, session in self.sessions.items():
            requests = approvals.get(key)
            if not requests and not session.get("log"):
                continue  # opened and nothing done yet: often a short run another program started
            if requests:
                session = {**session, "status": "approval", "detail": requests[0]["tool"],
                           "approvals": [request["id"] for request in requests]}
            sessions.append(session)
        sessions.sort(key=lambda s: (ORDER.index(s["status"]), -s["since"]))
        state = {
            "sessions": [{**s, "since": round(s["since"])} for s in sessions],
            "attention": sum(s["status"] in ("approval", "waiting") for s in sessions),
            "working": sum(s["status"] == "working" for s in sessions),
        }
        for name, usage in (("claude", self.claude_usage), ("codex", self.codex_usage[1])):
            windows = {k: v for k, v in (usage or {}).items() if isinstance(v, dict) and v.get("resets_at", 0) > now}
            if windows:
                state[name] = {**windows, **{k: usage[k] for k in ("plan", "credits") if usage.get(k)}}
        self.publish({r["id"]: r for requests in approvals.values() for r in requests}, part="approvals")
        self.publish(state)

    # ----- Live requests: the decision only answers the waiting hook -----

    async def approval_hook(self, req):
        if req.remote not in LOCAL or req.headers.get("Origin"):
            raise web.HTTPForbidden()
        if req.content_type != "application/json":
            raise web.HTTPUnsupportedMediaType()
        try:
            event = await req.json()
        except ValueError:
            raise web.HTTPBadRequest()
        if not isinstance(event, dict) or event.get("hook_event_name") != "PermissionRequest":
            raise web.HTTPBadRequest()
        agent = req.match_info["name"].split("-")[0]
        sid = event.get("session_id")
        if not isinstance(sid, str) or not sid or len(sid) > 200:
            raise web.HTTPBadRequest()
        if agent == "codex" and not self.config.get("codex", True):
            return web.json_response({})
        self.hooked.add(agent)
        info = describe(agent, event)
        if not info or len(self.pending) >= 30:
            self._event(agent, event)
            return web.json_response({})
        tool, detail = info
        key = (agent, sid)
        session = self._session(agent, sid)
        cwd = str(event.get("cwd") or "")[:2048]
        if cwd:
            session["project"] = project_of(cwd)
        self._set(session, "approval", tool, quiet=True)
        options, decisions = choices(agent, event)
        request_id = uuid.uuid4().hex
        answer = asyncio.get_running_loop().create_future()
        pending = {
            "key": key, "answer": answer, "decisions": decisions, "transport": req.transport,
            "expires": time.monotonic() + APPROVAL_TIMEOUT,
            "public": {"id": request_id, "tool": tool, "detail": detail, "cwd": cwd,
                       "app": NAMES[agent], "project": session["project"], "options": options},
        }
        self.pending[request_id] = pending
        try:
            self._emit()
            if self.config.get("notify_approval", True):
                self.notify(self.t("{who} attend une permission", who=NAMES[agent]), f"{session['project']} · {tool}",
                            NAMES[agent], sticky=True, approval_id=request_id)
            while not answer.done():
                remaining = pending["expires"] - time.monotonic()
                if remaining <= 0 or not req.transport or req.transport.is_closing():
                    return web.json_response({})
                await asyncio.wait({answer}, timeout=min(remaining, 1))
            choice = answer.result()
            decision = decisions[choice]
            return web.json_response({"hookSpecificOutput": {
                "hookEventName": "PermissionRequest", "decision": decision,
            }} if decision else {})
        finally:
            if self.pending.pop(request_id, None) is pending:
                self._emit()

    async def decide(self, req):
        if req.content_type != "application/json":
            raise web.HTTPUnsupportedMediaType()
        origin = req.headers.get("Origin")
        if origin and origin != f"http://{req.host}":
            raise web.HTTPForbidden()
        try:
            body = await req.json()
            request_id, choice = body["id"], body["choice"]
            if not isinstance(request_id, str) or not isinstance(choice, str):
                raise ValueError()
        except (ValueError, KeyError, TypeError):
            raise web.HTTPBadRequest(text=self.t("Réponse invalide."))
        pending = self.pending.get(request_id)
        if not pending or pending["answer"].done() or time.monotonic() >= pending["expires"] or (
            pending["transport"] is None or pending["transport"].is_closing()
        ):
            raise web.HTTPConflict(text=self.t("Cette demande n’est plus en attente."))
        if choice not in pending["decisions"]:
            raise web.HTTPBadRequest(text=self.t("Cette option n’est pas disponible."))
        pending["answer"].set_result(choice)
        session = self.sessions.get(pending["key"])
        if session and session["status"] == "approval" and choice != "defer":
            self._set(session, "working", quiet=True)
        self._emit()
        return web.json_response({"ok": True})

    def _session(self, agent, sid):
        return self.sessions.setdefault((agent, sid), {
            "id": sid, "agent": agent, "project": "Session", "status": "idle", "detail": "", "since": time.time(),
        })

    # ----- Hooks: every agent arrives with Claude's field names (see approval_hook.normalize) -----

    async def agent_hook(self, req):
        if req.remote not in LOCAL or req.headers.get("Origin"):
            raise web.HTTPForbidden()
        try:
            event = await req.json()
        except ValueError:
            raise web.HTTPBadRequest()
        if not isinstance(event, dict):
            raise web.HTTPBadRequest()
        agent = req.match_info["name"]
        self.hooked.add(agent)
        self._event(agent, event)
        return web.json_response({"ok": True})

    def _event(self, agent, e):
        sid, name = e.get("session_id"), e.get("hook_event_name")
        if not isinstance(sid, str) or not sid or len(sid) > 2048 or not name:
            return
        if str(e.get("entrypoint") or "").startswith("sdk"):
            return  # Claude run by another program (Agent SDK, claude -p): nobody to show it to
        key = (agent, sid)
        if name == "SessionEnd":
            for pending in self.pending.values():
                if pending["key"] == key and not pending["answer"].done():
                    pending["answer"].set_result("defer")
            ended = self.sessions.get(key)
            if ended and ended.get("log"):  # keep what it did until it is removed from the Hub
                self._set(ended, "ended", quiet=True)
            else:
                self.sessions.pop(key, None)
            return self._emit()
        s = self._session(agent, sid)
        if e.get("cwd"):
            s["project"] = project_of(e["cwd"])
        status = CLAUDE_EVENTS.get(name)
        detail = ""
        if name == "PermissionRequest":
            detail = what(e)
        elif name in ("PreToolUse", "PostToolUse", "PostToolUseFailure"):
            detail = str(e.get("tool_name") or "")[:90]
        elif name == "Notification":
            kind = e.get("notification_type")
            if kind == "permission_prompt":
                status, detail = "approval", s["detail"] if s["status"] == "approval" else str(e.get("message") or "")[:90]
            elif kind in ("agent_needs_input", "elicitation_dialog"):
                status = "waiting"
            elif kind == "idle_prompt" and s["status"] == "working":
                status = "waiting"
        changes = edits.from_tool(e.get("tool_input"), e.get("tool_response")) if name == "PostToolUse" else []
        if status and not changes:
            self._set(s, status, detail)
        for file, lines in changes:
            s["status"] = "working"
            self._edit(s, file, lines)
        if status or changes:
            self._emit()

    async def claude_statusline(self, req):
        """Reçoit les données de la ligne d'état de Claude Code, qui contiennent les niveaux d'usage."""
        if req.remote not in LOCAL:
            raise web.HTTPForbidden()
        try:
            limits = (await req.json()).get("rate_limits") or {}
        except ValueError:
            raise web.HTTPBadRequest()
        usage = {}
        for window, w in (limits.items() if isinstance(limits, dict) else ()):  # five_hour, seven_day, and any model window
            if isinstance(w, dict) and "used_percentage" in w and w.get("resets_at"):
                usage[window] = {"pct": round(float(w["used_percentage"])), "resets_at": int(w.get("resets_at") or 0)}
        if usage and usage != self.claude_usage:
            self.claude_usage = usage
            write_json(self.store, usage)
            self._emit()
        return web.json_response({"ok": True})

    # ----- Codex: fichiers de session -----

    def _codex(self):
        home = os.environ.get("CODEX_HOME") or os.path.expanduser("~/.codex")
        now = time.time()
        # une session reste dans le dossier du jour où elle a commencé, même reprise des semaines plus tard
        paths = glob.glob(os.path.join(home, "sessions", "*", "*", "*", "rollout-*.jsonl"))
        if self.codex_usage[1] is None and paths:
            # la date du fichier ne suit pas toujours la dernière écriture: on lit les plus récents et on garde le relevé le plus récent
            for path in sorted(paths, key=lambda p: os.path.getmtime(p) if os.path.exists(p) else 0)[-6:]:
                self._codex_last_limits(path)
        for path in paths:
            try:
                mtime, size = os.path.getmtime(path), os.path.getsize(path)
            except OSError:
                continue
            if now - mtime > 12 * 3600:
                continue
            first = path not in self.files
            offset = self.files.get(path, max(0, size - 400_000))  # première lecture: la fin du fichier suffit
            if size < offset:
                offset = 0
            if size == offset:
                continue
            with open(path, "rb") as f:
                f.seek(offset)
                chunk = f.read()
            end = chunk.rfind(b"\n") + 1  # on ne consomme que des lignes complètes
            self.files[path] = offset + end
            lines = chunk[:end].split(b"\n")
            if first and offset:
                lines = lines[1:]  # première ligne sans doute coupée
            filename = os.path.basename(path).removesuffix(".jsonl")
            match = CODEX_ID.search(filename)
            key = ("codex", match.group().lower() if match else filename)
            s = self.sessions.get(key) or {"id": key[1], "agent": "codex", "project": "Codex", "status": "idle", "detail": "", "since": mtime}
            seen = False
            for raw in lines:
                if not raw.strip():
                    continue
                try:
                    o = json.loads(raw)
                except ValueError:
                    continue
                payload = o.get("payload") if isinstance(o.get("payload"), dict) else {}
                kind = payload.get("type") or ""
                if payload.get("cwd"):
                    s["project"] = project_of(payload["cwd"])
                if o.get("type") == "response_item" and kind in ("custom_tool_call", "function_call"):
                    patch = edits.patch_text(payload.get("input") or payload.get("arguments"))
                    for file, change in edits.from_patch(patch) if patch else []:
                        seen = True
                        self._edit(s, file, change)
                if o.get("type") != "event_msg":
                    continue
                if kind == "token_count" and payload.get("rate_limits"):
                    self._codex_limits(payload["rate_limits"], o.get("timestamp") or "")
                status = {"task_started": "working", "task_complete": "done", "turn_aborted": "idle"}.get(kind)
                if "approval" in kind:
                    status = "approval"
                elif kind in ("error", "stream_error"):
                    status = "error"
                if status:
                    seen = True
                    detail = str(payload.get("command") or "")[:90] if status == "approval" else ""
                    self._set(s, status, detail, quiet=first)
            if seen or key in self.sessions:
                if s["project"] == "Codex":
                    s["project"] = self._codex_project(path)
                if first:
                    s["since"] = mtime  # une vieille session ne doit pas paraître active au démarrage
                self.sessions[key] = s
        for (agent, _), s in self.sessions.items():
            # l'appli fermée en plein travail ne l'écrit pas: sans activité depuis dix minutes, on considère la session au repos
            if agent == "codex" and s["status"] == "working" and now - s["since"] > 600:
                s["status"] = "idle"

    @staticmethod
    def _codex_project(path):
        try:
            with open(path, "rb") as f:
                head = f.read(8192).decode("utf-8", "replace")
            match = re.search(r'"cwd":"((?:[^"\\]|\\.)*)"', head)
            return project_of(json.loads(f'"{match.group(1)}"')) if match else "Codex"
        except (OSError, ValueError):
            return "Codex"

    def _codex_last_limits(self, path):
        """Les derniers niveaux d'usage connus, même si Codex n'a pas servi depuis des heures: la limite de la semaine vaut encore."""
        try:
            with open(path, "rb") as f:
                f.seek(max(0, os.path.getsize(path) - 400_000))
                tail = f.read().split(b"\n")[1:]
        except OSError:
            return
        for raw in tail:
            if b'"token_count"' in raw and b"rate_limits" in raw:
                try:
                    o = json.loads(raw)
                except ValueError:
                    continue
                self._codex_limits(o["payload"]["rate_limits"], o.get("timestamp") or "")

    def _codex_limits(self, limits, stamp):
        if stamp <= str(self.codex_usage[0]):
            return
        credits = limits.get("credits") if isinstance(limits.get("credits"), dict) else {}
        usage = {"plan": limits.get("plan_type"),
                 "credits": credits if credits.get("has_credits") or credits.get("unlimited") else None}
        for slot in ("primary", "secondary"):
            w = limits.get(slot) or {}
            window = WINDOWS.get(w.get("window_minutes"))
            if window and "used_percent" in w:
                usage[window] = {"pct": round(float(w["used_percent"])), "resets_at": int(w.get("resets_at") or 0)}
        self.codex_usage = (stamp, usage)

    async def poll(self):
        if self.config.get("codex", True):
            self._codex()
        self._emit()

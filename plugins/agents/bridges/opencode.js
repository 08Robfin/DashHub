// DashHub plugin for OpenCode, written by DashHub. Remove it from the DashHub hook settings.
// Session and tool events are sent without waiting. A permission request waits for a click in DashHub
// and falls back to OpenCode's own prompt when there is none.
import { spawn } from "node:child_process";

const RELAY = {RELAY};
const EVENTS = {
  "session.created": "SessionStart",
  "session.idle": "Stop",
  "session.error": "StopFailure",
  "session.deleted": "SessionEnd",
  "session.execution.started": "UserPromptSubmit",
  "session.execution.succeeded": "Stop",
  "session.execution.failed": "StopFailure",
};

function run(payload, wait) {
  return new Promise((resolve) => {
    let out = "";
    const finish = () => resolve(out);
    try {
      const child = spawn(RELAY[0], RELAY.slice(1), { stdio: ["pipe", wait ? "pipe" : "ignore", "ignore"], windowsHide: true });
      child.on("error", finish);
      child.stdin.on("error", () => {});
      child.stdout?.on("data", (chunk) => { out += chunk; });
      child.on("exit", finish);
      child.stdin.end(JSON.stringify(payload));
      if (!wait) { child.unref(); finish(); }
    } catch { finish(); }
  });
}

function decision(out) {
  try {
    const behavior = JSON.parse(out)?.hookSpecificOutput?.decision?.behavior;
    if (behavior === "allow" || behavior === "deny") return behavior;
  } catch {}
  return "ask";
}

const calls = new Map(); // callID -> arguments, so the after event can show the edit
const tool = (input, cwd, extra = {}) => ({ session_id: input?.sessionID || "", cwd, tool_name: String(input?.tool || ""), ...extra });

export const DashHubPlugin = async ({ directory = "" } = {}) => ({
  event: async ({ event }) => {
    const name = EVENTS[event?.type];
    const props = event?.properties || {};
    if (name) run({ hook_event_name: name, session_id: props.sessionID || props.info?.id || "", cwd: directory });
  },
  "tool.execute.before": async (input, output) => {
    if (input?.callID) calls.set(input.callID, output?.args ?? {});
    run({ hook_event_name: "PreToolUse", ...tool(input, directory, { tool_input: output?.args ?? {} }) });
  },
  "tool.execute.after": async (input) => {
    const args = calls.get(input?.callID) ?? {};
    calls.delete(input?.callID);
    run({ hook_event_name: "PostToolUse", ...tool(input, directory, { tool_input: args }) });
  },
  "permission.ask": async (permission, output) => {
    const out = await Promise.race([
      run({ hook_event_name: "PermissionRequest", session_id: permission?.sessionID || "", cwd: directory,
            tool_name: String(permission?.type || ""), tool_input: permission?.metadata ?? {} }, true),
      new Promise((resolve) => setTimeout(() => resolve(""), 55000)),
    ]);
    output.status = decision(out);
  },
});

export default DashHubPlugin;

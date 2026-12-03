import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api } from "../core/store";
import { Switch } from "./ui";

// approve: permission requests can be answered from DashHub. next: what to do once the hooks are written.
const RESTART = "hooks.restart_name_to_load_the_hooks";
const AGENTS = [
  { id: "claude", name: "Claude Code", icon: "bot", approve: true, next: "hooks.start_a_new_claude_code_session" },
  { id: "codex", name: "Codex", icon: "terminal", approve: true, next: "hooks.trust_the_hooks_in_codex_settings" },
  { id: "copilot", name: "GitHub Copilot CLI", icon: "terminal", approve: true, next: RESTART },
  { id: "gemini", name: "Gemini CLI", icon: "terminal", approve: false, next: RESTART },
  { id: "cursor", name: "Cursor", icon: "bot", approve: false, next: RESTART },
  { id: "muse", name: "Muse Code", icon: "terminal", approve: true, next: RESTART },
  { id: "antigravity", name: "Antigravity", icon: "bot", approve: false, next: RESTART },
  { id: "opencode", name: "OpenCode", icon: "terminal", approve: true, next: RESTART },
  { id: "amp", name: "Amp", icon: "terminal", approve: false, next: RESTART },
  { id: "hermes", name: "Hermes Agent", icon: "bot", approve: false, next: "hooks.turn_on_the_plugin_with_hermes" },
] as const;
type Agent = (typeof AGENTS)[number]["id"];
type HookState = {
  state: "absent" | "installed" | "outdated" | "error";
  statusline: "none" | "dashhub" | "external";
  path: string;
  error?: string;
};
type Hooks = Record<Agent, HookState>;

const STATUS = {
  absent: "hooks.hooks_not_installed",
  installed: "hooks.hooks_installed",
  outdated: "hooks.hook_update_available",
  error: "hooks.settings_cannot_be_read",
} as const;

export function AgentHooks({ onInstalled }: { onInstalled?: (installed: boolean) => void }) {
  const [hooks, setHooks] = useState<Hooks | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusline, setStatusline] = useState(false);
  const [busy, setBusy] = useState<Agent | null>(null);
  const [loadError, setLoadError] = useState("");
  const [result, setResult] = useState<{ agent: Agent; error?: string; text?: string } | null>(null);

  const receive = (next: Hooks, resetStatusline = true) => {
    setHooks(next);
    if (resetStatusline) {
      setStatusline(next.claude.statusline === "dashhub" || (next.claude.statusline === "none" && next.claude.state === "absent"));
    }
    onInstalled?.(AGENTS.some(({ id }) => next[id].state === "installed"));
  };
  const refresh = async () => {
    setLoading(true);
    setLoadError("");
    try {
      receive(await api<Hooks>("GET", "/api/admin/agents/hooks"));
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void refresh(); }, []);

  async function change(agent: Agent, remove = false) {
    setBusy(agent);
    setResult(null);
    try {
      const { hooks: next, errors } = await api<{ hooks: Hooks; errors: Partial<Record<Agent, string>> }>(
        "POST", "/api/admin/agents/install", { agents: [agent], remove, statusline: agent === "claude" ? statusline : undefined },
      );
      receive(next, agent === "claude" && !errors.claude);
      setResult({ agent, error: errors[agent], text: remove ? t("hooks.hooks_removed") : t("hooks.hook_settings_saved") });
    } catch (e) {
      setResult({ agent, error: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <p class="hint" role="status">{t("hooks.checking_hooks")}</p>;
  if (loadError || !hooks) return (
    <div class="agent-hook-list">
      <p class="hint" role="alert">{t("hooks.could_not_read_hook_status")} {loadError}</p>
      <button type="button" class="btn" onClick={() => void refresh()}>{t("hooks.try_again")}</button>
    </div>
  );
  return (
    <div class="agent-hook-list">
      {AGENTS.map(({ id, name, icon, approve, next }) => {
        const info = hooks[id];
        const hasHooks = info.state === "installed" || info.state === "outdated";
        const claude = id === "claude";
        const changed = claude && info.statusline !== "external" && statusline !== (info.statusline === "dashhub");
        return (
          <div class="agent-hook-card" key={id}>
            <header class="agent-hook-head">
              <span class="lib-key"><Icon name={icon} size={19} /></span>
              <div>
                <strong>{name}</strong>
                <p class="hint">{t(STATUS[info.state])}</p>
                {!approve && <p class="hint">{t("hooks.dashhub_only_tracks_sessions_for_this")}</p>}
              </div>
            </header>
            <code class="agent-hook-path">{info.path}</code>
            {info.error ? (
              <>
                <p class="hint" role="alert">{info.error}</p>
                <div class="row"><button type="button" class="btn" disabled={busy !== null} onClick={() => void refresh()}>{t("hooks.try_again")}</button></div>
              </>
            ) : (
              <>
                {claude && (info.statusline === "external" ? (
                  <p class="hint">{t("hooks.claude_will_continue_to_use_your")}</p>
                ) : (
                  <div class="agent-hook-option">
                    <Switch checked={statusline} label={t("hooks.show_claude_usage_limits")} onChange={setStatusline} disabled={busy !== null} />
                    <span>{t("hooks.show_claude_usage_limits")}</span>
                  </div>
                ))}
                <div class="row agent-hook-actions">
                  {(info.state !== "installed" || changed) && (
                    <button type="button" class="btn primary" disabled={busy !== null} onClick={() => void change(id)}>
                      {hasHooks ? t("hooks.update_hooks") : t("hooks.install_hooks")}
                    </button>
                  )}
                  {(hasHooks || info.statusline === "dashhub") && (
                    <button type="button" class="btn" disabled={busy !== null} onClick={() => void change(id, true)}>{t("hooks.remove_dashhub_hooks")}</button>
                  )}
                </div>
                {info.state === "installed" && (
                  <p class="hint">{t(next, { name })}</p>
                )}
              </>
            )}
            {busy === id && <p class="hint" role="status">{t("hooks.updating_hooks")}</p>}
            {result?.agent === id && (result.error
              ? <p class="hint" role="alert">{result.error}</p>
              : <p class="hint" role="status">{result.text}</p>)}
          </div>
        );
      })}
    </div>
  );
}

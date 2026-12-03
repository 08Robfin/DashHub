import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api } from "../core/store";
import { Switch } from "./ui";

// approve: permission requests can be answered from DashHub. next: what to do once the hooks are written.
const RESTART = "Redémarre {name} pour charger les hooks.";
const AGENTS = [
  { id: "claude", name: "Claude Code", icon: "bot", approve: true, next: "Ouvre une nouvelle session Claude Code pour charger les hooks." },
  { id: "codex", name: "Codex", icon: "terminal", approve: true, next: "Valide les hooks dans les réglages de Codex ou avec /hooks dans le terminal." },
  { id: "copilot", name: "GitHub Copilot CLI", icon: "terminal", approve: true, next: RESTART },
  { id: "gemini", name: "Gemini CLI", icon: "terminal", approve: false, next: RESTART },
  { id: "cursor", name: "Cursor", icon: "bot", approve: false, next: RESTART },
  { id: "muse", name: "Muse Code", icon: "terminal", approve: true, next: RESTART },
  { id: "antigravity", name: "Antigravity", icon: "bot", approve: false, next: RESTART },
  { id: "opencode", name: "OpenCode", icon: "terminal", approve: true, next: RESTART },
  { id: "amp", name: "Amp", icon: "terminal", approve: false, next: RESTART },
  { id: "hermes", name: "Hermes Agent", icon: "bot", approve: false, next: "Active l’extension avec hermes plugins enable dashhub, puis redémarre Hermes." },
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
  absent: "Hooks non installés",
  installed: "Hooks installés",
  outdated: "Mise à jour des hooks disponible",
  error: "Réglages illisibles",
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
      setResult({ agent, error: errors[agent], text: remove ? t("Hooks retirés.") : t("Réglages des hooks enregistrés.") });
    } catch (e) {
      setResult({ agent, error: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <p class="hint" role="status">{t("Vérification des hooks…")}</p>;
  if (loadError || !hooks) return (
    <div class="agent-hook-list">
      <p class="hint" role="alert">{t("Impossible de lire l’état des hooks.")} {loadError}</p>
      <button type="button" class="btn" onClick={() => void refresh()}>{t("Réessayer")}</button>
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
                {!approve && <p class="hint">{t("Suivi des sessions seulement. Les permissions se donnent dans l’agent.")}</p>}
              </div>
            </header>
            <code class="agent-hook-path">{info.path}</code>
            {info.error ? (
              <>
                <p class="hint" role="alert">{info.error}</p>
                <div class="row"><button type="button" class="btn" disabled={busy !== null} onClick={() => void refresh()}>{t("Réessayer")}</button></div>
              </>
            ) : (
              <>
                {claude && (info.statusline === "external" ? (
                  <p class="hint">{t("Ta ligne d’état Claude est conservée. Elle reste utilisée à la place de celle de DashHub.")}</p>
                ) : (
                  <div class="agent-hook-option">
                    <Switch checked={statusline} label={t("Afficher les quotas Claude")} onChange={setStatusline} disabled={busy !== null} />
                    <span>{t("Afficher les quotas Claude")}</span>
                  </div>
                ))}
                <div class="row agent-hook-actions">
                  {(info.state !== "installed" || changed) && (
                    <button type="button" class="btn primary" disabled={busy !== null} onClick={() => void change(id)}>
                      {hasHooks ? t("Mettre à jour les hooks") : t("Installer les hooks")}
                    </button>
                  )}
                  {(hasHooks || info.statusline === "dashhub") && (
                    <button type="button" class="btn" disabled={busy !== null} onClick={() => void change(id, true)}>{t("Retirer les hooks DashHub")}</button>
                  )}
                </div>
                {info.state === "installed" && (
                  <p class="hint">{t(next, { name })}</p>
                )}
              </>
            )}
            {busy === id && <p class="hint" role="status">{t("Modification des hooks…")}</p>}
            {result?.agent === id && (result.error
              ? <p class="hint" role="alert">{result.error}</p>
              : <p class="hint" role="status">{result.text}</p>)}
          </div>
        );
      })}
    </div>
  );
}

import { useEffect, useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { api, say } from "../core/store";
import { Switch } from "./ui";

const ENDPOINT = "/api/admin/updates";

type Status = "unsupported" | "idle" | "checking" | "up_to_date" | "available" | "downloading" | "ready" | "installing" | "error";
type View = {
  supported: boolean;
  reason: string;
  bundle?: string;
  status: Status;
  automatic?: boolean;
  current?: string;
  latest?: string | null;
  notes?: string;
  downloaded?: number;
  total?: number;
  checked?: number | null;
  error?: string | null;
};

const STATUS: Record<Status, string> = {
  unsupported: "updates.status_unsupported",
  idle: "updates.status_idle",
  checking: "updates.status_checking",
  up_to_date: "updates.status_up_to_date",
  available: "updates.status_available",
  downloading: "updates.status_downloading",
  ready: "updates.status_ready",
  installing: "updates.status_installing",
  error: "updates.status_error",
};
const REASON: Record<string, string> = {
  sources: "updates.reason_sources",
  development: "updates.reason_development",
  unmanaged: "updates.reason_unmanaged",
  config: "updates.reason_config",
  starting: "updates.reason_starting",
};

function size(bytes: number) {
  const mb = bytes / 1024 ** 2;
  return new Intl.NumberFormat(locale(), { style: "unit", unit: "megabyte", unitDisplay: "short", maximumFractionDigits: 1 }).format(mb);
}

export function Updates() {
  const [view, setView] = useState<View | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const poll = async () => {
      try {
        const next = await api<View>("GET", ENDPOINT);
        if (alive) setView(next);
      } catch {
        if (alive) setView(null);
      }
      if (alive) timer = window.setTimeout(poll, 1000);
    };
    void poll();
    return () => { alive = false; window.clearTimeout(timer); };
  }, []);

  const act = async (body: { action: "check" | "install" } | { action: "automatic"; value: boolean }) => {
    setSending(true);
    try {
      setView(await api<View>("POST", ENDPOINT, body));
    } catch (e) {
      say((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  if (!view) return null;
  const version = view.latest ?? "";
  const busy = sending || ["checking", "downloading", "installing"].includes(view.status);
  const total = view.total ?? 0;
  const done = Math.min(view.downloaded ?? 0, total);
  const checked = view.checked ? new Date(view.checked * 1000).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) : null;
  const admin = view.bundle === "deb" || view.bundle === "rpm";

  return (
    <div class="fields conn">
      <h3 class="modal-sub">{t("updates.title")}</h3>
      <div class="field">
        <span>{t("updates.installed", { version: view.current || "—" })}</span>
        {!view.supported
          ? <span class="hint">{t(REASON[view.reason] ?? STATUS.unsupported)}</span>
          : <>
              <span role="status">{t(STATUS[view.status] ?? STATUS.error, { version })}</span>
              {view.status === "downloading" && total > 0 && (
                <>
                  <progress max={total} value={done} aria-label={t("updates.status_downloading", { version })} />
                  <span class="hint">{t("updates.progress", { done: size(done), total: size(total) })}</span>
                </>
              )}
              {view.error && <span class="hint warn">{view.error}</span>}
              {checked && <span class="hint">{t("updates.last_check", { time: checked })}</span>}
            </>}
      </div>
      {view.supported && (
        <>
          {view.notes && (view.status === "available" || view.status === "ready") && (
            <details class="field">
              <summary>{t("updates.notes")}</summary>
              <p class="hint" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{view.notes}</p>
            </details>
          )}
          <div class="field inline">
            <span class="label">{t("updates.automatic")}</span>
            <Switch checked={!!view.automatic} label={t("updates.automatic")} disabled={sending}
              onChange={(value) => void act({ action: "automatic", value })} />
          </div>
          <span class="hint">{t("updates.automatic_hint")}</span>
          {admin && (view.status === "available" || view.status === "ready") && <span class="hint">{t("updates.admin_password")}</span>}
          <div class="row end">
            {view.status !== "ready" && (
              <button type="button" class="btn" disabled={busy} onClick={() => void act({ action: "check" })}>{t("updates.check")}</button>
            )}
            {(view.status === "available" || view.status === "ready") && (
              <button type="button" class="btn primary" disabled={busy} onClick={() => void act({ action: "install" })}>
                {view.status === "ready" ? t("updates.restart") : t("updates.update_now")}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

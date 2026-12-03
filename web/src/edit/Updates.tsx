import { useEffect, useRef, useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { api, say } from "../core/store";
import { Select, Switch } from "./ui";

const endpoint = "/api/admin/updates";
type Channel = "stable" | "beta";
type Status = "unsupported" | "idle" | "checking" | "up_to_date" | "available" |
  "downloading" | "verifying" | "ready" | "installing" | "error";
const statusKeys: Record<Status, string> = {
  unsupported: "updates.status_unsupported",
  idle: "updates.status_idle",
  checking: "updates.status_checking",
  up_to_date: "updates.status_up_to_date",
  available: "updates.status_available",
  downloading: "updates.status_downloading",
  verifying: "updates.status_verifying",
  ready: "updates.status_ready",
  installing: "updates.status_installing",
  error: "updates.status_error",
};
type UpdateView = {
  enabled: boolean;
  platform: string;
  current_version: string;
  latest_version: string | null;
  last_check: string | null;
  automatic_check: boolean;
  automatic_download: boolean;
  channel: Channel;
  status: Status;
  notes: string;
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  full_bytes: number;
  update_type: "delta" | "full" | null;
  error: string | null;
};
type UpdateAction =
  | { action: "check" | "download" | "install" }
  | ({ action: "preferences" } & Partial<Pick<UpdateView, "automatic_check" | "automatic_download" | "channel">>);

export function useUpdates(open: boolean) {
  const [view, setView] = useState<UpdateView | null>(null);
  const [actionError, setActionError] = useState(false);
  const [readError, setReadError] = useState(false);
  const [pending, setPending] = useState(false);
  const request = useRef(0);
  const sending = useRef(false);
  const notified = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    const poll = async () => {
      if (!sending.current) {
        const id = ++request.current;
        try {
          const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
          if (!response.ok) throw new Error(String(response.status));
          const next: UpdateView = await response.json();
          if (!controller.signal.aborted && id === request.current) {
            setView(next);
            setReadError(false);
            if (next.status === "ready" && next.latest_version && notified.current !== next.latest_version) {
              notified.current = next.latest_version;
              say(t("updates.ready_toast", { version: next.latest_version }));
            }
          }
        } catch {
          if (!controller.signal.aborted && id === request.current) setReadError(true);
        }
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, open ? 1500 : 15000);
    };
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [open]);

  async function act(action: UpdateAction) {
    if (sending.current) return;
    sending.current = true;
    ++request.current;
    setPending(true);
    setActionError(false);
    try {
      setView(await api<UpdateView>("POST", endpoint, action));
    } catch {
      setActionError(true);
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return { view, pending, actionError: actionError || readError, act };
}

function size(value: number) {
  const exponent = value >= 1024 ** 3 ? 3 : value >= 1024 ** 2 ? 2 : value >= 1024 ? 1 : 0;
  const unit = ["byte", "kilobyte", "megabyte", "gigabyte"][exponent];
  return new Intl.NumberFormat(locale(), { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 1 })
    .format(value / 1024 ** exponent);
}

export function Updates({ model }: { model: ReturnType<typeof useUpdates> }) {
  const { view, pending, actionError, act } = model;
  const active = view && ["checking", "downloading", "verifying", "installing"].includes(view.status);
  const locked = pending || !!active;
  const knownDate = view?.last_check ? new Date(view.last_check) : null;
  const lastCheck = knownDate && !Number.isNaN(knownDate.getTime()) ? knownDate.toLocaleString(locale()) : "—";
  const total = view?.total_bytes ?? 0;
  const done = Math.min(total, view?.downloaded_bytes ?? 0);
  const savings = view?.update_type === "delta" && total > 0 ? Math.max(0, view.full_bytes - total) : 0;
  return (
    <section class="fields conn" aria-labelledby="updates-heading">
      <h3 id="updates-heading" class="modal-sub">{t("updates.title")}</h3>
      {!view ? <p class="hint" role="status">{t(actionError ? "updates.connection_error" : "updates.loading")}</p> : <>
        <div class="field">
          <span>{t("updates.installed", { version: view.current_version || "—" })}</span>
          {view.enabled && <>
            <span>{t("updates.latest", { version: view.latest_version ?? "—" })}</span>
            <span class="hint">{t("updates.last_check", { time: lastCheck })}</span>
          </>}
          <span role="status">{t(statusKeys[view.enabled ? view.status : "unsupported"])}</span>
          {view.error && <span class="hint warn">{view.error}</span>}
          {actionError && view.status !== "installing" && <span class="hint warn" role="alert">{t("updates.connection_error")}</span>}
        </div>
        {view.enabled && <>
          <div class="field inline">
            <span class="label">{t("updates.automatic_check")}</span>
            <Switch label={t("updates.automatic_check")} checked={view.automatic_check} disabled={pending || view.status === "installing"}
              onChange={(automatic_check) => void act({ action: "preferences", automatic_check })} />
          </div>
          <div class="field inline">
            <span class="label">{t("updates.automatic_download")}</span>
            <Switch label={t("updates.automatic_download")} checked={view.automatic_download} disabled={pending || view.status === "installing"}
              onChange={(automatic_download) => void act({ action: "preferences", automatic_download })} />
          </div>
          <div class="field">
            <span class="label">{t("updates.channel")}</span>
            {locked ? <span>{t(`updates.${view.channel}`)}</span> : <Select label={t("updates.channel")} value={view.channel}
              options={[{ value: "stable", label: t("updates.stable") }, { value: "beta", label: t("updates.beta") }]}
              onChange={(channel) => { if (channel !== view.channel) void act({ action: "preferences", channel: channel as Channel }); }} />}
          </div>
          {total > 0 && <div class="field">
            <span>{t("updates.download_size", { size: size(total), kind: view.update_type ? t(view.update_type === "delta" ? "updates.delta" : "updates.full") : "—" })}</span>
            {view.status === "downloading" && <>
              <progress max={total} value={done} aria-label={t("updates.progress")} />
              <span class="hint">{t("updates.transferred", { done: size(done), total: size(total), left: size(total - done) })}</span>
              <span class="hint">{t("updates.speed", { speed: size(Math.max(0, view.speed_bps)) })}</span>
            </>}
            {savings > 0 && <span class="hint">{t("updates.saved", { size: size(savings), percent: Math.round(savings / view.full_bytes * 100) })}</span>}
          </div>}
          {view.notes && <details>
            <summary>{t("updates.notes")}</summary>
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: "12em", overflowY: "auto" }}>{view.notes}</p>
          </details>}
          <div class="row end">
            <button type="button" class="btn" disabled={locked || view.status === "ready"}
              onClick={() => void act({ action: "check" })}>{t("updates.check")}</button>
            {view.status === "available" && <button type="button" class="btn primary" disabled={locked}
              onClick={() => void act({ action: "download" })}>{t("updates.download")}</button>}
            {view.status === "ready" && <button type="button" class="btn primary" disabled={locked}
              onClick={() => void act({ action: "install" })}>{t("updates.install")}</button>}
          </div>
        </>}
      </>}
    </section>
  );
}

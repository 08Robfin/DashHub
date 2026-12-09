import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api, say } from "../core/store";
import { format } from "../widgets/charts";
import { Fields } from "./Fields";

const PERIODS = ["day", "week", "month", "year"] as const;
type Period = typeof PERIODS[number];
type Row = { label: string; value: number };
type Report = { screen: number; coding: number; gaming: number; ai_assistance: number | null; backend?: string; idle_available?: boolean; current?: { status?: string }; applications?: Row[] };
type Scope = { before?: string; app?: string; project?: string; category?: string };

export function ActivityHistory() {
  const [period, setPeriod] = useState<Period>("day");
  const [revision, setRevision] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [ask, setAsk] = useState<Scope | "all" | null>(null);
  const [scope, setScope] = useState<Scope>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setReport(null);
    setError(false);
    void api<Report>("GET", `/p/activity/metrics?period=${period}&limit=10`, undefined, controller.signal)
      .then(setReport).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [period, revision]);

  const erase = async () => {
    if (!ask) return;
    try {
      setBusy(true);
      await api("POST", "/p/activity/delete", ask === "all" ? { all: true } : ask);
      setRevision((n) => n + 1);
      setAsk(null);
      setScope({});
      setShowDelete(false);
      say(t("activity.delete_done"));
    } catch {
      say(t("activity.operation_failed"));
    } finally {
      setBusy(false);
    }
  };

  const named = Object.fromEntries(Object.entries(scope).map(([k, v]) => [k, String(v ?? "").trim()]).filter(([, v]) => !!v));
  return (
    <section class="prof-card" aria-label={t("activity.details")}>
      <div class="prof-card-head">
        <h4>{t("activity.details")}</h4>
        <span class="hint">{t("activity.details_hint")}</span>
      </div>
      <div class="row">
        <select class="select-btn" aria-label={t("activity.period")} value={period}
          onChange={(e) => setPeriod(e.currentTarget.value as Period)}>
          {PERIODS.map((p) => <option key={p} value={p}>{t(`activity.period_${p}`)}</option>)}
        </select>
      </div>
      {error ? <p class="hint warn" role="status">{t("activity.unavailable_hint")}</p> : report ? (
        <>
          {report.current?.status === "unavailable" && <p class="hint warn">{t(
            report.backend === "gnome" ? "activity.gnome_hint" : "activity.platform_hint",
          )}</p>}
          {report.current?.status !== "unavailable" && report.idle_available === false &&
            <p class="hint">{t("activity.unavailable_idle_hint")}</p>}
          <span class="chips">
            {(["screen", "coding", "gaming"] as const).map((key) => (
              <span class="chip static" key={key}>{t(`activity.${key}`)} · {format(report[key], "duration")}</span>
            ))}
            {report.ai_assistance != null && <span class="chip static" title={t("activity.ai_metric_note")}>
              {t("activity.ai_assistance")} · {format(report.ai_assistance, "percent")}
            </span>}
          </span>
          {!!report.applications?.length && <div>
            <h4>{t("activity.applications")}</h4>
            <ul class="import-review">
              {report.applications.map(({ label, value }) => <li key={label}>
                <Icon name="app" size={14} /><span>{label}</span><span>{format(value, "duration")}</span>
              </li>)}
            </ul>
          </div>}
        </>
      ) : <p class="hint" role="status">{t("activity.loading")}</p>}
      <div class="row">
        <a class="btn small" href="/p/activity/export?format=csv" download>
          <Icon name="download" size={14} />{t("activity.export_csv")}
        </a>
        <a class="btn small" href="/p/activity/export?format=json" download>
          <Icon name="download" size={14} />{t("activity.export_json")}
        </a>
      </div>
      {!ask && <div class="row">
        <button type="button" class="btn small" onClick={() => setShowDelete(!showDelete)} aria-expanded={showDelete}>{t("activity.delete_select")}</button>
        <button type="button" class="btn small danger" onClick={() => setAsk("all")}>{t("activity.delete_all")}</button>
      </div>}
      {showDelete && !ask && (
        <div class="prof-sub">
          <div class="field inline">
            <label class="label" for="activity-delete-date">{t("activity.delete_before")}</label>
            <input id="activity-delete-date" type="date" onInput={(e) => setScope({ ...scope, before: e.currentTarget.value })} value={scope.before ?? ""} />
          </div>
          <Fields fields={["app", "category", "project"].map((key) => ({ key, label: t(`activity.filter_${key}`), kind: "text" }))}
            values={scope} onChange={(patch) => setScope({ ...scope, ...patch })} />
          <button type="button" class="btn small danger" disabled={!Object.keys(named).length} onClick={() => setAsk(named)}>{t("activity.delete_selected")}</button>
        </div>
      )}
      {ask && <div class="prof-sub">
        <p class="hint warn" role="alert">{t(ask === "all" ? "activity.delete_all_confirm" : "activity.delete_selected_confirm")}</p>
        <div class="row">
          <button type="button" class="btn small" disabled={busy} onClick={() => setAsk(null)}>{t("profiles.cancel")}</button>
          <button type="button" class="btn small danger" disabled={busy} onClick={() => void erase()}>{t("editor.confirm")}</button>
        </div>
      </div>}
    </section>
  );
}

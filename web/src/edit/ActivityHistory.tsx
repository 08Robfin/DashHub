import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api, say } from "../core/store";
import { format } from "../widgets/charts";
import { Fields } from "./Fields";
import { Select } from "./ui";

const PERIODS = ["day", "week", "month", "year"] as const;
type Period = (typeof PERIODS)[number];
type Row = { label: string; value: number };
type Report = {
	screen: number;
	coding: number;
	gaming: number;
	ai_assistance: number | null;
	backend?: string;
	idle_available?: boolean;
	current?: { status?: string };
	applications?: Row[];
};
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
		void api<Report>("GET", `/p/activity/metrics?period=${period}&limit=5`, undefined, controller.signal)
			.then(setReport)
			.catch(() => {
				if (!controller.signal.aborted) setError(true);
			});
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

	const named = Object.fromEntries(
		Object.entries(scope)
			.map(([k, v]) => [k, String(v ?? "").trim()])
			.filter(([, v]) => !!v)
	);
	return (
		<section aria-label={t("activity.details")}>
			<div class="act-head">
				<h4>{t("activity.details")}</h4>
				<Select
					value={period}
					label={t("activity.period")}
					onChange={(v) => setPeriod(v as Period)}
					options={PERIODS.map((p) => ({ value: p, label: t(`activity.period_${p}`) }))}
				/>
			</div>
			{error ? (
				<p class="hint warn" role="status">
					{t("activity.unavailable_hint")}
				</p>
			) : report ? (
				<>
					{report.current?.status === "unavailable" && <p class="hint warn">{t(report.backend === "gnome" ? "activity.gnome_hint" : "activity.platform_hint")}</p>}
					<dl class="mk-facts">
						{(["screen", "coding", "gaming"] as const).map((key) => (
							<div key={key}>
								<dt>{t(`activity.${key}`)}</dt>
								<dd>{format(report[key], "minutes")}</dd>
							</div>
						))}
					</dl>
					{report.applications?.length ? (
						<ul class="import-review act-apps" aria-label={t("activity.applications")}>
							{report.applications.map(({ label, value }) => (
								<li key={label}>
									<Icon name="app" size={14} />
									<span>{label}</span>
									<span class="act-time">{format(value, "minutes")}</span>
								</li>
							))}
						</ul>
					) : (
						<p class="hint">{t("activity.empty_hint")}</p>
					)}
				</>
			) : (
				<p class="hint" role="status">
					{t("activity.loading")}
				</p>
			)}
			<details class="advanced">
				<summary>
					{t("activity.manage")}
					<Icon name="chevron-down" size={14} />
				</summary>
				<div class="act-manage">
					<p class="hint">{t("activity.details_hint")}</p>
					<div class="row wrap">
						<a class="btn small" href="/p/activity/export?format=csv" download>
							<Icon name="download" size={14} />
							{t("activity.export_csv")}
						</a>
						<a class="btn small" href="/p/activity/export?format=json" download>
							<Icon name="download" size={14} />
							{t("activity.export_json")}
						</a>
					</div>
					{!ask && (
						<div class="row wrap">
							<button type="button" class="btn small" onClick={() => setShowDelete(!showDelete)} aria-expanded={showDelete}>
								{t("activity.delete_select")}
							</button>
							<button type="button" class="btn small danger" onClick={() => setAsk("all")}>
								{t("activity.delete_all")}
							</button>
						</div>
					)}
					{showDelete && !ask && (
						<div class="prof-sub">
							<div class="field inline">
								<label class="label" for="activity-delete-date">
									{t("activity.delete_before")}
								</label>
								<input id="activity-delete-date" type="date" onInput={(e) => setScope({ ...scope, before: e.currentTarget.value })} value={scope.before ?? ""} />
							</div>
							<Fields
								fields={["app", "category", "project"].map((key) => ({
									key,
									label: t(`activity.filter_${key}`),
									kind: "remote",
									url: `/p/activity/labels?dimension=${key}`,
									custom: true,
								}))}
								values={scope}
								onChange={(patch) => setScope({ ...scope, ...patch })}
							/>
							<button type="button" class="btn small danger" disabled={!Object.keys(named).length} onClick={() => setAsk(named)}>
								{t("activity.delete_selected")}
							</button>
						</div>
					)}
					{ask && (
						<div class="prof-sub">
							<p class="hint warn" role="alert">
								{t(ask === "all" ? "activity.delete_all_confirm" : "activity.delete_selected_confirm")}
							</p>
							<div class="row">
								<button type="button" class="btn small" disabled={busy} onClick={() => setAsk(null)}>
									{t("profiles.cancel")}
								</button>
								<button type="button" class="btn small danger" disabled={busy} onClick={() => void erase()}>
									{t("editor.confirm")}
								</button>
							</div>
						</div>
					)}
				</div>
			</details>
		</section>
	);
}

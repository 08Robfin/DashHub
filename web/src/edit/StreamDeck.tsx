import { signal } from "@preact/signals";
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api, deck, pageIndex, say, type Page, type Widget } from "../core/store";
import { addPage, mutate, saving, surface } from "./model";
import { Select, Switch, Track } from "./ui";

type Model = { id: string; name: string; cols: number; rows: number; px: number };
type Level = "full" | "simple" | "timer" | "slider" | "keys" | "static";
type Status = {
  state: "absent" | "on" | "elgato" | "kept" | "busy" | "idle";
  device: { name: string; cols: number; rows: number; px: number; model: string; simulated: boolean; serial?: string; firmware?: string } | null;
  elgato: boolean;
  access: "ok" | "refused" | null;
  why: string | null;
  page: string | null;
  error: string | null;
  sim: { plugged: boolean; busy: boolean; elgato: boolean } | null;
};

const models = signal<Model[]>([]);
const support = signal<Record<string, Level>>({});
export const status = signal<Status | null>(null);
// A short mark per widget that changes when its key picture does.
export const marks = signal<Record<string, string>>({});
// Simulated keys only: a click presses the key instead of selecting its widget.
export const pressing = signal(false);

export const levelOf = (type: string): Level => support.value[type] ?? "static";
export const badgeOf = (type: string) => (levelOf(type) === "full" ? "" : t(levelOf(type) === "static" ? "streamdeck.not_interactive" : "streamdeck.simplified"));
export const noteOf = (type: string) => t(`streamdeck.note_${levelOf(type)}`);
export const shot = (query: string) => `/api/admin/streamdeck/render.png?${query}`;
export const streamdeckPages = () => (deck.value?.pages ?? []).filter((p) => p.target === "streamdeck");

async function ask(path: string, body?: unknown) {
  try {
    const out = await api(body === undefined ? "GET" : "POST", `/api/admin/streamdeck${path}`, body);
    status.value = out.status;
    return out;
  } catch (e) {
    say(String((e as Error).message || e));
    return null;
  }
}

export function openStreamDeck() {
  surface.value = "streamdeck";
  const first = deck.value?.pages.findIndex((p) => p.target === "streamdeck") ?? -1;
  if (first >= 0) pageIndex.value = first;
}

export function openScreens() {
  surface.value = "screens";
  pressing.value = false;
  pageIndex.value = Math.max(0, deck.value?.pages.findIndex((p) => !p.target) ?? 0);
}

export function useStreamDeck(page: string | undefined) {
  useEffect(() => {
    void ask("").then((out) => {
      if (!out) return;
      models.value = out.models;
      support.value = out.support;
    });
  }, []);
  useEffect(() => {
    if (page) void ask("/page", { id: page });
  }, [page]);
  const saved = saving.value === "saved";
  useEffect(() => {
    let live = true;
    const read = async () => {
      if (document.hidden) return;
      const out = await api("GET", `/api/admin/streamdeck/marks?page=${encodeURIComponent(page ?? "")}`).catch(() => null);
      if (!live || !out) return;
      status.value = out.status;
      if (JSON.stringify(out.marks) !== JSON.stringify(marks.peek())) marks.value = out.marks;
    };
    void read();
    const timer = setInterval(read, 1000);
    return () => { live = false; clearInterval(timer); };
  }, [page, saved]);
}

function Facts({ s }: { s: Status }) {
  if (!s.device) return null;
  return (
    <p class="sd-facts">
      <span class={`sd-fact${s.elgato ? " warn" : ""}`}>{t(s.elgato ? "streamdeck.elgato_running" : "streamdeck.elgato_closed")}</span>
      <span class={`sd-fact${s.access === "refused" ? " warn" : ""}`} title={s.why ?? undefined}>
        {t(s.access === "ok" ? "streamdeck.usb_ok" : s.access === "refused" ? "streamdeck.usb_refused" : "streamdeck.usb_unknown")}
      </span>
    </p>
  );
}

export function DeckStatus() {
  const s = status.value;
  const grid = deck.value?.streamdeck;
  if (!s) return null;
  const d = s.device;
  const name = d?.name ?? "";
  const text = {
    absent: t("streamdeck.state_absent"),
    on: t("streamdeck.state_on", { name }),
    elgato: t("streamdeck.state_elgato", { name }),
    kept: t("streamdeck.state_kept", { name }),
    busy: t("streamdeck.state_busy", { name }),
    idle: t("streamdeck.state_idle", { name }),
  }[s.state];
  const other = d && grid && (d.cols !== grid.cols || d.rows !== grid.rows);
  return (
    <div class={`sd-status ${s.state}`} role="status">
      <p class="sd-line">
        <Icon name={s.state === "on" ? "check" : s.state === "absent" || s.state === "idle" ? "plug" : "alert"} size={16} />
        <span>{text}{d?.simulated ? ` ${t("streamdeck.simulated_tag")}` : ""}</span>
      </p>
      <Facts s={s} />
      {s.state === "elgato" && <p class="hint">{t(s.access === "refused" ? "streamdeck.elgato_holds_it" : "streamdeck.elgato_would_fight")}</p>}
      {s.state === "busy" && <p class="hint">{t("streamdeck.busy_help", { why: s.why ?? "" })}</p>}
      {(s.state === "elgato" || s.state === "kept" || s.state === "busy") && (
        <div class="row wrap">
          {s.state === "elgato" && <button type="button" class="btn" onClick={() => void ask("/choice", { keep: true })}>{t("streamdeck.keep_elgato")}</button>}
          <button type="button" class="btn primary" onClick={async () => {
            const out = await ask("/choice", { keep: false });
            if (out?.status.elgato) say(t("streamdeck.still_running"));
          }}>{t(s.state === "kept" ? "streamdeck.use_dashhub" : s.state === "elgato" ? "streamdeck.closed_retry" : "streamdeck.retry")}</button>
        </div>
      )}
      {other && d && grid && (
        <p class="sd-line warn">
          <Icon name="alert" size={16} />
          <span>{t("streamdeck.other_grid", { cols: grid.cols, rows: grid.rows, dcols: d.cols, drows: d.rows })}</span>
          <button type="button" class="btn" onClick={() => setGrid({ model: d.model, cols: d.cols, rows: d.rows })}>{t("streamdeck.fit_device")}</button>
        </p>
      )}
      {s.error && <p class="sd-line warn"><Icon name="alert" size={16} /><span>{s.error}</span></p>}
    </div>
  );
}

export function setGrid(next: { model?: string; cols?: number; rows?: number; brightness?: number }) {
  const now = deck.value?.streamdeck;
  if (!now) return;
  const grid = { ...now, ...next };
  if (streamdeckPages().some((p) => p.widgets.some((w) => w.x + w.w > grid.cols * 2 || w.y + w.h > grid.rows * 2))) return say(t("editor.some_items_wouldnt_fit_move_them"));
  mutate((d) => {
    d.streamdeck = grid;
    for (const p of d.pages) if (p.target) Object.assign(p, { cols: grid.cols, rows: grid.rows });
  });
}

function Count({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div class="stepper">
      <span class="label">{label}</span>
      <button type="button" class="mini" aria-label={t("editor.decrease_label", { label })} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" size={14} /></button>
      <output>{value}</output>
      <button type="button" class="mini" aria-label={t("editor.increase_label", { label })} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" size={14} /></button>
    </div>
  );
}

export type Grid = { model: string; cols: number; rows: number };

function GridFields({ value, onChange }: { value: Grid; onChange: (next: Partial<Grid>) => void }) {
  const options = [...models.value.map((m) => ({ value: m.id, label: `${m.name} · ${m.cols} × ${m.rows}`, icon: "grid" })),
    { value: "custom", label: t("streamdeck.other_model"), icon: "sliders" }];
  return (
    <>
      <div class="field">
        <span class="label">{t("streamdeck.model")}</span>
        <Select value={value.model} options={options} label={t("streamdeck.model")} onChange={(id) => {
          const m = models.value.find((x) => x.id === id);
          onChange(m ? { model: id, cols: m.cols, rows: m.rows } : { model: id });
        }} />
      </div>
      <div class="steppers">
        <Count label={t("editor.columns")} value={value.cols} min={1} max={16} onChange={(cols) => onChange({ cols, model: "custom" })} />
        <Count label={t("editor.rows")} value={value.rows} min={1} max={8} onChange={(rows) => onChange({ rows, model: "custom" })} />
      </div>
    </>
  );
}

function Simulator() {
  const s = status.value;
  const sim = s?.sim;
  const set = (patch: Record<string, boolean>) => void ask("/sim", patch);
  const row = (label: string, checked: boolean, change: (v: boolean) => void) => (
    <label class="sd-switch"><span>{label}</span><Switch label={label} checked={checked} onChange={change} /></label>
  );
  return (
    <div class="sd-sim">
      {row(t("streamdeck.sim_on"), !!sim, (on) => { if (!on) pressing.value = false; set({ on }); })}
      <span class="hint">{t("streamdeck.sim_help")}</span>
      {sim && (
        <>
          {row(t("streamdeck.sim_plugged"), sim.plugged, (plugged) => set({ plugged }))}
          {row(t("streamdeck.sim_elgato"), sim.elgato, (elgato) => set({ elgato }))}
          {row(t("streamdeck.sim_busy"), sim.busy, (busy) => set({ busy }))}
          {row(t("streamdeck.sim_press"), pressing.value, (on) => (pressing.value = on))}
        </>
      )}
    </div>
  );
}

export function DeckGrid({ onGrid }: { onGrid: (grid: Grid) => void }) {
  useStreamDeck(undefined);
  const found = status.value?.device;
  const [grid, setGridDraft] = useState<Grid | null>(null);
  const first = models.value.find((m) => m.id === "mk2") ?? models.value[0];
  const value = grid ?? (found ? { model: found.model, cols: found.cols, rows: found.rows } : first ? { model: first.id, cols: first.cols, rows: first.rows } : null);
  useEffect(() => { if (value) onGrid(value); }, [JSON.stringify(value)]);
  return (
    <>
      <DeckStatus />
      {value && (
        <>
          <h3>{t(found ? "streamdeck.detected_grid" : "streamdeck.prepare_offline")}</h3>
          <GridFields value={value} onChange={(next) => setGridDraft({ ...value, ...next })} />
        </>
      )}
    </>
  );
}

export function DeckSetup() {
  const grid = useRef<Grid | null>(null);
  const create = () => {
    const value = grid.current;
    if (!value) return;
    mutate((d) => (d.streamdeck = { ...value, brightness: 70 }), true);
    addPage();
  };
  return (
    <div class="stage">
      <div class="sd-setup">
        <h2><Icon name="grid" size={20} />{t("streamdeck.title")}</h2>
        <p class="hint">{t("streamdeck.intro")}</p>
        <DeckGrid onGrid={(value) => (grid.current = value)} />
        <button type="button" class="btn primary" onClick={create}>{t("streamdeck.create_profile")}</button>
        <details class="section">
          <summary>{t("streamdeck.no_hardware")}<Icon name="chevron-down" size={14} /></summary>
          <div class="section-body"><Simulator /></div>
        </details>
      </div>
    </div>
  );
}

export function DeckPanel() {
  const grid = deck.value?.streamdeck;
  if (!grid) return null;
  return (
    <>
      <details class="section" open>
        <summary>{t("streamdeck.title")}<Icon name="chevron-down" size={14} /></summary>
        <div class="section-body">
          <GridFields value={grid} onChange={setGrid} />
          <span class="hint">{t("streamdeck.grid_help")}</span>
          <span class="label">{t("streamdeck.brightness")}</span>
          <Track label={t("streamdeck.brightness")} value={grid.brightness} min={0} max={100} step={5} onChange={(v) => setGrid({ brightness: Math.round(v / 5) * 5 })} />
        </div>
      </details>
      <details class="section">
        <summary>{t("streamdeck.no_hardware")}<Icon name="chevron-down" size={14} /></summary>
        <div class="section-body"><Simulator /></div>
      </details>
    </>
  );
}

export function DeckLink({ page }: { page: string }) {
  useStreamDeck(page);
  return null;
}

export function KeyShots({ page, w }: { page: Page; w: Widget }) {
  const wide = Math.max(1, w.w >> 1), high = Math.max(1, w.h >> 1);
  const mark = marks.value[w.id];
  const press = (key: number, down: boolean) => void ask("/sim/key", { key, down });
  return (
    <div class={`sd-shots${mark ? "" : " blank"}`} style={{ "--kw": wide, "--kh": high }}>
      {Array.from({ length: wide * high }, (_, i) => {
        const dx = i % wide, dy = Math.floor(i / wide);
        const key = ((w.y >> 1) + dy) * page.cols + (w.x >> 1) + dx;
        return (
          <i key={i} class={pressing.value ? "press" : ""}
            style={mark ? { backgroundImage: `url(${shot(`id=${w.id}&v=${mark}`)})`, backgroundSize: `${wide * 100}% ${high * 100}%`,
              backgroundPosition: `${wide > 1 ? (dx / (wide - 1)) * 100 : 0}% ${high > 1 ? (dy / (high - 1)) * 100 : 0}%` } : undefined}
            onPointerDown={pressing.value ? (e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); press(key, true); } : undefined}
            onPointerUp={pressing.value ? () => press(key, false) : undefined} />
        );
      })}
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { Boot, Logo } from "../core/logo";
import { allWidgets, BACKGROUND, SHOW_WHEN, TEXT_SIZE, widgetFor } from "../core/registry";
import { actionMeta, api, deck, pageIndex, plugins, say, toast, type Deck as DeckConfig, type Field, type Page, type Widget } from "../core/store";
import { isShown, place, tileStyle, useTheme } from "../deck/Deck";
import { ApiLimits } from "./Apis";
import { AutomationStudio } from "./Automations";
import { Connection } from "./Connection";
import { Gestures, States } from "./Logic";
import { Extensions, QuickSettings } from "./Extensions";
import { Fields } from "./Fields";
import { Library } from "./Library";
import { Profiles } from "./Profiles";
import {
  addPage, carried, currentPage, dialog, duplicateWidget, findWidget, fits, movePage, mutate, patchWidget,
  panels, removePage, removeWidget, saving, selected, showPanel, spotUnder,
} from "./model";
import { AccentPicker, Modal, Select, Switch, ThemeField, Track } from "./ui";
import { Updates } from "./Updates";
import { Vision } from "./Vision";
import { ExtensionUpdates } from "./ExtensionUpdates";

const HUB = { w: 1024, h: 600 };
const SIZES: [number, number][] = [[1, 4], [2, 2], [4, 2], [2, 4], [4, 4], [8, 4], [2, 6]];
const units = (n: number) => (n / 2).toLocaleString(locale());

function openDialog(name: "plugins" | "settings" | "automations" | "profiles") {
  dialog.value = null;
  queueMicrotask(() => (dialog.value = name));
}

const EDGES: Record<string, [number, number, number, number]> = {
  n: [0, 1, 0, 0], s: [0, 0, 0, 1], w: [1, 0, 0, 0], e: [0, 0, 1, 0],
  nw: [1, 1, 0, 0], ne: [0, 1, 1, 0], sw: [1, 0, 0, 1], se: [0, 0, 1, 1],
};

type Ghost = { id: string; x: number; y: number; w: number; h: number; ok: boolean };

function Stage({ page }: { page: Page }) {
  const wrap = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const live = useRef<Ghost | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const fit = () => setScale(Math.min(1.25, (el.clientWidth - 56) / HUB.w, (el.clientHeight - 96) / HUB.h));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The grid spot a library item lands on: centred on the pointer, kept inside the page.
  const spotAt = (px: number, py: number, w: number, h: number) => {
    const r = grid.current?.getBoundingClientRect();
    if (!r || px < r.left || px > r.right || py < r.top || py > r.bottom) return null;
    const stepX = (r.width + 8 * scale) / (page.cols * 2), stepY = (r.height + 8 * scale) / (page.rows * 2);
    const x = Math.max(0, Math.min(Math.round((px - r.left) / stepX - w / 2), page.cols * 2 - w));
    const y = Math.max(0, Math.min(Math.round((py - r.top) / stepY - h / 2), page.rows * 2 - h));
    return { x, y, ok: fits(page, { x, y, w, h }) };
  };
  spotUnder.find = spotAt;
  useEffect(() => () => void (spotUnder.find = null), []);
  const c = carried.value;
  const landing = c && spotAt(c.x, c.y, c.w, c.h);

  const begin = (e: PointerEvent, w: Widget, edge?: string) => {
    e.stopPropagation();
    e.preventDefault();
    selected.value = w.id;
    showPanel("right", true);
    const rect = grid.current!.getBoundingClientRect();
    const stepX = (rect.width + 8 * scale) / (page.cols * 2), stepY = (rect.height + 8 * scale) / (page.rows * 2);
    const from = { x: e.clientX, y: e.clientY };
    const [l, u, r, b] = edge ? EDGES[edge] : [0, 0, 0, 0];
    const onMove = (ev: PointerEvent) => {
      const dx = Math.round((ev.clientX - from.x) / stepX), dy = Math.round((ev.clientY - from.y) / stepY);
      let box = { x: w.x + dx, y: w.y + dy, w: w.w, h: w.h };
      if (edge) {
        const left = l ? Math.min(dx, w.w - 1) : 0, top = u ? Math.min(dy, w.h - 1) : 0;
        box = { x: w.x + left, y: w.y + top, w: Math.max(1, w.w - left + (r ? dx : 0)), h: Math.max(1, w.h - top + (b ? dy : 0)) };
      }
      live.current = { id: w.id, ...box, ok: fits(page, box, w.id) };
      setGhost(live.current);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const g = live.current;
      live.current = null;
      setGhost(null);
      if (g?.ok && (g.x !== w.x || g.y !== w.y || g.w !== w.w || g.h !== w.h)) patchWidget(w.id, { x: g.x, y: g.y, w: g.w, h: g.h });
      else if (g && !g.ok) say(t("editor.that_spot_is_taken_or_goes"));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div class="stage" ref={wrap} onPointerDown={() => (selected.value = null)}>
      <div class="hub-frame" style={{ width: `${HUB.w * scale}px`, height: `${HUB.h * scale}px` }}>
        <div class="hub" style={{ width: `${HUB.w}px`, height: `${HUB.h}px`, transform: `scale(${scale})`, "--k": scale }}>
          <div class="rail" aria-hidden="true">
            {deck.value!.pages.map((p, i) => (
              <span key={p.id} class={`rail-btn${i === pageIndex.value ? " on" : ""}`}><Icon name={p.icon} size={24} /></span>
            ))}
          </div>
          <div class="page">
            <div class="grid ed-grid" ref={grid} style={{ "--cols": page.cols * 2, "--rows": page.rows * 2 }}>
              {page.widgets.map((w) => {
                const g = ghost?.id === w.id ? ghost : null;
                const Component = widgetFor(w.type);
                return (
                  <div key={w.id} role="button" tabIndex={0} aria-label={t("editor.name_w_by_h", { name: w.label || w.type, w: units(w.w), h: units(w.h) })}
                    class={`tile ed-tile${selected.value === w.id ? " sel" : ""}${g && !g.ok ? " bad" : ""}${g ? " moving" : ""}${isShown(w) ? "" : " cond-off"}`}
                    style={{ ...place({ ...w, ...(g ?? {}) }), ...tileStyle(w) }}
                    onPointerDown={(e) => begin(e, w)}
                    onFocus={() => { selected.value = w.id; showPanel("right", true); }}>
                    <div class="ed-inner">
                      {Component ? <Component w={w} /> : <div class="missing"><Icon name="alert" size={22} /><span>{t("editor.extension_turned_off")}</span></div>}
                    </div>
                    {Object.keys(EDGES).map((edge) => <span key={edge} class={`ed-edge ed-${edge}`} onPointerDown={(e) => begin(e, w, edge)} />)}
                    {g && <span class="ed-size">{units(g.w)} × {units(g.h)}</span>}
                  </div>
                );
              })}
              {c && landing && (
                <div class={`ed-drop${landing.ok ? "" : " bad"}`} style={place({ ...landing, w: c.w, h: c.h })} aria-hidden="true">
                  <Icon name={c.icon} size={24} />
                </div>
              )}
              {!page.widgets.length && !c && <p class="ed-blank">{t("editor.this_page_is_empty_pick_an")}</p>}
            </div>
          </div>
        </div>
      </div>
      <p class="stage-note">{t("editor.drag_an_item_to_move_it")}</p>
    </div>
  );
}


const APPEARANCE = new Set(["icon", "iconOn", "iconSize", "showLabel", "bg", "bgOn", "size", "align", "direction", "showValue", "compact", "seek", "hours", "design", "textSize"]);
const BEHAVIOUR = new Set(["actions", "holdActions", "holdTime", "doubleActions", "rules", "cycle", "expand"]);
const BUTTON_LOGIC = new Set(["actions", "holdActions", "doubleActions", "rules", "cycle"]);

function Section({ title, children, closed }: { title: string; children: any; closed?: boolean }) {
  return (
    <details class="section" open={!closed}>
      <summary>{title}<Icon name="chevron-down" size={14} /></summary>
      <div class="section-body">{children}</div>
    </details>
  );
}

function Stepper({ label, value, min, max, text, onChange }: { label: string; value: number; min: number; max: number; text?: string; onChange: (v: number) => void }) {
  return (
    <div class="stepper">
      <span class="label">{label}</span>
      <button type="button" class="mini" aria-label={t("editor.decrease_label", { label })} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" size={14} /></button>
      <output>{text ?? units(value)}</output>
      <button type="button" class="mini" aria-label={t("editor.increase_label", { label })} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" size={14} /></button>
    </div>
  );
}

function WidgetPanel({ page, w }: { page: Page; w: Widget }) {
  const meta = allWidgets().find((m) => m.type === w.type);
  const fields: Field[] = [...(meta?.fields ?? []), ...(w.type === "text" ? [] : [TEXT_SIZE]), BACKGROUND];
  const owner = plugins.value.find((p) => p.id === w.type.split(".")[0] && p.settings?.some((f) => f.quick));
  const groups: [string, Field[]][] = [
    [t("editor.content"), fields.filter((f) => !APPEARANCE.has(f.key) && !BEHAVIOUR.has(f.key))],
    [t("editor.behavior"), fields.filter((f) => BEHAVIOUR.has(f.key) && !(w.type === "button" && BUTTON_LOGIC.has(f.key)))],
    [t("editor.appearance"), fields.filter((f) => APPEARANCE.has(f.key))],
  ];
  const what = w.type === "button" ? actionMeta.value.get(w.actions?.[0]?.do)?.label ?? t("editor.button") : meta?.label ?? t("editor.extension_turned_off");
  const tryBox = (patch: Partial<Widget>) => {
    const box = { x: w.x, y: w.y, w: w.w, h: w.h, ...patch };
    if (fits(page, box, w.id)) patchWidget(w.id, patch);
    else say(t("editor.not_enough_room_there"));
  };
  return (
    <>
      <header class="insp-head">
        <span class="lib-icon"><Icon name={w.icon || meta?.icon || "alert"} size={20} /></span>
        <span class="lib-text"><span>{w.label || meta?.label || w.type}</span><span class="lib-hint">{what}</span></span>
        <button type="button" class="mini" title={t("editor.duplicate_ctrl_d")} aria-label={t("editor.duplicate")} onClick={() => duplicateWidget(w.id)}><Icon name="copy" size={16} /></button>
        <button type="button" class="mini danger" title={t("editor.delete_del")} aria-label={t("editor.delete")} onClick={() => removeWidget(w.id)}><Icon name="trash" size={16} /></button>
      </header>
      {groups.map(([title, list], i) => w.type === "button" && i === 1 ? (
        <>
          <Section key={title} title={title}>
            <Gestures w={w} onChange={(patch) => patchWidget(w.id, patch)} />
            {list.length > 0 && <Fields fields={list} values={w} onChange={(patch) => patchWidget(w.id, patch)} />}
          </Section>
          <Section key="states" title={t("hub.states")} closed={!w.rules?.length}>
            <States w={w} onChange={(patch) => patchWidget(w.id, patch)} />
          </Section>
        </>
      ) : list.length > 0 && (
        <Section key={title} title={title}>
          <Fields fields={list} values={w} onChange={(patch) => patchWidget(w.id, patch)} />
        </Section>
      ))}
      {owner && (
        <Section title={t("editor.name_settings", { name: owner.name })}>
          <QuickSettings p={owner} />
          <span class="hint">{t("editor.these_settings_apply_to_the_whole")}</span>
        </Section>
      )}
      <Section title={t("editor.conditional_display")} closed={!w.showWhen?.path}>
        <Fields fields={[SHOW_WHEN]} values={w} onChange={(patch) => patchWidget(w.id, patch)} />
        <span class="hint">{t("logic.when_its_hidden_on_the_hub")}</span>
      </Section>
      <Section title={t("editor.size_and_position")}>
        <span class="chips">
          {SIZES.map(([sw, sh]) => (
            <button type="button" key={`${sw}-${sh}`} class={`chip${w.w === sw && w.h === sh ? " on" : ""}`} onClick={() => tryBox({ w: sw, h: sh })}>
              {units(sw)} × {units(sh)}
            </button>
          ))}
        </span>
        <div class="steppers">
          <Stepper label={t("editor.width")} value={w.w} min={1} max={page.cols * 2 - w.x} onChange={(v) => tryBox({ w: v })} />
          <Stepper label={t("editor.height")} value={w.h} min={1} max={page.rows * 2 - w.y} onChange={(v) => tryBox({ h: v })} />
          <Stepper label={t("editor.column")} value={w.x} min={0} max={page.cols * 2 - w.w} onChange={(v) => tryBox({ x: v })} />
          <Stepper label={t("editor.row")} value={w.y} min={0} max={page.rows * 2 - w.h} onChange={(v) => tryBox({ y: v })} />
        </div>
        <span class="hint">{t("editor.the_unit_is_one_button_0")}</span>
      </Section>
    </>
  );
}

function PagePanel({ page }: { page: Page }) {
  const index = pageIndex.value;
  const count = deck.value!.pages.length;
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setConfirm(false), [page.id]);
  const set = (patch: Partial<Page>) => mutate((d) => Object.assign(d.pages[index], patch));
  const resize = (patch: { cols?: number; rows?: number }) => {
    const next = { cols: page.cols, rows: page.rows, ...patch };
    if (page.widgets.some((w) => w.x + w.w > next.cols * 2 || w.y + w.h > next.rows * 2)) return say(t("editor.some_items_wouldnt_fit_move_them"));
    set(next);
  };
  return (
    <>
      <header class="insp-head">
        <span class="lib-icon"><Icon name={page.icon} size={20} /></span>
        <span class="lib-text"><span>{page.name}</span><span class="lib-hint">{page.widgets.length > 1 ? t("editor.page_n_items", { n: page.widgets.length }) : t("editor.page_n_item", { n: page.widgets.length })}</span></span>
      </header>
      <Section title={t("editor.page")}>
        <Fields fields={[{ key: "name", label: t("editor.name"), kind: "text" }, { key: "icon", label: t("editor.icon_in_the_side_rail"), kind: "icon" }]} values={page} onChange={set} />
      </Section>
      <Section title={t("editor.grid")}>
        <div class="steppers">
          <Stepper label={t("editor.columns")} value={page.cols} min={2} max={12} text={String(page.cols)} onChange={(v) => resize({ cols: v })} />
          <Stepper label={t("editor.rows")} value={page.rows} min={2} max={8} text={String(page.rows)} onChange={(v) => resize({ rows: v })} />
        </div>
        <span class="hint">{t("editor.how_many_buttons_fit_across_and")}</span>
      </Section>
      <Section title={t("editor.order_and_delete")}>
        <div class="row wrap">
          <button type="button" class="btn" disabled={index === 0} onClick={() => movePage(index, -1)}><Icon name="chevron-left" size={14} />{t("editor.move_left")}</button>
          <button type="button" class="btn" disabled={index === count - 1} onClick={() => movePage(index, 1)}>{t("editor.move_right")}<Icon name="chevron-right" size={14} /></button>
          <button type="button" class="btn danger" disabled={count < 2} onClick={() => (confirm ? removePage(index) : setConfirm(true))}>
            <Icon name="trash" size={14} />{confirm ? t("editor.confirm") : t("editor.delete_page")}
          </button>
        </div>
      </Section>
      <p class="empty">{t("editor.click_an_item_in_the_preview")}</p>
    </>
  );
}


const SETTINGS = [
  { id: "general", icon: "settings", label: "editor.general" },
  { id: "appearance", icon: "monitor", label: "editor.appearance" },
  { id: "sounds", icon: "volume", label: "editor.sounds" },
  { id: "connection", icon: "wifi", label: "setup.connection" },
  { id: "access", icon: "lock", label: "access.access" },
  { id: "api", icon: "api", label: "automate.tab_apis" },
  { id: "vision", icon: "monitor", label: "vision.title" },
  { id: "updates", icon: "download", label: "updates.title" },
  { id: "logs", icon: "terminal", label: "editor.app_logs" },
  { id: "macos", icon: "shield", label: "setup.mac_title" },
] as const;

function Appearance() {
  const d = deck.value!;
  const [confirm, setConfirm] = useState(false);
  const [restoring, setRestoring] = useState(false);
  async function restore() {
    setRestoring(true);
    try {
      const restored = await api<{ deck: DeckConfig }>("POST", "/api/admin/deck/restore");
      pageIndex.value = 0;
      selected.value = null;
      deck.value = restored.deck;
      saving.value = "saved";
      setConfirm(false);
      say(t("editor.default_layout_restored"));
    } catch (e) {
      say((e as Error).message);
    } finally {
      setRestoring(false);
    }
  }
  return (
    <div class="fields">
      <div class="field">
        <span class="label">{t("editor.theme")}</span>
        <ThemeField theme={d.theme} set={(next) => mutate((x) => (x.theme = next))} />
      </div>
      <div class="field">
        <span class="label">{t("editor.accent_color")}</span>
        <AccentPicker value={d.theme.accent} onChange={(c) => mutate((x) => (x.theme.accent = c))} />
      </div>
      <div class="field">
        <label class="label" for="idle-s">{t("editor.dim_after_this_many_seconds_0")}</label>
        <input id="idle-s" type="number" min={0} value={d.idle.seconds} onInput={(e) => mutate((x) => (x.idle.seconds = Math.max(0, Number(e.currentTarget.value) || 0)))} />
      </div>
      <div class="field">
        <span class="label">{t("editor.brightness_when_dimmed_n", { n: Math.round(d.idle.level * 100) })}</span>
        <Track label={t("editor.brightness_when_dimmed")} value={d.idle.level} min={0} max={0.8} step={0.05} onChange={(v) => mutate((x) => (x.idle.level = Math.round(v * 20) / 20))} />
      </div>
      <div class="field inline">
        <span class="label">{t("editor.first_tap_only_wakes")}</span>
        <Switch checked={Boolean(d.idle.wake_only)} label={t("editor.first_tap_only_wakes")} onChange={(on) => mutate((x) => (x.idle.wake_only = on))} />
      </div>
      <div class="field">
        <span class="label">{t("editor.page_transition")}</span>
        <Select label={t("editor.page_transition")} value={d.transition ?? "normal"}
          options={(["normal", "fast", "none"] as const).map((v) => ({ value: v, label: t(`editor.page_transition_${v}`) }))}
          onChange={(v) => mutate((x) => { if (v === "fast" || v === "none") x.transition = v; else delete x.transition; })} />
        <span class="hint">{t("editor.page_transition_hint")}</span>
      </div>
      <section class="field" aria-label={t("editor.restore_default_layout")}>
        <p class="hint">{t("editor.restore_default_layout_hint")}</p>
        <div class="row">
          {confirm ? (
            <>
              <button type="button" class="btn" disabled={restoring} onClick={() => setConfirm(false)}>{t("access.cancel")}</button>
              <button type="button" class="btn danger" disabled={restoring || saving.value === "saving"} onClick={() => void restore()}>
                {restoring ? t("editor.restoring_layout") : t("editor.confirm_restore_layout")}
              </button>
            </>
          ) : (
            <button type="button" class="btn" onClick={() => setConfirm(true)}>
              <Icon name="refresh" size={16} />{t("editor.restore_default_layout")}
            </button>
          )}
        </div>
      </section>
      <section class="field" aria-label={t("setup.run_setup_again")}>
        <p class="hint">{t("setup.run_setup_again_hint")}</p>
        <div class="row">
          <button type="button" class="btn" disabled={restoring || saving.value === "saving"} onClick={() => { location.href = "/setup?step=apps"; }}>
            <Icon name="star" size={16} />{t("setup.run_setup_again")}
          </button>
        </div>
      </section>
    </div>
  );
}

const SOUND_EVENTS = [
  ["notify", "editor.sound_for_notifications"], ["attention", "editor.sound_when_an_agent_needs_you"],
  ["done", "editor.sound_when_an_agent_is_done"], ["error", "editor.sound_when_an_agent_hits_an_error"],
] as const;

function Sounds() {
  const sounds = deck.value!.sounds ?? {};
  const choices = (actionMeta.value.get("sound.play")?.fields.find((f) => f.key === "sound")?.choices ?? [])
    .filter(([v]) => v !== "url").map(([value, label]) => ({ value, label }));
  const set = (key: string, value: string) => mutate((x) => (x.sounds = { ...x.sounds, [key]: value }));
  return (
    <div class="fields">
      <p class="hint">{t("editor.sounds_hint")}</p>
      <Fields fields={[{ key: "where", label: t("editor.where_sounds_play"), kind: "remote", url: "/api/admin/speakers" }]}
        values={{ where: sounds.where || "screens" }} onChange={(patch) => set("where", patch.where)} />
      {SOUND_EVENTS.map(([key, label]) => {
        const heard = sounds[key] || (key === "notify" ? "" : sounds.notify);
        return (
          <div class="field" key={key}>
            <label class="label" for={`sound-${key}`}>{t(label)}</label>
            <div class="row">
              <Select id={`sound-${key}`} value={sounds[key] ?? ""} onChange={(v) => set(key, v)} options={[
                ...(key === "notify" ? [] : [{ value: "", label: t("editor.same_as_notifications") }]),
                { value: key === "notify" ? "" : "none", label: t("editor.no_sound") },
                ...choices,
              ]} />
              <button type="button" class="mini" title={t("editor.listen")} aria-label={t("editor.listen")}
                disabled={!heard || heard === "none"} onClick={() => void new Audio(`/sounds/${heard}.wav`).play().catch(() => {})}>
                <Icon name="play" size={16} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AppLogs() {
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const refresh = async () => {
    setBusy(true);
    setError(false);
    try {
      setContent((await api<{ content: string }>("GET", "/api/admin/logs")).content);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { void refresh(); }, []);
  return (
    <div class="fields">
      <div class="row">
        <button type="button" class="btn" disabled={busy} onClick={() => void refresh()}>{t("editor.app_logs_refresh")}</button>
      </div>
      {error && <p class="hint warn" role="alert">{t("editor.app_logs_failed")}</p>}
      {content ? <pre class="app-logs" tabIndex={0} aria-label={t("editor.app_logs")}>{content}</pre>
        : !busy && !error && <p class="hint" role="status">{t("editor.app_logs_empty")}</p>}
    </div>
  );
}

function SettingsBody() {
  const [tab, setTab] = useState<(typeof SETTINGS)[number]["id"]>("general");
  const [mac, setMac] = useState(false);
  useEffect(() => { void api<{ macos: boolean }>("GET", "/api/admin/macos/permissions").then((v) => setMac(v.macos), () => {}); }, []);
  return (
    <div class={"ext" + (tab === "vision" ? " vision-settings" : "")}>
      <div class="settings-side">
        <ul class="ext-list" role="tablist" aria-label={t("editor.settings")}>
          {SETTINGS.filter((s) => s.id !== "macos" || mac).map((s) => (
            <li key={s.id}>
              <button type="button" role="tab" aria-selected={tab === s.id} class={`ext-row${tab === s.id ? " on" : ""}`} onClick={() => setTab(s.id)}>
                <Icon name={s.icon} size={18} />
                <span class="ext-name">{t(s.label)}</span>
              </button>
            </li>
          ))}
        </ul>
        <a class="ext-row settings-help" href="https://discord.gg/M5Wr5Np6JK" target="_blank" rel="noreferrer">
          <Icon name="discord" size={18} />
          <span class="ext-name">{t("setup.help_on_discord")}</span>
          <Icon name="external" size={14} />
        </a>
      </div>
      <div class="ext-detail" role="tabpanel">
        <h3 class="settings-title">{t(SETTINGS.find((s) => s.id === tab)!.label)}</h3>
        {tab === "appearance" ? <Appearance /> : tab === "sounds" ? <Sounds /> : tab === "updates" ? <Updates /> : tab === "vision" ? <Vision /> : tab === "logs" ? <AppLogs /> : tab === "api" ? <ApiLimits /> : tab === "macos" ? <div class="fields"><p class="hint">{t("setup.mac_intro")}</p><button class="btn" type="button" onClick={() => { location.href = "/setup?step=macos"; }}>{t("setup.mac_review")}</button></div> : <Connection key={tab} part={tab} />}
      </div>
    </div>
  );
}

export function Editor() {
  const d = deck.value;
  useTheme(d);
  const [install, setInstall] = useState(() => new URLSearchParams(location.search).get("install") ?? undefined);
  useEffect(() => {
    if (location.hash === "#automations") dialog.value = "automations";
    if (!install) return;
    history.replaceState(null, "", location.pathname);
    openDialog("plugins");
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, dialog, [popover]") || !selected.value || dialog.value === "automations") return;
      const page = currentPage();
      const w = page?.widgets.find((x) => x.id === selected.value);
      if (!page || !w) return;
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (step) {
        e.preventDefault();
        const box = { x: w.x + step[0], y: w.y + step[1], w: w.w, h: w.h };
        if (fits(page, box, w.id)) patchWidget(w.id, { x: box.x, y: box.y });
      } else if (e.key === "Delete" || e.key === "Backspace") removeWidget(w.id);
      else if (e.key === "Escape") selected.value = null;
      else if (e.key.toLowerCase() === "d" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        duplicateWidget(w.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  document.title = t("editor.dashhub_editor");
  if (!d) return <Boot text={t("editor.loading_your_setup")} />;
  if (dialog.value === "automations") return <AutomationStudio onClose={() => (dialog.value = null)} />;
  const page = currentPage()!;
  const widget = findWidget(d, selected.value);
  const status = { saved: t("editor.saved"), saving: t("editor.saving"), error: t("editor.not_saved") }[saving.value];
  const { left, right } = panels.value;
  const leftLabel = t(left ? "editor.hide_the_library" : "editor.show_the_library");
  const rightLabel = t(right ? "editor.hide_the_settings_panel" : "editor.show_the_settings_panel");

  return (
    <div class={`ed${left ? "" : " no-left"}${right ? "" : " no-right"}`}>
      <header class="ed-top">
        <button type="button" class="btn ed-toggle" aria-pressed={left} aria-label={leftLabel} title={leftLabel} onClick={() => showPanel("left", !left)}>
          <Icon name="panel-left" size={18} />
        </button>
        <span class="brand"><Logo size={24} /><span>DashHub</span></span>
        <nav class="pagetabs" aria-label={t("editor.pages")} onWheel={(e) => { if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY; }}>
          {d.pages.map((p, i) => (
            <button type="button" key={p.id} class={`pagetab${i === pageIndex.value ? " on" : ""}`} aria-current={i === pageIndex.value ? "page" : undefined}
              onClick={() => { pageIndex.value = i; selected.value = null; }}>
              <Icon name={p.icon} size={16} /><span>{p.name}</span>
            </button>
          ))}
          <button type="button" class="pagetab add" aria-label={t("editor.new_page")} title={t("editor.new_page")} onClick={addPage}><Icon name="plus" size={16} /></button>
        </nav>
        <span class={`save ${saving.value}`}><span class="save-dot" />{status}</span>
        <button type="button" class="btn" title={t("profiles.profiles")} onClick={() => openDialog("profiles")}><Icon name="layers" size={16} /><span>{t("profiles.profiles")}</span></button>
        <button type="button" class="btn" title={t("automate.studio_title")} onClick={() => openDialog("automations")}><Icon name="bolt" size={16} /><span>{t("automate.studio_title")}</span></button>
        <button type="button" class="btn" title={t("editor.extensions")} onClick={() => openDialog("plugins")}><Icon name="puzzle" size={16} /><span>{t("editor.extensions")}</span></button>
        <button type="button" class="btn" title={t("editor.settings")} onClick={() => openDialog("settings")}><Icon name="settings" size={16} /><span>{t("editor.settings")}</span></button>
        <button type="button" class="btn" disabled={saving.value === "saving"} onClick={() => { location.href = "/"; }}
          aria-label={t("setup.open_dashboard")} title={t("setup.open_dashboard")}>
          <Icon name="monitor" size={16} />
        </button>
        <button type="button" class="btn ed-toggle" aria-pressed={right} aria-label={rightLabel} title={rightLabel} onClick={() => showPanel("right", !right)}>
          <Icon name="panel-right" size={18} />
        </button>
      </header>

      <Library />
      <Stage page={page} />

      <aside class="ed-right" aria-label={t("editor.selection_settings")}>
        {widget ? <WidgetPanel key={widget.id} page={page} w={widget} /> : <PagePanel page={page} />}
      </aside>

      {dialog.value === "plugins" && (
        <Extensions install={install} onClose={() => { dialog.value = null; setInstall(undefined); }} />
      )}
      {dialog.value === "profiles" && <Profiles onClose={() => (dialog.value = null)} />}
      {dialog.value === "settings" && (
        <Modal title={t("editor.settings")} wide onClose={() => (dialog.value = null)}><SettingsBody /></Modal>
      )}
      {!dialog.value && !install && <ExtensionUpdates />}
      <div class={`toast${toast.value ? " show" : ""}`} role="status">{toast.value}</div>
    </div>
  );
}

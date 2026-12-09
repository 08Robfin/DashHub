import { useMemo, useRef, useState } from "preact/hooks";
import { lang, locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { CORE_WIDGETS, widgetFor } from "../core/registry";
import { plugins, type PluginInfo, type Widget } from "../core/store";
import { tileStyle } from "../deck/Deck";
import { addPreset, carried, currentPage, newWidget, spotUnder, type Spot } from "./model";

const units = (n: number) => (n / 2).toLocaleString(locale());

type Base = Record<string, any> & { type: string; w: number; h: number };
type Item = { collection?: string; key: string; label: string; icon: string; hint: string; base: Base; from: string };
type Category = { id: string; name: string; icon: string; items: Item[]; mixed?: boolean };

function itemsOf(p: PluginInfo, from: string): Item[] {
  return [
    ...p.widgets.map((m) => ({ key: m.type, label: m.label, icon: m.icon, hint: t("editor.widget_w_h", { w: units(m.w), h: units(m.h) }), base: newWidget(m.type)!, from })),
    ...(p.presets ?? []).map((x) => ({
      key: `${p.id}:${x.kind}:${x.label}`, label: x.label, icon: x.icon,
      hint: x.kind === "slider" ? t("editor.slider") : x.kind === "widget" ? t("editor.widget") : t("editor.button"),
      base: x.widget as Base, from, collection: x.collection,
    })),
  ];
}

function useCategories(): Category[] {
  return useMemo(() => {
    const essentials = t("editor.essentials");
    const core: Category = {
      id: "core", name: essentials, icon: "grid",
      items: CORE_WIDGETS.flatMap((m) => {
        const item = { key: m.type, label: t(m.label), icon: m.icon, hint: `${units(m.w)} × ${units(m.h)}`, base: newWidget(m.type)!, from: essentials };
        // Each clock style gets its own entry so the styles show up with a live preview.
        const styles = m.type === "clock" ? m.fields.find((f) => f.key === "design")!.choices!.slice(1) : [];
        return [item, ...styles.map(([v, name]) => ({ ...item, key: `clock:${v}`, label: `${item.label} (${t(name).split(":")[0].toLowerCase()})`, base: { ...item.base, design: v } }))];
      }),
    };
    const groups = new Map<string, PluginInfo[]>();
    for (const p of plugins.value) if (p.enabled) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
    const rest = [...groups].flatMap(([id, members]) => {
      const head = members.find((p) => p.id === id) ?? members[0];
      // The PC's own actions share the "windows" id on every OS, macOS included where that extension doesn't exist.
      const [name, icon] = id === "windows" ? [t("editor.computer"), "monitor"] : [head.name, head.icon];
      const all = members.flatMap((p) => itemsOf(p, name));
      const extra = new Map<string, Item[]>();
      for (const i of all) if (i.collection) {
        const title = t(i.collection);
        const collection = extra.get(i.collection);
        const item = { ...i, from: title };
        if (collection) collection.push(item);
        else extra.set(i.collection, [item]);
      }
      return [
        { id, name, icon, items: all.filter((i) => !i.collection) },
        ...[...extra].map(([key, items]) => ({ id: key, name: t(key), icon, items })),
      ];
    }).filter((c) => c.items.length);
    return [core, ...rest];
  }, [plugins.value, lang.value]);
}

function read(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function useStored(key: string) {
  const [list, setList] = useState(() => read(key));
  const save = (next: string[]) => {
    localStorage.setItem(key, JSON.stringify(next));
    setList(next);
  };
  return [list, save] as const;
}

// Click adds the item to the first free spot. Dragging it onto the page drops it where the pointer is.
function carry(e: PointerEvent, item: Item, put: (at?: Spot) => void, dragged: { current: boolean }) {
  if (e.button !== 0) return;
  const from = { x: e.clientX, y: e.clientY };
  const { w, h } = item.base;
  dragged.current = false;
  const move = (ev: PointerEvent) => {
    if (!dragged.current && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 6) return;
    dragged.current = true;
    carried.value = { label: item.label, icon: item.icon, w, h, add: put, x: ev.clientX, y: ev.clientY };
  };
  const end = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    if (!carried.value) return;
    carried.value = null;
    const spot = ev.type === "pointerup" ? spotUnder.find?.(ev.clientX, ev.clientY, w, h) : null;
    if (spot) put({ x: spot.x, y: spot.y });
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

// The item's shape at its real proportions.
function Thumb({ w, h, icon }: { w: number; h: number; icon: string }) {
  const k = 30 / Math.max(w, h);
  const tw = Math.max(8, w * k), th = Math.max(8, h * k);
  const size = Math.min(16, Math.min(tw, th) - 4);
  return (
    <span class="lib-thumb" aria-hidden="true">
      <span style={{ width: `${tw}px`, height: `${th}px` }}>{size >= 9 && <Icon name={icon} size={size} />}</span>
    </span>
  );
}

// The page grid inside the 1024 × 600 hub, once the 60px rail and the 12px padding are taken off.
const GRID = { w: 940, h: 576, gap: 8 };
const span = (room: number, cells: number, n: number) => ((room - (cells - 1) * GRID.gap) / cells) * n + (n - 1) * GRID.gap;
const PEEK = { w: 280, h: 220 };
// These load something heavy or outside the hub as soon as they show, so the preview keeps their icon.
const NO_PEEK = new Set(["web"]);

function Peek({ item, top, left }: { item: Item; top: number; left: number }) {
  const page = currentPage();
  const w = { id: `peek-${item.key}`, x: 0, y: 0, ...item.base } as Widget;
  const tw = span(GRID.w, (page?.cols ?? 8) * 2, w.w), th = span(GRID.h, (page?.rows ?? 5) * 2, w.h);
  const k = Math.min(1, PEEK.w / tw, PEEK.h / th);
  const Component = NO_PEEK.has(w.type) ? null : widgetFor(w.type);
  const y = Math.max(12, Math.min(top, innerHeight - th * k - 92));
  const x = Math.max(12, Math.min(left, innerWidth - tw * k - 36));
  return (
    <div class="lib-peek" style={{ top: `${y}px`, left: `${x}px` }} aria-hidden="true" inert>
      <div class={`lib-peek-frame${Component ? "" : " blank"}`} style={{ width: `${tw * k}px`, height: `${th * k}px` }}>
        <div class="tile lib-peek-tile" style={{ width: `${tw}px`, height: `${th}px`, transform: `scale(${k})`, ...tileStyle(w) }}>
          {Component && <Component w={w} />}
        </div>
        <span class="lib-peek-ph">
          <Icon name={item.icon} size={Math.min(36, th * k * 0.4)} />
          <i /><i />
        </span>
      </div>
      <span class="lib-peek-name">{item.label}</span>
      <span class="lib-hint">{item.from} · {item.hint}</span>
    </div>
  );
}

export function Library() {
  const categories = useCategories();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("core");
  const [favorites, setFavorites] = useStored("dashhub.library.favorites");
  const [recent, setRecent] = useStored("dashhub.library.recent");
  const [peek, setPeek] = useState<{ item: Item; top: number; left: number } | null>(null);
  const aside = useRef<HTMLElement>(null);
  const timer = useRef(0);
  const dragged = useRef(false);

  const q = query.trim().toLowerCase();
  const byKey = new Map(categories.flatMap((c) => c.items.map((i) => [i.key, i] as const)));
  const pick = (keys: string[]) => keys.map((k) => byKey.get(k)).filter((i): i is Item => !!i);
  const mine: Category[] = [
    { id: "favorites", name: t("editor.favorites"), icon: "star", items: pick(favorites), mixed: true },
    { id: "recent", name: t("editor.recent"), icon: "clock", items: pick(recent), mixed: true },
  ].filter((c) => c.items.length);
  const all = [...mine, ...categories];
  const current = all.find((c) => c.id === open) ?? categories[0];
  const found = q
    ? categories.map((c) => ({ ...c, items: c.items.filter((i) => `${i.label} ${c.name} ${i.hint}`.toLowerCase().includes(q)) })).filter((c) => c.items.length)
    : [];

  const add = (i: Item, at?: Spot) => {
    addPreset(i.base, at);
    setRecent([i.key, ...recent.filter((k) => k !== i.key)].slice(0, 8));
  };
  const star = (key: string) => setFavorites(favorites.includes(key) ? favorites.filter((k) => k !== key) : [...favorites, key]);
  // Waits a moment before the first preview so sweeping the pointer across the list doesn't flash one, then follows at once.
  const peekAt = (item: Item | null, el?: HTMLElement) => {
    clearTimeout(timer.current);
    const top = el?.getBoundingClientRect().top ?? 0;
    const left = (aside.current?.getBoundingClientRect().right ?? 0) + 10;
    timer.current = window.setTimeout(() => setPeek(item && { item, top, left }), item ? (peek ? 0 : 220) : 120);
  };

  const rows = (c: Category) => (
    <ul class="lib-rows">
      {c.items.map((i) => {
        const on = favorites.includes(i.key);
        const label = t(on ? "editor.remove_name_from_favorites" : "editor.add_name_to_favorites", { name: i.label });
        return (
          <li key={i.key} class="lib-row">
            <button type="button" class="lib-add" title={t("editor.add_name_to_the_page", { name: i.label })}
              onPointerDown={(e) => carry(e, i, (at) => add(i, at), dragged)}
              onClick={() => (dragged.current ? (dragged.current = false) : add(i))}
              onPointerEnter={(e) => e.pointerType === "mouse" && peekAt(i, e.currentTarget)}
              onPointerLeave={() => peekAt(null)}
              onFocus={(e) => e.currentTarget.matches(":focus-visible") && peekAt(i, e.currentTarget)}
              onBlur={() => peekAt(null)}>
              <Thumb w={i.base.w} h={i.base.h} icon={i.icon} />
              <span class="lib-text"><span>{i.label}</span><span class="lib-hint">{c.mixed ? `${i.from} · ${i.hint}` : i.hint}</span></span>
            </button>
            <button type="button" class={`lib-star${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} onClick={() => star(i.key)}>
              <Icon name="star" size={16} />
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <aside class="ed-left" ref={aside} aria-label={t("editor.library")}>
      <div class="lib-head">
        <h2>{t("editor.library")}</h2>
        <input class="search" type="search" placeholder={t("editor.search_buttons_and_widgets")} aria-label={t("editor.search_the_library")}
          value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      </div>
      {carried.value && (
        <div class="lib-carry" style={{ left: `${carried.value.x}px`, top: `${carried.value.y}px` }} aria-hidden="true">
          <Icon name={carried.value.icon} size={18} />{carried.value.label}
        </div>
      )}
      <div class="lib-body">
        <nav class={`lib-cats${q ? " searching" : ""}`} aria-label={t("editor.extensions")}>
          {all.map((c, n) => {
            const on = !q && c.id === current.id;
            return (
              <button type="button" key={c.id} class={`lib-cat${on ? " on" : ""}${mine.length && n === mine.length ? " split" : ""}`}
                aria-current={on ? "true" : undefined} title={c.name} onClick={() => { setQuery(""); setOpen(c.id); }}>
                <Icon name={c.icon} size={18} /><span>{c.name}</span>
              </button>
            );
          })}
        </nav>
        <div class="lib-items" onScroll={() => peekAt(null)}>
          {q ? (
            found.length ? found.map((c) => (
              <section key={c.id}>
                <h3>{c.name}<span class="count">{c.items.length}</span></h3>
                {rows(c)}
              </section>
            )) : <p class="empty">{t("editor.nothing_matches_query", { query })}</p>
          ) : (
            <section key={current.id}>
              <h3>{current.name}<span class="count">{current.items.length}</span></h3>
              {rows(current)}
            </section>
          )}
        </div>
      </div>
      {peek && !carried.value && <Peek {...peek} />}
    </aside>
  );
}

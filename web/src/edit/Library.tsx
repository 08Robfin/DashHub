import { useMemo, useRef, useState } from "preact/hooks";
import { lang, locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { CORE_WIDGETS } from "../core/registry";
import { plugins, type PluginInfo } from "../core/store";
import { addPreset, addWidget, carried, spotUnder, type Spot } from "./model";

const units = (n: number) => (n / 2).toLocaleString(locale());

type Item = { key: string; label: string; icon: string; hint: string; w: number; h: number; add: (at?: Spot) => void };
type Category = { id: string; name: string; icon: string; items: Item[] };

function itemsOf(p: PluginInfo): Item[] {
  return [
    ...p.widgets.map((m) => ({ key: m.type, label: m.label, icon: m.icon, hint: t("editor.widget_w_h", { w: units(m.w), h: units(m.h) }), w: m.w, h: m.h, add: (at?: Spot) => addWidget(m.type, at) })),
    ...(p.presets ?? []).map((x) => ({
      key: `${p.id}:${x.kind}:${x.label}`, label: x.label, icon: x.icon,
      hint: x.kind === "slider" ? t("editor.slider") : x.kind === "widget" ? t("editor.widget") : t("editor.button"),
      w: x.widget.w, h: x.widget.h, add: (at?: Spot) => addPreset(x.widget, at),
    })),
  ];
}

function useCategories(): Category[] {
  return useMemo(() => {
    const core: Category = {
      id: "core", name: t("editor.essentials"), icon: "grid",
      items: CORE_WIDGETS.map((m) => ({ key: m.type, label: t(m.label), icon: m.icon, hint: `${units(m.w)} × ${units(m.h)}`, w: m.w, h: m.h, add: (at?: Spot) => addWidget(m.type, at) })),
    };
    const groups = new Map<string, PluginInfo[]>();
    for (const p of plugins.value) if (p.enabled) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
    const rest = [...groups].map(([id, members]) => {
      const head = members.find((p) => p.id === id) ?? members[0];
      // The PC's own actions share the "windows" id on every OS, macOS included where that extension doesn't exist.
      return id === "windows"
        ? { id, name: t("editor.computer"), icon: "monitor", items: members.flatMap(itemsOf) }
        : { id, name: head.name, icon: head.icon, items: members.flatMap(itemsOf) };
    }).filter((c) => c.items.length);
    return [core, ...rest];
  }, [plugins.value, lang.value]);
}

// Click adds the item to the first free spot. Dragging it onto the page drops it where the pointer is.
function carry(e: PointerEvent, item: Item, dragged: { current: boolean }) {
  if (e.button !== 0) return;
  const from = { x: e.clientX, y: e.clientY };
  dragged.current = false;
  const move = (ev: PointerEvent) => {
    if (!dragged.current && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 6) return;
    dragged.current = true;
    carried.value = { label: item.label, icon: item.icon, w: item.w, h: item.h, add: item.add, x: ev.clientX, y: ev.clientY };
  };
  const end = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    if (!carried.value) return;
    carried.value = null;
    const spot = ev.type === "pointerup" ? spotUnder.find?.(ev.clientX, ev.clientY, item.w, item.h) : null;
    if (spot) item.add({ x: spot.x, y: spot.y });
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

function Tiles({ items }: { items: Item[] }) {
  const dragged = useRef(false);
  return (
    <div class="lib-grid">
      {items.map((i) => (
        <button type="button" key={i.key} class="lib-tile" title={t("editor.add_name_to_the_page", { name: i.label })}
          onPointerDown={(e) => carry(e, i, dragged)}
          onClick={() => (dragged.current ? (dragged.current = false) : i.add())}>
          <span class="lib-key"><Icon name={i.icon} size={22} /></span>
          <span class="lib-name">{i.label}</span>
          <span class="lib-hint">{i.hint}</span>
        </button>
      ))}
    </div>
  );
}

export function Library() {
  const categories = useCategories();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("core");
  const q = query.trim().toLowerCase();
  const current = categories.find((c) => c.id === open) ?? categories[0];
  const found = q
    ? categories.map((c) => ({ ...c, items: c.items.filter((i) => `${i.label} ${c.name} ${i.hint}`.toLowerCase().includes(q)) })).filter((c) => c.items.length)
    : [];
  return (
    <aside class="ed-left" aria-label={t("editor.library")}>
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
        <nav class={`lib-cats${q ? " dim" : ""}`} aria-label={t("editor.categories")}>
          {categories.map((c) => {
            const on = !q && c.id === current.id;
            return (
              <button type="button" key={c.id} class={`lib-cat${on ? " on" : ""}`} aria-current={on ? "true" : undefined}
                onClick={() => { setQuery(""); setOpen(c.id); }}>
                <Icon name={c.icon} size={18} /><span>{c.name}</span>
              </button>
            );
          })}
        </nav>
        <div class="lib-items">
          {q ? (
            found.length ? found.map((c) => (
              <section key={c.id}>
                <h3>{c.name}</h3>
                <Tiles items={c.items} />
              </section>
            )) : <p class="empty">{t("editor.nothing_matches_query", { query })}</p>
          ) : (
            <section key={current.id}>
              <h3>{current.name}<span class="count">{current.items.length}</span></h3>
              <Tiles items={current.items} />
            </section>
          )}
        </div>
      </div>
    </aside>
  );
}

// L'écran: rail de pages à gauche, pages qui suivent le doigt, vues en grand, veille, bandeau de notification.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { test } from "../core/logic";
import { TEXT_SIZES, widgetFor } from "../core/registry";
import { Approval } from "../widgets/Approval";
import { LinkLayer } from "./Link";
import {
  ambient, banner, closeSheet, deck, editing, goToPage, online, pageIndex, sheet, state, toast,
  type Deck as DeckConfig, type Page, type Widget,
} from "../core/store";

type Box = { x: number; y: number; w: number; h: number };

export function place(b: Box) {
  return { gridColumn: `${b.x + 1} / span ${b.w}`, gridRow: `${b.y + 1} / span ${b.h}` };
}

/**
 * Place de chaque élément sur la page, une fois les éléments masqués retirés.
 * Un élément masqué laisse sa place à un voisin visible qui partage tout un bord avec lui: même hauteur à gauche
 * ou à droite, même largeur au-dessus ou en dessous (dans cet ordre de préférence). Sans voisin de ce genre, la place reste vide.
 */
export function arrange(widgets: Widget[], shown: (w: Widget) => boolean): Map<string, Box> {
  const boxes = new Map<string, Box>(widgets.map((w) => [w.id, { x: w.x, y: w.y, w: w.w, h: w.h }]));
  const visible = widgets.filter(shown);
  const hidden = widgets.filter((w) => !shown(w)).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const gone of hidden) {
    const g = boxes.get(gone.id)!;
    const side = (b: Box) => [
      b.y === g.y && b.h === g.h && b.x + b.w === g.x,
      b.y === g.y && b.h === g.h && g.x + g.w === b.x,
      b.x === g.x && b.w === g.w && b.y + b.h === g.y,
      b.x === g.x && b.w === g.w && g.y + g.h === b.y,
    ].indexOf(true);
    let best: Widget | null = null;
    let rank = 4;
    for (const v of visible) {
      const r = side(boxes.get(v.id)!);
      if (r >= 0 && r < rank) [best, rank] = [v, r];
    }
    if (best) {
      const b = boxes.get(best.id)!;
      const x = Math.min(b.x, g.x), y = Math.min(b.y, g.y);
      boxes.set(best.id, { x, y, w: Math.max(b.x + b.w, g.x + g.w) - x, h: Math.max(b.y + b.h, g.y + g.h) - y });
    }
  }
  return boxes;
}

/** Un widget peut n'apparaître que quand une variable le demande (« Quitter le vocal » seulement en vocal). */
export function isShown(w: Widget) {
  const rule = w.showWhen;
  return !rule?.path || test(state.value, rule.path, rule.op ?? "true", rule.value);
}

/** Fond choisi et taille de texte de la tuile. --ts multiplie toutes les tailles de texte des widgets (voir deck.css). */
export function tileStyle(w: Widget) {
  const scale = TEXT_SIZES[w.textSize] ?? 1;
  return { ...(w.bg ? { background: w.bg } : {}), ...(scale !== 1 ? { "--ts": scale } : {}) };
}

export function Tile({ w, box }: { w: Widget; box?: Box }) {
  const Component = widgetFor(w.type);
  const shown = isShown(w);
  return (
    <div class={`tile${shown ? "" : " gone"}`} data-type={w.type} data-id={w.id} inert={!shown}
      style={{ ...place(box ?? w), ...tileStyle(w) }}>
      {Component ? (
        <Component w={w} />
      ) : (
        <div class="missing">
          <Icon name="alert" size={22} />
          <span>{t("editor.extension_turned_off")}</span>
        </div>
      )}
    </div>
  );
}

export function PageGrid({ page }: { page: Page }) {
  const boxes = arrange(page.widgets, isShown);
  const key = page.widgets.map((w) => { const b = boxes.get(w.id)!; return `${w.id}:${b.x},${b.y},${b.w},${b.h}`; }).join("|");
  const grid = useRef<HTMLDivElement>(null);
  const sizes = useRef(new Map<string, [number, number, number, number]>());
  useLayoutEffect(() => {
    // un élément qui grandit pour combler une place libérée se découvre depuis son ancienne taille, sans se déformer
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, [number, number, number, number]>();
    for (const el of Array.from(grid.current?.children ?? []) as HTMLElement[]) {
      const now: [number, number, number, number] = [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight];
      const before = sizes.current.get(el.dataset.id ?? "");
      next.set(el.dataset.id ?? "", now);
      if (!before || calm || el.classList.contains("gone") || now[2] * now[3] <= before[2] * before[3]) continue;
      const [l, t, w, h] = now;
      const inset = `inset(${before[1] - t}px ${l + w - before[0] - before[2]}px ${t + h - before[1] - before[3]}px ${before[0] - l}px round 14px)`;
      el.animate([{ clipPath: inset }, { clipPath: "inset(0px 0px 0px 0px round 14px)" }], { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    }
    sizes.current = next;
  }, [key]);
  return (
    <div class="grid" ref={grid} style={{ "--cols": page.cols * 2, "--rows": page.rows * 2 }}>
      {page.widgets.map((w) => <Tile key={w.id} w={w} box={boxes.get(w.id)} />)}
    </div>
  );
}

/** Applique la couleur d'accent: celle des réglages, ou celle qu'une extension impose (la pochette en cours). */
export function useTheme(d: DeckConfig | null) {
  const tint = editing.value ? null : ambient.value;
  useEffect(() => {
    if (d) document.documentElement.style.setProperty("--accent-raw", tint ?? d.theme.accent);
  }, [d?.theme.accent, tint]);
}

function useIdle(seconds: number, enabled: boolean) {
  const [dim, setDim] = useState(false);
  const dimmed = useRef(false);
  dimmed.current = dim;
  useEffect(() => {
    if (!enabled || !seconds) return setDim(false);
    let timer = window.setTimeout(() => setDim(true), seconds * 1000);
    const touch = (e: Event) => {
      clearTimeout(timer);
      timer = window.setTimeout(() => setDim(true), seconds * 1000);
      if (dimmed.current) {
        // le premier toucher ne fait que réveiller l'écran
        e.stopPropagation();
        e.preventDefault();
        setDim(false);
      }
    };
    window.addEventListener("pointerdown", touch, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", touch, true);
    };
  }, [seconds, enabled]);
  return dim;
}

function Banner() {
  const current = banner.value;
  const approvalId = current?.approval_id;
  const approval = approvalId && state.value.agents_approvals?.[approvalId];
  const last = useRef(current);
  if (current) last.current = current;
  // une demande qui attend une réponse reste affichée bien plus longtemps
  const seconds = current?.sticky ? 45 : Number(state.value.notifications?.seconds) || 6;
  useEffect(() => {
    if (!current) return;
    const id = setTimeout(() => (banner.value = null), seconds * 1000);
    return () => clearTimeout(id);
  }, [current]);
  const n = last.current;
  // on l'enlève en le touchant, ou en le balayant vers le côté ou vers le haut
  const drag = useRef<{ x: number; y: number } | null>(null);
  const slide = (el: HTMLElement, dx: number, dy: number) => {
    el.style.transition = dx || dy ? "none" : "";
    el.style.transform = dx || dy ? `translate(${dx}px, ${Math.min(0, dy)}px)` : "";
    el.style.opacity = dx || dy ? String(Math.max(0.2, 1 - Math.hypot(dx, Math.min(0, dy)) / 220)) : "";
  };
  if (approvalId && current) return approval ? (
    <section class="banner banner-approval show" data-noswipe aria-label={t("hub.permission_request")}>
      <span class="banner-app">{current.app} · {approval.project}</span>
      <strong class="banner-title">{t("hub.permission_needed")}</strong>
      <button type="button" class="banner-close" aria-label={t("hub.hide_banner")}
        onClick={() => (banner.value = null)}><Icon name="x" size={18} /></button>
      <Approval key={approvalId} id={approvalId} />
    </section>
  ) : null;
  return (
    <button class={`banner${current ? " show" : ""}${n?.sticky ? " sticky" : ""}`} aria-live="polite" tabIndex={current ? 0 : -1}
      aria-hidden={!current} data-noswipe
      onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => drag.current && slide(e.currentTarget, e.clientX - drag.current.x, e.clientY - drag.current.y)}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        slide(e.currentTarget, 0, 0);
        if (d && (Math.abs(e.clientX - d.x) > 60 || d.y - e.clientY > 30 || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8)) banner.value = null;
      }}
      onPointerCancel={(e) => { drag.current = null; slide(e.currentTarget, 0, 0); }}
      onClick={(e) => e.detail === 0 && (banner.value = null) /* clavier */}>
      {n && (
        <>
          <span class="banner-app">{n.app}</span>
          <span class="banner-title">{n.title}</span>
          {n.body && <span class="banner-body">{n.body}</span>}
        </>
      )}
    </button>
  );
}

/** Vue en grand: un widget l'ouvre par-dessus les pages (lecteur, prévisions, détail d'une session). */
function SheetLayer() {
  const current = sheet.value;
  const last = useRef(current);
  if (current) last.current = current;
  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeSheet();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current]);
  const shown = last.current;
  const Component = shown?.component;
  return (
    <div class={`sheet${current ? " show" : ""}`} role="dialog" aria-modal="true" aria-hidden={!current} inert={!current} data-noswipe>
      {Component && <Component {...shown!.props} close={closeSheet} />}
      <button class="sheet-close" aria-label={t("editor.close")} onClick={closeSheet}>
        <Icon name="x" size={24} />
      </button>
    </div>
  );
}

export function Deck() {
  const d = deck.value;
  const track = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number; on: boolean } | null>(null);
  useTheme(d);
  const dim = useIdle(d?.idle.seconds ?? 0, !editing.value);
  if (!d) return <div class="boot">{t("hub.connecting_to_pc")}</div>;

  const count = d.pages.length;
  const index = Math.min(pageIndex.value, count - 1);
  const shift = (dx: number, animate: boolean) => {
    const el = track.current;
    if (!el) return;
    el.style.transition = animate ? "" : "none";
    el.style.transform = `translateX(calc(${-index * 100}% + ${dx}px))`;
  };

  return (
    <div class="deck">
      <nav class="rail" aria-label={t("editor.pages")}>
        {d.pages.map((p, i) => (
          <button key={p.id} class={`rail-btn${i === index ? " on" : ""}`} aria-label={p.name} aria-current={i === index ? "page" : undefined}
            onClick={() => goToPage(i)}>
            <Icon name={p.icon} size={24} />
          </button>
        ))}
        {!online.value && (
          <span class="rail-off" title={t("hub.lost_connection_to_pc")}>
            <Icon name="alert" size={20} />
          </span>
        )}
      </nav>
      <main
        class="pages"
        onPointerDown={(e) => {
          if (!(e.target as HTMLElement).closest("[data-noswipe]")) swipe.current = { x: e.clientX, y: e.clientY, on: false };
        }}
        onPointerMove={(e) => {
          const s = swipe.current;
          if (!s) return;
          const dx = e.clientX - s.x, dy = e.clientY - s.y;
          if (!s.on && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.5) s.on = true;
          // aux extrémités la page résiste au lieu de suivre
          if (s.on) shift((index === 0 && dx > 0) || (index === count - 1 && dx < 0) ? dx / 4 : dx, false);
        }}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s?.on) return;
          const dx = e.clientX - s.x;
          shift(0, true);
          if (Math.abs(dx) > 70) goToPage(Math.min(count - 1, Math.max(0, index + (dx < 0 ? 1 : -1))));
        }}
        onPointerCancel={() => {
          swipe.current = null;
          shift(0, true);
        }}
      >
        <div class="track" ref={track} style={{ transform: `translateX(${-index * 100}%)` }}>
          {d.pages.map((p, i) => (
            <section key={p.id} class="page" aria-label={p.name} aria-hidden={i !== index} inert={i !== index || Boolean(sheet.value)}>
              <PageGrid page={p} />
            </section>
          ))}
        </div>
      </main>
      <SheetLayer />
      <Banner />
      <div class={`toast${toast.value ? " show" : ""}`} role="status">{toast.value}</div>
      <div class={`dim${dim ? " on" : ""}`} style={{ opacity: dim ? 1 - (d.idle.level ?? 0.2) : 0 }} />
      <LinkLayer />
    </div>
  );
}

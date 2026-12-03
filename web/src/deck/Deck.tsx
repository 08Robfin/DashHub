// L'écran: rail de pages à gauche, pages qui suivent le doigt, vues en grand, veille, bandeau de notification.
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { test } from "../core/logic";
import { widgetFor } from "../core/registry";
import { Approval } from "../widgets/Approval";
import { LinkLayer } from "./Link";
import {
  ambient, banner, closeSheet, deck, editing, goToPage, online, pageIndex, sheet, state, toast,
  type Deck as DeckConfig, type Page, type Widget,
} from "../core/store";

export function place(w: Widget) {
  return { gridColumn: `${w.x + 1} / span ${w.w}`, gridRow: `${w.y + 1} / span ${w.h}` };
}

/** Un widget peut n'apparaître que quand une variable le demande (« Quitter le vocal » seulement en vocal). */
export function isShown(w: Widget) {
  const rule = w.showWhen;
  return !rule?.path || test(state.value, rule.path, rule.op ?? "true", rule.value);
}

export function Tile({ w }: { w: Widget }) {
  const Component = widgetFor(w.type);
  const shown = isShown(w);
  return (
    <div class={`tile${shown ? "" : " gone"}`} data-type={w.type} data-id={w.id} inert={!shown}
      style={{ ...place(w), ...(w.bg ? { background: w.bg } : {}) }}>
      {Component ? (
        <Component w={w} />
      ) : (
        <div class="missing">
          <Icon name="alert" size={22} />
          <span>{t("Extension désactivée")}</span>
        </div>
      )}
    </div>
  );
}

export function PageGrid({ page }: { page: Page }) {
  return (
    <div class="grid" style={{ "--cols": page.cols * 2, "--rows": page.rows * 2 }}>
      {page.widgets.map((w) => <Tile key={w.id} w={w} />)}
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
    <section class="banner banner-approval show" data-noswipe aria-label={t("Demande de permission")}>
      <span class="banner-app">{current.app} · {approval.project}</span>
      <strong class="banner-title">{t("Permission demandée")}</strong>
      <button type="button" class="banner-close" aria-label={t("Masquer le bandeau")}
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
      <button class="sheet-close" aria-label={t("Fermer")} onClick={closeSheet}>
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
  if (!d) return <div class="boot">{t("Connexion au PC…")}</div>;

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
      <nav class="rail" aria-label={t("Pages")}>
        {d.pages.map((p, i) => (
          <button key={p.id} class={`rail-btn${i === index ? " on" : ""}`} aria-label={p.name} aria-current={i === index ? "page" : undefined}
            onClick={() => goToPage(i)}>
            <Icon name={p.icon} size={24} />
          </button>
        ))}
        {!online.value && (
          <span class="rail-off" title={t("Connexion au PC perdue")}>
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

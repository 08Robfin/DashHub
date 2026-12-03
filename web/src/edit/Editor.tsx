// Éditeur: bibliothèque à gauche, aperçu du Hub au centre, réglages de la sélection à droite.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { allWidgets, BACKGROUND, SHOW_WHEN, TEXT_SIZE, widgetFor } from "../core/registry";
import { actionMeta, deck, pageIndex, plugins, say, toast, type Field, type Page, type Widget } from "../core/store";
import { isShown, place, tileStyle, useTheme } from "../deck/Deck";
import { Automations } from "./Automations";
import { Connection } from "./Connection";
import { Gestures, States } from "./Logic";
import { Extensions, QuickSettings } from "./Extensions";
import { Fields } from "./Fields";
import { Library } from "./Library";
import {
  addPage, currentPage, dialog, duplicateWidget, findWidget, fits, movePage, mutate, patchWidget,
  removePage, removeWidget, saving, selected,
} from "./model";
import { ColorPop, Modal, Track } from "./ui";

const HUB = { w: 1024, h: 600 };
const SIZES: [number, number][] = [[1, 4], [2, 2], [4, 2], [2, 4], [4, 4], [8, 4], [2, 6]];
const units = (n: number) => (n / 2).toLocaleString(locale());

/** Ouvre une fenêtre. Si une fenêtre fermée était restée en mémoire, elle est d'abord retirée pour repartir propre. */
function openDialog(name: "plugins" | "settings" | "automations") {
  dialog.value = null;
  queueMicrotask(() => (dialog.value = name));
}

/** Bords et coins par lesquels on redimensionne: quel côté bouge (gauche, haut, droite, bas). */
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

  /** edge absent: on déplace le widget. Sinon on tire le bord ou le coin nommé. */
  const begin = (e: PointerEvent, w: Widget, edge?: string) => {
    e.stopPropagation();
    e.preventDefault();
    selected.value = w.id;
    const rect = grid.current!.getBoundingClientRect();
    const stepX = (rect.width + 8 * scale) / (page.cols * 2), stepY = (rect.height + 8 * scale) / (page.rows * 2);
    const from = { x: e.clientX, y: e.clientY };
    const [l, u, r, b] = edge ? EDGES[edge] : [0, 0, 0, 0];
    const onMove = (ev: PointerEvent) => {
      const dx = Math.round((ev.clientX - from.x) / stepX), dy = Math.round((ev.clientY - from.y) / stepY);
      let box = { x: w.x + dx, y: w.y + dy, w: w.w, h: w.h };
      if (edge) {
        // le bord opposé reste en place: on borne le déplacement pour garder au moins un demi-bouton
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
      else if (g && !g.ok) say(t("Cet emplacement est pris ou sort de la page."));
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
                  <div key={w.id} role="button" tabIndex={0} aria-label={t("{name}, {w} sur {h}", { name: w.label || w.type, w: units(w.w), h: units(w.h) })}
                    class={`tile ed-tile${selected.value === w.id ? " sel" : ""}${g && !g.ok ? " bad" : ""}${g ? " moving" : ""}${isShown(w) ? "" : " cond-off"}`}
                    style={{ ...place({ ...w, ...(g ?? {}) }), ...tileStyle(w) }}
                    onPointerDown={(e) => begin(e, w)}
                    onFocus={() => (selected.value = w.id)}>
                    <div class="ed-inner">
                      {Component ? <Component w={w} /> : <div class="missing"><Icon name="alert" size={22} /><span>{t("Extension désactivée")}</span></div>}
                    </div>
                    {Object.keys(EDGES).map((edge) => <span key={edge} class={`ed-edge ed-${edge}`} onPointerDown={(e) => begin(e, w, edge)} />)}
                    {g && <span class="ed-size">{units(g.w)} × {units(g.h)}</span>}
                  </div>
                );
              })}
              {!page.widgets.length && <p class="ed-blank">{t("Cette page est vide. Choisis un élément dans la bibliothèque, à gauche.")}</p>}
            </div>
          </div>
        </div>
      </div>
      <p class="stage-note">{t("Glisse un élément pour le déplacer. Tire un bord ou un coin pour changer sa taille.")}</p>
    </div>
  );
}

// ---------- Réglages de la sélection ----------

const APPEARANCE = new Set(["icon", "iconOn", "iconSize", "showLabel", "bg", "bgOn", "size", "align", "direction", "showValue", "compact", "seek", "hours", "design", "textSize"]);
const BEHAVIOUR = new Set(["actions", "holdActions", "holdTime", "doubleActions", "rules", "cycle", "expand"]);
// sur un bouton, ces champs ont leur propre présentation: les gestes en onglets, les états avec leur aperçu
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
      <button type="button" class="mini" aria-label={t("Diminuer {label}", { label })} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" size={14} /></button>
      <output>{text ?? units(value)}</output>
      <button type="button" class="mini" aria-label={t("Augmenter {label}", { label })} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" size={14} /></button>
    </div>
  );
}

function WidgetPanel({ page, w }: { page: Page; w: Widget }) {
  const meta = allWidgets().find((m) => m.type === w.type);
  // le widget Texte a déjà sa propre taille
  const fields: Field[] = [...(meta?.fields ?? []), ...(w.type === "text" ? [] : [TEXT_SIZE]), BACKGROUND];
  // les réglages utiles de l'extension du widget sont proposés ici, sans passer par la fenêtre Extensions
  const owner = plugins.value.find((p) => p.id === w.type.split(".")[0] && p.settings?.some((f) => f.quick));
  const groups: [string, Field[]][] = [
    [t("Contenu"), fields.filter((f) => !APPEARANCE.has(f.key) && !BEHAVIOUR.has(f.key))],
    [t("Comportement"), fields.filter((f) => BEHAVIOUR.has(f.key) && !(w.type === "button" && BUTTON_LOGIC.has(f.key)))],
    [t("Apparence"), fields.filter((f) => APPEARANCE.has(f.key))],
  ];
  // sous le nom: ce que fait le bouton, plutôt que son type
  const what = w.type === "button" ? actionMeta.value.get(w.actions?.[0]?.do)?.label ?? t("Bouton") : meta?.label ?? t("Extension désactivée");
  const tryBox = (patch: Partial<Widget>) => {
    const box = { x: w.x, y: w.y, w: w.w, h: w.h, ...patch };
    if (fits(page, box, w.id)) patchWidget(w.id, patch);
    else say(t("Pas assez de place à cet endroit."));
  };
  return (
    <>
      <header class="insp-head">
        <span class="lib-icon"><Icon name={w.icon || meta?.icon || "alert"} size={20} /></span>
        <span class="lib-text"><span>{w.label || meta?.label || w.type}</span><span class="lib-hint">{what}</span></span>
        <button type="button" class="mini" title={t("Dupliquer (Ctrl+D)")} aria-label={t("Dupliquer")} onClick={() => duplicateWidget(w.id)}><Icon name="copy" size={16} /></button>
        <button type="button" class="mini danger" title={t("Supprimer (Suppr)")} aria-label={t("Supprimer")} onClick={() => removeWidget(w.id)}><Icon name="trash" size={16} /></button>
      </header>
      {groups.map(([title, list], i) => w.type === "button" && i === 1 ? (
        <>
          <Section key={title} title={title}>
            <Gestures w={w} onChange={(patch) => patchWidget(w.id, patch)} />
            {list.length > 0 && <Fields fields={list} values={w} onChange={(patch) => patchWidget(w.id, patch)} />}
          </Section>
          <Section key="states" title={t("États")} closed={!w.rules?.length}>
            <States w={w} onChange={(patch) => patchWidget(w.id, patch)} />
          </Section>
        </>
      ) : list.length > 0 && (
        <Section key={title} title={title}>
          <Fields fields={list} values={w} onChange={(patch) => patchWidget(w.id, patch)} />
        </Section>
      ))}
      {owner && (
        <Section title={t("Réglages de {name}", { name: owner.name })}>
          <QuickSettings p={owner} />
          <span class="hint">{t("Ces réglages valent pour toute l'extension, pas seulement pour cet élément.")}</span>
        </Section>
      )}
      <Section title={t("Affichage conditionnel")} closed={!w.showWhen?.path}>
        <Fields fields={[SHOW_WHEN]} values={w} onChange={(patch) => patchWidget(w.id, patch)} />
        <span class="hint">{t("Quand il est masqué sur le Hub, un voisin de même hauteur (à gauche ou à droite) ou de même largeur (au-dessus ou en dessous) prend sa place.")}</span>
      </Section>
      <Section title={t("Taille et position")}>
        <span class="chips">
          {SIZES.map(([sw, sh]) => (
            <button type="button" key={`${sw}-${sh}`} class={`chip${w.w === sw && w.h === sh ? " on" : ""}`} onClick={() => tryBox({ w: sw, h: sh })}>
              {units(sw)} × {units(sh)}
            </button>
          ))}
        </span>
        <div class="steppers">
          <Stepper label={t("Largeur")} value={w.w} min={1} max={page.cols * 2 - w.x} onChange={(v) => tryBox({ w: v })} />
          <Stepper label={t("Hauteur")} value={w.h} min={1} max={page.rows * 2 - w.y} onChange={(v) => tryBox({ h: v })} />
          <Stepper label={t("Colonne")} value={w.x} min={0} max={page.cols * 2 - w.w} onChange={(v) => tryBox({ x: v })} />
          <Stepper label={t("Ligne")} value={w.y} min={0} max={page.rows * 2 - w.h} onChange={(v) => tryBox({ y: v })} />
        </div>
        <span class="hint">{t("L'unité est le bouton. 0,5 correspond à un demi-bouton.")}</span>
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
    if (page.widgets.some((w) => w.x + w.w > next.cols * 2 || w.y + w.h > next.rows * 2)) return say(t("Des éléments dépasseraient. Déplace-les d'abord."));
    set(next);
  };
  return (
    <>
      <header class="insp-head">
        <span class="lib-icon"><Icon name={page.icon} size={20} /></span>
        <span class="lib-text"><span>{page.name}</span><span class="lib-hint">{page.widgets.length > 1 ? t("Page, {n} éléments", { n: page.widgets.length }) : t("Page, {n} élément", { n: page.widgets.length })}</span></span>
      </header>
      <Section title={t("Page")}>
        <Fields fields={[{ key: "name", label: t("Nom"), kind: "text" }, { key: "icon", label: t("Icône dans le rail"), kind: "icon" }]} values={page} onChange={set} />
      </Section>
      <Section title={t("Grille")}>
        <div class="steppers">
          <Stepper label={t("Colonnes")} value={page.cols} min={2} max={12} text={String(page.cols)} onChange={(v) => resize({ cols: v })} />
          <Stepper label={t("Lignes")} value={page.rows} min={2} max={8} text={String(page.rows)} onChange={(v) => resize({ rows: v })} />
        </div>
        <span class="hint">{t("Le nombre de boutons en largeur et en hauteur. Moins il y en a, plus ils sont gros.")}</span>
      </Section>
      <Section title={t("Ordre et suppression")}>
        <div class="row wrap">
          <button type="button" class="btn" disabled={index === 0} onClick={() => movePage(index, -1)}><Icon name="chevron-left" size={14} />{t("Avancer")}</button>
          <button type="button" class="btn" disabled={index === count - 1} onClick={() => movePage(index, 1)}>{t("Reculer")}<Icon name="chevron-right" size={14} /></button>
          <button type="button" class="btn danger" disabled={count < 2} onClick={() => (confirm ? removePage(index) : setConfirm(true))}>
            <Icon name="trash" size={14} />{confirm ? t("Confirmer") : t("Supprimer la page")}
          </button>
        </div>
      </Section>
      <p class="empty">{t("Clique un élément sur l'aperçu pour le régler.")}</p>
    </>
  );
}

// ---------- Fenêtres: extensions et réglages ----------

function SettingsBody() {
  const d = deck.value!;
  const presets = ["#6b1a22", "#6b3413", "#5c4a12", "#1c5133", "#145055", "#1c3f6e", "#2f2f7a", "#4c2470", "#6b1d4d"];
  return (
    <div class="fields">
      <div class="field">
        <span class="label">{t("Couleur d'accent")}</span>
        <span class="swatches">
          {presets.map((c) => (
            <button type="button" key={c} class={`swatch${d.theme.accent === c ? " on" : ""}`} style={{ background: c }} aria-label={t("Couleur {c}", { c })}
              aria-pressed={d.theme.accent === c} onClick={() => mutate((x) => (x.theme.accent = c))} />
          ))}
          <ColorPop value={presets.includes(d.theme.accent) ? "" : d.theme.accent} active={!presets.includes(d.theme.accent)} label={t("Autre couleur d'accent")}
            lightness={[0.3, 0.42]} chroma={0.12} onChange={(c) => c && mutate((x) => (x.theme.accent = c))} />
        </span>
        <span class="hint">{t("DashHub assombrit les couleurs claires, pour que l'écran reste doux la nuit et le texte lisible.")}</span>
      </div>
      <div class="field">
        <label class="label" for="idle-s">{t("Mise en veille après, en secondes (0 pour jamais)")}</label>
        <input id="idle-s" type="number" min={0} value={d.idle.seconds} onInput={(e) => mutate((x) => (x.idle.seconds = Math.max(0, Number(e.currentTarget.value) || 0)))} />
      </div>
      <div class="field">
        <span class="label">{t("Luminosité en veille: {n} %", { n: Math.round(d.idle.level * 100) })}</span>
        <Track label={t("Luminosité en veille")} value={d.idle.level} min={0} max={0.8} step={0.05} onChange={(v) => mutate((x) => (x.idle.level = Math.round(v * 20) / 20))} />
      </div>
      <span class="hint">{t("Pour teinter l'écran selon la pochette, clique sur le lecteur dans l'aperçu.")}</span>
      <Connection />
    </div>
  );
}

export function Editor() {
  const d = deck.value;
  useTheme(d);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, dialog, [popover]") || !selected.value) return;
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

  document.title = t("DashHub, éditeur");
  if (!d) return <div class="boot">{t("Chargement de la configuration…")}</div>;
  const page = currentPage()!;
  const widget = findWidget(d, selected.value);
  const status = { saved: t("Enregistré"), saving: t("Enregistrement…"), error: t("Non enregistré") }[saving.value];

  return (
    <div class="ed">
      <header class="ed-top">
        <span class="brand">DashHub</span>
        <nav class="pagetabs" aria-label={t("Pages")}>
          {d.pages.map((p, i) => (
            <button type="button" key={p.id} class={`pagetab${i === pageIndex.value ? " on" : ""}`} aria-current={i === pageIndex.value ? "page" : undefined}
              onClick={() => { pageIndex.value = i; selected.value = null; }}>
              <Icon name={p.icon} size={16} /><span>{p.name}</span>
            </button>
          ))}
          <button type="button" class="pagetab add" aria-label={t("Nouvelle page")} title={t("Nouvelle page")} onClick={addPage}><Icon name="plus" size={16} /></button>
        </nav>
        <span class={`save ${saving.value}`}><span class="save-dot" />{status}</span>
        <button type="button" class="btn" onClick={() => openDialog("automations")}><Icon name="bolt" size={16} />{t("Automatisations")}</button>
        <button type="button" class="btn" onClick={() => openDialog("plugins")}><Icon name="puzzle" size={16} />{t("Extensions")}</button>
        <button type="button" class="btn" onClick={() => openDialog("settings")}><Icon name="settings" size={16} />{t("Réglages")}</button>
      </header>

      <Library />
      <Stage page={page} />

      <aside class="ed-right" aria-label={t("Réglages de la sélection")}>
        {widget ? <WidgetPanel key={widget.id} page={page} w={widget} /> : <PagePanel page={page} />}
      </aside>

      {dialog.value === "plugins" && (
        <Extensions onClose={() => (dialog.value = null)} />
      )}
      {dialog.value === "automations" && <Automations onClose={() => (dialog.value = null)} />}
      {dialog.value === "settings" && (
        <Modal title={t("Réglages")} onClose={() => (dialog.value = null)}><SettingsBody /></Modal>
      )}
      <div class={`toast${toast.value ? " show" : ""}`} role="status">{toast.value}</div>
    </div>
  );
}

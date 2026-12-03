// Briques de l'éditeur: liste de choix, fenêtre modale, interrupteur, réglette, choix de couleur.
import type { ComponentChildren } from "preact";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";

export type Option = { value: string; label: string; group?: string; icon?: string; hint?: string };

type SelectProps = {
  value: string; options: Option[]; onChange: (value: string) => void;
  placeholder?: string; label?: string; id?: string;
  /** Champ de recherche. Activé d'office au-delà de huit choix. */
  search?: boolean;
  /** Permet de valider un texte libre qui n'est pas dans la liste. */
  custom?: boolean;
  /** Bouton d'ajout: n'affiche jamais de valeur choisie. */
  adder?: boolean;
  loading?: boolean;
};

/** Décale le panneau ouvert, horizontalement, pour qu'il ne sorte pas de l'écran. */
function keepOnScreen(el: HTMLElement) {
  const edge = 12;
  el.style.setProperty("--shift", "0px");
  const r = el.getBoundingClientRect();
  const shift = r.right > innerWidth - edge ? innerWidth - edge - r.right : r.left < edge ? edge - r.left : 0;
  if (shift) el.style.setProperty("--shift", `${Math.round(shift)}px`);
}

/** Liste de choix maison: recherche, groupes, icônes, flèches du clavier. Le panneau s'ouvre au-dessus de tout, ancré à son bouton. */
export function Select(props: SelectProps) {
  const { value, options, onChange } = props;
  const uid = useId().replace(/[^a-z0-9]/gi, "");
  const pop = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const searchable = props.search ?? (props.custom || options.length > 8);
  const current = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => `${o.label} ${o.group ?? ""} ${o.value}`.toLowerCase().includes(q)) : options;
  }, [options, query]);
  const extra = props.custom && query.trim() && !options.some((o) => o.value === query.trim()) ? query.trim() : null;

  const pick = (v: string) => {
    onChange(v);
    pop.current?.hidePopover();
  };
  useEffect(() => {
    // à l'ouverture: on part du choix en cours, et la recherche prend le clavier
    setActive(Math.max(0, shown.findIndex((o) => o.value === value)));
    if (open) search.current?.focus();
  }, [open]);
  useEffect(() => setActive(0), [query]);
  // la largeur suit le contenu (la recherche la fait varier): on revérifie qu'elle tient dans l'écran
  useLayoutEffect(() => {
    if (open && pop.current) keepOnScreen(pop.current);
  }, [open, shown]);
  useEffect(() => {
    list.current?.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  let lastGroup: string | undefined;
  return (
    <div class="select" onKeyDown={(e) => {
      if (!open) return;
      if (e.key === "ArrowDown") { e.preventDefault(); setActive(Math.min(active + 1, shown.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
      else if (e.key === "Enter") { e.preventDefault(); if (shown[active]) pick(shown[active].value); else if (extra) pick(extra); }
    }}>
      <button type="button" id={props.id} class={`select-btn${props.adder ? " adder" : ""}`} aria-haspopup="listbox" aria-expanded={open}
        aria-label={props.label} popovertarget={`pop-${uid}`} style={{ anchorName: `--sel-${uid}` }}>
        {props.adder ? <Icon name="plus" size={16} /> : current?.icon && <Icon name={current.icon} size={16} />}
        <span class={`select-text${current || props.adder ? "" : " none"}`}>
          {props.adder ? props.placeholder : current?.label ?? (value || props.placeholder || t("editor.choose"))}
        </span>
        {!props.adder && <Icon name="chevron-down" size={14} />}
      </button>
      <div ref={pop} id={`pop-${uid}`} popover="auto" class="select-pop fit" style={{ positionAnchor: `--sel-${uid}` }}
        onToggle={(e) => {
          const on = e.newState === "open";
          setOpen(on);
          if (!on) setQuery("");
        }}>
        {open && searchable && (
          <input ref={search} class="select-search" placeholder={props.custom ? t("editor.search_or_type") : t("editor.search")} value={query}
            aria-label={t("editor.search_the_list")} onInput={(e) => setQuery(e.currentTarget.value)} />
        )}
        {open && (
          <div class="select-list" role="listbox" ref={list}>
            {props.loading && <p class="select-empty">{t("editor.loading")}</p>}
            {shown.map((o, i) => {
              const head = o.group !== lastGroup ? o.group : undefined;
              lastGroup = o.group;
              return (
                <>
                  {head && <p class="select-group" key={`g-${head}`}>{head}</p>}
                  <button type="button" key={o.value} role="option" aria-selected={o.value === value} tabIndex={-1}
                    class={`select-opt${i === active ? " active" : ""}${o.value === value ? " on" : ""}`}
                    onPointerMove={() => i !== active && setActive(i)} onClick={() => pick(o.value)}>
                    {o.icon && <Icon name={o.icon} size={16} />}
                    <span class="select-text">{o.label}</span>
                    {o.hint && <span class="select-hint">{o.hint}</span>}
                  </button>
                </>
              );
            })}
            {extra && (
              <button type="button" class="select-opt" tabIndex={-1} onClick={() => pick(extra)}>
                <Icon name="plus" size={16} /><span class="select-text">{t("editor.use_value", { value: extra })}</span>
              </button>
            )}
            {!props.loading && !shown.length && !extra && <p class="select-empty">{t("editor.nothing_matches")}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Fenêtre modale. Se ferme avec Échap, la croix ou un clic en dehors. */
export function Modal(props: { title: string; onClose: () => void; wide?: boolean; children: ComponentChildren; footer?: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  // ouverture dès le montage, sans attendre le prochain affichage: le clic répond tout de suite
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.open) return;
    try {
      el.showModal();
    } catch {
      el.setAttribute("open", ""); // secours si le navigateur refuse la fenêtre modale
    }
  }, []);
  return (
    <dialog ref={ref} class={`modal${props.wide ? " wide" : ""}`} aria-label={props.title} onClose={props.onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close() /* clic sur le fond */}>
      <header class="modal-head">
        <h2>{props.title}</h2>
        <button type="button" class="mini" aria-label={t("editor.close")} onClick={() => ref.current?.close()}><Icon name="x" size={16} /></button>
      </header>
      <div class="modal-body">{props.children}</div>
      {props.footer && <footer class="modal-foot">{props.footer}</footer>}
    </dialog>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label class="switch">
      <input type="checkbox" checked={checked} aria-label={label} disabled={disabled} onChange={(e) => onChange(e.currentTarget.checked)} />
      <span />
    </label>
  );
}

type TrackProps = { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; background?: string };

/** Réglette: on clique ou on glisse, et les flèches du clavier ajustent. Avec background, c'est une bande de couleur. */
export function Track({ value, min, max, step = (max - min) / 20, onChange, label, background }: TrackProps) {
  const at = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return min + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (max - min);
  };
  const ratio = `${((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100}%`;
  return (
    <div class={`ed-track${background ? " strip" : ""}`} role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100} style={background ? { background } : undefined}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onChange(at(e)); }}
      onPointerMove={(e) => e.buttons === 1 && onChange(at(e))}
      onKeyDown={(e) => {
        const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (dir) { e.preventDefault(); onChange(Math.min(max, Math.max(min, value + dir * step))); }
      }}>
      {!background && <span class="track-fill" style={{ width: ratio }} />}
      <span class="track-thumb" style={{ left: ratio }} />
    </div>
  );
}

type ColorProps = { value: string; onChange: (v: string) => void; lightness: [number, number]; chroma: number; active: boolean; label: string };

/** Couleur libre: une teinte et une luminosité, bornées pour rester dans les tons sombres du thème. */
export function ColorPop({ value, onChange, lightness, chroma, active, label }: ColorProps) {
  const uid = useId().replace(/[^a-z0-9]/gi, "");
  const parsed = /oklch\(([\d.]+) [\d.]+ ([\d.]+)\)/.exec(value);
  const [l, setL] = useState(parsed ? Number(parsed[1]) : (lightness[0] + lightness[1]) / 2);
  const [h, setH] = useState(parsed ? Number(parsed[2]) : 20);
  const [text, setText] = useState(value);
  const emit = (nl: number, nh: number) => {
    setL(nl);
    setH(nh);
    const next = `oklch(${nl.toFixed(3)} ${chroma} ${Math.round(nh)})`;
    setText(next);
    onChange(next);
  };
  return (
    <>
      <button type="button" class={`swatch pick${active ? " on" : ""}`} title={label} aria-label={label} popovertarget={`col-${uid}`}
        style={{ anchorName: `--col-${uid}`, ...(active ? { background: value } : {}) }}>
        {!active && <Icon name="plus" size={14} />}
      </button>
      <div id={`col-${uid}`} popover="auto" class="select-pop color-pop" style={{ positionAnchor: `--col-${uid}` }}>
        <span class="label">{t("editor.hue")}</span>
        <Track label={t("editor.hue")} value={h} min={0} max={360} step={6} onChange={(v) => emit(l, v)}
          background={`linear-gradient(to right in oklch longer hue, oklch(${l} ${chroma} 0), oklch(${l} ${chroma} 360))`} />
        <span class="label">{t("editor.brightness")}</span>
        <Track label={t("editor.brightness")} value={l} min={lightness[0]} max={lightness[1]} step={0.01} onChange={(v) => emit(v, h)}
          background={`linear-gradient(to right, oklch(${lightness[0]} ${chroma} ${h}), oklch(${lightness[1]} ${chroma} ${h}))`} />
        <span class="label">{t("editor.or_a_color_code")}</span>
        <input value={text} placeholder="#2a1618" aria-label={t("editor.color_code")} onInput={(e) => {
          // on n'applique que quand le code est une vraie couleur: sinon l'écran changerait à chaque lettre tapée
          const v = e.currentTarget.value.trim();
          setText(v);
          if (CSS.supports("color", v)) onChange(v);
        }} />
      </div>
    </>
  );
}

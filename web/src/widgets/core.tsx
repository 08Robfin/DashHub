// Widgets du noyau: bouton, curseur, horloge, minuteur, valeur, jauge, graphique, texte, charge du PC.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { lookup, render, resolve, test, testAll } from "../core/logic";
import { registerWidget, type WidgetProps } from "../core/registry";
import { actionMeta, api, controlMeta, editing, say, send, state, type Rule } from "../core/store";
import { chosen, DEFAULT_METRICS } from "./measures";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const HOLD_MS = 600; // durée par défaut de l'appui long, réglable par bouton (holdTime, en secondes)
const DOUBLE_MS = 250; // attente d'un second appui, seulement quand le bouton a un double appui

/** Braise: un halo d'accent qui part du point touché. */
export function ember(el: HTMLElement, e: PointerEvent) {
  const glow = el.querySelector<HTMLElement>(".ember");
  if (!glow || calm()) return;
  const r = el.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  glow.animate(
    [
      { clipPath: `circle(0px at ${x}px ${y}px)`, opacity: 1 },
      { clipPath: `circle(${Math.hypot(r.width, r.height)}px at ${x}px ${y}px)`, opacity: 0 },
    ],
    { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
  );
}

/** Rebond de la touche quand elle part: un léger creux, puis un dépassement qui revient. Plus marqué quand l'appui long aboutit. */
function pop(el: HTMLElement, strong = false) {
  if (calm()) return;
  el.animate(
    [{ transform: "scale(0.94)" }, { transform: `scale(${strong ? 1.07 : 1.035})`, offset: 0.5 }, { transform: "scale(1)" }],
    { duration: strong ? 460 : 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}

type KeyProps = {
  active?: boolean; background?: string; label: string; class?: string; holdMs?: number;
  onPress: () => void; onHold?: () => void; onDouble?: () => void; children: ComponentChildren;
};

/** Touche pressable. Le toucher ne compte pas si le doigt a glissé (changement de page). Un appui long lance onHold,
 * jamais onPress. Avec onDouble, l'appui court attend DOUBLE_MS un second appui avant de partir. */
export function Key(props: KeyProps) {
  const start = useRef<{ x: number; y: number; held: boolean } | null>(null);
  const timer = useRef(0);
  const pending = useRef(0);
  const ring = useRef<HTMLSpanElement>(null);
  const sweep = useRef<Animation | null>(null);
  const holdMs = Math.min(Math.max(props.holdMs ?? HOLD_MS, 200), 5000);
  useEffect(() => () => clearTimeout(pending.current), []);
  const tap = () => {
    if (!props.onDouble) return props.onPress();
    if (pending.current) {
      clearTimeout(pending.current);
      pending.current = 0;
      return props.onDouble();
    }
    pending.current = window.setTimeout(() => {
      pending.current = 0;
      props.onPress();
    }, DOUBLE_MS);
  };
  const stop = (el: HTMLElement) => {
    clearTimeout(timer.current);
    sweep.current?.cancel();
    sweep.current = null;
    el.classList.remove("down");
    const s = start.current;
    start.current = null;
    return s;
  };
  return (
    <button
      class={`key${props.active ? " on" : ""} ${props.class ?? ""}`}
      style={props.background ? { background: props.background } : undefined}
      aria-label={props.label}
      aria-pressed={props.active}
      onPointerDown={(e) => {
        if (editing.value) return;
        const el = e.currentTarget;
        start.current = { x: e.clientX, y: e.clientY, held: false };
        el.classList.add("down");
        ember(el, e);
        if (props.onHold) {
          // l'anneau se remplit pendant toute la durée de l'appui, et n'apparaît qu'après un instant pour ne pas clignoter sur un simple toucher
          sweep.current = ring.current?.animate(
            [{ "--p": "0deg", opacity: 0 }, { opacity: 1, offset: 0.15 }, { "--p": "360deg", opacity: 1 }],
            { duration: holdMs, easing: "linear", fill: "forwards" },
          ) ?? null;
          timer.current = window.setTimeout(() => {
            if (!start.current) return;
            start.current.held = true;
            sweep.current?.cancel();
            sweep.current = null;
            el.classList.remove("down");
            if (!calm()) {
              ring.current?.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.4)" }], { duration: 420, easing: "ease-out" });
              pop(el, true);
            }
            props.onHold!();
          }, holdMs);
        }
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) >= 12) stop(e.currentTarget);
      }}
      onPointerUp={(e) => {
        const s = stop(e.currentTarget);
        if (s && !s.held) {
          pop(e.currentTarget);
          tap();
        }
      }}
      onPointerCancel={(e) => stop(e.currentTarget)}
      onPointerLeave={(e) => stop(e.currentTarget)}
      onClick={(e) => {
        if (e.detail !== 0 || editing.value) return; // activation au clavier
        pop(e.currentTarget);
        tap();
      }}
    >
      <span class="ember" />
      {props.onHold && <span class="hold" ref={ring} />}
      {props.children}
    </button>
  );
}

function Button({ w }: WidgetProps) {
  const s = state.value;
  const first = (w.actions ?? [])[0];
  const meta = first && actionMeta.value.get(first.do);
  let active = meta?.active ? Boolean(lookup(s, meta.active, first)) : false;
  let { label = "", icon } = w;
  let background: string | undefined;
  if (active && w.iconOn) icon = w.iconOn;
  const rules = (w.rules ?? []) as Rule[];
  // Les états: 0 est l'apparence du bouton, k est rules[k - 1]. En cycle, c'est le serveur qui tient l'état en cours.
  const rule = w.cycle
    ? rules[(s.states?.[w.id] ?? 0) - 1]
    : rules.find((r) => (r.conds?.length ? testAll(s, r.conds, r.join) : r.path && test(s, r.path, r.op, r.value)));
  if (rule) {
    label = rule.label || label;
    icon = rule.icon || icon;
    background = rule.color || undefined;
    if (typeof rule.active === "boolean") active = rule.active;
  }
  if (active && w.bgOn && !rule?.color) background = w.bgOn;
  const shown = w.showLabel === false ? "" : render(label, s);
  const size = ({ s: 22, m: 30, l: 44 } as Record<string, number>)[w.iconSize ?? "m"] ?? 30;
  return (
    <Key
      active={active}
      background={background}
      label={shown || render(label, s) || w.type}
      holdMs={(Number(w.holdTime) || HOLD_MS / 1000) * 1000}
      onPress={() => send(`/api/press/${w.id}?gesture=tap`)}
      onHold={w.holdActions?.length ? () => send(`/api/press/${w.id}?gesture=hold`) : undefined}
      onDouble={w.doubleActions?.length ? () => send(`/api/press/${w.id}?gesture=double`) : undefined}
    >
      {icon && (w.iconSize === "fill" && icon.startsWith("img:")
        ? <img class="key-fill" src={`/icons/${encodeURIComponent(icon.slice(4))}`} alt="" />
        : <Icon name={icon} size={size} />)}
      {shown && <span class="key-label">{shown}</span>}
    </Key>
  );
}

function Slider({ w }: WidgetProps) {
  const meta = controlMeta.value.get(w.control);
  const s = state.value;
  const remote = meta?.value ? Number(lookup(s, meta.value, w) ?? 0) : 0;
  const muted = meta?.muted ? Boolean(lookup(s, meta.muted, w)) : false;
  const [local, setLocal] = useState<number | null>(null);
  const drag = useRef<{ from: number; value: number; sent: number } | null>(null);
  const hold = useRef(0);
  const vertical = w.direction === "v" || (w.direction !== "h" && w.h >= w.w);
  const value = local ?? remote;

  const push = (v: number) => api("POST", `/api/control/${w.id}`, { value: v }).catch((e) => say(e.message));
  const set = (v: number, final: boolean) => {
    const next = Math.min(1, Math.max(0, v));
    setLocal(next);
    const d = drag.current;
    if (final || !d || Date.now() - d.sent > 90) {
      if (d) d.sent = Date.now();
      push(next);
    }
    clearTimeout(hold.current);
    // on garde la valeur locale un instant: l'état du serveur arrive avec un léger retard
    if (final) hold.current = window.setTimeout(() => setLocal(null), 1200);
  };
  useEffect(() => () => clearTimeout(hold.current), []);

  const at = (e: PointerEvent) => (vertical ? -e.clientY : e.clientX);
  const design = w.design || "fill";
  const length = (el: HTMLElement) => {
    // avec un rail, la course du doigt est la longueur du rail: le bouton suit le doigt
    const rail = el.querySelector<HTMLElement>(".slider-rail");
    if (rail) return Math.max(40, vertical ? rail.clientHeight : rail.clientWidth);
    return Math.max(40, (vertical ? el.clientHeight : el.clientWidth) - 24);
  };
  const pct = t("{n} %", { n: Math.round(value * 100) });

  return (
    <div
      class={`slider ${vertical ? "v" : "h"}${design === "fill" ? "" : ` rail d-${design}`}${muted ? " muted" : ""}`}
      style={{ "--v": `${value * 100}%` }}
      data-noswipe
      role="slider"
      tabIndex={0}
      aria-label={w.label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      onPointerDown={(e) => {
        if (editing.value || (e.target as HTMLElement).closest(".slider-tap")) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { from: at(e), value, sent: 0 };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) set(d.value + (at(e) - d.from) / length(e.currentTarget), false);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (!d) return;
        if (Math.abs(at(e) - d.from) > 3) set(d.value + (at(e) - d.from) / length(e.currentTarget), true);
        drag.current = null;
      }}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key];
        if (step && !editing.value) set(value + step, true);
      }}
    >
      {design === "fill"
        ? <div class="slider-fill" style={vertical ? { height: `${value * 100}%` } : { width: `${value * 100}%` }} />
        : <div class="slider-rail"><i class="slider-rail-fill" /><i class="slider-knob" /></div>}
      {design === "glass" && <span class="slider-ico" aria-hidden="true"><Icon name={w.icon || "volume"} size={22} /></span>}
      <button
        class="slider-tap"
        aria-label={t(muted ? "Rétablir {name}" : "Couper {name}", { name: w.label ?? "" })}
        aria-pressed={muted}
        disabled={!meta?.tap}
        onClick={() => !editing.value && send(`/api/tap/${w.id}`)}
      >
        <Icon name={muted ? "volume-off" : w.icon || "volume"} size={24} />
      </button>
      {w.label && <span class="slider-label">{w.label}</span>}
      {(w.showValue !== false || muted) && <span class="slider-pct">{muted ? t("Muet") : pct}</span>}
    </div>
  );
}

function Clock({ w }: WidgetProps) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), w.seconds ? 1000 : 5000);
    return () => clearInterval(id);
  }, [w.seconds]);
  const time = now.toLocaleTimeString(locale(), {
    hour: "2-digit", minute: "2-digit", second: w.seconds ? "2-digit" : undefined, hour12: w.hours === "12",
  });
  const parts = time.split(":");
  const date = (long: boolean) => now.toLocaleDateString(locale(), { weekday: long ? "long" : "short", day: "numeric", month: long ? "long" : "short" });
  return (
    <div class={`clock${w.seconds ? " secs" : ""}`}>
      <span class="clock-time" aria-label={time}>
        {parts.map((part, i) => <span key={i} class="clock-part" aria-hidden="true">{i > 0 && <i>:</i>}{part}</span>)}
      </span>
      {w.date !== false && (
        <span class="clock-date"><span class="long">{date(true)}</span><span class="short">{date(false)}</span></span>
      )}
    </div>
  );
}

const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
const span = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${two((s % 3600) / 60)}:${two(s % 60)}` : `${two(s / 60)}:${two(s % 60)}`);

function Timer({ w }: WidgetProps) {
  const total = Math.max(1, Number(w.minutes) || 5) * 60;
  const down = w.mode !== "up";
  // on garde l'heure de départ plutôt qu'un compteur: le minuteur reste juste même si l'écran ralentit
  const [run, setRun] = useState<{ since: number; before: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!run) return;
    const tick = () => setElapsed(run.before + (Date.now() - run.since) / 1000);
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [run]);
  const over = down && elapsed >= total;
  const shown = down ? Math.max(0, total - elapsed) : elapsed;
  const reset = () => {
    setRun(null);
    setElapsed(0);
  };
  return (
    <Key active={over} label={t(run ? "{name}, en cours" : "{name}, arrêté", { name: w.label || t("Minuteur") })} class="timer"
      onPress={() => (over ? reset() : setRun(run ? null : { since: Date.now(), before: elapsed }))} onHold={reset}>
      <span class="value-head"><Icon name={run ? "pause" : "play"} size={16} /><span>{w.label || (down ? t("Minuteur") : t("Chronomètre"))}</span></span>
      <span class="clock-time">{over ? t("Terminé") : span(shown)}</span>
    </Key>
  );
}

/** Réduit le texte jusqu'à ce qu'il tienne en largeur dans sa case (jamais en dessous de 9px, où il garde ses points de suite). */
function useFit(on: boolean, text: string) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      if (!on || el.scrollWidth <= el.clientWidth + 1) return;
      const full = parseFloat(getComputedStyle(el).fontSize);
      el.style.fontSize = `${Math.max(9, Math.floor((full * el.clientWidth) / el.scrollWidth * 10) / 10)}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el.parentElement ?? el); // la case, pas le texte: changer sa taille ne doit pas relancer la mesure
    // la police arrive parfois après la première mesure et élargit le texte
    document.fonts?.addEventListener("loadingdone", fit);
    document.fonts?.ready.then(fit);
    return () => { watch.disconnect(); document.fonts?.removeEventListener("loadingdone", fit); };
  }, [on, text]);
  return ref;
}

function Value({ w }: WidgetProps) {
  const text = render(w.text ?? "", state.value) || "…";
  const ref = useFit(w.fit !== false, text);
  return (
    <div class="value">
      <span class="value-head">
        {w.icon && <Icon name={w.icon} size={18} />}
        <span>{w.label}</span>
      </span>
      <span class="value-text" ref={ref}>{text}</span>
    </div>
  );
}

/** Barre de mesure: neutre en temps normal, elle passe à l'accent clair quand le niveau demande l'attention. */
export function Bar({ label, text, short, ratio, alert = 0.85 }: { label: string; text: string; short?: string; ratio: number; alert?: number }) {
  const r = Math.min(1, Math.max(0, ratio || 0));
  return (
    <div class={`bar${r >= alert ? " high" : ""}`}>
      <span class="bar-label">{label}</span>
      <span class={`bar-text${short ? " has-short" : ""}`}><span class="long">{text}</span>{short && <span class="short">{short}</span>}</span>
      <span class="bar-track">
        <span class="bar-fill" style={{ width: `${r * 100}%` }} />
      </span>
    </div>
  );
}

function Gauge({ w }: WidgetProps) {
  const raw = Number(resolve(state.value, w.path ?? "") ?? 0);
  const max = Number(w.max) || 100;
  return (
    <div class="bars">
      <Bar label={w.label || w.path} text={`${Math.round(raw * 10) / 10} ${w.unit ?? ""}`.trim()} ratio={raw / max}
        alert={(Number(w.alert) || 85) / 100} />
    </div>
  );
}

function Graph({ w }: WidgetProps) {
  const [points, setPoints] = useState<number[]>([]);
  const max = Number(w.max) || 100;
  useEffect(() => {
    setPoints([]);
    const sample = () => setPoints((p) => [...p.slice(-59), Number(resolve(state.peek(), w.path ?? "")) || 0]);
    sample();
    const id = setInterval(sample, 2000);
    return () => clearInterval(id);
  }, [w.path]);
  const last = points[points.length - 1] ?? 0;
  const xy = points.map((v, i) => `${(i / 59) * 100},${40 - Math.min(1, Math.max(0, v / max)) * 38}`);
  return (
    <div class="graph">
      <span class="value-head"><span>{w.label || w.path}</span></span>
      <span class="graph-now">{`${Math.round(last * 10) / 10} ${w.unit ?? ""}`.trim()}</span>
      <svg class="graph-plot" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={t("Évolution de {name}", { name: w.label || w.path })}>
        {xy.length > 1 && <polygon class="graph-area" points={`0,40 ${xy.join(" ")} ${((points.length - 1) / 59) * 100},40`} />}
        {xy.length > 1 && <polyline class="graph-line" points={xy.join(" ")} />}
      </svg>
    </div>
  );
}

function Text({ w }: WidgetProps) {
  return <div class={`note note-${w.size ?? "m"} note-${w.align ?? "left"}`}>{render(w.text ?? "", state.value)}</div>;
}

function SystemStats({ w }: WidgetProps) {
  const sys = state.value.system ?? {};
  const go = (used?: number, total?: number) => (used === undefined ? "…" : total ? t("{used} / {total} Go", { used, total }) : t("{n} Go", { n: used }));
  const rows: Record<string, { label: string; text: string; short?: string; ratio: number } | undefined> = {
    cpu: { label: "CPU", text: t("{n} %", { n: sys.cpu ?? "…" }), ratio: (sys.cpu ?? 0) / 100 },
    ram: { label: "RAM", text: go(sys.ram_used, sys.ram_total), short: t("{n} %", { n: sys.ram ?? "…" }), ratio: (sys.ram ?? 0) / 100 },
    gpu: { label: "GPU", text: t("{n} %", { n: sys.gpu ?? "…" }), ratio: (sys.gpu ?? 0) / 100 },
    vram: { label: "VRAM", text: go(sys.vram_used, sys.vram_total), short: t("{n} %", { n: sys.vram ?? "…" }), ratio: (sys.vram ?? 0) / 100 },
    disk: { label: t("Disque"), text: t("{n} %", { n: sys.disk ?? "…" }), ratio: (sys.disk ?? 0) / 100 },
    net: { label: t("Réseau"), text: t("{down} reçus, {up} envoyés (Mb/s)", { down: sys.net_down ?? 0, up: sys.net_up ?? 0 }), short: `${sys.net_down ?? 0} Mb/s`, ratio: Math.min(0.84, (sys.net_down ?? 0) / 500) },
  };
  const metrics: string[] = w.metrics?.length ? w.metrics : ["cpu", "ram", "vram"];
  return <div class="bars">{metrics.map((m) => rows[m] && <Bar key={m} {...rows[m]!} />)}</div>;
}

// Anneau compact: arc de 300 degrés ouvert vers le bas, centre (50, 50), rayon 42.
const RING = "M29 86.37 A42 42 0 1 1 71 86.37";
// Anneau en carte: arc de 270 degrés, centre (50, 50), rayon 40. Le creux du bas porte l'icône d'état.
const CARD = "M21.72 78.28 A40 40 0 1 1 78.28 78.28";

/** Jauges en anneau, une par mesure: l'arc neutre passe à l'accent clair quand le niveau demande l'attention.
 * Deux présentations: l'anneau compact (icône dans l'anneau, nom dessous) et la carte (titre en haut, grand anneau, chiffre au centre). */
function Rings({ w }: WidgetProps) {
  const rings = chosen(state.value, w.metrics?.length ? w.metrics : DEFAULT_METRICS, w.device);
  if (!rings.length) {
    return <Empty icon="battery" title={w.device ? t("{name} n'est pas connecté", { name: w.device }) : t("Aucun appareil sans fil")}
      hint={t("Les appareils sans fil connectés apparaissent ici avec leur charge.")} />;
  }
  const card = w.design === "card";
  return (
    <div class={`rings${card ? " cards" : ""}`} data-n={rings.length} style={{ "--n": rings.length }}>
      {rings.map((r) => {
        const v = r.level === undefined || r.level === null ? null : Math.round(Math.min(100, Math.max(0, r.level)));
        const label = `${r.name}, ${v === null ? "…" : t("{n} %", { n: v })}`;
        const value = <>{v ?? "…"}{v !== null && <small>%</small>}</>;
        const arc = (path: string, cls: string) => (
          <svg class={cls} viewBox={card ? "0 0 100 100" : "0 0 100 94"} aria-hidden="true">
            <path d={path} pathLength="100" />
            {!!v && <path class="ring-fill" d={path} pathLength="100" stroke-dasharray={`${v} 100`} />}
          </svg>
        );
        return card ? (
          <div key={r.key} class={`rc${r.high ? " high" : ""}${r.off ? " off" : ""}`} role="img" aria-label={label}>
            <span class="rc-head" aria-hidden="true"><Icon name={r.icon} size={18} /><span class="rc-title">{r.name}</span></span>
            <span class="rc-dial" aria-hidden="true">
              {arc(CARD, "rc-arc")}
              <span class="rc-value">{value}</span>
              {r.glyph && <span class="rc-glyph"><Icon name={r.glyph} size={16} /></span>}
            </span>
          </div>
        ) : (
          <div key={r.key} class={`ring${r.high ? " high" : ""}${r.off ? " off" : ""}`} role="img" aria-label={label}>
            <span class="ring-dial">
              {arc(RING, "ring-arc")}
              <Icon name={r.icon} size={20} />
            </span>
            <span class="ring-value" aria-hidden="true">{value}</span>
            <span class="ring-name" aria-hidden="true">{r.name}</span>
          </div>
        );
      })}
    </div>
  );
}

registerWidget("button", Button);
registerWidget("slider", Slider);
registerWidget("clock", Clock);
registerWidget("timer", Timer);
registerWidget("value", Value);
registerWidget("gauge", Gauge);
registerWidget("graph", Graph);
registerWidget("text", Text);
registerWidget("system.stats", SystemStats);
registerWidget("rings", Rings);

// Les extensions réutilisent la touche et la barre de mesure du noyau.
/** État vide d'un widget: une icône posée dans un disque, un titre qui dit ce qui se passe, et ce qu'il faut faire.
 * Le détail disparaît dans une petite tuile, le titre dans une demi-tuile: l'icône reste toujours. */
export function Empty({ icon, title, hint }: { icon: string; title: string; hint?: string }) {
  return (
    <div class="empty-state">
      <span class="es-icon"><Icon name={icon} size={26} /></span>
      <span class="es-title">{title}</span>
      {hint && <span class="es-hint">{hint}</span>}
    </div>
  );
}

Object.assign((window as any).DashHub, { Key, Bar, Empty });

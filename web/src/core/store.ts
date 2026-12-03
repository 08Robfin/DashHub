// État partagé de l'interface: configuration, variables en direct, extensions.
import { computed, signal } from "@preact/signals";
import type { ComponentType } from "preact";
import { setLanguage, t } from "./i18n";
import type { Cond, State } from "./logic";

export type Action = { do: string; [key: string]: any };
/** Un état du bouton: son apparence, et la condition (ou les conditions) qui l'active. */
export type Rule = {
  name?: string; path: string; op: string; value?: string; conds?: Cond[]; join?: "and" | "or";
  label?: string; icon?: string; color?: string; active?: boolean;
};
export type Widget = { id: string; type: string; x: number; y: number; w: number; h: number; [key: string]: any };
export type Page = { id: string; name: string; icon: string; cols: number; rows: number; widgets: Widget[] };
export type Deck = { theme: { accent: string }; idle: { seconds: number; level: number }; pages: Page[] };
export type Field = { key: string; label: string; kind: string; default?: any; choices?: [any, string][]; help?: string; source?: string; url?: string; advanced?: boolean; quick?: boolean; multi?: boolean;
  /** Choix qui dépendent de l'état en direct (les disques, les cartes graphiques, les appareils), recalculés à chaque affichage. */
  choicesFrom?: (state: any, current: any[]) => [any, string][] };
export type Meta = { id: string; label: string; fields: Field[]; icon?: string; active?: string; value?: string; muted?: string; tap?: string; short?: string; hidden?: boolean };
export type Preset = { label: string; icon: string; kind: "button" | "slider" | "widget"; widget: Record<string, any> };
export type WidgetMeta = { type: string; label: string; icon: string; w: number; h: number; fields: Field[] };
export type PluginInfo = {
  id: string; name: string; icon: string; description: string; category: string; builtin: boolean; enabled: boolean; status: string | null;
  actions: Meta[]; controls: Meta[]; widgets: WidgetMeta[]; presets: Preset[]; script: string | null; style: string | null;
  settings?: Field[]; config?: Record<string, any>; secrets_set?: string[]; strings?: Record<string, string>;
};
export type Notif = { id: string | number; app: string; title: string; body: string; time: number; sticky?: boolean; approval_id?: string };
export type Sheet = { component: ComponentType<any>; props: Record<string, any> };

export const deck = signal<Deck | null>(null);
export const state = signal<State>({});
export const plugins = signal<PluginInfo[]>([]);
export const online = signal(false);
export const banner = signal<Notif | null>(null);
export const toast = signal<string | null>(null);
export const pageIndex = signal(0);
export const editing = signal(false);
/** Vue ouverte en grand par-dessus les pages (lecteur, prévisions, détail d'une session). */
export const sheet = signal<Sheet | null>(null);
/** Couleur d'accent imposée par une extension (la pochette en cours), ou null pour celle des réglages. */
export const ambient = signal<string | null>(null);

export function openSheet(component: ComponentType<any>, props: Record<string, any> = {}) {
  if (!editing.value) sheet.value = { component, props };
}

export function closeSheet() {
  sheet.value = null;
}

export const actionMeta = computed(() => new Map(plugins.value.flatMap((p) => p.actions).map((m) => [m.id, m])));
export const controlMeta = computed(() => new Map(plugins.value.flatMap((p) => p.controls).map((m) => [m.id, m])));

export async function api<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.text()) || t("hub.error_status", { status: res.status }));
  return res.json();
}

let toastTimer = 0;
export function say(message: string) {
  toast.value = message;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.value = null), 4000);
}

/** Lance une action côté serveur et applique ce que l'écran doit faire lui-même (changer de page). */
export async function send(url: string, body?: unknown) {
  try {
    const out = await api("POST", url, body ?? {});
    for (const a of out.client ?? []) if (a.do === "flow.page") goToPage(a.page);
    if (out.errors?.length) say(out.errors[0]);
  } catch (e) {
    say(String((e as Error).message || e));
  }
}

export function goToPage(target: string | number) {
  const pages = deck.value?.pages ?? [];
  if (!pages.length) return;
  let index = typeof target === "number" ? target : pages.findIndex((p) => p.id === target);
  if (target === "next") index = (pageIndex.value + 1) % pages.length;
  if (target === "prev") index = (pageIndex.value - 1 + pages.length) % pages.length;
  if (index >= 0 && index < pages.length) pageIndex.value = index;
}

const loaded = new Set<string>();

/** Charge la liste des extensions, puis leurs widgets (widget.js) et leurs styles. */
export async function loadPlugins() {
  const data = await api<{ plugins: PluginInfo[]; lang: string }>("GET", "/api/manifest");
  // la langue avant les widgets: ils affichent leurs textes dès leur chargement
  setLanguage(data.lang, Object.assign({}, ...data.plugins.map((p) => p.strings ?? {})));
  await Promise.all(
    data.plugins.map(async (p) => {
      if (p.style && !loaded.has(p.style)) {
        loaded.add(p.style);
        document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: p.style }));
      }
      if (p.script && !loaded.has(p.script)) {
        loaded.add(p.script);
        try {
          await import(/* @vite-ignore */ p.script);
        } catch (e) {
          console.error(`Extension ${p.id}: widget.js illisible`, e);
        }
      }
    }),
  );
  plugins.value = data.plugins;
}

// Écart entre l'horloge de l'écran et celle du PC. Les extensions datent leurs relevés à l'heure du PC.
let skew = 0;
/** L'heure du PC, en secondes. */
export const now = () => Date.now() / 1000 + skew;

/** Lien avec le PC vu du Hub: "up" (interface normale), "down" (écran d'alerte), "sleep" (horloge de nuit). */
export const link = signal<"up" | "down" | "sleep">("up");
/** Change à chaque vérification, pour relancer la jauge de l'écran d'alerte. */
export const cycle = signal(0);
export const PING_EVERY = 30; // secondes
const SLEEP_PING_EVERY = 30; // une requête minuscule: le retour du PC se voit vite, même si le flux s'est fermé
let muted = false; // « Continuer »: l'alerte reste cachée jusqu'à ce que le PC réponde de nouveau
let pingTimer = 0;

function schedule() {
  clearTimeout(pingTimer);
  pingTimer = window.setTimeout(() => void check(), (link.value === "sleep" ? SLEEP_PING_EVERY : PING_EVERY) * 1000);
}

/** Demande au PC s'il répond. `tap`: l'utilisateur a touché l'horloge de nuit, un échec rouvre l'alerte. */
export async function check(tap = false) {
  const ok = await fetch("/api/ping", { cache: "no-store", signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
  if (ok) {
    // le PC répond mais le flux reste coupé: seul un rechargement remet l'écran d'aplomb
    if ((link.value !== "up" || muted) && !online.value) return location.reload();
    muted = false;
    link.value = "up";
  } else if (tap || (link.value === "up" && !muted)) {
    link.value = "down";
  }
  cycle.value++;
  schedule();
}

export const watchLink = schedule;
export function carryOn() {
  muted = true;
  link.value = "up";
}
export function goToSleep() {
  link.value = "sleep";
  schedule();
}

export function connect() {
  const source = new EventSource("/api/events");
  source.addEventListener("time", (e) => (skew = Number((e as MessageEvent).data) - Date.now() / 1000));
  source.onopen = () => {
    online.value = true;
    // le PC est de retour (c'est lui qui ouvre le flux): fin de l'alerte ou de la veille
    muted = false;
    link.value = "up";
  };
  source.onerror = () => {
    online.value = false;
    // le navigateur se reconnecte tout seul, sauf s'il a fermé le flux (réponse refusée pendant un redémarrage)
    if (source.readyState === EventSource.CLOSED) setTimeout(() => location.reload(), 5000);
  };
  let build: string | null = null;
  source.addEventListener("build", (e) => {
    // après une mise à jour de l'interface, l'écran se recharge tout seul à la reconnexion
    const next = (e as MessageEvent).data;
    if (build !== null && build !== next) location.reload();
    build = next;
  });
  source.addEventListener("deck", (e) => {
    // l'éditeur fait autorité sur la configuration: il ne prend que le premier envoi
    if (!editing.value || !deck.value) deck.value = JSON.parse((e as MessageEvent).data);
  });
  source.addEventListener("state", (e) => {
    const next = { ...state.value };
    for (const [key, value] of Object.entries(JSON.parse((e as MessageEvent).data))) {
      if (value === null) delete next[key];
      else next[key] = value;
    }
    state.value = next;
  });
  source.addEventListener("notify", (e) => (banner.value = JSON.parse((e as MessageEvent).data)));
  // le PC part en veille ou s'éteint: horloge de nuit tout de suite, sans passer par l'alerte
  source.addEventListener("power", (e) => {
    if (JSON.parse((e as MessageEvent).data).state === "sleep" && !editing.value) goToSleep();
  });
  // plusieurs changements d'affilée ne déclenchent qu'un seul rechargement de la liste des extensions
  let reload = 0;
  source.addEventListener("manifest", () => {
    clearTimeout(reload);
    reload = window.setTimeout(() => void loadPlugins(), 250);
  });
}

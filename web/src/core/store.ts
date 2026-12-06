import { computed, effect, signal } from "@preact/signals";
import type { ComponentType } from "preact";
import { setLanguage, t } from "./i18n";
import { keyboardLayout, type Layout } from "./keyboard";
import type { Cond, State } from "./logic";
import { activeProfile, landingPage, pagesOf, restoreChoice, START, type Choice, type Profile } from "./profiles";

export type Action = { do: string; [key: string]: any };
export type Rule = {
  name?: string; path: string; op: string; value?: string; conds?: Cond[]; join?: "and" | "or";
  label?: string; icon?: string; color?: string; active?: boolean;
};
export type Widget = { id: string; type: string; x: number; y: number; w: number; h: number; [key: string]: any };
export type Page = { id: string; name: string; icon: string; cols: number; rows: number; widgets: Widget[]; requires?: string };
export type Sequence = { id: string; name: string; actions: Action[] };
export type ApiSource = {
  id: string; name: string; method?: string; url?: string; headers?: string; body?: string; path?: string; map?: string;
  every?: number; open?: boolean; manual?: boolean; enabled?: boolean; whole?: boolean; mode?: "path" | "js"; script?: string; review?: boolean;
};
export type Deck = {
  theme: { accent: string; mode?: "light" | "dark" }; idle: { seconds: number; level: number; wake_only?: boolean }; checks?: "minimal" | "light" | "balanced" | "fast" | "custom"; checks_custom?: { automations?: number; system?: number; focus?: number }; pages: Page[];
  profiles?: Profile[]; defaultProfile?: string; sequences?: Sequence[]; apis?: ApiSource[]; automations?: any[]; sounds?: Record<string, string>;
};
export type Field = { key: string; label: string; kind: string; default?: any; choices?: [any, string][]; help?: string; source?: string; url?: string; advanced?: boolean; quick?: boolean; multi?: boolean;
  choicesFrom?: (state: any, current: any[]) => [any, string][] };
export type Meta = { id: string; label: string; fields: Field[]; icon?: string; active?: string; select?: boolean; value?: string; muted?: string; tap?: string; short?: string; hidden?: boolean };
export type Preset = { label: string; icon: string; kind: "button" | "slider" | "widget"; widget: Record<string, any> };
export type WidgetMeta = { type: string; label: string; icon: string; w: number; h: number; fields: Field[] };
export type PluginInfo = {
  id: string; name: string; icon: string; description: string; category: string; builtin: boolean; version?: string | null; enabled: boolean; status: string | null;
  actions: Meta[]; controls: Meta[]; widgets: WidgetMeta[]; presets: Preset[]; script: string | null; style: string | null;
  settings?: Field[]; config?: Record<string, any>; secrets_set?: string[]; strings?: Record<string, string>;
  credits?: { name: string; url: string }[];
  adds: { widgets: number; presets: number; actions: number; controls: number };
};
export type Notif = { id: string | number; app: string; title: string; body: string; time: number; sticky?: boolean; approval_id?: string; until?: string;
  open?: { plugin: string; params: unknown }; page?: string; tap?: boolean;
};
export type Sheet = { component: ComponentType<any>; props: Record<string, any> };

export const deck = signal<Deck | null>(null);
// Older decks keep their dark appearance across the editor and connected displays.
effect(() => {
  if (deck.value) document.documentElement.dataset.theme = deck.value.theme.mode === "light" ? "light" : "dark";
});
export const state = signal<State>({});
export const plugins = signal<PluginInfo[]>([]);
export const online = signal(false);
export const banner = signal<Notif | null>(null);
export const toast = signal<string | null>(null);
export const pageIndex = signal(0);

const CHOICE_KEY = "dashhub.profile";
function savedChoice(): Choice {
  try {
    return restoreChoice(JSON.parse(localStorage.getItem(CHOICE_KEY) ?? "{}"));
  } catch {
    return START;
  }
}
/** What the PC chose for this Cast screen, from the address it opened: one profile or some pages. */
const pinned = typeof location === "undefined" ? null : new URLSearchParams(location.search);
const pinnedProfile = pinned?.get("profile");
export const pinnedPages = pinned?.get("pages")?.split(",") ?? [];
/** This screen's profile, kept in its own browser: each screen picks its own. */
export const profileChoice = signal<Choice>(pinnedProfile ? { active: pinnedProfile, manual: true, locked: true, follow: false }
  : typeof localStorage === "undefined" ? START : savedChoice());
if (typeof localStorage !== "undefined") effect(() => {
  const { active, manual, locked, follow } = profileChoice.value;
  localStorage.setItem(CHOICE_KEY, JSON.stringify({ version: 2, active, manual, locked, follow }));
});
export const effectiveProfile = computed(() => activeProfile(deck.value?.profiles ?? [], profileChoice.value, deck.value?.defaultProfile));
export const enabledPlugins = computed(() => new Set(plugins.value.filter((p) => p.enabled).map((p) => p.id)));
/** The pages this screen shows: its profile's, or all of them (always all in the editor). */
export const shownPages = computed(() => {
  const d = deck.value;
  if (!d) return [];
  if (editing.value) return d.pages;
  const enabled = enabledPlugins.value;
  const pages = d.pages.filter((p) => !p.requires || enabled.has(p.requires));
  const only = d.pages.filter((p) => pinnedPages.includes(p.id));
  if (only.length) return only;
  return pagesOf(pages.length ? pages : d.pages, d.profiles ?? [], effectiveProfile.value);
});
export function openProfile() {
  pageIndex.value = landingPage(shownPages.value, deck.value?.profiles ?? [], effectiveProfile.value);
}
export const editing = signal(false);
export const sheet = signal<Sheet | null>(null);
export const ambient = signal<string | null>(null);
/** What this screen may do: the PC itself is "admin", a Cast device or allowed device "control" or "view". */
export const access = signal<"admin" | "control" | "view">("control");

export function openSheet(component: ComponentType<any>, props: Record<string, any> = {}) {
  if (!editing.value) sheet.value = { component, props };
}

export function closeSheet() {
  sheet.value = null;
}

export const actionMeta = computed(() => new Map(plugins.value.flatMap((p) => p.actions).map((m) => [m.id, m])));
export const controlMeta = computed(() => new Map(plugins.value.flatMap((p) => p.controls).map((m) => [m.id, m])));

let viewOnly = false;

export async function api<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  if (viewOnly && method !== "GET") throw new Error(t("hub.this_screen_can_only_view"));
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

/** Runs an action and says whether it went through, so an optimistic guess can be taken back. */
export async function send(url: string, body?: unknown): Promise<boolean> {
  try {
    const out = await api("POST", url, body ?? {});
    for (const a of out.client ?? []) if (a.do === "flow.page") goToPage(a.page);
    if (out.errors?.length) say(out.errors[0]);
    return !out.errors?.length;
  } catch (e) {
    say(String((e as Error).message || e));
    return false;
  }
}

// Optimistic UI: a guess shows at once on top of what the PC reported, until the PC reports that value
// changing (it agrees or it differs, either way the real value wins), the action fails, or GUESS_MS pass.
const GUESS_MS = 5000;
let real: State = {};
const guesses = new Map<string, { path: string[]; value: unknown; was: unknown }>();

const at = (node: any, path: string[]) => path.reduce((n, seg) => n?.[seg], node);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function setIn(node: any, [key, ...rest]: string[], value: unknown): any {
  const copy = Array.isArray(node) ? [...node] : { ...node };
  copy[key] = rest.length ? setIn(node?.[key] ?? {}, rest, value) : value;
  return copy;
}

function show() {
  let next = real;
  for (const g of guesses.values()) next = setIn(next, g.path, g.value);
  state.value = next;
}

export function guess(path: string[], value: unknown, done?: Promise<unknown>) {
  const key = JSON.stringify(path);
  const mine = { path, value, was: at(real, path) };
  guesses.set(key, mine);
  show();
  const drop = () => {
    if (guesses.get(key) !== mine) return;
    guesses.delete(key);
    show();
  };
  setTimeout(drop, GUESS_MS);
  void done?.then((ok) => ok === false && drop());
}

export function goToPage(target: string | number) {
  const pages = shownPages.value;
  if (!pages.length) return;
  let index = typeof target === "number" ? target : pages.findIndex((p) => p.id === target);
  if (target === "next") index = (pageIndex.value + 1) % pages.length;
  if (target === "prev") index = (pageIndex.value - 1 + pages.length) % pages.length;
  if (index >= 0 && index < pages.length) pageIndex.value = index;
}

const loaded = new Set<string>();

export async function loadPlugins() {
  const data = await api<{ plugins: PluginInfo[]; lang: string; keyboard?: Layout; access?: string; strings?: Record<string, string>; shared?: string[] }>("GET", "/api/manifest");
  viewOnly = data.access === "view";
  access.value = (data.access as typeof access.value) ?? "control";
  document.documentElement.toggleAttribute("data-view-only", viewOnly);
  setLanguage(data.lang, Object.assign({}, data.strings, ...data.plugins.map((p) => p.strings ?? {})));
  keyboardLayout.value = data.keyboard ?? "auto";
  const load = async (url: string | null | undefined, from: string) => {
    if (!url || loaded.has(url)) return;
    loaded.add(url);
    if (/\.css(\?|$)/.test(url)) return void document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: url }));
    try {
      await import(/* @vite-ignore */ url);
    } catch (e) {
      console.error(`${from}: ${url} failed to load`, e);
    }
  };
  await Promise.all((data.shared ?? []).map((url) => load(url, "Shared code")));
  await Promise.all(data.plugins.flatMap((p) => [load(p.style, `Extension ${p.id}`), load(p.script, `Extension ${p.id}`)]));
  plugins.value = data.plugins;
}

// Measure elapsed time on the screen even if its system clock is adjusted.
let clockOffset = (Date.now() - performance.now()) / 1000;
export const now = () => performance.now() / 1000 + clockOffset;

export const link = signal<"up" | "down" | "sleep">("up");
export const cycle = signal(0);
export const PING_EVERY = 30; 
const SLEEP_PING_EVERY = 30; 
let muted = false; 
let pingTimer = 0;

function schedule() {
  clearTimeout(pingTimer);
  pingTimer = window.setTimeout(() => void check(), (link.value === "sleep" ? SLEEP_PING_EVERY : PING_EVERY) * 1000);
}

export async function check(tap = false) {
  const ok = await fetch("/api/ping", { cache: "no-store", signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
  if (ok) {
    if ((link.value !== "up" || muted) && !online.value) return location.reload();
    muted = false;
    link.value = "up";
  } else if (tap || (link.value === "up" && !muted)) {
    link.value = "down";
  } else if (link.value === "down") {
    link.value = "sleep";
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

export const playSound = (name?: string) => void (name && name !== "none" && new Audio(`/sounds/${name}.wav`).play().catch(() => {}));

export function connect(sounds = false) {
  const source = new EventSource(`/api/events${location.search}`);
  if (sounds) source.addEventListener("sound", (e) => void new Audio(JSON.parse((e as MessageEvent).data).url).play().catch(() => {}));
  source.addEventListener("time", (e) => (clockOffset = Number((e as MessageEvent).data) - performance.now() / 1000));
  source.onopen = () => {
    online.value = true;
    muted = false;
    link.value = "up";
  };
  source.onerror = () => {
    online.value = false;
    if (source.readyState === EventSource.CLOSED) setTimeout(() => location.reload(), 5000);
  };
  let build: string | null = null;
  source.addEventListener("build", (e) => {
    const next = (e as MessageEvent).data;
    if (build !== null && build !== next) location.reload();
    build = next;
  });
  source.addEventListener("deck", (e) => {
    if (!editing.value || !deck.value) deck.value = JSON.parse((e as MessageEvent).data);
  });
  source.addEventListener("state", (e) => {
    const next = { ...real };
    for (const [key, value] of Object.entries(JSON.parse((e as MessageEvent).data))) {
      if (value === null) delete next[key];
      else next[key] = value;
    }
    real = next;
    for (const [key, g] of guesses) if (!same(at(real, g.path), g.was)) guesses.delete(key);
    show();
  });
  source.addEventListener("notify", (e) => (banner.value = JSON.parse((e as MessageEvent).data)));
  source.addEventListener("power", (e) => {
    if (JSON.parse((e as MessageEvent).data).state === "sleep" && !editing.value) goToSleep();
  });
  let reload = 0;
  source.addEventListener("manifest", () => {
    clearTimeout(reload);
    reload = window.setTimeout(() => void loadPlugins(), 250);
  });
}

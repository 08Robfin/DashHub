// A fake DashHub server that lives in the page: the real Hub and editor bundles run unchanged,
// and every request they make to the PC is answered here from the film's fictional data set.
import manifestFile from "../../promo/capture/manifest.en.json";
import deckFile from "../../promo/capture/deck.json";
import sharedStrings from "../../plugins/_shared/locales/en.json";
import { LYRICS, T0, avatar, cover, initialState } from "../../promo/capture/data.mjs";
import { lookup } from "../../web/src/core/logic";
import { actionMeta, controlMeta, now, type Deck, type Widget } from "../../web/src/core/store";

const KEY = "dashhub-demo-deck-2";
const channel = new BroadcastChannel("dashhub-demo");

// The extensions' widget.js and widget.css, served from the build instead of /ext/ on a PC.
const files = import.meta.glob(["../../plugins/*/widget.{js,css}", "../../plugins/_shared/*.{js,css}"], { query: "?url", import: "default", eager: true }) as Record<string, string>;
const ext = (url: string | null) => url && files[`../../plugins/${url.replace(/^\/ext\//, "")}`];
const shared = Object.entries(files).filter(([path]) => path.includes("/_shared/"));
// ?shot=obs shows only shots/obs.json: one page, the state it needs, answers to its /p/ requests and pictures for its <img> URLs (promo/capture/shots.mjs).
const shots = import.meta.glob("./shots/*.json", { eager: true, import: "default" }) as Record<string, { page: any; state?: Record<string, any>; routes?: Record<string, unknown>; images?: Record<string, string> }>;
const shot = shots[`./shots/${new URLSearchParams(location.search).get("shot")}.json`];
const manifest = {
  ...manifestFile,
  shared: shared.map(([, url]) => url),
  strings: sharedStrings,
  plugins: manifestFile.plugins.map((p: any) => ({
    ...p, script: ext(p.script), style: ext(p.style), enabled: !!shot || p.enabled || ["obs", "twitch"].includes(p.id),
    config: p.id === "weather" ? { ...p.config, city: initialState().weather.city } : p.config,
    adds: p.adds ?? { widgets: p.widgets.length, presets: p.presets.length, actions: p.actions.filter((a: any) => !a.hidden).length, controls: p.controls.length },
  })),
};

const savedDeck = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
};
// On top of the film's pages: a stream setup like the one setup builds, the profiles that group them, and an empty page to build on.
const key = (id: string, x: number, y: number, w: number, h: number, label: string, icon: string, action: Record<string, any>, rule?: [string, string, string]) => ({
  id, type: "button", x, y, w, h, label, icon, iconSize: "l", requires: action.do.split(".")[0], actions: [action],
  ...(rule && { rules: [{ name: label, conds: [{ path: rule[0], op: "true" }], active: true, icon: rule[1], label: rule[2] }] }),
});
const STREAM_PAGES = [
  {
    id: "obs", name: "OBS", icon: "video", cols: 8, rows: 5, requires: "obs", widgets: [
      { id: "obs-scenes", type: "obs.scenes", x: 0, y: 0, w: 10, h: 6, requires: "obs" },
      { id: "obs-status", type: "obs.status", x: 10, y: 0, w: 6, h: 4, requires: "obs" },
      key("obs-live", 10, 4, 6, 2, "Go live", "broadcast", { do: "obs.stream" }, ["obs.streaming", "stop", "End stream"]),
      key("obs-mic", 0, 6, 4, 4, "Mic", "mic", { do: "obs.mic" }, ["obs.mic_muted", "mic-off", "Mic muted"]),
      key("obs-replay", 4, 6, 6, 2, "Replay buffer", "repeat", { do: "obs.replay" }, ["obs.replay", "repeat", "Replay buffer"]),
      key("obs-brb", 4, 8, 6, 2, "Be right back", "pause", { do: "flow.call", sequence: "brb" }),
      { id: "obs-mixer", type: "obs.mixer", x: 10, y: 6, w: 6, h: 4, requires: "obs" },
    ],
  },
  {
    id: "twitch", name: "Twitch", icon: "chat", cols: 8, rows: 5, requires: "twitch", widgets: [
      { id: "tw-chat", type: "twitch.chat", x: 0, y: 0, w: 10, h: 10, requires: "twitch" },
      { id: "tw-events", type: "twitch.events", x: 10, y: 0, w: 6, h: 6, requires: "twitch" },
      { id: "tw-viewers", type: "value", x: 10, y: 6, w: 6, h: 2, label: "Viewers", icon: "eye", text: "{twitch.viewers}" },
      key("tw-clip", 10, 8, 3, 2, "Clip", "scissors", { do: "twitch.clip" }),
      key("tw-marker", 13, 8, 3, 2, "Marker", "bookmark", { do: "twitch.marker" }),
    ],
  },
];
const startDeck = () => {
  const film = structuredClone(deckFile.pages);
  const id = (name: string) => film.find((p: any) => p.name === name)!.id;
  return {
    ...deckFile,
    pages: [...film, ...structuredClone(STREAM_PAGES), { id: "sandbox", name: "Sandbox", icon: "star", cols: 8, rows: 5, widgets: [] }],
    profiles: [
      { id: "general", name: "General", icon: "gamepad", pages: [...film.map((p: any) => p.id), "sandbox"], apps: ["steam.exe", "discord.exe"] },
      { id: "dev", name: "Development", icon: "terminal", pages: [id("Work")], apps: ["code.exe", "cursor.exe"] },
      { id: "stream", name: "Streaming", icon: "broadcast", pages: ["obs", "twitch"], apps: ["obs64.exe"] },
    ],
    defaultProfile: "general",
    sequences: [
      { id: "brb", name: "Be right back", actions: [{ do: "obs.scene", scene: "Be right back" }, { do: "obs.mic" }] },
      { id: "start", name: "Start the show", actions: [{ do: "obs.scene", scene: "Starting soon" }, { do: "obs.stream" }] },
    ],
  };
};
let deck = shot
  ? { ...deckFile, pages: [shot.page], profiles: [{ id: "shot", name: shot.page.name, icon: shot.page.icon, pages: [shot.page.id] }], defaultProfile: "shot" }
  : (savedDeck() ?? startDeck());
let state: Record<string, any> = initialState();
state.media = { ...state.media, playing: true, pos: 41.4, at: T0 };

// A stream that has been live for a while, on made-up channels and people.
const SCENES = ["Starting soon", "Gameplay", "Just chatting", "Be right back"];
const LIVE_SINCE = T0 - 4352;
const span = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
};
const CHAT = [
  ["pixelmoth", "#e57175", "that dodge was clean"], ["neonfox", "#7aa2f7", "what headset is that?"], ["quietkeys", "#9ece6a", "gg"],
  ["lumen_ok", "#e0af68", "first time here, love the overlay"], ["harborlight", "#bb9af7", "lyrics on stream when?"],
  ["pixelmoth", "#e57175", "clip it!"], ["tidewalker", "#7dcfff", "back from dinner, did I miss the boss?"],
  ["neonfox", "#7aa2f7", "the mixer page is so smooth"], ["quietkeys", "#9ece6a", "hydrate check"],
];
let chatAt = 5;
Object.assign(state, {
  obs: {
    connected: true, status: "ready", scene: "Gameplay", scenes: SCENES, current: { Gameplay: true }, previous: "Starting soon",
    streaming: true, recording: false, paused: false, reconnecting: false, replay: true, virtualcam: false, studio: false,
    preview: "", previewing: {}, muted: { "Desktop audio": false, Mic: false, Music: false }, volume: { "Desktop audio": 0.72, Mic: 0.86, Music: 0.38 },
    inputs: ["Desktop audio", "Mic", "Music"], mixer: ["Desktop audio", "Mic", "Music"], monitored: {}, visible: {}, filters: {}, playing: {},
    profile: "Main", profile_on: { Main: true }, collection: "Main", collection_on: { Main: true }, transition: "Fade", transition_on: { Fade: true },
    transition_ms: 300, meters: false, mic: "Mic", mic_muted: false,
  },
  obs_stats: { cpu: 6.4, memory: 418, fps: 60, frame_ms: 2.1, disk: 214.6, low_disk: false, bitrate: 6040, dropped: 12, dropped_pct: 0.02, dropping: 0, dropping_now: false },
  obs_time: { stream: span(T0 - LIVE_SINCE), record: "" },
  twitch: { connected: true, events: true, viewers: 128 },
  twitch_chat: CHAT.slice(0, chatAt).map(([name, color, text], i) => ({ id: `c${i}`, name, color, text })),
  twitch_feed: [
    { id: "f1", icon: "heart", title: "harborlight followed", time: T0 - 1260 },
    { id: "f2", icon: "star", title: "lumen_ok subscribed", body: "Tier 1, 3 months", time: T0 - 640 },
    { id: "f3", icon: "users", title: "Raid from tidewalker", body: "24 viewers", time: T0 - 210 },
  ],
});
if (shot?.state) merge(state, structuredClone(shot.state));

const svg = (text: string) => `data:image/svg+xml,${encodeURIComponent(text)}`;
const shotImage = (url: string) => Object.entries(shot?.images ?? {}).find(([path]) => url.startsWith(path))?.[1];
const asset = (url: string) => shotImage(url) ?? (url.startsWith("/p/media/art") ? svg(cover) : url.startsWith("/__avatar/") ? svg(avatar(Number(url.match(/\d/)?.[0] ?? 0))) : null);

// Images ask for /p/media/art and /__avatar/ directly, without fetch.
const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!;
Object.defineProperty(HTMLImageElement.prototype, "src", {
  ...src,
  set(value: string) {
    src.set!.call(this, asset(String(value)) ?? value);
  },
});

class FakeSource extends EventTarget {
  static CLOSED = 2;
  readyState = 1;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(url: string) {
    super();
    if (!url.startsWith("/api/events")) return;
    sources.add(this);
    setTimeout(() => {
      this.onopen?.();
      for (const [type, data] of [["time", T0], ["build", "demo"], ["deck", deck], ["state", state]] as const) this.emit(type, data);
    });
  }
  emit(type: string, data: unknown) {
    this.dispatchEvent(new MessageEvent(type, { data: typeof data === "string" ? data : JSON.stringify(data) }));
  }
  close() {
    sources.delete(this);
  }
}
const sources = new Set<FakeSource>();
const publish = (type: string, data: unknown) => sources.forEach((s) => s.emit(type, data));
(window as any).EventSource = FakeSource;

function merge(into: any, patch: any) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete into[k];
    else if (v && typeof v === "object" && !Array.isArray(v) && into[k] && typeof into[k] === "object" && !Array.isArray(into[k])) merge(into[k], v);
    else into[k] = v;
  }
}

export function setState(patch: Record<string, any>) {
  merge(state, structuredClone(patch));
  publish("state", Object.fromEntries(Object.keys(patch).map((k) => [k, state[k] ?? null])));
}

const fill = (template: string, params: Record<string, any>) =>
  template.replace(/\{(\w+)(?:\|(\w+))?\}/g, (_, key, filter) => (filter === "lower" ? String(params[key] ?? "").toLowerCase() : String(params[key] ?? "")));

function setPath(path: string, value: unknown) {
  const parts = path.split(".");
  const patch: Record<string, any> = {};
  parts.reduce((node, part, i) => (node[part] = i === parts.length - 1 ? value : {}), patch);
  setState(patch);
}

const findWidget = (id: string): Widget | undefined => deck.pages.flatMap((p: any) => p.widgets).find((w: Widget) => w.id === id);

// The PC would run these; the demo flips the state they show so keys answer like the real thing.
function run(actions: Record<string, any>[], w: Record<string, any> = {}) {
  const out: { client: any[]; errors: string[] } = { client: [], errors: [] };
  for (const a of actions) {
    const params = { ...w, ...a };
    const meta = actionMeta.value.get(a.do);
    if (a.do === "flow.page") out.client.push(a);
    else if (a.do === "flow.call") {
      const sequence = deck.sequences?.find((x: any) => x.id === a.sequence);
      const inner = run(sequence?.actions ?? [], w);
      out.client.push(...inner.client);
      out.errors.push(...inner.errors);
    } else if (a.do === "obs.scene" && state.obs.scenes.includes(a.scene)) {
      setState({ obs: { previous: state.obs.scene, scene: a.scene, current: Object.fromEntries(SCENES.map((x) => [x, x === a.scene ? true : null])) } });
    } else if (a.do === "obs.mic") {
      const muted = !state.obs.mic_muted;
      setState({ obs: { mic_muted: muted, muted: { Mic: muted } } });
    } else if (a.do === "obs.set_volume") setState({ obs: { volume: { [a.input]: a.level / 100 } } });
    else if (a.do === "media.toggle") {
      const m = state.media;
      setState({ media: { playing: !m.playing, pos: m.playing ? m.pos + now() - m.at : m.pos, at: now() } });
    } else if (meta?.active && typeof (lookup(state, meta.active, params) ?? false) === "boolean") {
      const path = fill(meta.active, params);
      setPath(path, !lookup(state, meta.active, params));
    } else out.errors.push(`Demo: on your PC, this would run “${meta?.label ?? a.do}”.`);
  }
  return out;
}

export function requestApproval() {
  const sessions = initialState().agents.sessions;
  setState({
    agents_approvals: {
      a1: {
        id: "a1", app: "Claude Code", project: "storefront", cwd: "~/code/storefront", tool: "Bash", detail: "pnpm test --filter checkout",
        options: [{ id: "allow", label: "Allow" }, { id: "deny", label: "Deny" }, { id: "session", label: "Allow for this session" }],
      },
    },
    agents: { attention: 1, working: 1, sessions: sessions.map((s: any, i: number) => (i ? s : { ...s, status: "approval", detail: "Bash", approvals: ["a1"] })) },
  });
  publish("notify", { id: "b1", app: "Claude Code", title: "Permission needed", body: "storefront · Bash", time: now(), sticky: true, approval_id: "a1" });
}

function decide(choice: string) {
  const sessions = initialState().agents.sessions;
  const allowed = choice !== "deny";
  setState({
    agents_approvals: { a1: null },
    agents: { attention: 0, working: 2, sessions: sessions.map((s: any, i: number) => (i ? s : { ...s, detail: allowed ? "Bash, pnpm test --filter checkout" : "Waiting for you", approvals: [] })) },
  });
}

const HOOK_AGENTS = ["claude", "codex", "copilot", "gemini", "cursor", "muse", "antigravity", "opencode", "amp", "hermes"];
const hooks = Object.fromEntries(HOOK_AGENTS.map((id) => [id, { state: id === "claude" ? "installed" : "absent", statusline: id === "claude" ? "dashhub" : "none", path: `~/.${id}/settings.json` }]));

// The server's own defaults, from the manifest build, so a new setting shows up here without touching the demo.
let settings = {
  ...manifestFile.settings,
  hub_ip: "192.168.1.42", pc_ip: "", port: 47615, onboarded: true, disabled: [] as string[],
  clients: [{ ip: "192.168.1.61", can: "view" }], casts: [{ ip: "192.168.1.42", name: "Desk display", show: "" }],
};
const settingsView = () => ({
  settings, running: { port: settings.port, pc_ip: "192.168.1.20", hub_ip: settings.hub_ip },
  language: "en", languages: { en: "English", fr: "Français" }, system_language: "en", managed: true, log: "", restart: false,
});

const APPS = [
  ["Steam", "steam.exe"], ["Discord", "Discord.exe"], ["Spotify", "Spotify.exe"], ["Visual Studio Code", "Code.exe"],
  ["Windows Terminal", "WindowsTerminal.exe"], ["Firefox", "firefox.exe"], ["OBS Studio", "obs64.exe"],
].map(([name, process]) => ({ name, process, path: `C:\\Program Files\\${name}\\${process}` }));

const NO_PC = "The demo has no PC behind it: download DashHub to do this for real.";

// The made-up forecast is in Celsius, like Open-Meteo answers by default.
function weatherIn(unit: string) {
  const w = initialState().weather;
  if (unit !== "fahrenheit") return w;
  const f = (c: number) => Math.round((c * 9) / 5 + 32);
  return {
    ...w, temp: f(w.temp), feels: f(w.feels), high: f(w.high), low: f(w.low),
    hours: w.hours.map((h: any) => ({ ...h, temp: f(h.temp) })),
    days: w.days.map((d: any) => ({ ...d, high: f(d.high), low: f(d.low) })),
  };
}

// Every list an extension's fields ask the PC for answers here: made-up entries for the extensions the demo shows,
// an empty list for the rest, so a field added to any extension works in the demo without touching it.
const LISTS_FROM_PC = new Set([...JSON.stringify(manifestFile).matchAll(/"url":\s*"(\/p\/[^"?]+)/g)].map((m) => m[1]));
const options = (icon: string, names: string[]) => names.map((x) => ({ value: x, label: x, icon }));
const OBS_SOURCES = ["Camera", "Game capture", "Overlay", "Alerts"];
const DEMO_LISTS: Record<string, () => unknown[]> = {
  "/p/obs/sources": () => options("image", OBS_SOURCES),
  "/p/obs/all": () => [...options("video", SCENES), ...options("image", OBS_SOURCES), ...options("mic", state.obs.inputs)],
  "/p/obs/filtered": () => options("image", ["Camera", "Mic"]),
  "/p/obs/filters": () => options("sliders", ["Color correction", "Noise suppression"]),
  "/p/obs/transitions": () => options("repeat", ["Fade", "Cut", "Stinger"]),
  "/p/obs/collections": () => options("folder", ["Main"]),
  "/p/obs/profiles": () => options("user", ["Main"]),
  "/p/obs/media": () => options("play", ["Intro video"]),
  "/p/obs/browsers": () => options("globe", ["Alerts"]),
  "/p/obs/texts": () => options("type", ["Now playing", "Sub goal"]),
  "/p/habits/list": () => [{ value: "water", label: "Drink water" }, { value: "stretch", label: "Stretch" }, { value: "read", label: "Read 20 pages" }],
  "/p/twitch/categories": () => options("gamepad", ["Just Chatting", "Music", "Software and Game Development"]),
};

async function route(method: string, url: URL, body: any): Promise<unknown> {
  const p = url.pathname;
  const id = p.split("/").pop()!;
  if (shot?.routes && p in shot.routes) return shot.routes[p];
  if (p === "/api/manifest") return manifest;
  if (p === "/api/ping") return {};
  if (p === "/api/admin/deck" || p === "/api/admin/deck/restore") {
    const restoring = p.endsWith("/restore");
    if (restoring) {
      const { pages, profiles, defaultProfile } = startDeck() as Deck;
      deck = { ...deck, pages, profiles, defaultProfile };
    } else {
      deck = body;
    }
    localStorage.setItem(KEY, JSON.stringify(deck));
    channel.postMessage(deck);
    return restoring ? { deck } : {};
  }
  if (p.startsWith("/api/press/")) {
    const w = findWidget(id);
    const gesture = url.searchParams.get("gesture");
    return run((gesture === "hold" ? w?.holdActions : gesture === "double" ? w?.doubleActions : w?.actions) ?? [], w);
  }
  if (p.startsWith("/api/tap/")) {
    const w = findWidget(id);
    const tap = controlMeta.value.get(w?.control)?.tap;
    return run(tap ? [{ do: tap }] : [], w);
  }
  if (p.startsWith("/api/do/")) return run([body], findWidget(id));
  if (p.startsWith("/api/control/")) {
    const w = findWidget(id);
    const meta = controlMeta.value.get(w?.control);
    if (meta?.value) setPath(fill(meta.value, w!), body.value);
    return {};
  }
  if (p === "/api/admin/run") return run(body.actions ?? []);
  if (p === "/api/admin/sequences") return (deck.sequences ?? []).map((x: any) => ({ value: x.id, label: x.name, icon: "play" }));
  if (p === "/api/admin/export") {
    const profile = deck.profiles?.find((x: any) => x.id === url.searchParams.get("profile")) ?? deck.profiles?.[0];
    return { version: 1, profile, pages: deck.pages.filter((x: any) => profile?.pages.includes(x.id)), sequences: deck.sequences ?? [], automations: [] };
  }
  if (p.startsWith("/api/admin/import")) throw new Error(NO_PC);
  if (p === "/p/obs/scenes") return SCENES.map((x) => ({ value: x, label: x, icon: "video" }));
  if (p === "/p/obs/inputs") return state.obs.inputs.map((x: string) => ({ value: x, label: x, icon: "mic" }));
  if (p === "/p/obs/levels") return {};
  if (p.startsWith("/api/admin/automation/")) return { errors: [`Demo: ${NO_PC}`] };
  if (p === "/api/admin/settings") {
    if (method === "PUT") settings = { ...settings, ...body };
    return settingsView();
  }
  if (p === "/api/admin/access") return { refused: ["192.168.1.77"], connected: [settings.hub_ip] };
  if (p === "/api/admin/network") return { detected: "192.168.1.20", interfaces: [{ name: "Ethernet", ip: "192.168.1.20" }] };
  if (p === "/api/admin/discover") {
    await new Promise((r) => setTimeout(r, 900));
    return {
      devices: [
        { name: "Desk display", model: "Google Nest Hub", ip: "192.168.1.42", screen: true, touch: true },
        { name: "Living room TV", model: "Chromecast with Google TV", ip: "192.168.1.57", screen: true, touch: false },
      ],
    };
  }
  if (p === "/api/admin/port") return { port: Number(url.searchParams.get("port")) || 47615, free: true };
  if (p === "/api/admin/cast") return { ok: true };
  if (p === "/api/admin/restart" || p === "/api/admin/icon" || p === "/api/admin/browse") throw new Error(NO_PC);
  if (p === "/api/admin/updates") return { supported: true, reason: "", status: "up_to_date", automatic: true, current: manifestFile.version, latest: null, checked: now() };
  // The demo runs on the market site itself, so the store tab reads the real catalog.
  if (p === "/api/admin/market") {
    const { extensions } = await (await realFetch("/api/v1/extensions")).json();
    return { extensions: extensions.map((e: any) => ({ ...e, installed: manifest.plugins.some((x: any) => x.id === e.slug) })) };
  }
  if (p === "/api/admin/market/install") throw new Error(NO_PC);
  if (p.startsWith("/api/admin/market/")) {
    const res = await realFetch(`/api/v1/extensions/${encodeURIComponent(id)}?dashhub=${manifestFile.version}`);
    if (!res.ok) throw new Error(NO_PC);
    const info = await res.json();
    const installed = manifest.plugins.some((x: any) => x.id === id);
    return { ...info, app_version: manifestFile.version, builtin: installed, installed, installed_tag: null };
  }
  if (p === "/api/admin/agents/hooks") return hooks;
  if (p === "/api/admin/agents/install") {
    for (const agent of body.agents) hooks[agent] = { ...hooks[agent], state: body.remove ? "absent" : "installed" };
    return { hooks, errors: {} };
  }
  if (p.startsWith("/api/admin/plugin/")) {
    const plugin = manifest.plugins.find((x: any) => x.id === id);
    if (plugin) Object.assign(plugin, "enabled" in body ? { enabled: body.enabled } : {}, body.config ? { config: { ...plugin.config, ...body.config } } : {});
    if (id === "weather" && body.config?.unit) setState({ weather: weatherIn(body.config.unit) });
    publish("manifest", "");
    return {};
  }
  if (p === "/api/admin/apps") return { running: APPS.slice(0, 4), installed: APPS };
  if (p === "/api/admin/processes") return APPS.map((a, i) => ({ name: a.process, count: 1 + (i % 3) }));
  if (p === "/api/admin/icons") return [];
  if (p === "/p/discord/guilds") return [{ value: "g1", label: "Night Owls" }];
  if (p === "/p/discord/channels") return url.searchParams.get("kind") === "voice" ? [{ value: "v1", label: "Squad voice" }] : [{ value: "c1", label: "squad" }];
  if (p === "/p/sonar/settings") return [];
  if (p === "/p/media/lyrics") return { lines: LYRICS, synced: true, key: "Neon Harbor|Glass Coast" };
  if (p === "/p/agents/decide") return (decide(body.choice), {});
  if (LISTS_FROM_PC.has(p)) return DEMO_LISTS[p]?.() ?? [];
  if (import.meta.env.DEV) console.warn("Demo: no answer for", method, p);
  return {};
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  if (url.origin !== location.origin || !/^\/(api|p|__)\//.test(url.pathname)) return realFetch(input, init);
  const image = asset(url.pathname);
  if (image) return realFetch(image);
  try {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    return Response.json(await route(init?.method ?? "GET", url, body));
  } catch (e) {
    return new Response((e as Error).message, { status: 400 });
  }
};

// Another tab of the demo saved the layout: show it, like the Hub does while you edit on the PC.
channel.onmessage = (e) => {
  deck = e.data;
  publish("deck", deck);
};

export function resetDemo() {
  localStorage.removeItem(KEY);
  channel.postMessage(startDeck());
  location.reload();
}

// Keep the screen alive: the song loops on its lyrics, the PC's load moves a little.
if (!shot) setInterval(() => {
  const m = state.media;
  if (m.playing && m.pos + now() - m.at > 74) setState({ media: { pos: 28, at: now() } });
  const drift = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v + (Math.random() - 0.5) * 8)));
  const s = state.system;
  const gpu = drift(s.gpu, 20, 60);
  setState({ system: { cpu: drift(s.cpu, 9, 48), gpu, gpus: [{ ...s.gpus[0], gpu }], net_down: Math.round(Math.random() * 60) / 10 } });
  setState({
    obs_time: { stream: state.obs.streaming ? span(now() - LIVE_SINCE) : "" },
    obs_stats: { bitrate: state.obs.streaming ? drift(6040, 5900, 6200) : 0, cpu: drift(6, 4, 9) },
    twitch: { viewers: drift(state.twitch.viewers, 110, 150) },
  });
  if (Math.random() < 0.35) {
    const [name, color, text] = CHAT[chatAt++ % CHAT.length];
    setState({ twitch_chat: [...state.twitch_chat, { id: `c${chatAt}`, name, color, text }].slice(-30) });
  }
}, 2000);

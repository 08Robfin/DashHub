// A fake DashHub server that lives in the page: the real Hub and editor bundles run unchanged,
// and every request they make to the PC is answered here from the film's fictional data set.
import manifestFile from "../../promo/capture/manifest.en.json";
import deckFile from "../../promo/capture/deck.json";
import sharedStrings from "../../plugins/_shared/locales/en.json";
import { LYRICS, T0, avatar, cover, initialState } from "../../promo/capture/data.mjs";
import { lookup } from "../../web/src/core/logic";
import { actionMeta, controlMeta, now, type Deck, type Widget } from "../../web/src/core/store";

const KEY = "dashhub-demo-deck";
const channel = new BroadcastChannel("dashhub-demo");

// The extensions' widget.js and widget.css, served from the build instead of /ext/ on a PC.
const files = import.meta.glob(["../../plugins/*/widget.{js,css}", "../../plugins/_shared/*.{js,css}"], { query: "?url", import: "default", eager: true }) as Record<string, string>;
const ext = (url: string | null) => url && files[`../../plugins/${url.replace(/^\/ext\//, "")}`];
const shared = Object.entries(files).filter(([path]) => path.includes("/_shared/"));
const manifest = {
  ...manifestFile,
  shared: shared.map(([, url]) => url),
  strings: sharedStrings,
  plugins: manifestFile.plugins.map((p: any) => ({
    ...p, script: ext(p.script), style: ext(p.style),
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
// The film's pages are full, so the demo adds an empty one to build on.
const startDeck = () => ({ ...deckFile, pages: [...structuredClone(deckFile.pages), { id: "sandbox", name: "Sandbox", icon: "star", cols: 8, rows: 5, widgets: [] }] });
let deck = savedDeck() ?? startDeck();
let state: Record<string, any> = initialState();
state.media = { ...state.media, playing: true, pos: 41.4, at: T0 };

const svg = (text: string) => `data:image/svg+xml,${encodeURIComponent(text)}`;
const asset = (url: string) => (url.startsWith("/p/media/art") ? svg(cover) : url.startsWith("/__avatar/") ? svg(avatar(Number(url.match(/\d/)?.[0] ?? 0))) : null);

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
  constructor() {
    super();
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

let settings = {
  hub_ip: "192.168.1.42", pc_ip: "", port: 47615, language: "en", onboarded: true, autostart: true, disabled: [] as string[],
  clients: [{ ip: "192.168.1.61", can: "view" }], others: "none",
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

async function route(method: string, url: URL, body: any): Promise<unknown> {
  const p = url.pathname;
  const id = p.split("/").pop()!;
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
  if (p === "/api/admin/updates") return { supported: true, reason: "", status: "up_to_date", automatic: true, current: "0.1.0", latest: null, checked: now() };
  if (p === "/api/admin/agents/hooks") return hooks;
  if (p === "/api/admin/agents/install") {
    for (const agent of body.agents) hooks[agent] = { ...hooks[agent], state: body.remove ? "absent" : "installed" };
    return { hooks, errors: {} };
  }
  if (p.startsWith("/api/admin/plugin/")) {
    const plugin = manifest.plugins.find((x: any) => x.id === id);
    if (plugin) Object.assign(plugin, "enabled" in body ? { enabled: body.enabled } : {}, body.config ? { config: { ...plugin.config, ...body.config } } : {});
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
setInterval(() => {
  const m = state.media;
  if (m.playing && m.pos + now() - m.at > 74) setState({ media: { pos: 28, at: now() } });
  const drift = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v + (Math.random() - 0.5) * 8)));
  const s = state.system;
  const gpu = drift(s.gpu, 20, 60);
  setState({ system: { cpu: drift(s.cpu, 9, 48), gpu, gpus: [{ ...s.gpus[0], gpu }], net_down: Math.round(Math.random() * 60) / 10 } });
}, 2000);

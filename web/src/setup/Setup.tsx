import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { lang, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { Boot, Logo } from "../core/logo";
import {
  castTo, checkPort, discoverDevices, getNetwork, getSettings, restartAndOpen, saveSettings,
  type CastDevice, type Network, type SettingsView,
} from "../core/server";
import { api, loadPlugins, plugins, state } from "../core/store";
import { AccessList, useAccess, WebAddress } from "../edit/Access";
import { AgentHooks } from "../edit/AgentHooks";
import { Switch } from "../edit/ui";
import { ember } from "../widgets/core";

const STEPS = ["welcome", "pc", "hub", "discord", "agents", "extras", "done"] as const;
type Step = (typeof STEPS)[number];
const LABELS: Record<Step, string> = {
  welcome: "setup.welcome", pc: "setup.this_pc", hub: "setup.screen", discord: "setup.discord", agents: "hooks.ai_agents", extras: "editor.extensions", done: "setup.youre_all_set",
};

type Mode = "cast" | "web";
type Ctx = {
  view: SettingsView; setView: (v: SettingsView) => void;
  hubLit: boolean; setHubLit: (v: boolean) => void;
  seen: string | null; setSeen: (ip: string | null) => void;
  mode: Mode; setMode: (m: Mode) => void;
  agentsDone: boolean; setAgentsDone: (v: boolean) => void;
  go: (s: Step) => void;
};

function Choice(props: { on?: boolean; icon?: string; mark?: string; title: string; hint?: string; disabled?: boolean; nav?: boolean; onClick: () => void }) {
  return (
    <button type="button" class={`su-key${props.on ? " on" : ""}`} aria-pressed={props.nav ? undefined : props.on} disabled={props.disabled}
      onPointerDown={(e) => ember(e.currentTarget, e)} onClick={props.onClick}>
      <span class="ember" />
      {props.mark ? <span class="su-mark">{props.mark}</span> : <Icon name={props.icon ?? "grid"} size={28} />}
      <span class="su-key-title">{props.title}</span>
      {props.hint && <span class="su-key-hint">{props.hint}</span>}
    </button>
  );
}

function FixedNote({ text }: { text: string }) {
  return <p class="su-note"><Icon name="wifi" size={16} /><span>{text}</span></p>;
}

function Link({ href, children }: { href: string; children: ComponentChildren }) {
  return <a class="su-link" href={href} target="_blank" rel="noreferrer">{children}<Icon name="chevron-right" size={14} /></a>;
}

async function save(patch: Parameters<typeof saveSettings>[0], ctx: Ctx) {
  const v = await saveSettings(patch);
  ctx.setView({ ...v, restart: v.restart || ctx.view.restart });
  return v;
}


function Welcome({ ctx }: { ctx: Ctx }) {
  const s = ctx.view.settings;
  const pick = async (language: string) => {
    await save({ language }, ctx);
    await loadPlugins(); 
  };
  return (
    <>
      <h1>{t("setup.welcome_to_dashhub")}</h1>
      <p class="su-lead">{t("setup.a_screen_near_you_becomes")}</p>
      <h2>{t("setup.language")}</h2>
      <div class="su-keys">
        <Choice on={s.language === "auto"} icon="globe" title={t("setup.system")} hint={ctx.view.languages[ctx.view.system_language]} onClick={() => void pick("auto")} />
        {Object.entries(ctx.view.languages).map(([code, name]) => (
          <Choice key={code} on={s.language === code} mark={code.toUpperCase()} title={name} onClick={() => void pick(code)} />
        ))}
      </div>
    </>
  );
}

function ThisPc({ ctx, onReady }: { ctx: Ctx; onReady: (save: () => Promise<void>) => void }) {
  const s = ctx.view.settings;
  const [net, setNet] = useState<Network | null>(null);
  const [pcIp, setPcIp] = useState(s.pc_ip);
  const [port, setPort] = useState(String(s.port));
  const [free, setFree] = useState<boolean | null>(null);
  useEffect(() => void getNetwork().then(setNet), []);
  useEffect(() => {
    const id = setTimeout(() => void checkPort(Number(port) || 0).then((r) => setFree(r.free)), 250);
    return () => clearTimeout(id);
  }, [port]);
  onReady(async () => {
    const n = Number(port);
    if (!Number.isInteger(n) || n < 1024 || n > 65535 || free === false) {
      throw new Error(t("setup.this_port_cant_be_used_pick"));
    }
    if (pcIp !== s.pc_ip || n !== s.port) await save({ pc_ip: pcIp, port: n }, ctx);
  });
  const others = (net?.interfaces ?? []).filter((i) => i.ip !== net?.detected);
  return (
    <>
      <h1>{t("setup.this_pc")}</h1>
      <p class="su-lead">{t("setup.the_screen_loads_its_pages_from")}</p>
      <h2>{t("setup.this_pcs_address")}</h2>
      <div class="su-keys">
        <Choice on={pcIp === "auto"} icon="monitor" title={net?.detected ?? "…"} hint={t("setup.automatic")} onClick={() => setPcIp("auto")} />
        {others.map((i) => <Choice key={i.ip} on={pcIp === i.ip} icon="plug" title={i.ip} hint={i.name} onClick={() => setPcIp(i.ip)} />)}
      </div>
      <FixedNote text={t("setup.if_you_can_give_this_pc")} />
      <h2>{t("setup.port")}</h2>
      <div class="su-row">
        <input class="su-port" inputMode="numeric" aria-label={t("setup.port")} value={port} onInput={(e) => setPort(e.currentTarget.value.replace(/\D/g, ""))} />
        <button type="button" class="btn" onClick={() => void checkPort("random").then((r) => setPort(String(r.port)))}>{t("setup.random")}</button>
      </div>
      <p class={`su-hint${free === false ? " warn" : ""}`}>
        {free === false ? t("setup.another_app_already_uses_this_port") : t("setup.only_change_the_port_if_it")}
      </p>
    </>
  );
}

function CastPick({ ctx, ip, setIp }: { ctx: Ctx; ip: string; setIp: (ip: string) => void }) {
  const [devices, setDevices] = useState<CastDevice[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState(false);
  const [test, setTest] = useState<"idle" | "busy" | "ok" | "fail">("idle");
  const scan = async () => {
    setScanning(true);
    try {
      const found = (await discoverDevices()).devices;
      setDevices(found);
      const touch = found.filter((d) => d.touch);
      if (!ip && touch.length === 1) setIp(touch[0].ip);
    } finally {
      setScanning(false);
    }
  };
  useEffect(() => void scan(), []);
  const show = async () => {
    setTest("busy");
    try {
      if (ip !== ctx.view.settings.hub_ip) await save({ hub_ip: ip }, ctx);
      const r = await castTo();
      setTest(r.ok ? "ok" : "fail");
      if (r.ok) ctx.setHubLit(true);
    } catch {
      setTest("fail");
    }
  };
  const known = devices?.some((d) => d.ip === ip);
  const typed = manual || (!!ip && devices !== null && !known);
  return (
    <>
      <p class="su-hint">{t("setup.dashhub_looks_for_cast_devices")}</p>
      <h2>{scanning ? t("setup.searching_the_network") : t("setup.devices_found")}</h2>
      <div class="su-keys" aria-busy={scanning}>
        {scanning && (
          <div class="su-key su-scan" role="status">
            <span class="su-radar" aria-hidden="true"><i /><i /><i /><Icon name="monitor" size={24} /></span>
            <span class="su-key-title">{t("setup.searching")}</span>
            <span class="su-key-hint">{t("setup.this_takes_a_few_seconds")}</span>
          </div>
        )}
        {(devices ?? []).map((d) => (
          <Choice key={d.ip} on={ip === d.ip} icon={d.screen ? "monitor" : "volume"} title={d.name} disabled={!d.screen}
            hint={!d.screen ? t("setup.no_screen") : d.touch ? d.ip : t("setup.display_only_ip", { ip: d.ip })}
            onClick={() => { setIp(d.ip); setManual(false); setTest("idle"); }} />
        ))}
        <Choice on={typed} icon="plus" title={t("setup.enter_an_address")} hint={t("setup.if_yours_isnt_listed")} onClick={() => setManual(true)} />
      </div>
      {devices?.length === 0 && !scanning && <p class="su-hint">{t("setup.no_device_found_check_that_the")}</p>}
      {typed && (
        <div class="su-row">
          <input class="su-port" inputMode="decimal" placeholder="192.168.1.20" aria-label={t("setup.cast_device_address")} value={ip}
            onInput={(e) => { setIp(e.currentTarget.value.trim()); setTest("idle"); }} />
        </div>
      )}
      <div class="su-row">
        <button type="button" class={`btn${ctx.hubLit ? "" : " primary"}`} disabled={!ip || test === "busy"} onClick={() => void show()}>
          <Icon name="play" size={16} />{test === "busy" ? t("setup.showing") : t("setup.show_it_on_the_device")}
        </button>
        <button type="button" class="btn ghost" disabled={scanning} onClick={() => void scan()}>{scanning ? t("setup.searching") : t("setup.search_again")}</button>
      </div>
      {test === "ok" && <p class="su-ok"><Icon name="check" size={16} />{t("setup.the_page_is_showing_on_your")}</p>}
      {test === "fail" && <p class="su-hint warn">{t("setup.the_device_didnt_answer_check_that")}</p>}
      <FixedNote text={t("setup.do_the_same_for_the_cast")} />
    </>
  );
}

function BrowserPick({ ctx }: { ctx: Ctx }) {
  const s = ctx.view.settings;
  const live = useAccess();
  const [net, setNet] = useState<Network | null>(null);
  useEffect(() => void getNetwork().then(setNet), []);
  const allowed = live.connected.find((ip) => s.clients.some((c) => c.ip === ip)) ?? (s.others !== "none" ? live.connected[0] : undefined);
  useEffect(() => ctx.setSeen(allowed ?? null), [allowed]);
  return (
    <>
      <h2>{t("access.address_to_open")}</h2>
      <WebAddress view={ctx.view} detected={net?.detected} bare />
      <h2>{t("access.who_can_use_it")}</h2>
      <p class="su-hint su-hint-top">{t("access.only_devices_you_allow")}</p>
      <AccessList settings={s} live={live} onSave={(patch) => save(patch, ctx)} />
      <FixedNote text={t("access.dashhub_recognizes_devices_by_their_ip")} />
    </>
  );
}

function Hub({ ctx, onReady }: { ctx: Ctx; onReady: (save: () => Promise<void>) => void }) {
  const s = ctx.view.settings;
  const [ip, setIp] = useState(s.hub_ip);
  onReady(async () => {
    if (ctx.mode === "cast" && ip !== s.hub_ip) await save({ hub_ip: ip }, ctx);
  });
  return (
    <>
      <h1>{t("setup.your_screen")}</h1>
      <p class="su-lead">{t("setup.dashhub_shows_up_on_a_cast")}</p>
      <div class="su-keys">
        <Choice on={ctx.mode === "cast"} icon="broadcast" title={t("setup.cast_device")} hint={t("setup.nest_hub_chromecast_tv")} onClick={() => ctx.setMode("cast")} />
        <Choice on={ctx.mode === "web"} icon="globe" title={t("setup.web_browser")} hint={t("setup.tablet_phone_other_pc")} onClick={() => ctx.setMode("web")} />
      </div>
      {ctx.mode === "cast" ? <CastPick ctx={ctx} ip={ip} setIp={setIp} /> : <BrowserPick ctx={ctx} />}
    </>
  );
}

function Discord({ onReady }: { onReady: (save: () => Promise<void>) => void }) {
  const p = plugins.value.find((x) => x.id === "discord");
  const [id, setId] = useState(p?.config?.client_id ?? "");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const d = state.value.discord;
  const link = async () => {
    setBusy(true);
    try {
      await api("PUT", "/api/admin/plugin/discord", { enabled: true, config: { client_id: id.trim(), client_secret: secret.trim() } });
    } finally {
      setBusy(false);
    }
  };
  onReady(async () => {
    if (id.trim() && (secret.trim() || id.trim() !== p?.config?.client_id)) await link();
  });
  const status = d?.status === "ready" ? t("setup.connected_as_user", { user: d.user })
    : d?.status === "need_auth" ? t("setup.discord_is_waiting_for_your_approval")
    : d?.status === "closed" ? t("setup.discord_is_closed_open_it_and")
    : d?.status === "error" ? t("setup.error_error", { error: d.error }) : null;
  return (
    <>
      <h1>Discord</h1>
      <p class="su-lead">{t("setup.to_mute_your_mic_deafen_and")}</p>
      <ol class="su-steps">
        <li>{t("setup.open_the_discord_developer_portal_and")} <Link href="https://discord.com/developers/applications">{t("setup.open_the_portal")}</Link></li>
        <li>{t("setup.in_oauth2_add_the_redirect_url", { url: "http://localhost" })}</li>
        <li>{t("setup.still_in_oauth2_copy_the_client")}</li>
        <li>{t("setup.discord_then_opens_a_window_on")}</li>
      </ol>
      <div class="su-form">
        <label class="field"><span class="label">Client ID</span><input value={id} onInput={(e) => setId(e.currentTarget.value)} /></label>
        <label class="field"><span class="label">Client Secret</span>
          <input type="password" value={secret} placeholder={p?.secrets_set?.includes("client_secret") ? t("setup.already_saved") : ""} onInput={(e) => setSecret(e.currentTarget.value)} />
        </label>
      </div>
      <div class="su-row">
        <button type="button" class="btn" disabled={!id.trim() || busy} onClick={() => void link()}><Icon name="discord" size={16} />{t("setup.connect_discord")}</button>
        <Link href="https://discord.com/developers/docs/topics/rpc">{t("setup.local_api_documentation")}</Link>
      </div>
      {status && <p class={d?.status === "ready" ? "su-ok" : d?.status === "error" ? "su-hint warn" : "su-hint"}>{d?.status === "ready" && <Icon name="check" size={16} />}{status}</p>}
    </>
  );
}

function Agents({ ctx }: { ctx: Ctx }) {
  return (
    <>
      <h1>{t("hooks.ai_agents")}</h1>
      <p class="su-lead">{t("hooks.install_hooks_to_track_your_sessions")}</p>
      <AgentHooks onInstalled={ctx.setAgentsDone} />
    </>
  );
}

function Extras({ onReady }: { onReady: (save: () => Promise<void>) => void }) {
  const weather = plugins.value.find((p) => p.id === "weather");
  const [city, setCity] = useState(weather?.config?.city ?? "");
  const optional = plugins.value.filter((p) => !p.builtin);
  const toggle = async (id: string, on: boolean) => {
    await api("PUT", `/api/admin/plugin/${id}`, { enabled: on });
    await loadPlugins();
  };
  onReady(async () => {
    if (weather && city.trim() !== (weather.config?.city ?? "")) {
      await api("PUT", "/api/admin/plugin/weather", { enabled: true, config: { city: city.trim() } });
    }
  });
  return (
    <>
      <h1>{t("setup.weather_and_extensions")}</h1>
      <p class="su-lead">{t("setup.turn_on_only_what_you_use")}</p>
      {weather && (
        <>
          <h2>{t("setup.your_city_for_the_weather")}</h2>
          <div class="su-row">
            <input class="su-city" placeholder={t("setup.for_example_london")} aria-label={t("setup.city")} value={city} onInput={(e) => setCity(e.currentTarget.value)} />
          </div>
          <p class="su-hint">{t("setup.only_the_city_name_is_sent")}</p>
        </>
      )}
      <h2>{t("editor.extensions")}</h2>
      <div class="su-keys wide">
        {optional.map((p) => (
          <Choice key={p.id} on={p.enabled} icon={p.icon} title={p.name} onClick={() => void toggle(p.id, !p.enabled)} />
        ))}
      </div>
    </>
  );
}

function Done({ ctx }: { ctx: Ctx }) {
  const s = ctx.view.settings;
  const discord = state.value.discord?.status === "ready";
  const screens = [s.hub_ip, ...s.clients.map((c) => c.ip)].filter(Boolean).join(", ") || (s.others !== "none" ? t("setup.whole_network") : "");
  return (
    <>
      <h1>{t("setup.youre_all_set")}</h1>
      <p class="su-lead">{t("setup.your_pages_are_ready_in_the")}</p>
      <div class="su-keys">
        <Choice nav on={!!screens} icon="monitor" title={t("setup.screen")} hint={screens || t("setup.not_chosen_yet")} onClick={() => ctx.go("hub")} />
        <Choice nav on={discord} icon="discord" title={t("setup.discord")} hint={discord ? t("setup.connected") : t("setup.not_connected")} onClick={() => ctx.go("discord")} />
        <Choice nav on={ctx.agentsDone} icon="bot" title={t("hooks.ai_agents")} hint={ctx.agentsDone ? t("setup.installed") : undefined} onClick={() => ctx.go("agents")} />
      </div>
      {ctx.view.managed && (
        <label class="su-switch">
          <Switch checked={s.autostart} label={t("setup.start_dashhub_when_you_sign_in")} onChange={(autostart) => void save({ autostart }, ctx)} />
          <span>{t("setup.start_dashhub_when_you_sign_in_2")}</span>
        </label>
      )}
    </>
  );
}


function HubPreview({ ctx, step }: { ctx: Ctx; step: Step }) {
  const s = ctx.view.settings;
  const lit = ctx.hubLit || !!ctx.seen;
  const tips: Partial<Record<Step, string>> = {
    pc: t("setup.only_the_devices_you_allow_can"),
    hub: ctx.mode === "cast" ? t("setup.once_the_page_shows_on_a") : t("setup.a_device_allowed_to_view"),
    discord: t("setup.on_the_hub_mute_and_deafen"),
    agents: t("setup.a_session_waiting_for_your_answer"),
    extras: t("setup.each_extension_adds_its_keys_and"),
  };
  return (
    <aside class="su-hub" aria-label={t("setup.screen_preview")}>
      <div class={`su-device${lit ? " lit" : ""}`}>
        <div class="su-screen">
          {lit
            ? <iframe src="/" title={t("setup.screen_preview")} tabIndex={-1} aria-hidden="true" />
            : <span class="su-screen-empty">{t("setup.your_pages_will_show_up_here")}</span>}
        </div>
      </div>
      <p class="su-device-state">
        <span class={`su-dot${lit ? " on" : ""}`} />
        {ctx.hubLit ? t("setup.showing_on_ip", { ip: s.hub_ip })
          : ctx.seen ? t("setup.open_on_ip", { ip: ctx.seen })
          : s.hub_ip ? t("setup.device_selected_ip", { ip: s.hub_ip }) : t("setup.no_screen_yet")}
      </p>
      {tips[step] && <p class="su-tip">{tips[step]}</p>}
    </aside>
  );
}

export function Setup() {
  const [view, setView] = useState<SettingsView | null>(null);
  const [index, setIndex] = useState(0);
  const [reached, setReached] = useState(0);
  const [hubLit, setHubLit] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("cast");
  const [agentsDone, setAgentsDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<(() => Promise<void>) | null>(null);
  const onReady = (fn: () => Promise<void>) => (pending.current = fn);

  useEffect(() => {
    void getSettings().then((v) => {
      setView(v);
      setHubLit(!!v.settings.hub_ip && v.settings.onboarded);
      if (!v.settings.hub_ip && (v.settings.clients.length || v.settings.others !== "none")) setMode("web");
    });
  }, []);
  void lang.value;
  document.title = t("setup.welcome_to_dashhub");
  if (!view) return <Boot text={t("editor.loading")} />;

  const step = STEPS[index];
  const go = (s: Step) => { setError(null); pending.current = null; setIndex(STEPS.indexOf(s)); };
  const ctx: Ctx = { view, setView, hubLit, setHubLit, seen, setSeen, mode, setMode, agentsDone, setAgentsDone, go };
  const finish = async () => {
    setBusy(true);
    try {
      const v = await saveSettings({ onboarded: true });
      if (v.restart || view.restart) await restartAndOpen("/edit");
      else location.href = "/edit";
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const next = async (keep: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (keep && pending.current) await pending.current();
      pending.current = null;
      setIndex(index + 1);
      setReached(Math.max(reached, index + 1));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="ed su">
      <nav class="su-rail" aria-label={t("setup.steps")}>
        <div class="su-brand"><Logo size={30} intro />DashHub</div>
        <ol>
          {STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" class={`su-stepbtn${i === index ? " on" : ""}`} aria-current={i === index ? "step" : undefined}
                disabled={i > reached} onClick={() => go(s)}>
                <span class="su-num">{i < reached && i !== index ? <Icon name="check" size={14} /> : i + 1}</span>
                {t(LABELS[s])}
              </button>
            </li>
          ))}
        </ol>
        <button type="button" class="btn ghost su-skipall" disabled={busy} onClick={() => void finish()}>{t("setup.skip_setup")}</button>
      </nav>

      <main class="su-main">
        <div class="su-step" key={`${step}-${lang.value}`}>
          {step === "welcome" && <Welcome ctx={ctx} />}
          {step === "pc" && <ThisPc ctx={ctx} onReady={onReady} />}
          {step === "hub" && <Hub ctx={ctx} onReady={onReady} />}
          {step === "discord" && <Discord onReady={onReady} />}
          {step === "agents" && <Agents ctx={ctx} />}
          {step === "extras" && <Extras onReady={onReady} />}
          {step === "done" && <Done ctx={ctx} />}
        </div>
        <footer class="su-foot">
          <span class="su-count">{t("setup.step_n_of_total", { n: index + 1, total: STEPS.length })}</span>
          {error && <span class="su-error" role="alert">{error}</span>}
          {step === "done" ? (
            <button type="button" class="btn primary" disabled={busy} onClick={() => void finish()}>
              {busy ? t("setup.opening") : t("setup.open_the_editor")}<Icon name="chevron-right" size={16} />
            </button>
          ) : (
            <>
              {step !== "welcome" && <button type="button" class="btn ghost" disabled={busy} onClick={() => void next(false)}>{t("setup.skip")}</button>}
              <button type="button" class={`btn${step === "hub" && !hubLit && !seen ? "" : " primary"}`} disabled={busy} onClick={() => void next(true)}>
                {step === "welcome" ? t("setup.get_started") : t("hub.continue")}<Icon name="chevron-right" size={16} />
              </button>
            </>
          )}
        </footer>
      </main>

      <HubPreview ctx={ctx} step={step} />
    </div>
  );
}

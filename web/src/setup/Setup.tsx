import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { OldEngine } from "../core/engine";
import { lang, locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { Boot, Logo } from "../core/logo";
import {
	castTo,
	checkPort,
	deviceAddress,
	deviceLabel,
	discoverDevices,
	editorColor,
	getNetwork,
	getSettings,
	loadEditorAccent,
	restartAndOpen,
	saveSettings,
	type AccessState,
	type Can,
	type CastDevice,
	type Network,
	type SettingsView,
} from "../core/server";
import { accentOf, api, applyMode, deck, enabledPlugins, hosting, loadPlugins, plugins, state, systemLight, type Deck, type PluginInfo } from "../core/store";
import { lightAt } from "../core/theme";
import { AccessList, Allow, connections, useAccess, usePhoneAddress, WebAddress } from "../edit/Access";
import { AgentHooks } from "../edit/AgentHooks";
import { PageCode, useCast } from "../edit/Cast";
import { CatalogueState, PagePreview, pickedLine, useCatalogue, type CatalogueData } from "../edit/Catalogue";
import { CompanionApps } from "../edit/CompanionApps";
import { QuickSettings } from "../edit/Extensions";
import { gridRows, uid } from "../edit/model";
import { DeckGrid, type Grid } from "../edit/StreamDeck";
import { ACCENTS, Modal, Switch, Toast } from "../edit/ui";
import { ember } from "../widgets/core";

const STEPS = ["welcome", "linux", "macos", "device", "want", "connect"] as const;
type Step = (typeof STEPS)[number];
const LABELS: Record<Step, string> = {
	welcome: "setup.language",
	linux: "setup.linux",
	macos: "setup.mac_title",
	device: "setup.step_device",
	want: "setup.step_want",
	connect: "setup.step_connect",
};
const sv = () => (hosting.value === "server" ? "_server" : "");

type Mode = "phone" | "iphone" | "cast" | "web" | "deck";
const BROWSER: Mode[] = ["phone", "iphone", "web"];
type Ctx = {
	view: SettingsView;
	setView: (v: SettingsView) => void;
	hubLit: boolean;
	setHubLit: (v: boolean) => void;
	seen: string | null;
	setSeen: (ip: string | null) => void;
	mode: Mode | null;
	setMode: (m: Mode) => void;
	macos: boolean;
};
type Ready = (save: () => Promise<void>) => void;
/** Savers of the parts of a step, all run when the owner moves on. */
type Savers = Record<string, () => Promise<void>>;

function Choice(props: { on?: boolean; icon?: string; image?: string; mark?: string; title: string; hint?: string; disabled?: boolean; onClick: () => void }) {
	const [failed, setFailed] = useState(false);
	return (
		<button
			type="button"
			class={`su-key${props.on ? " on" : ""}`}
			aria-pressed={props.on}
			disabled={props.disabled}
			onPointerDown={(e) => ember(e.currentTarget, e)}
			onClick={props.onClick}>
			<span class="ember" />
			{props.on && (
				<span class="su-check" aria-hidden="true">
					<Icon name="check" size={14} />
				</span>
			)}
			{props.mark ? (
				<span class="su-mark">{props.mark}</span>
			) : props.image && !failed ? (
				<img class="su-app-icon" src={props.image} width={28} height={28} alt="" onError={() => setFailed(true)} />
			) : (
				<Icon name={props.icon ?? "grid"} size={28} />
			)}
			<span class="su-key-title">{props.title}</span>
			{props.hint && <span class="su-key-hint">{props.hint}</span>}
		</button>
	);
}

function FixedNote({ text }: { text: string }) {
	return (
		<p class="su-note">
			<Icon name="wifi" size={16} />
			<span>{text}</span>
		</p>
	);
}

const glide = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

function Link({ href, children }: { href: string; children: ComponentChildren }) {
	return (
		<a class="su-link" href={href} target="_blank" rel="noreferrer">
			{children}
			<Icon name="chevron-right" size={14} />
		</a>
	);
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
			<p class="su-lead">{t("setup.welcome_lead")}</p>
			<OldEngine />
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

type LinuxDeps = {
	linux: boolean;
	distro?: string;
	family?: string | null;
	command?: string;
	can_install?: boolean;
	missing: { id: string; tool: string; package: string | null }[];
	ok?: boolean;
	error?: string;
};

const LINUX_ITEMS: Record<string, [icon: string, title: string, hint: string]> = {
	audio: ["volume", "setup.linux_audio", "setup.linux_audio_hint"],
	clipboard: ["copy", "setup.linux_clipboard", "setup.linux_clipboard_hint"],
	focus: ["monitor", "setup.linux_focus", "setup.linux_focus_hint"],
	screen: ["mouse", "setup.linux_screen", "setup.linux_screen_hint"],
	links: ["external", "setup.linux_links", "setup.linux_links_hint"],
	dialog: ["folder", "setup.linux_dialog", "setup.linux_dialog_hint"],
	ping: ["wifi", "setup.linux_ping", "setup.linux_ping_hint"],
	uinput: ["keyboard", "setup.linux_uinput", "setup.linux_uinput_hint"],
};

function LinuxStep({ deps, setDeps }: { deps: LinuxDeps; setDeps: (d: LinuxDeps) => void }) {
	const [busy, setBusy] = useState(false);
	const [copied, setCopied] = useState(false);
	const install = async () => {
		setBusy(true);
		try {
			setDeps(await api<LinuxDeps>("POST", "/api/admin/linux/install"));
		} catch (e) {
			setDeps({ ...deps, ok: false, error: (e as Error).message });
		} finally {
			setBusy(false);
		}
	};
	const copy = async () => {
		await navigator.clipboard.writeText(deps.command ?? "");
		setCopied(true);
		setTimeout(() => setCopied(false), 1600);
	};
	const tools = deps.missing.filter((m) => !m.package && m.id !== "uinput").map((m) => m.tool);
	return (
		<>
			<h1>{t("setup.linux_title")}</h1>
			{deps.missing.length ? (
				<>
					<p class="su-lead">{t("setup.linux_lead", { distro: deps.distro ?? "Linux" })}</p>
					<ul class="su-deps">
						{deps.missing.map((m) => {
							const [icon, title, hint] = LINUX_ITEMS[m.id] ?? ["settings", m.tool, ""];
							return (
								<li key={m.id}>
									<Icon name={icon} size={20} />
									<span>
										<strong>{t(title)}</strong>
										{hint && t(hint)}
									</span>
									<code dir="ltr">{m.package ?? m.tool}</code>
								</li>
							);
						})}
					</ul>
					{deps.can_install && (
						<div class="su-row">
							<button type="button" class="btn primary" disabled={busy} onClick={() => void install()}>
								<Icon name="download" size={16} />
								{busy ? t("setup.linux_installing") : t("setup.linux_install")}
							</button>
						</div>
					)}
					{busy && (
						<p class="su-hint" role="status">
							{t("setup.linux_password")}
						</p>
					)}
					{deps.ok === false && (
						<p class="su-hint warn" role="alert">
							{deps.error === "cancelled" ? t("setup.linux_cancelled") : t("setup.linux_failed")}
						</p>
					)}
					{deps.ok && (
						<p class="su-hint" role="status">
							{t("setup.linux_partial")}
						</p>
					)}
					{deps.ok === false && deps.error && deps.error !== "cancelled" && (
						<pre class="su-cmd su-cmd-log" dir="ltr">
							{deps.error}
						</pre>
					)}
					{deps.command && (
						<>
							<h2>{t("setup.linux_or_run")}</h2>
							<div class="su-cmd-box">
								<pre class="su-cmd" dir="ltr">
									{deps.command}
								</pre>
								<button type="button" class="btn ghost" onClick={() => void copy()}>
									<Icon name={copied ? "check" : "copy"} size={16} />
									{copied ? t("setup.linux_copied") : t("setup.linux_copy")}
								</button>
							</div>
						</>
					)}
					{tools.length > 0 && !deps.family && <p class="su-hint">{t("setup.linux_unknown", { tools: tools.join(", ") })}</p>}
					<p class="su-note">
						<Icon name="alert" size={16} />
						<span>{t("setup.linux_skip_note")}</span>
					</p>
				</>
			) : (
				<p class="su-ok">
					<Icon name="check" size={16} />
					{t("setup.linux_all_set")}
				</p>
			)}
		</>
	);
}

type MacPermissions = { macos: boolean; arch?: string; accessibility?: boolean; screen?: boolean | null };
type AutomationResult = { automation: "granted" | "denied" | "unknown" | "not_running" };

function MacStep({ status, setStatus }: { status: MacPermissions; setStatus: (value: MacPermissions) => void }) {
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [media, setMedia] = useState<Record<string, AutomationResult["automation"]>>({});
	const refresh = async () => {
		try {
			setStatus(await api<MacPermissions>("GET", "/api/admin/macos/permissions"));
		} catch {
			setError(t("setup.mac_check_failed"));
		}
	};
	useEffect(() => {
		const onFocus = () => {
			void refresh();
		};
		window.addEventListener("focus", onFocus);
		const timer = window.setInterval(onFocus, 3000);
		return () => {
			window.removeEventListener("focus", onFocus);
			window.clearInterval(timer);
		};
	}, []);
	const act = async (action: string, target?: string) => {
		setBusy(target ?? action);
		setError("");
		try {
			if (action === "automation") {
				const result = await api<AutomationResult>("POST", "/api/admin/macos/permissions", { action, target });
				if (target) setMedia((old) => ({ ...old, [target]: result.automation }));
			} else {
				setStatus(await api<MacPermissions>("POST", "/api/admin/macos/permissions", { action, target }));
			}
		} catch {
			setError(t("setup.mac_check_failed"));
		} finally {
			setBusy("");
		}
	};
	const chip = status.arch === "arm64" ? "Apple Silicon" : status.arch === "x86_64" ? "Intel" : (status.arch ?? "macOS");
	const automationLabels = { granted: "setup.mac_granted", denied: "setup.mac_denied", unknown: "setup.mac_unknown", not_running: "setup.mac_not_running" } as const;
	const button = (label: string, action: string, target?: string) => (
		<button type="button" class="btn" disabled={!!busy} onClick={() => void act(action, target)}>
			{t(label)}
		</button>
	);
	return (
		<>
			<h1>{t("setup.mac_title")}</h1>
			<p class="su-lead">{t("setup.mac_intro")}</p>
			<p class="su-hint">{t("setup.mac_chip", { chip })}</p>
			<section class="su-app-config">
				<header>
					<Icon name="keyboard" size={23} />
					<h2>{t("setup.mac_accessibility")}</h2>
				</header>
				<p class="su-hint">{t("setup.mac_accessibility_hint")}</p>
				<p class={status.accessibility ? "su-ok" : "su-hint warn"} role="status">
					{t(status.accessibility ? "setup.mac_granted" : "setup.mac_not_granted")}
				</p>
				<div class="su-row">
					{button("setup.mac_request", "accessibility")}
					{button("setup.mac_open_settings", "open", "accessibility")}
				</div>
			</section>
			<section class="su-app-config">
				<header>
					<Icon name="wifi" size={23} />
					<h2>{t("setup.mac_network")}</h2>
				</header>
				<p class="su-hint">{t("setup.mac_network_hint")}</p>
				<div class="su-row">{button("setup.mac_open_settings", "open", "network")}</div>
			</section>
			<section class="su-app-config">
				<header>
					<Icon name="music" size={23} />
					<h2>{t("setup.mac_automation")}</h2>
				</header>
				<p class="su-hint">{t("setup.mac_automation_hint")}</p>
				{(["music", "spotify"] as const).map((id) => (
					<div key={id} class="su-row">
						{button(id === "music" ? "setup.mac_allow_music" : "setup.mac_allow_spotify", "automation", id)}
						{media[id] && (
							<span class="su-hint" role="status">
								{t(automationLabels[media[id]])}
							</span>
						)}
					</div>
				))}
				<div class="su-row">{button("setup.mac_open_settings", "open", "automation")}</div>
			</section>
			<section class="su-app-config">
				<header>
					<Icon name="monitor" size={23} />
					<h2>{t("setup.mac_screen")}</h2>
				</header>
				<p class="su-hint">{t("setup.mac_screen_hint")}</p>
				{status.screen !== null && status.screen !== undefined && (
					<p class="su-hint" role="status">
						{t(status.screen ? "setup.mac_granted" : "setup.mac_not_granted")}
					</p>
				)}
				<div class="su-row">{button("setup.mac_open_settings", "open", "screen")}</div>
			</section>
			<section class="su-app-config">
				<header>
					<Icon name="folder" size={23} />
					<h2>{t("setup.mac_files")}</h2>
				</header>
				<p class="su-hint">{t("setup.mac_files_hint")}</p>
				<div class="su-row">{button("setup.mac_open_settings", "open", "files")}</div>
			</section>
			<section class="su-app-config">
				<header>
					<Icon name="settings" size={23} />
					<h2>{t("setup.mac_login")}</h2>
				</header>
				<p class="su-hint">{t("setup.mac_login_hint")}</p>
				<div class="su-row">{button("setup.mac_open_settings", "open", "login")}</div>
			</section>
			<p class="su-note">
				<Icon name="alert" size={16} />
				<span>{t("setup.mac_skip_note")}</span>
			</p>
			<div class="su-row">
				<button type="button" class="btn" disabled={!!busy} onClick={() => void refresh()}>
					{t("setup.mac_refresh")}
				</button>
			</div>
			{busy && (
				<p class="su-hint" role="status">
					{t("setup.mac_wait_for_system")}
				</p>
			)}
			{error && (
				<p class="su-error" role="alert">
					{error}
				</p>
			)}
		</>
	);
}

/** The PC's address and port, folded away: it opens by itself only when the port is taken or the automatic address can't be reached. */
function NetworkSettings({ ctx, savers }: { ctx: Ctx; savers: Savers }) {
	const s = ctx.view.settings;
	const [net, setNet] = useState<Network | null>(null);
	const [picked, setPicked] = useState<string[] | null>(null);
	const [port, setPort] = useState(String(s.port));
	const [free, setFree] = useState<boolean | null>(null);
	const [open, setOpen] = useState(false);
	useEffect(() => void getNetwork().then(setNet), []);
	useEffect(() => {
		const id = setTimeout(() => void checkPort(Number(port) || 0).then((r) => setFree(r.free)), 250);
		return () => clearTimeout(id);
	}, [port]);
	savers.network = async () => {
		const n = Number(port);
		if (!Number.isInteger(n) || n < 1024 || n > 65535 || free === false) {
			throw new Error(t("setup.this_port_cant_be_used_pick"));
		}
		if (picked || n !== s.port) await save({ ...(picked && { interfaces: picked, pc_ip: "auto" }), port: n }, ctx);
	};
	const { list, chosen: saved } = connections(net, s);
	const chosen = picked ?? saved;
	const toggle = (name: string) => setPicked(chosen.includes(name) ? chosen.filter((n) => n !== name) : [...chosen, name]);
	const detected = net?.interfaces.find((i) => i.ip === net.detected);
	const unreachable =
		!!net &&
		(!net.detected ||
			/^(127|0|169\.254)\./.test(net.detected) ||
			(net.interfaces.length > 0 && !detected) ||
			(saved.length > 0 && list.every((c) => !saved.includes(c.name) || !c.ips.length)));
	// Opens once when something needs a look, and never closes under the owner while they fix it.
	const needed = free === false || unreachable;
	useEffect(() => {
		if (needed) setOpen(true);
	}, [needed]);
	return (
		<details class="advanced su-more" open={open}>
			<summary>
				<Icon name="chevron-down" size={14} />
				{t("setup.network_settings")}
			</summary>
			<p class="su-hint">{t(`setup.the_screen_loads_its_pages_from${sv()}`)}</p>
			<h2>{t(`setup.this_pcs_address${sv()}`)}</h2>
			<div class="su-keys">
				<Choice on={!chosen.length} icon="monitor" title={t("setup.automatic")} hint={detected?.name ?? net?.detected ?? "…"} onClick={() => setPicked([])} />
				{list.map((c) => (
					<Choice
						key={c.name}
						on={chosen.includes(c.name)}
						icon="plug"
						title={[...new Set(c.ips)].join(", ") || t("settings.disconnected")}
						hint={c.name}
						onClick={() => toggle(c.name)}
					/>
				))}
			</div>
			{list.length > 1 && <p class="su-hint">{t(`setup.several_networks_hint${sv()}`)}</p>}
			<FixedNote
				text={ctx.mode === "cast" ? `${t(`setup.if_you_can_give_this_pc${sv()}`)} ${t("setup.do_the_same_for_the_cast")}` : t(`setup.if_you_can_give_this_pc${sv()}`)}
			/>
			<h2>{t("setup.port")}</h2>
			<div class="su-row">
				<input class="su-port" inputMode="numeric" aria-label={t("setup.port")} value={port} onInput={(e) => setPort(e.currentTarget.value.replace(/\D/g, ""))} />
				<button type="button" class="btn" onClick={() => void checkPort("random").then((r) => setPort(String(r.port)))}>
					{t("setup.random")}
				</button>
			</div>
			<p class={`su-hint${free === false ? " warn" : ""}`}>{free === false ? t("setup.another_app_already_uses_this_port") : t("setup.only_change_the_port_if_it")}</p>
		</details>
	);
}

/** Saves the Cast screens picked here, keeping what each one already showed. */
function saveScreens(ips: string[], ctx: Ctx, names: Record<string, string>) {
	const before = ctx.view.settings.casts;
	const casts = ips.map((ip) => before.find((c) => c.ip === ip) ?? { ip, name: names[ip] ?? "", show: "" });
	const same = casts.length === before.length && casts.every((c, i) => c.ip === before[i].ip);
	return same ? Promise.resolve() : save({ casts }, ctx);
}

function useDevices(onFound?: (found: CastDevice[]) => void) {
	const [devices, setDevices] = useState<CastDevice[] | null>(null);
	const [scanning, setScanning] = useState(false);
	const scan = async () => {
		setScanning(true);
		try {
			const found = (await discoverDevices()).devices;
			setDevices(found);
			onFound?.(found);
		} finally {
			setScanning(false);
		}
	};
	useEffect(() => void scan(), []);
	return { devices, scanning, scan };
}

function Scanning() {
	return (
		<div class="su-key su-scan" role="status">
			<span class="su-radar" aria-hidden="true">
				<i />
				<i />
				<i />
				<Icon name="monitor" size={24} />
			</span>
			<span class="su-key-title">{t("setup.searching")}</span>
			<span class="su-key-hint">{t("setup.this_takes_a_few_seconds")}</span>
		</div>
	);
}

/** Nothing answered the search: the two ways forward, instead of a button that can't be pressed. */
function NoneFound({ ctx, scan }: { ctx: Ctx; scan: () => unknown }) {
	return (
		<div class="su-row">
			<button type="button" class="btn primary" onClick={() => void scan()}>
				<Icon name="refresh" size={16} />
				{t("setup.search_again")}
			</button>
			<button type="button" class="btn" onClick={() => ctx.setMode("web")}>
				<Icon name="globe" size={16} />
				{t("setup.use_a_browser_instead")}
			</button>
		</div>
	);
}

function CastPick({ ctx, ip, setIp, names }: { ctx: Ctx; ip: string; setIp: (ip: string) => void; names: Record<string, string> }) {
	const [manual, setManual] = useState(false);
	const [test, setTest] = useState<"idle" | "busy" | "ok" | "fail">("idle");
	const { devices, scanning, scan } = useDevices((found) => {
		for (const d of found) names[d.ip] = d.name;
		const touch = found.filter((d) => d.touch);
		if (!ip && touch.length === 1) setIp(touch[0].ip);
	});
	const show = async () => {
		setTest("busy");
		try {
			await saveScreens([ip], ctx, names);
			const r = await castTo(ip);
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
				{scanning && <Scanning />}
				{(devices ?? []).map((d) => (
					<Choice
						key={d.ip}
						on={ip === d.ip}
						icon={d.screen ? "monitor" : "volume"}
						title={d.name}
						disabled={!d.screen}
						hint={!d.screen ? t("setup.no_screen") : d.touch ? d.ip : t("setup.display_only_ip", { ip: d.ip })}
						onClick={() => {
							setIp(d.ip);
							setManual(false);
							setTest("idle");
						}}
					/>
				))}
				<Choice on={typed} icon="plus" title={t("setup.enter_an_address")} hint={t("setup.if_yours_isnt_listed")} onClick={() => setManual(true)} />
			</div>
			{devices?.length === 0 && !scanning && <p class="su-hint">{t("setup.no_device_found_check_that_the")}</p>}
			{typed && (
				<div class="su-row">
					<input
						class="su-port"
						placeholder="192.168.1.20"
						aria-label={t("setup.cast_device_address")}
						value={ip}
						onInput={(e) => {
							setIp(e.currentTarget.value.trim().toLowerCase());
							setTest("idle");
						}}
					/>
				</div>
			)}
			{devices?.length === 0 && !scanning && !typed ? (
				<NoneFound ctx={ctx} scan={scan} />
			) : (
				<div class="su-row">
					<button type="button" class={`btn${ctx.hubLit ? "" : " primary"}`} disabled={!ip || test === "busy"} onClick={() => void show()}>
						<Icon name="play" size={16} />
						{test === "busy" ? t("setup.showing") : t("setup.show_it_on_the_device")}
					</button>
					<button type="button" class="btn ghost" disabled={scanning} onClick={() => void scan()}>
						{scanning ? t("setup.searching") : t("setup.search_again")}
					</button>
				</div>
			)}
			{test === "ok" && (
				<p class="su-ok">
					<Icon name="check" size={16} />
					{t("setup.the_page_is_showing_on_your")}
				</p>
			)}
			{test === "fail" && <CastFailed ip={ip} />}
		</>
	);
}

function CastPickMany({ ctx, ips, setIps, names }: { ctx: Ctx; ips: string[]; setIps: (ips: string[]) => void; names: Record<string, string> }) {
	const [manual, setManual] = useState(false);
	const [draft, setDraft] = useState("");
	const [test, setTest] = useState<Record<string, "busy" | "ok" | "fail">>({});
	const { devices, scanning, scan } = useDevices((found) => found.forEach((d) => (names[d.ip] = d.name)));
	const toggle = (ip: string) => {
		setIps(ips.includes(ip) ? ips.filter((x) => x !== ip) : [...ips, ip]);
		setTest(({ [ip]: _, ...rest }) => rest);
	};
	const add = () => {
		const ip = draft.trim().toLowerCase();
		if (!deviceAddress(ip)) return;
		if (!ips.includes(ip)) setIps([...ips, ip]);
		setDraft("");
	};
	const show = async () => {
		setTest(Object.fromEntries(ips.map((ip) => [ip, "busy"])));
		try {
			await saveScreens(ips, ctx, names);
		} catch {
			return setTest(Object.fromEntries(ips.map((ip) => [ip, "fail"])));
		}
		await Promise.all(
			ips.map(async (ip) => {
				const r = await castTo(ip).catch(() => ({ ok: false }));
				setTest((now) => ({ ...now, [ip]: r.ok ? "ok" : "fail" }));
				if (r.ok) ctx.setHubLit(true);
			})
		);
	};
	const state = (ip: string) =>
		test[ip] === "ok" ? t("setup.cast_phase_showing") : test[ip] === "fail" ? t("setup.no_answer") : test[ip] === "busy" ? t("setup.showing") : undefined;
	const typed = ips.filter((ip) => !devices?.some((d) => d.ip === ip));
	const failed = ips.find((ip) => test[ip] === "fail");
	const busy = Object.values(test).includes("busy");
	return (
		<>
			<p class="su-hint">{t("setup.tick_every_screen")}</p>
			<h2>{scanning ? t("setup.searching_the_network") : t("setup.devices_found")}</h2>
			<div class="su-keys" aria-busy={scanning}>
				{scanning && <Scanning />}
				{(devices ?? []).map((d) => (
					<Choice
						key={d.ip}
						on={ips.includes(d.ip)}
						icon={d.screen ? "monitor" : "volume"}
						title={d.name}
						disabled={!d.screen}
						hint={!d.screen ? t("setup.no_screen") : (state(d.ip) ?? d.ip)}
						onClick={() => toggle(d.ip)}
					/>
				))}
				{typed.map((ip) => (
					<Choice key={ip} on icon="monitor" title={ip} hint={state(ip) ?? t("setup.typed_address")} onClick={() => toggle(ip)} />
				))}
				<Choice on={manual} icon="plus" title={t("setup.enter_an_address")} hint={t("setup.if_yours_isnt_listed")} onClick={() => setManual(true)} />
			</div>
			{devices?.length === 0 && !scanning && <p class="su-hint">{t("setup.no_device_found_check_that_the")}</p>}
			{manual && (
				<div class="su-row">
					<input
						class="su-port"
						placeholder="192.168.1.20"
						aria-label={t("setup.cast_device_address")}
						value={draft}
						onInput={(e) => setDraft(e.currentTarget.value)}
						onKeyDown={(e) => e.key === "Enter" && add()}
					/>
					<button type="button" class="btn" onClick={add}>
						<Icon name="plus" size={16} />
						{t("setup.add_screen")}
					</button>
				</div>
			)}
			{devices?.length === 0 && !scanning && !ips.length && !manual ? (
				<NoneFound ctx={ctx} scan={scan} />
			) : (
				<div class="su-row">
					<button type="button" class={`btn${ctx.hubLit ? "" : " primary"}`} disabled={!ips.length || busy} onClick={() => void show()}>
						<Icon name="play" size={16} />
						{busy ? t("setup.showing") : t("setup.show_it_on_n_screens", { n: ips.length })}
					</button>
					<button type="button" class="btn ghost" disabled={scanning} onClick={() => void scan()}>
						{scanning ? t("setup.searching") : t("setup.search_again")}
					</button>
				</div>
			)}
			{failed && <CastFailed ip={failed} />}
			<p class="su-note">
				<Icon name="layers" size={16} />
				<span>{t("setup.each_screen_follows_the_pc_for_now")}</span>
			</p>
		</>
	);
}

/** After a failed test: say what was checked, and offer the page address as a QR code instead. */
function CastFailed({ ip }: { ip: string }) {
	const { cast } = useCast(5000);
	const screen = cast?.casts.find((c) => c.ip === ip);
	const why =
		screen?.reachable === false
			? t("setup.the_device_doesnt_answer_at_ip", { ip })
			: screen?.reachable
				? t("setup.the_device_answers_but_refused_the_cast")
				: t("setup.the_device_didnt_answer_check_that");
	return (
		<>
			<p class="su-hint warn" role="alert">
				{why}
			</p>
			{cast && <PageCode url={cast.url} />}
		</>
	);
}

/** The device that just opened the page, with one button to let it in. The full access list stays folded below. */
function SeenDevice({ ctx, live, ip, refresh }: { ctx: Ctx; live: AccessState; ip?: string; refresh: () => void }) {
	const s = ctx.view.settings;
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const clients = live.clients ?? s.clients;
	const [granted, setGranted] = useState<string>();
	const shown =
		live.connected.find((x) => clients.some((c) => c.ip === x)) ??
		(s.others !== "none" ? live.connected[0] : undefined) ??
		(granted && clients.some((c) => c.ip === granted) ? granted : undefined);
	const allow = async (can: Can) => {
		if (!ip) return;
		setBusy(true);
		setError("");
		try {
			const { settings } = await getSettings();
			await save({ clients: [...settings.clients.filter((c) => c.ip !== ip), { ip, can }] }, ctx);
			setGranted(ip);
			refresh();
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	if (ip) {
		const name = deviceLabel(ip, live.names?.[ip]);
		return (
			<section class="su-seen asks" aria-live="polite">
				<div class="su-seen-head">
					<Icon name="smartphone" size={24} />
					<span class="su-seen-text">
						<strong>{t("setup.seen_asks", { name })}</strong>
						<span>{t("setup.seen_asks_hint")}</span>
					</span>
				</div>
				{ip === live.shared && (
					<p class="su-hint warn" role="note">
						{t("access.shared_address", { ip })}
					</p>
				)}
				<div class="su-row">
					<Allow label={name} busy={busy} onAllow={(can) => void allow(can)} />
					{error && (
						<span class="su-error" role="alert">
							{error}
						</span>
					)}
				</div>
			</section>
		);
	}
	if (shown) {
		return (
			<section class="su-seen ok" aria-live="polite">
				<div class="su-seen-head">
					<Icon name="check" size={24} />
					<span class="su-seen-text">
						<strong>{t("setup.seen_allowed", { name: deviceLabel(shown, live.names?.[shown]) })}</strong>
					</span>
				</div>
			</section>
		);
	}
	return <Waiting />;
}

// A device that never shows up is almost always on another network or stopped by the PC's firewall: say so after a while.
function Waiting() {
	const [long, setLong] = useState(false);
	useEffect(() => {
		const timer = window.setTimeout(() => setLong(true), 20000);
		return () => window.clearTimeout(timer);
	}, []);
	return (
		<section class="su-seen" aria-live="polite">
			<div class="su-seen-head">
				<span class="su-radar" aria-hidden="true">
					<i />
					<i />
					<i />
					<Icon name="smartphone" size={20} />
				</span>
				<span class="su-seen-text">
					<strong>{t("setup.seen_waiting")}</strong>
					<span>{t("setup.seen_waiting_hint")}</span>
				</span>
			</div>
			{long && (
				<ul class="su-checks">
					<li>{t("setup.seen_slow_wifi")}</li>
					<li>{t("setup.seen_slow_address")}</li>
					<li>{t("setup.seen_slow_firewall")}</li>
				</ul>
			)}
		</section>
	);
}

function BrowserPick({ ctx }: { ctx: Ctx }) {
	const s = ctx.view.settings;
	const [live, refreshAccess] = useAccess();
	const [net, setNet] = useState<Network | null>(null);
	useEffect(() => void getNetwork().then(setNet), []);
	const phone = usePhoneAddress(net);
	const clients = live.clients ?? s.clients;
	const allowed = live.connected.find((ip) => clients.some((c) => c.ip === ip)) ?? (s.others !== "none" ? live.connected[0] : undefined);
	useEffect(() => ctx.setSeen(allowed ?? null), [allowed]);
	const asking = live.refused.find((ip) => !s.casts.some((c) => c.ip === ip) && !clients.some((c) => c.ip === ip));
	return (
		<>
			<div class="su-qr">
				<img src={phone.qr} width={184} height={184} alt={t("setup.qr_code_of_the_page_address")} />
				<div class="su-qr-text">
					<h2>{t("access.address_to_open")}</h2>
					{phone.picker}
					<WebAddress view={ctx.view} detected={phone.ip ?? net?.detected} bare />
				</div>
			</div>
			<SeenDevice ctx={ctx} live={live} ip={asking} refresh={refreshAccess} />
			{ctx.mode === "iphone" && (
				<p class="su-note">
					<Icon name="plus" size={16} />
					<span>{t("setup.iphone_home_screen")}</span>
				</p>
			)}
			{(ctx.mode === "iphone" || ctx.mode === "phone") && (
				<p class="su-note">
					<Icon name="sun" size={16} />
					<span>{t(ctx.mode === "iphone" ? "setup.stay_awake_ios" : "setup.stay_awake_android")}</span>
				</p>
			)}
			{ctx.mode === "web" && <p class="su-hint">{t("setup.echo_show_hint")}</p>}
			<details class="advanced su-more">
				<summary>
					<Icon name="chevron-down" size={14} />
					{t("access.who_can_use_it")}
				</summary>
				<p class="su-hint su-hint-top">{t("access.only_devices_you_allow")}</p>
				<AccessList settings={s} live={{ ...live, refused: live.refused.filter((ip) => ip !== asking) }} onSave={(patch) => save(patch, ctx)} refresh={refreshAccess} />
				<FixedNote text={t("access.dashhub_recognizes_devices_by_their_ip")} />
			</details>
			{ctx.mode === "phone" && (
				<details class="advanced su-more">
					<summary>
						<Icon name="chevron-down" size={14} />
						{t("setup.or_android_app")}
					</summary>
					<p class="su-hint">{t("setup.android_app_hint")}</p>
					<CompanionApps />
				</details>
			)}
		</>
	);
}

function CastScreens({ ctx, savers }: { ctx: Ctx; savers: Savers }) {
	const s = ctx.view.settings;
	const [ip, setIp] = useState(s.hub_ip);
	const [many, setMany] = useState(s.casts.length > 1);
	const [ips, setIps] = useState(s.casts.map((c) => c.ip));
	const names = useRef<Record<string, string>>({});
	savers.screens = async () => {
		if (many) await saveScreens(ips, ctx, names.current);
		else if (ip) await saveScreens([ip], ctx, names.current);
	};
	return (
		<>
			<h2>{t("setup.how_many_screens")}</h2>
			<div class="su-keys">
				<Choice on={!many} icon="monitor" title={t("setup.one_screen")} hint={t("setup.one_screen_hint")} onClick={() => setMany(false)} />
				<Choice on={many} icon="layers" title={t("setup.several_screens")} hint={t("setup.several_screens_hint")} onClick={() => setMany(true)} />
			</div>
			{many ? <CastPickMany ctx={ctx} ips={ips} setIps={setIps} names={names.current} /> : <CastPick ctx={ctx} ip={ip} setIp={setIp} names={names.current} />}
		</>
	);
}

const DEVICES: [Mode, string, string, string][] = [
	["phone", "smartphone", "setup.device_android", "setup.device_phone_hint"],
	["iphone", "tablet", "setup.device_iphone", "setup.device_iphone_hint"],
	["cast", "tv", "setup.device_cast", "setup.nest_hub_chromecast_tv"],
	["web", "devices", "setup.device_other", "setup.device_other_hint"],
	["deck", "grid", "streamdeck.title", "streamdeck.setup_hint"],
];

function DeviceKeys({ ctx }: { ctx: Ctx }) {
	return (
		<div class="su-keys su-devices">
			{DEVICES.map(([mode, icon, title, hint]) => (
				<Choice key={mode} on={ctx.mode === mode} icon={icon} title={t(title)} hint={t(hint)} onClick={() => ctx.setMode(mode)} />
			))}
		</div>
	);
}

function DeviceStep({ ctx }: { ctx: Ctx }) {
	return (
		<>
			<h1>{t("setup.device_title")}</h1>
			<p class="su-lead">{t("setup.device_lead")}</p>
			<DeviceKeys ctx={ctx} />
		</>
	);
}

const CONNECT: Record<Mode, [title: string, lead?: string]> = {
	phone: ["setup.connect_phone", "setup.connect_phone_lead"],
	iphone: ["setup.connect_iphone", "setup.connect_iphone_lead"],
	web: ["setup.connect_web", "setup.connect_web_lead"],
	cast: ["setup.connect_cast"],
	deck: ["setup.connect_deck"],
};

function Connect({ ctx, onReady, onGrid }: { ctx: Ctx; onReady: Ready; onGrid: (grid: Grid, first: string) => void }) {
	const savers = useRef<Savers>({}).current;
	onReady(async () => {
		for (const run of Object.values(savers)) await run();
	});
	const [title, lead] = ctx.mode ? CONNECT[ctx.mode] : ["setup.connect_title", "setup.connect_title_lead"];
	if (ctx.mode !== "cast") delete savers.screens;
	if (ctx.mode === "deck") delete savers.network;
	return (
		<>
			<h1>{t(title)}</h1>
			{lead && <p class="su-lead">{t(lead)}</p>}
			{!ctx.mode && <DeviceKeys ctx={ctx} />}
			{ctx.mode === "deck" && (
				<div class="sd-setup su-deck">
					<p class="hint">{t("streamdeck.intro")}</p>
					<DeckGrid onGrid={onGrid} />
					<p class="hint">{t("streamdeck.setup_next")}</p>
				</div>
			)}
			{ctx.mode && BROWSER.includes(ctx.mode) && <BrowserPick ctx={ctx} />}
			{ctx.mode === "cast" && <CastScreens ctx={ctx} savers={savers} />}
			{ctx.mode && ctx.mode !== "deck" && <NetworkSettings ctx={ctx} savers={savers} />}
			{ctx.view.managed && (
				<label class="su-switch">
					<Switch checked={ctx.view.settings.autostart} label={t("setup.start_dashhub_when_you_sign_in")} onChange={(autostart) => void save({ autostart }, ctx)} />
					<span>{t("setup.start_dashhub_when_you_sign_in_2")}</span>
				</label>
			)}
		</>
	);
}

const APPS: Record<string, string> = {
	discord: "discord",
	agents: "bot",
	obs: "record",
	streamlabs: "video",
	twitch: "twitch",
	youtube: "youtube",
	media: "music",
	spotify: "spotify",
	sonar: "headphones",
	homeassistant: "home",
	elgato: "sun",
	hue: "lightbulb",
	weather: "cloud-sun",
};
type Detection = Record<string, { detected: boolean; configured: boolean; app?: { path: string; process: string } }>;

function iconFor(p: PluginInfo) {
	return APPS[p.id] ?? p.icon;
}

function useDetection() {
	const [results, setResults] = useState<Detection | null>(null);
	useEffect(() => {
		// A headless server has no desktop apps to detect.
		if (hosting.value === "server") {
			setResults({});
			return;
		}
		let live = true;
		api<Detection>("GET", "/api/admin/setup/apps").then(
			(found) => {
				if (live) setResults(found);
			},
			() => {
				if (live) setResults({});
			}
		);
		return () => {
			live = false;
		};
	}, []);
	return results;
}

/** What the owner wants on the screen. Each one is a page of the catalogue and the profiles it points to. */
type Intent = { id: string; icon: string; templates: string[]; packs: string[] };
const INTENTS: Intent[] = [
	{ id: "clock", icon: "cloud-sun", templates: ["big_clock"], packs: ["everyday", "minimal"] },
	{ id: "music", icon: "music", templates: ["music"], packs: ["everyday", "media"] },
	{ id: "pc", icon: "volume", templates: ["pc_controls"], packs: ["everyday"] },
	{ id: "home", icon: "lightbulb", templates: ["home_overview"], packs: ["smart_home"] },
	{ id: "agenda", icon: "calendar", templates: ["agenda"], packs: ["everyday", "office"] },
	{ id: "game", icon: "gamepad", templates: ["game_hud"], packs: ["gamer"] },
	{ id: "stream", icon: "broadcast", templates: ["obs_live"], packs: ["streamer"] },
	{ id: "discord", icon: "discord", templates: ["discord_voice"], packs: ["gamer", "streamer"] },
	{ id: "agents", icon: "bot", templates: ["agents"], packs: ["developer"] },
];
const INTENT = new Map(INTENTS.map((i) => [i.id, i]));
const DEFAULT_ON = ["discord", "websites"];
// A first run with nothing picked still gets a useful page instead of an empty one.
const FIRST_PAGE = ["home"];

const templatesOf = (ids: string[]) => [...new Set(ids.flatMap((id) => INTENT.get(id)?.templates ?? []))];

/** The installed extensions the pages of these picks need. */
function needsOf(ids: string[], data: CatalogueData | null) {
	const byId = new Map((data?.templates ?? []).map((x) => [x.id, x]));
	return [
		...new Set(
			templatesOf(ids)
				.flatMap((id) => byId.get(id)?.needs ?? [])
				.filter((n) => n.installed)
				.map((n) => n.id)
		),
	];
}

// Now playing works with no settings: on a Mac it only needs the system's permission.
const neededFields = (p: PluginInfo) => (p.id === "media" ? [] : (p.settings ?? []).filter((f) => f.quick || f.required).map((f) => f.key));

const filled = (p: PluginInfo, key: string) => {
	const v = p.config?.[key];
	return !!p.secrets_set?.includes(key) || !(v == null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length));
};
const emptyFields = (p: PluginInfo) => neededFields(p).filter((k) => !filled(p, k)).length;

/** The picked extensions that have something to fill in before they work. */
function setupList(w: Wants, data: CatalogueData | null, macos: boolean) {
	const ids = [...needsOf(w.intents, data), ...Object.keys(w.selections).filter((id) => w.selections[id] && !w.quiet.has(id))];
	return plugins.value.filter(
		(p) => ids.includes(p.id) && (p.id === "agents" || p.id === "discord" || p.id === "spotify" || (p.id === "media" && macos) || neededFields(p).length)
	);
}

/** The profile that covers the most picks. Ties keep the catalogue order, so Everyday wins unless one kind of use leads. */
function bestPack(ids: string[], data: CatalogueData | null) {
	const score = (pack: string) => ids.filter((id) => INTENT.get(id)?.packs.includes(pack)).length;
	let best: string | undefined;
	for (const p of data?.profiles ?? []) if (score(p.id) > (best ? score(best) : 0)) best = p.id;
	return best;
}

type Start = "keep" | "blank" | null;
type Wants = {
	intents: string[];
	setIntents: (ids: string[]) => void;
	start: Start;
	setStart: (s: Start) => void;
	selections: Record<string, boolean>;
	setSelection: (id: string, on: boolean) => void;
	/** Extensions turned on here for a pick, turned off again if the pick is undone. */
	turnedOn: Set<string>;
	/** The last pages built, so going back and forth does not build them again. */
	applied: { current: string };
	/** Whether the first-run picks were ticked, and the ones ticked that way that wait to be opened before asking for settings. */
	preset: { current: boolean };
	quiet: Set<string>;
};

function effectiveStart(w: Wants) {
	return w.intents.length ? "catalogue" : (w.start ?? "keep");
}

function MoreApps({ ctx, w, results }: { ctx: Ctx; w: Wants; results: Detection | null }) {
	const [query, setQuery] = useState("");
	const available = plugins.value
		.filter((p) => !p.builtin && !p.removable && !p.load_error)
		.sort((a, b) => Number(!!results?.[b.id]?.detected) - Number(!!results?.[a.id]?.detected) || a.name.localeCompare(b.name, locale()));
	const needle = query.trim().toLocaleLowerCase(locale());
	const shown = available.filter((p) => `${p.name} ${p.description}`.toLocaleLowerCase(locale()).includes(needle));
	const found = available.filter((p) => results?.[p.id]?.detected).length;
	return (
		<details class="advanced su-more">
			<summary>
				<Icon name="chevron-down" size={14} />
				{t("setup.want_more")}
				{found > 0 && <span class="su-more-count">{t("setup.want_more_found", { n: found })}</span>}
			</summary>
			<p class="su-hint su-hint-top">{t("setup.want_more_hint")}</p>
			<input
				type="search"
				class="search"
				value={query}
				aria-label={t("editor.search_extensions")}
				placeholder={t("editor.search_extensions")}
				onInput={(e) => setQuery(e.currentTarget.value)}
			/>
			<div class="su-choices">
				{shown.map((p) => {
					const result = results?.[p.id];
					const on = w.selections[p.id] ?? (p.enabled && !p.missing?.length);
					const image = result?.app && `/api/admin/app-icon?${new URLSearchParams(result.app)}`;
					return (
						<Choice
							key={p.id}
							on={on}
							icon={iconFor(p)}
							image={image}
							title={p.id === "media" ? t(ctx.macos ? "setup.mac_media" : "setup.media_any_app") : p.name}
							hint={result?.detected ? t("setup.detected") : result?.configured ? t("setup.already_enabled") : undefined}
							onClick={() => w.setSelection(p.id, !on)}
						/>
					);
				})}
			</div>
			{!shown.length && <p class="su-hint">{t("editor.nothing_matches_query", { query })}</p>}
			{!results && (
				<p class="su-hint" role="status">
					{t("setup.detecting_apps")}
				</p>
			)}
		</details>
	);
}

/** The few settings the picked extensions can't work without, saved as they are typed. */
function SetupApps({ list, macos }: { list: PluginInfo[]; macos: boolean }) {
	useEffect(() => {
		const timer = window.setInterval(() => {
			void loadPlugins().catch(() => {});
		}, 3000);
		return () => window.clearInterval(timer);
	}, []);
	// The first pick that needs a setting brings it into view: below the cards it would go unseen.
	const box = useRef<HTMLDivElement>(null);
	const armed = useRef(!list.length);
	useEffect(() => {
		if (!armed.current || !list.length) return;
		armed.current = false;
		box.current?.querySelector(".su-app-config")?.scrollIntoView({ behavior: glide(), block: "nearest" });
	}, [list.length]);
	if (!list.length) return null;
	return (
		<div class="su-setup" id="su-setup" ref={box}>
			<h2>{t("setup.want_setup")}</h2>
			{list.map((p) => (
				<section class="su-app-config" key={p.id}>
					<header>
						<Icon name={iconFor(p)} size={23} />
						<h2>{p.id === "media" ? t(macos ? "setup.mac_media" : "setup.media_any_app") : p.name}</h2>
					</header>
					{p.id === "discord" && <DiscordGuide />}
					{p.id === "media" && macos && <p class="su-hint">{t("setup.mac_automation_hint")}</p>}
					{p.setup_help && p.id !== "discord" && <p class="su-hint">{p.setup_help}</p>}
					{neededFields(p).length > 0 && <QuickSettings p={p} only={neededFields(p)} bare={p.id === "discord"} />}
					{p.id === "spotify" && p.config?.connection !== "desktop" && (
						<div class="su-row">
							<Link href="/p/spotify/setup">{t("setup.sign_in_spotify")}</Link>
						</div>
					)}
					{p.status && !(p.status_level && p.status_level !== "ok" && p.status_field && neededFields(p).includes(p.status_field)) && (
						<p class="su-hint" role="status">
							{p.status}
						</p>
					)}
					{p.id === "agents" && <AgentHooks />}
				</section>
			))}
		</div>
	);
}

function WantStep({ ctx, w, onReady, onData }: { ctx: Ctx; w: Wants; onReady: Ready; onData: (data: CatalogueData | null) => void }) {
	const { data, error, retry } = useCatalogue();
	const results = useDetection();
	useEffect(() => onData(data), [data]);
	const byId = new Map((data?.templates ?? []).map((x) => [x.id, x]));
	// Discord runs on a PC only: a server has no Discord to talk to.
	const offered = INTENTS.filter((i) => i.templates.every((id) => byId.has(id)) && (i.id !== "discord" || needsOf([i.id], data).length > 0));
	const onboarded = ctx.view.settings.onboarded;
	const start = effectiveStart(w);
	// A first run starts with Websites ticked, and Discord when it is on this PC. Websites asks for its sites once opened.
	useEffect(() => {
		if (w.preset.current || onboarded || !results || !plugins.value.length) return;
		w.preset.current = true;
		for (const id of DEFAULT_ON) {
			if (w.selections[id] !== undefined || !plugins.value.some((p) => p.id === id && !p.load_error)) continue;
			if (id === "discord" && !results.discord?.detected) continue;
			w.setSelection(id, true);
			if (id === "websites") w.quiet.add(id);
		}
	}, [results, plugins.value]);

	const setPlugins = async (ids: string[], enabled: boolean) => {
		if (!ids.length) return;
		await Promise.all(ids.map((id) => api("PUT", `/api/admin/plugin/${id}`, { enabled })));
		await loadPlugins();
	};
	// A pick turns its extensions on at once, so their settings (a city, an address) can be filled in right here.
	const toggle = (id: string) => {
		const on = !w.intents.includes(id);
		const next = on ? [...w.intents, id] : w.intents.filter((x) => x !== id);
		w.setIntents(next);
		if (on) w.setStart(null);
		const still = new Set(needsOf(next, data));
		const mine = needsOf([id], data);
		const change = on
			? mine.filter((pid) => !enabledPlugins.peek().has(pid) && w.selections[pid] !== false)
			: mine.filter((pid) => w.turnedOn.has(pid) && !still.has(pid) && w.selections[pid] !== true);
		for (const pid of change) on ? w.turnedOn.add(pid) : w.turnedOn.delete(pid);
		void setPlugins(change, on).catch(() => {});
	};
	const alt = (s: "keep" | "blank") => {
		void setPlugins(
			[...w.turnedOn].filter((pid) => w.selections[pid] !== true),
			false
		).catch(() => {});
		w.turnedOn.clear();
		w.setIntents([]);
		w.setStart(s);
	};

	onReady(async () => {
		for (const [id, on] of Object.entries(w.selections)) {
			const p = plugins.value.find((x) => x.id === id);
			if (p && p.enabled !== on) await api("PUT", `/api/admin/plugin/${id}`, { enabled: on });
		}
		const templates = start === "catalogue" ? templatesOf(w.intents) : !onboarded && start === "keep" ? FIRST_PAGE : [];
		const pack = start === "catalogue" ? bestPack(w.intents, data) : undefined;
		const choice = JSON.stringify([start, templates, pack]);
		if (w.applied.current !== choice && (start === "blank" || templates.length)) {
			deck.value = (
				start === "blank"
					? await api<{ deck: Deck }>("POST", "/api/admin/starter", { kind: "blank" })
					: await api<{ deck: Deck }>("POST", "/api/admin/catalogue/apply", {
							templates,
							profile: pack ? { pack } : undefined,
							mode: "replace",
						})
			).deck;
			w.applied.current = choice;
		}
		await loadPlugins();
	});

	return (
		<>
			<h1>{t("setup.want_title")}</h1>
			<p class="su-lead">{t("setup.want_lead")}</p>
			<div class="su-alts" role="group" aria-label={t("setup.other_starts")}>
				{onboarded && (
					<button type="button" class={`su-alt${start === "keep" ? " on" : ""}`} aria-pressed={start === "keep"} onClick={() => alt("keep")}>
						<Icon name="grid" size={18} />
						{t("setup.keep_my_pages")}
					</button>
				)}
				<button type="button" class={`su-alt${start === "blank" ? " on" : ""}`} aria-pressed={start === "blank"} onClick={() => alt("blank")}>
					<Icon name="plus" size={18} />
					{t("setup.blank_page")}
				</button>
			</div>
			{data ? (
				<ul class="cat-grid su-wants">
					{offered.map((it) => {
						const on = w.intents.includes(it.id);
						const page = byId.get(it.templates[0])!.page;
						const found = needsOf([it.id], data).some((pid) => results?.[pid]?.detected);
						return (
							<li key={it.id} class="cat-cell">
								<button type="button" class={`cat-card${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(it.id)}>
									<span class="cat-shot">
										<PagePreview page={page} labels={false} />
										<span class="cat-check" aria-hidden="true">
											<Icon name={on ? "check" : "plus"} size={14} />
										</span>
									</span>
									<span class="cat-title">
										<Icon name={it.icon} size={18} />
										<span>{t(`setup.want_${it.id}`)}</span>
									</span>
									<span class="cat-desc">{t(`setup.want_${it.id}_hint`)}</span>
									{found && (
										<span class="su-found">
											<Icon name="check" size={12} />
											{t("setup.detected")}
										</span>
									)}
								</button>
							</li>
						);
					})}
				</ul>
			) : (
				<CatalogueState error={error} retry={retry} />
			)}
			{onboarded && start !== "keep" && <p class="su-hint">{t("setup.replace_note")}</p>}
			<SetupApps list={setupList(w, data, ctx.macos)} macos={ctx.macos} />
			<MoreApps ctx={ctx} w={w} results={results} />
		</>
	);
}

function DiscordGuide() {
	return (
		<>
			<p class="su-hint">{t("setup.discord_intro")}</p>
			<ol class="su-steps">
				<li>
					{t("setup.open_the_discord_developer_portal_and")} <Link href="https://discord.com/developers/applications">{t("setup.open_the_portal")}</Link>
				</li>
				<li>{t("setup.discord_new_application")}</li>
				<li>{t("setup.discord_open_oauth2")}</li>
				<li>{t("setup.in_oauth2_add_the_redirect_url", { url: "http://localhost" })}</li>
				<li>{t("setup.discord_public_client")}</li>
				<li>{t("setup.still_in_oauth2_copy_the_client")}</li>
				<li>{t("setup.discord_then_opens_a_window_on")}</li>
			</ol>
			<p class="su-hint">
				{t("setup.discord_full_guide")} <Link href="https://dashhub.alexistb.com/docs/discord">{t("setup.open_the_guide")}</Link>
			</p>
		</>
	);
}

function HubPreview({ ctx, step }: { ctx: Ctx; step: Step }) {
	const s = ctx.view.settings;
	const lit = ctx.hubLit || !!ctx.seen;
	const tips: Partial<Record<Step, string>> = {
		want: t("setup.the_deck_you_pick_shows_here"),
		connect: ctx.mode === "cast" ? t("setup.once_the_page_shows_on_a") : ctx.mode && BROWSER.includes(ctx.mode) ? t("setup.seen_tip") : undefined,
	};
	return (
		<aside class="su-hub" aria-label={t("setup.screen_preview")}>
			<div class={`su-device${lit ? " lit" : ""}`}>
				<div class="su-screen">
					{lit ? (
						<iframe src="/" title={t("setup.screen_preview")} tabIndex={-1} aria-hidden="true" />
					) : (
						<span class="su-screen-empty">{t("setup.your_pages_will_show_up_here")}</span>
					)}
				</div>
			</div>
			<p class="su-device-state">
				<span class={`su-dot${lit ? " on" : ""}`} />
				{ctx.hubLit
					? s.casts.length > 1
						? t("setup.showing_on_n_screens", { n: s.casts.length })
						: t("setup.showing_on_ip", { ip: s.hub_ip })
					: ctx.seen
						? t("setup.open_on_ip", { ip: ctx.seen })
						: s.hub_ip
							? t("setup.device_selected_ip", { ip: s.hub_ip })
							: t("setup.no_screen_yet")}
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
	const [mode, setMode] = useState<Mode | null>(null);
	const [intents, setIntents] = useState<string[]>([]);
	const [start, setStart] = useState<Start>(null);
	const [selections, setSelections] = useState<Record<string, boolean>>({});
	const preset = useRef({ current: false }).current;
	const quiet = useRef(new Set<string>()).current;
	const turnedOn = useRef(new Set<string>()).current;
	const applied = useRef({ current: "" }).current;
	const [catalogue, setCatalogue] = useState<CatalogueData | null>(null);
	// Picks that replace the owner's own pages are confirmed once, and asked again if the picks change.
	const [asking, setAsking] = useState(false);
	const confirmed = useRef(false);
	useEffect(() => {
		confirmed.current = false;
	}, [intents, start]);
	// The wizard is part of the editor: it wears the editor's accent, and the screens' light or dark choice (dark unless changed).
	const theme = deck.value?.theme;
	const chrome = editorColor(accentOf({ accent: theme?.accent ?? ACCENTS[0] })) ?? theme?.accent ?? ACCENTS[0];
	useEffect(() => document.documentElement.style.setProperty("--accent-raw", chrome), [chrome]);
	const lit = !!theme && lightAt(theme, new Date(), (state.value as any).weather?.sky, systemLight.value);
	useEffect(() => applyMode(lit ? "light" : "dark"), [lit]);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [linux, setLinux] = useState<LinuxDeps | null>(null);
	const [mac, setMac] = useState<MacPermissions | null>(null);
	const pending = useRef<(() => Promise<void>) | null>(null);
	const keys = useRef<{ grid: Grid; first: string } | null>(null);
	const rail = useRef<HTMLOListElement>(null);
	const onReady = (fn: () => Promise<void>) => (pending.current = fn);

	useEffect(() => {
		void api<LinuxDeps>("GET", "/api/admin/linux").then(setLinux, () => {});
		void api<MacPermissions>("GET", "/api/admin/macos/permissions").then(setMac, () => setMac({ macos: false }));
		loadEditorAccent();
		void getSettings().then((v) => {
			setView(v);
			if (v.settings.onboarded) {
				setStart("keep");
				// Reopened from the settings: straight to what the screen shows.
				if (new URLSearchParams(location.search).get("step") === "apps") {
					setIndex(STEPS.indexOf("want"));
					setReached(STEPS.indexOf("want"));
				}
			}
			setHubLit(!!v.settings.hub_ip && v.settings.onboarded);
			if (v.settings.hub_ip || v.settings.casts.length) setMode("cast");
			else if (v.settings.clients.length || v.settings.others !== "none") setMode("phone");
		});
	}, []);
	const ready = view !== null;
	useEffect(() => {
		rail.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [index, ready]);
	// The Stream Deck extension is turned on as soon as it is picked, so the device shows up, and off again if another screen wins.
	const deckOn = useRef(false);
	const finished = useRef(false);
	const leaving = useRef(() => {});
	useEffect(() => {
		const run = () => leaving.current();
		window.addEventListener("pagehide", run);
		return () => window.removeEventListener("pagehide", run);
	}, []);
	void lang.value;
	document.title = t("setup.welcome_to_dashhub");
	if (!view || !mac) return <Boot text={t("editor.loading")} />;

	if (view.settings.onboarded && mac.macos && new URLSearchParams(location.search).get("step") === "macos") {
		return (
			<div class="ed su">
				<main class="su-main">
					<div class="su-step">
						<MacStep status={mac} setStatus={setMac} />
					</div>
					<footer class="su-foot">
						<button
							class="btn primary"
							type="button"
							onClick={() => {
								location.href = "/edit";
							}}>
							{t("setup.open_the_editor")}
						</button>
					</footer>
				</main>
			</div>
		);
	}
	const step = STEPS[index];
	// Shown on Linux when a tool was missing at launch, and kept after an install so the result stays visible.
	const showLinux = !!linux?.linux && (linux.missing.length > 0 || linux.ok !== undefined);
	const visibleSteps = STEPS.filter((s) => (s !== "linux" || showLinux) && (s !== "macos" || mac.macos));
	const onScreen = hubLit || !!seen;
	// Leaving the want step without saving turns off what its picks switched on, except what built pages need.
	const unneeded = () => {
		const built: string[] = applied.current ? JSON.parse(applied.current)[1] : [];
		const needed = new Set(built.flatMap((id) => catalogue?.templates.find((x) => x.id === id)?.needs.map((n) => n.id) ?? []));
		return [...turnedOn].filter((pid) => selections[pid] !== true && !needed.has(pid));
	};
	const release = () => {
		if (STEPS[index] !== "want") return;
		const off = unneeded();
		for (const pid of off) turnedOn.delete(pid);
		if (!applied.current) setIntents([]);
		if (off.length)
			void Promise.all(off.map((id) => api("PUT", `/api/admin/plugin/${id}`, { enabled: false })))
				.then(loadPlugins)
				.catch(() => {});
	};
	// Closing the tab or opening another page on the want step also undoes what the picks switched on.
	leaving.current = () => {
		if (finished.current || STEPS[index] !== "want") return;
		for (const id of unneeded()) {
			void fetch(`/api/admin/plugin/${id}`, { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: false }) });
		}
	};
	const go = (s: Step) => {
		if (STEPS.indexOf(s) > index) release();
		setError(null);
		pending.current = null;
		setIndex(STEPS.indexOf(s));
	};
	const pickMode = (m: Mode) => {
		setMode(m);
		const on = m === "deck";
		if (on === deckOn.current || (on && enabledPlugins.peek().has("streamdeck"))) return;
		deckOn.current = on;
		void api("PUT", "/api/admin/plugin/streamdeck", { enabled: on }).then(loadPlugins);
	};
	const ctx: Ctx = { view, setView, hubLit, setHubLit, seen, setSeen, mode, setMode: pickMode, macos: mac.macos };
	const wants: Wants = {
		intents,
		setIntents,
		start,
		setStart,
		turnedOn,
		applied,
		preset,
		quiet,
		selections,
		setSelection: (id, on) => {
			quiet.delete(id);
			setSelections((choices) => ({ ...choices, [id]: on }));
		},
	};
	const starts = effectiveStart(wants);
	const finish = async (keep: boolean) => {
		setBusy(true);
		setError(null);
		try {
			if (keep && pending.current) await pending.current();
			pending.current = null;
			let d = deck.value;
			// A first run that skipped the choice of pages still opens on a home page, as the footer promised.
			if (!view.settings.onboarded && starts !== "blank" && d && !d.pages.some((p) => p.widgets.length)) {
				d = (await api<{ deck: Deck }>("POST", "/api/admin/catalogue/apply", { templates: FIRST_PAGE, mode: "replace" })).deck;
				deck.value = d;
			}
			const grid = mode === "deck" ? keys.current?.grid : null;
			if (d && grid && !d.pages.some((p) => p.target)) {
				const first = keys.current!.first;
				const made = first ? await api<{ page: Deck["pages"][number] }>("POST", "/api/admin/streamdeck/presets", { id: first, grid }).catch(() => null) : null;
				d = {
					...d,
					streamdeck: { ...grid, brightness: 70 },
					pages: [
						...d.pages,
						made
							? { ...made.page, id: uid() }
							: { id: uid(), name: t("editor.page_n", { n: 1 }), icon: "grid", cols: grid.cols, rows: gridRows(grid), widgets: [], target: "streamdeck" },
					],
				};
				await api("PUT", "/api/admin/deck", { ...d, rev: null });
				deck.value = d;
			}
			const editor = mode === "deck" ? "/edit?surface=streamdeck" : "/edit";
			const v = await saveSettings({ onboarded: true });
			finished.current = true;
			if (v.restart || view.restart) await restartAndOpen(editor);
			else location.href = editor;
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	};
	const next = async (keep: boolean) => {
		if (keep && step === "want" && view.settings.onboarded && starts !== "keep" && !confirmed.current) return setAsking(true);
		setBusy(true);
		setError(null);
		try {
			if (keep && pending.current) await pending.current();
			else release();
			pending.current = null;
			let nextIndex = index + 1;
			while (nextIndex < STEPS.length - 1 && ((STEPS[nextIndex] === "linux" && !showLinux) || (STEPS[nextIndex] === "macos" && !mac.macos))) nextIndex++;
			setIndex(nextIndex);
			setReached(Math.max(reached, nextIndex));
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	const last = step === "connect";
	const todo =
		step === "want"
			? setupList(wants, catalogue, mac.macos).reduce(
					(n, p) => n + (neededFields(p).length ? emptyFields(p) : p.status_level === "warn" || p.status_level === "error" ? 1 : 0),
					0
				)
			: 0;
	return (
		<div class={`ed su${onScreen ? "" : " no-hub"}`}>
			<nav class="su-rail" aria-label={t("setup.steps")}>
				<div class="su-brand">
					<Logo size={30} intro />
					DashHub
				</div>
				<ol ref={rail}>
					{visibleSteps.map((s, n) => {
						const i = STEPS.indexOf(s);
						return (
							<li key={s}>
								<button
									type="button"
									class={`su-stepbtn${i === index ? " on" : ""}`}
									aria-current={i === index ? "step" : undefined}
									disabled={busy || i > reached}
									onClick={() => go(s)}>
									<span class="su-num">{i < index ? <Icon name="check" size={14} /> : n + 1}</span>
									{t(LABELS[s])}
								</button>
							</li>
						);
					})}
				</ol>
				<a class="btn ghost su-help" href="https://discord.gg/M5Wr5Np6JK" target="_blank" rel="noreferrer" title={t("setup.help_on_discord")}>
					<Icon name="discord" size={16} />
					<span>{t("setup.help_on_discord")}</span>
				</a>
				{!last && (
					<button
						type="button"
						class="btn ghost su-skipall"
						disabled={busy}
						onClick={() => {
							go("connect");
							setReached(STEPS.indexOf("connect"));
						}}>
						{t("setup.skip_setup")}
					</button>
				)}
			</nav>

			<main class="su-main">
				<div class="su-step" key={`${step}-${lang.value}`} inert={busy}>
					{step === "welcome" && <Welcome ctx={ctx} />}
					{step === "linux" && linux && <LinuxStep deps={linux} setDeps={setLinux} />}
					{step === "macos" && mac.macos && <MacStep status={mac} setStatus={setMac} />}
					{step === "device" && <DeviceStep ctx={ctx} />}
					{step === "want" && <WantStep ctx={ctx} w={wants} onReady={onReady} onData={setCatalogue} />}
					{step === "connect" && <Connect ctx={ctx} onReady={onReady} onGrid={(grid, first) => (keys.current = { grid, first })} />}
				</div>
				<footer class="su-foot">
					{step === "want" ? (
						<span class={`su-count su-picked${starts === "catalogue" ? " on" : ""}`} role="status">
							<Icon name={starts === "keep" ? "grid" : starts === "blank" ? "plus" : "layers"} size={16} />
							{starts === "catalogue"
								? pickedLine({ templates: templatesOf(intents), pack: bestPack(intents, catalogue) }, catalogue)
								: starts === "blank"
									? t("setup.starts_blank")
									: view.settings.onboarded
										? t("setup.starts_keep")
										: t("setup.want_none")}
						</span>
					) : (
						<span class="su-count">{t("setup.step_n_of_total", { n: visibleSteps.indexOf(step) + 1, total: visibleSteps.length })}</span>
					)}
					{todo > 0 && (
						<button type="button" class="su-todo" onClick={() => document.getElementById("su-setup")?.scrollIntoView({ behavior: glide(), block: "start" })}>
							<Icon name="settings" size={16} />
							{t(todo === 1 ? "setup.settings_to_do_one" : "setup.settings_to_do_n", { n: todo })}
						</button>
					)}
					{error && (
						<span class="su-error" role="alert">
							{error}
						</span>
					)}
					{step !== "welcome" && !last && (
						<button type="button" class="btn su-next" disabled={busy} onClick={() => void next(false)}>
							{t("setup.skip")}
						</button>
					)}
					{last ? (
						<button type="button" class={`btn${onScreen || mode === "deck" ? " primary" : ""}`} disabled={busy} onClick={() => void finish(true)}>
							{busy ? t("setup.opening") : t("setup.open_the_editor")}
							<Icon name="chevron-right" size={16} />
						</button>
					) : (
						<button type="button" class={`btn su-next${step === "device" && !mode ? "" : " primary"}`} disabled={busy} onClick={() => void next(true)}>
							{step === "welcome" ? t("setup.get_started") : t("hub.continue")}
							<Icon name="chevron-right" size={16} />
						</button>
					)}
				</footer>
			</main>

			{onScreen && <HubPreview ctx={ctx} step={step} />}
			{asking && (
				<Modal
					title={t("setup.replace_title")}
					onClose={() => setAsking(false)}
					footer={
						<>
							<button type="button" class="btn ghost" onClick={() => setAsking(false)}>
								{t("setup.cancel")}
							</button>
							<button
								type="button"
								class="btn primary"
								onClick={() => {
									confirmed.current = true;
									setAsking(false);
									void next(true);
								}}>
								{t("setup.replace_confirm")}
							</button>
						</>
					}>
					<p class="su-hint su-replace">{t(starts === "blank" ? "setup.replace_copy_blank" : "setup.replace_copy")}</p>
				</Modal>
			)}
			<Toast />
		</div>
	);
}

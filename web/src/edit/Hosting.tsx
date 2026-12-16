import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api, hosting, say } from "../core/store";
import { DeviceMap, GRANT_HINT, GRANT_LABEL, KIND_ICON, type Device, type Grants, type Overview } from "./DeviceMap";
import { Group, Setting, Switch } from "./ui";

type Rights = Record<string, boolean>;
type Entry = { at: number; do: string; result: string; name?: string; detail?: string };
type Screen = Device & { pages: "server" | "pc"; own: boolean };
type LinkedPC = {
  id: string; name: string; os: string; online: boolean; lastSeen?: number; permissions: Rights; preset: string;
  commands: { name: string }[]; pending?: { what: string; at: number } | null; actions: number; allowed: number; grants: Grants;
};
type ServerView = {
  mode: "server"; address: string; port: number; tls_port: number; addresses: string[]; display_url: string; editor_url: string;
  fingerprint: string; pcs: LinkedPC[]; sessions: number; scope: string; log: Entry[]; docker: boolean; grants: string[]; overview: Overview;
};
type LinkView = {
  linked: boolean; status: "off" | "connecting" | "online" | "offline"; error: string | null; server: string | null; editor: string | null;
  name: string | null; permissions: Rights; preset: string; presets: Record<string, Rights>; rights: string[]; sensitive: string[];
  commands: { name: string; cmd: string }[]; delay: number; delays: number[]; pending: { what: string; at: number; delay: number } | null;
  recent: Entry[]; summary: Record<string, { on: boolean; count: number }>;
  pages: "server" | "pc"; screens: Screen[]; mirroring: boolean; grants: Grants; overview: Overview | null;
};

// Written out so the catalog checks can see every key.
const RIGHT_LABEL: Record<string, string> = {
  control: "hosting.right_control", status: "hosting.right_status", sleep: "hosting.right_sleep", advanced: "hosting.right_advanced",
  shutdown: "hosting.right_shutdown", restart: "hosting.right_restart", commands: "hosting.right_commands",
};
const RIGHT_HINT: Record<string, string> = {
  control: "hosting.right_control_hint", status: "hosting.right_status_hint", sleep: "hosting.right_sleep_hint", advanced: "hosting.right_advanced_hint",
  shutdown: "hosting.right_shutdown_hint", restart: "hosting.right_restart_hint", commands: "hosting.right_commands_hint",
};
const PRESET_LABEL: Record<string, string> = {
  recommended: "hosting.preset_recommended", none: "hosting.preset_none", all: "hosting.preset_all", custom: "hosting.preset_custom",
};
const RESULT_LABEL: Record<string, string> = {
  ok: "hosting.result_ok", failed: "hosting.result_failed", offline: "hosting.result_offline", refused: "hosting.result_refused",
  timeout: "hosting.result_timeout", paired: "hosting.result_paired", scheduled: "hosting.result_scheduled", dry_run: "hosting.result_dry_run",
  cancelled_pc: "hosting.result_cancelled", cancelled_server: "hosting.result_cancelled", refused_device: "hosting.result_refused_device",
  edited: "hosting.result_edited",
};
// What a new link gives a PC until the owner changes it, as the server's defaults.
const GRANTS_DEFAULT: Grants = { show: true, edit: true, control: true, see_devices: true, manage_devices: false, manage_pcs: false };
const POWER_LABEL: Record<string, string> = { shutdown: "hosting.power_shutdown", restart: "hosting.power_restart", sleep: "hosting.power_sleep" };
const ERROR_LABEL: Record<string, string> = { revoked: "hosting.error_revoked", certificate: "hosting.error_certificate", unreachable: "hosting.error_unreachable" };
const SCOPE_LABEL: Record<string, string> = { lan: "hosting.scope_lan", any: "hosting.scope_any", local: "hosting.scope_local" };

/** The error a route sent back, in words, instead of its raw JSON. */
function reason(e: unknown) {
  const text = (e as Error).message ?? String(e);
  try {
    const parsed = JSON.parse(text);
    return typeof parsed?.error === "string" ? parsed.error : text;
  } catch {
    return text;
  }
}

function when(at?: number) {
  if (!at) return t("hosting.never");
  return new Date(at * 1000).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
}

function Copy({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      say(t("hosting.copy_failed"));
    }
  };
  return (
    <div class="row access-url">
      <input readOnly value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" class="btn" onClick={() => void copy()}>
        <Icon name={copied ? "check" : "copy"} size={16} />{copied ? t("access.copied") : t("access.copy")}
      </button>
    </div>
  );
}

function Status({ online, text }: { online: boolean; text: string }) {
  return <span class={`host-status${online ? " on" : ""}`}><span class="host-dot" aria-hidden="true" />{text}</span>;
}

function Log({ entries, server }: { entries: Entry[]; server: boolean }) {
  if (!entries.length) return <p class="hint">{t("hosting.log_empty")}</p>;
  return (
    <ul class="host-log">
      {entries.slice(0, 12).map((e, i) => (
        <li key={`${e.at}-${i}`} class={`host-log-row ${e.result}`}>
          <time>{when(e.at)}</time>
          <span class="host-log-what">{[server && e.name, e.do].filter(Boolean).join(" · ")}</span>
          <span class="host-log-result">{t(RESULT_LABEL[e.result] ?? "hosting.result_failed")}</span>
          {e.detail && <span class="hint host-log-detail">{e.detail}</span>}
        </li>
      ))}
    </ul>
  );
}

/** A section that stays closed until it is needed: the long lists and the fine settings. */
function Fold({ id, title, hint, count, children }: { id?: string; title: string; hint?: string; count?: number; children: ComponentChildren }) {
  return (
    <details class="host-fold" id={id && `set-${id}`}>
      <summary>
        <span class="host-fold-text"><b>{title}{count !== undefined && <span class="host-count">{count}</span>}</b>{hint && <span class="hint">{hint}</span>}</span>
        <Icon name="chevron-down" size={16} />
      </summary>
      <div class="host-fold-body">{children}</div>
    </details>
  );
}

// The server side: linked PCs, where to show the dashboards, and who may administer them.

function WhereToShow({ view, onScreens }: { view: ServerView; onScreens?: () => void }) {
  const ways: [string, string, string][] = [
    ["broadcast", "hosting.show_cast", "hosting.show_cast_hint"], ["smartphone", "hosting.show_phone", "hosting.show_phone_hint"],
    ["globe", "hosting.show_browser", "hosting.show_browser_hint"], ["keyboard", "hosting.show_streamdeck", "hosting.show_streamdeck_hint"],
  ];
  return (
    <Group id="where-show" title={t("hosting.where_show")} hint={t("hosting.where_show_hint")}>
      <ul class="host-show">
        {ways.map(([icon, title, hint]) => (
          <li key={icon}>
            <Icon name={icon} size={18} />
            <div>
              <b>{t(title)}</b><span class="hint">{t(hint)}</span>
              {icon === "broadcast" && onScreens && <button type="button" class="btn host-show-go" onClick={onScreens}>{t("settings.devices")}</button>}
            </div>
          </li>
        ))}
      </ul>
      <Copy value={view.display_url} label={t("hosting.display_address")} />
    </Group>
  );
}

/** What a PC may do with the server, as switches: for a linked PC, or for the next one before its link is made. */
function GrantList({ order, grants, label, onChange }: { order: string[]; grants: Grants; label: string; onChange: (grant: string, on: boolean) => void }) {
  return (
    <div class="host-grants" role="group" aria-label={label}>
      {order.map((g) => (
        <Setting key={g} label={t(GRANT_LABEL[g] ?? g)} hint={t(GRANT_HINT[g] ?? g)}>
          <Switch checked={!!grants[g]} label={t(GRANT_LABEL[g] ?? g)} onChange={(on) => onChange(g, on)} />
        </Setting>
      ))}
    </div>
  );
}

function PairPC({ order, onDone }: { order: string[]; onDone: () => void }) {
  const [step, setStep] = useState<"idle" | "rights" | "link">("idle");
  const [grants, setGrants] = useState<Grants>(GRANTS_DEFAULT);
  const [pair, setPair] = useState<{ code: string; link: string; expires: number } | null>(null);
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => {
    if (!pair) return;
    const id = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(id);
  }, [pair]);
  const create = async () => {
    try {
      setPair(await api("POST", "/api/admin/hosting/pair", { grants }));
      setNow(Date.now() / 1000);
      setStep("link");
    } catch (e) {
      say(reason(e));
    }
  };
  const close = () => { setStep("idle"); setPair(null); onDone(); };
  const left = pair ? Math.max(0, Math.round(pair.expires - now)) : 0;
  if (step === "idle") {
    return <div class="row"><button type="button" class="btn primary" onClick={() => setStep("rights")}><Icon name="plus" size={16} />{t("hosting.pair_pc")}</button></div>;
  }
  return (
    <div class="host-pair" role="region" aria-label={t("hosting.pair_pc")}>
      <ol class="host-steps">
        <li class={step === "rights" ? "on" : "done"}>{t("hosting.pair_step_rights")}</li>
        <li class={step === "link" ? "on" : ""}>{t("hosting.pair_step_link")}</li>
      </ol>
      {step === "rights" ? (
        <>
          <p class="hint">{t("hosting.pair_choose")}</p>
          <GrantList order={order} grants={grants} label={t("hosting.pair_step_rights")} onChange={(g, on) => setGrants({ ...grants, [g]: on })} />
          <div class="row">
            <button type="button" class="btn primary" onClick={() => void create()}>{t("hosting.pair_create")}</button>
            <button type="button" class="btn ghost" onClick={close}>{t("hosting.cancel")}</button>
          </div>
        </>
      ) : left ? (
        <>
          <p>{t("hosting.pair_steps")}</p>
          <Copy value={pair!.link} label={t("hosting.pair_link")} />
          <p class="hint" role="timer">
            {t("hosting.pair_code", { code: pair!.code })} · {t("hosting.pair_left", { minutes: Math.floor(left / 60), seconds: String(left % 60).padStart(2, "0") })}
          </p>
          <div class="row"><button type="button" class="btn" onClick={close}>{t("hosting.pair_done")}</button></div>
        </>
      ) : (
        <>
          <p class="hint" role="status">{t("hosting.pair_expired")}</p>
          <div class="row">
            <button type="button" class="btn primary" onClick={() => void create()}>{t("hosting.pair_again")}</button>
            <button type="button" class="btn ghost" onClick={close}>{t("hosting.cancel")}</button>
          </div>
        </>
      )}
    </div>
  );
}

function PCRow({ pc, order, onChange }: { pc: LinkedPC; order: string[]; onChange: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const [grants, setGrants] = useState(false);
  const [name, setName] = useState(pc.name);
  const [asking, setAsking] = useState(false);
  const rename = async () => {
    try {
      await api("PATCH", `/api/admin/hosting/pcs/${pc.id}`, { name });
      setRenaming(false);
      onChange();
    } catch (e) {
      say(reason(e));
    }
  };
  const remove = async () => {
    try {
      await api("DELETE", `/api/admin/hosting/pcs/${pc.id}`);
      say(t("hosting.pc_removed", { name: pc.name }));
      onChange();
    } catch (e) {
      say(reason(e));
    }
  };
  const grant = async (g: string, on: boolean) => {
    try {
      await api("PUT", `/api/admin/hosting/pcs/${pc.id}/grants`, { grants: { [g]: on } });
      onChange();
    } catch (e) {
      say(reason(e));
    }
  };
  const status = pc.online ? t("hosting.online") : t("hosting.offline_since", { when: when(pc.lastSeen) });
  return (
    <li class={`host-pc${pc.online ? "" : " off"}`} id={`set-pc-${pc.id}`}>
      <div class="host-pc-head">
        <Icon name="computer" size={22} />
        {renaming ? (
          <form class="row host-pc-text" onSubmit={(e) => { e.preventDefault(); void rename(); }}>
            <input value={name} maxLength={40} aria-label={t("hosting.pc_name")} onInput={(e) => setName(e.currentTarget.value)} autoFocus />
            <button type="submit" class="btn primary">{t("hosting.save")}</button>
            <button type="button" class="btn ghost" onClick={() => { setRenaming(false); setName(pc.name); }}>{t("hosting.cancel")}</button>
          </form>
        ) : (
          <div class="host-pc-text">
            <b>{pc.name}</b>
            <span class="hint">
              <Status online={pc.online} text={status} /> · {pc.os || "?"} · {t("hosting.actions_allowed", { allowed: pc.allowed, total: pc.actions })}
            </span>
          </div>
        )}
        {!renaming && (
          <div class="row host-pc-actions">
            <button type="button" class="btn ghost" aria-expanded={grants} onClick={() => setGrants(!grants)}>
              {t("hosting.grants")}<Icon name={grants ? "chevron-up" : "chevron-down"} size={14} />
            </button>
            <button type="button" class="btn ghost" onClick={() => setRenaming(true)}>{t("hosting.rename")}</button>
            <button type="button" class="mini danger" aria-label={t("hosting.remove")} title={t("hosting.remove")} onClick={() => setAsking(true)}><Icon name="trash" size={16} /></button>
          </div>
        )}
      </div>
      {pc.pending && <p class="hint host-warn">{t("hosting.pc_pending", { what: t(POWER_LABEL[pc.pending.what] ?? "hosting.power_shutdown") })}</p>}
      {asking && (
        <div class="host-confirm" role="alert">
          <span>{t("hosting.remove_confirm", { name: pc.name })}</span>
          <div class="row">
            <button type="button" class="btn danger" onClick={() => void remove()}>{t("hosting.remove")}</button>
            <button type="button" class="btn ghost" onClick={() => setAsking(false)}>{t("hosting.cancel")}</button>
          </div>
        </div>
      )}
      {grants && <GrantList order={order} grants={pc.grants ?? {}} label={t("hosting.grants_of", { name: pc.name })} onChange={(g, on) => void grant(g, on)} />}
    </li>
  );
}

function Security({ view, onChange }: { view: ServerView; onChange: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [open, setOpen] = useState(false);
  const change = async () => {
    try {
      await api("POST", "/api/admin/hosting/password", { current, password: next });
      setCurrent("");
      setNext("");
      setOpen(false);
      say(t("hosting.password_changed"));
      onChange();
    } catch (e) {
      say(reason(e));
    }
  };
  const closeAll = async () => {
    await api("POST", "/api/admin/hosting/sessions/close").catch(() => {});
    location.href = "/login";
  };
  const logout = async () => {
    await api("POST", "/api/logout").catch(() => {});
    location.href = "/login";
  };
  return (
    <Group id="server-security" title={t("hosting.security")} hint={t("hosting.security_hint")}>
      <Setting label={t("hosting.admin_from")} hint={t(SCOPE_LABEL[view.scope] ?? "hosting.scope_lan")}>
        <span />
      </Setting>
      <Setting label={t("hosting.fingerprint")} hint={t("hosting.fingerprint_hint")} stack>
        <code class="host-fp">{view.fingerprint}</code>
      </Setting>
      <Setting label={t("hosting.sessions")} hint={t("hosting.sessions_count", { n: view.sessions })}>
        <div class="row">
          <button type="button" class="btn" onClick={() => void logout()}>{t("hosting.logout")}</button>
          <button type="button" class="btn danger" onClick={() => void closeAll()}>{t("hosting.close_sessions")}</button>
        </div>
      </Setting>
      <Setting label={t("hosting.password")} hint={t("hosting.password_hint")} stack={open}>
        {open ? (
          <form class="host-password" onSubmit={(e) => { e.preventDefault(); void change(); }}>
            <input type="password" autoComplete="current-password" placeholder={t("hosting.password_current")} aria-label={t("hosting.password_current")}
              value={current} onInput={(e) => setCurrent(e.currentTarget.value)} required />
            <input type="password" autoComplete="new-password" minLength={10} placeholder={t("hosting.password_new")} aria-label={t("hosting.password_new")}
              value={next} onInput={(e) => setNext(e.currentTarget.value)} required />
            <div class="row">
              <button type="submit" class="btn primary">{t("hosting.save")}</button>
              <button type="button" class="btn ghost" onClick={() => setOpen(false)}>{t("hosting.cancel")}</button>
            </div>
          </form>
        ) : (
          <button type="button" class="btn" onClick={() => setOpen(true)}>{t("hosting.password_change")}</button>
        )}
      </Setting>
    </Group>
  );
}

function ServerPanel({ view, refresh, onScreens }: { view: ServerView; refresh: () => void; onScreens?: () => void }) {
  const change = async (url: string, body: object) => {
    try {
      await api("PUT", url, body);
      refresh();
    } catch (e) {
      say(reason(e));
    }
  };
  const screens = view.overview.server.devices.length + view.overview.pcs.reduce((n, pc) => n + pc.devices.length, 0);
  return (
    <>
      <Group id="linked-pcs" title={t("hosting.pcs")} hint={t("hosting.pcs_hint")}>
        {view.pcs.length ? (
          <ul class="host-pcs">{view.pcs.map((pc) => <PCRow key={pc.id} pc={pc} order={view.grants} onChange={refresh} />)}</ul>
        ) : (
          <p class="hint host-empty">{t("hosting.pcs_empty")}</p>
        )}
        <PairPC order={view.grants} onDone={refresh} />
      </Group>
      <WhereToShow view={view} onScreens={onScreens} />
      <Fold id="server-devices" title={t("hosting.devices")} hint={t("hosting.devices_hint_server")} count={screens}>
        <DeviceMap overview={view.overview} mayRule={() => true} mayCan={(key, owner) => owner === null && !key.startsWith("s:")}
          onRule={(device, pc, allow) => void change("/api/admin/hosting/rules", { device, pc, allow })}
          onCan={(device, can) => void change("/api/admin/hosting/devices/can", { device, can })}
          onPartner={(device, pc) => void change("/api/admin/hosting/partner", { device, pc })} />
      </Fold>
      <Fold id="server-log" title={t("hosting.log")} hint={t("hosting.log_hint")} count={view.log.length}>
        <Log entries={view.log} server />
      </Fold>
      <Security view={view} onChange={refresh} />
    </>
  );
}

// The PC side: link it to a server and decide, here, what that server may do.

/** The editor of a server, from a pairing link or a plain address. */
export function serverEditor(text: string) {
  const raw = text.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const port = raw.includes("://") || /:\d+$/.test(url.host) ? url.port : "8771";
    return `https://${url.hostname.includes(":") ? `[${url.hostname}]` : url.hostname}${port ? `:${port}` : ""}/edit`;
  } catch {
    return null;
  }
}

function Presets({ view, preset, onChoose }: { view: LinkView; preset: string; onChoose: (preset: string) => void }) {
  const [confirmAll, setConfirmAll] = useState(false);
  const rights = view.presets[preset] ?? view.permissions;
  const choose = (p: string) => {
    if (p === "all" && preset !== "all") return setConfirmAll(true);
    setConfirmAll(false);
    onChoose(p);
  };
  return (
    <>
      <div class="chips" role="radiogroup" aria-label={t("hosting.permissions")}>
        {["recommended", "none", "all"].map((p) => (
          <button key={p} type="button" role="radio" aria-checked={preset === p} class={`chip${preset === p ? " on" : ""}`} onClick={() => choose(p)}>
            {t(PRESET_LABEL[p])}
          </button>
        ))}
        {preset === "custom" && <span class="chip on" aria-current="true">{t("hosting.preset_custom")}</span>}
      </div>
      {confirmAll && (
        <div class="host-confirm" role="alert">
          <b>{t("hosting.all_title")}</b>
          <ul class="host-summary">
            {view.rights.map((r) => <li key={r}><Icon name="check" size={14} />{t(RIGHT_LABEL[r] ?? r)}</li>)}
          </ul>
          <p class="hint">{t("hosting.all_hint")}</p>
          <div class="row">
            <button type="button" class="btn primary" onClick={() => { setConfirmAll(false); onChoose("all"); }}>{t("hosting.all_confirm")}</button>
            <button type="button" class="btn ghost" onClick={() => setConfirmAll(false)}>{t("hosting.cancel")}</button>
          </div>
        </div>
      )}
      <p class="hint host-recap" role="status">
        {t("hosting.recap", { list: view.rights.filter((r) => rights[r]).map((r) => t(RIGHT_LABEL[r] ?? r)).join(", ") || t("hosting.recap_nothing") })}
      </p>
    </>
  );
}

function Permissions({ view, set }: { view: LinkView; set: (body: object, url?: string) => Promise<void> }) {
  const toggle = (right: string, on: boolean) => void set({ permissions: { ...view.permissions, [right]: on } });
  const everyday = view.rights.filter((r) => !view.sensitive.includes(r));
  const row = (right: string) => (
    <Setting key={right} id={`right-${right}`} label={t(RIGHT_LABEL[right] ?? right)}
      hint={`${t(RIGHT_HINT[right] ?? right)} ${t("hosting.right_count", { n: view.summary[right]?.count ?? 0 })}`}>
      <Switch checked={!!view.permissions[right]} label={t(RIGHT_LABEL[right] ?? right)} onChange={(on) => toggle(right, on)} />
    </Setting>
  );
  return (
    <Group id="link-permissions" title={t("hosting.permissions")} hint={t("hosting.permissions_hint")}>
      <Presets view={view} preset={view.preset} onChoose={(preset) => void set({ preset })} />
      <details class="advanced host-advanced">
        <summary>{t("hosting.more_rights")}<Icon name="chevron-down" size={14} /></summary>
        <div class="host-advanced-body">
          {everyday.map(row)}
          <h5 class="host-sub">{t("hosting.sensitive")}</h5>
          {view.sensitive.map(row)}
          {(view.permissions.shutdown || view.permissions.restart) && (
            <Setting label={t("hosting.delay")} hint={t("hosting.delay_hint")} stack>
              <div class="chips" role="radiogroup" aria-label={t("hosting.delay")}>
                {view.delays.map((d) => (
                  <button key={d} type="button" role="radio" aria-checked={view.delay === d} class={`chip${view.delay === d ? " on" : ""}`}
                    onClick={() => void set({ delay: d }, "/api/admin/link/delay")}>{d ? t("hosting.seconds", { n: d }) : t("hosting.delay_none")}</button>
                ))}
              </div>
            </Setting>
          )}
          {view.permissions.commands && <Commands view={view} set={set} />}
        </div>
      </details>
    </Group>
  );
}

function Commands({ view, set }: { view: LinkView; set: (body: object, url?: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [cmd, setCmd] = useState("");
  const save = (commands: { name: string; cmd: string }[]) => set({ commands }, "/api/admin/link/commands");
  return (
    <Setting label={t("hosting.commands")} hint={t("hosting.commands_hint")} stack>
      {view.commands.length ? (
        <ul class="host-commands">
          {view.commands.map((c) => (
            <li key={c.name}>
              <b>{c.name}</b><code>{c.cmd}</code>
              <button type="button" class="mini danger" aria-label={t("hosting.remove")} title={t("hosting.remove")}
                onClick={() => void save(view.commands.filter((x) => x.name !== c.name))}><Icon name="trash" size={16} /></button>
            </li>
          ))}
        </ul>
      ) : (
        <p class="hint">{t("hosting.commands_empty")}</p>
      )}
      <form class="row wrap host-command-add" onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || !cmd.trim()) return;
        void save([...view.commands.filter((x) => x.name !== name.trim()), { name: name.trim(), cmd: cmd.trim() }]).then(() => { setName(""); setCmd(""); });
      }}>
        <input value={name} maxLength={40} placeholder={t("hosting.command_name")} aria-label={t("hosting.command_name")} onInput={(e) => setName(e.currentTarget.value)} />
        <input value={cmd} placeholder={t("hosting.command_line")} aria-label={t("hosting.command_line")} onInput={(e) => setCmd(e.currentTarget.value)} />
        <button type="submit" class="btn" disabled={!name.trim() || !cmd.trim()}><Icon name="plus" size={16} />{t("hosting.command_add")}</button>
      </form>
    </Setting>
  );
}

/** Server or this PC, for every screen at once or for one of them. */
function PagesChoice({ value, shared, label, onPick }: { value: "server" | "pc"; shared: boolean; label: string; onPick: (pages: "server" | "pc") => void }) {
  return (
    <span class="segmented small host-pages" role="radiogroup" aria-label={label}>
      {(["server", "pc"] as const).map((p) => (
        <button key={p} type="button" role="radio" aria-checked={value === p} class={value === p ? "on" : ""} disabled={p === "server" && !shared}
          onClick={() => value !== p && onPick(p)}>
          <Icon name={p === "server" ? "cloud" : "computer"} size={14} />{t(p === "server" ? "hosting.short_server" : "hosting.edit_this_pc")}
        </button>
      ))}
    </span>
  );
}

function Pages({ view, set }: { view: LinkView; set: (body: object, url?: string) => Promise<void> }) {
  const shared = !!view.grants.show;
  // A screen set to the same pages as the default drops its own choice, so it keeps following the default.
  const pick = (pages: "server" | "pc", device?: string) =>
    void set(device ? { device, pages: pages === view.pages ? null : pages } : { pages }, "/api/admin/link/pages");
  return (
    <Group id="link-pages" title={t("hosting.pages")} hint={t("hosting.pages_hint")}>
      {!shared && <p class="hint host-note" role="status">{t("hosting.pages_not_shared")}</p>}
      {shared && view.status !== "online" && !view.mirroring && view.pages === "server" && <p class="hint host-note" role="status">{t("hosting.pages_waiting")}</p>}
      <Setting label={t("hosting.pages_default")} hint={t("hosting.pages_default_hint")}>
        <PagesChoice value={shared ? view.pages : "pc"} shared={shared} label={t("hosting.pages_default")} onPick={(p) => pick(p)} />
      </Setting>
      {view.screens.length > 0 && (
        <ul class="host-screens">
          {view.screens.map((d) => (
            <li key={d.id}>
              <Icon name={KIND_ICON[d.kind] ?? "globe"} size={18} />
              <div class="host-screen-text">
                <b>{d.name}</b>
                <span class="hint">{[t(shared && d.pages === "server" ? "hosting.shows_server" : "hosting.shows_this_pc"), !d.own && t("hosting.pages_follows")].filter(Boolean).join(" · ")}</span>
              </div>
              <PagesChoice value={shared ? d.pages : "pc"} shared={shared} label={t("hosting.pages_of", { name: d.name })} onPick={(p) => pick(p, d.id)} />
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
}

function LinkedDevices({ view, refresh, onScreens }: { view: LinkView; refresh: () => void; onScreens?: () => void }) {
  const grants = view.grants;
  const allowed = ["manage_devices", "manage_pcs"].filter((g) => grants[g]).map((g) => t(GRANT_LABEL[g]));
  const manage = async (change: object) => {
    try {
      await api("POST", "/api/admin/link/manage", change);
      refresh();
    } catch (e) {
      say(reason(e));
    }
  };
  const count = view.overview ? view.overview.server.devices.length + view.overview.pcs.reduce((n, pc) => n + pc.devices.length, 0) : undefined;
  const me = view.overview?.me;
  return (
    <Fold id="link-devices" title={t("hosting.devices")} hint={t("hosting.devices_hint_pc")} count={count}>
      {!view.overview ? (
        <p class="hint">{t(view.status === "online" ? "hosting.devices_not_shared" : "hosting.devices_offline")}</p>
      ) : (
        <>
          <p class="hint host-recap" role="status">
            {allowed.length ? t("hosting.server_lets", { list: allowed.join(", ") }) : t("hosting.server_lets_nothing")}
          </p>
          <DeviceMap overview={view.overview} onOwnScreens={onScreens}
            mayRule={(key) => !!grants.manage_devices || (!!me && key.startsWith(`${me}/`))}
            mayCan={(key, owner) => owner === null && !!grants.manage_devices && !key.startsWith("s:")}
            onRule={(device, pc, allow) => void manage({ op: "rule", device, pc, allow })}
            onCan={(device, can) => void manage({ op: "can", device, can })} />
        </>
      )}
    </Fold>
  );
}

function LinkForm({ view, refresh }: { view: LinkView; refresh: () => void }) {
  const [link, setLink] = useState("");
  const [name, setName] = useState("");
  const [preset, setPreset] = useState("recommended");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pair = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("POST", "/api/admin/link/pair", { link, name, preset });
      setLink("");
      say(t("hosting.linked_ok"));
      refresh();
    } catch (e) {
      setError(reason(e));
    } finally {
      setBusy(false);
    }
  };
  const editor = serverEditor(link);
  return (
    <form class="host-link-form" onSubmit={(e) => { e.preventDefault(); void pair(); }}>
      <label class="field">
        <span class="label">{t("hosting.link_label")}</span>
        <input value={link} placeholder="https://192.168.1.20:8771/link#ca=…&code=…" spellcheck={false} onInput={(e) => setLink(e.currentTarget.value)} />
        <span class="hint">{t("hosting.link_hint")}</span>
      </label>
      <label class="field">
        <span class="label">{t("hosting.pc_name")}</span>
        <input value={name} maxLength={40} placeholder={t("hosting.pc_name_placeholder")} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <div class="field">
        <span class="label">{t("hosting.permissions")}</span>
        <span class="hint">{t("hosting.permissions_hint")}</span>
        <Presets view={view} preset={preset} onChoose={setPreset} />
      </div>
      {error && <p class="host-error" role="alert">{error}</p>}
      <div class="row wrap">
        <button type="submit" class="btn primary" disabled={busy || !link.includes("code=")}>{t(busy ? "hosting.linking" : "hosting.link_pc")}</button>
        {editor && <a class="btn ghost" href={editor} target="_blank" rel="noreferrer"><Icon name="globe" size={16} />{t("hosting.open_editor")}</a>}
      </div>
    </form>
  );
}

function ServerCard({ view, refresh }: { view: LinkView; refresh: () => void }) {
  const [asking, setAsking] = useState(false);
  const unlink = async () => {
    try {
      await api("DELETE", "/api/admin/link");
      say(t("hosting.unlinked"));
      refresh();
    } catch (e) {
      say(reason(e));
    }
  };
  const online = view.status === "online";
  const statusText = online ? t("hosting.link_online") : view.status === "connecting" ? t("hosting.link_connecting")
    : t(ERROR_LABEL[view.error ?? ""] ?? "hosting.link_offline");
  const server = view.overview?.server.name ?? (view.server ? new URL(view.server).hostname : "");
  const editable = !!view.grants.show && !!view.grants.edit;
  return (
    <section class={`host-server${online ? " on" : ""}`} id="set-where-host" aria-label={t("hosting.host_server")}>
      <div class="host-server-head">
        <span class="host-server-icon"><Icon name="cloud" size={22} /></span>
        <div class="host-server-text">
          <b>{server}</b>
          <span class="hint"><Status online={online} text={statusText} />{view.name && ` · ${t("hosting.linked_as", { name: view.name })}`}</span>
        </div>
      </div>
      <div class="row wrap host-server-actions">
        {editable && <a class="btn primary" href="/edit?deck=server"><Icon name="layers" size={16} />{t("hosting.edit_server_pages")}</a>}
        {view.editor && <a class="btn" href={view.editor} target="_blank" rel="noreferrer"><Icon name="globe" size={16} />{t("hosting.open_editor")}</a>}
        <button type="button" class="btn ghost" onClick={() => setAsking(true)}>{t("hosting.unlink")}</button>
      </div>
      {!editable && online && <p class="hint">{t("hosting.edit_server_off")}</p>}
      {asking && (
        <div class="host-confirm" role="alert">
          <span>{t("hosting.unlink_confirm", { server })}</span>
          <div class="row">
            <button type="button" class="btn danger" onClick={() => void unlink()}>{t("hosting.unlink")}</button>
            <button type="button" class="btn ghost" onClick={() => setAsking(false)}>{t("hosting.cancel")}</button>
          </div>
        </div>
      )}
    </section>
  );
}

function LinkPanel({ view, refresh, onScreens }: { view: LinkView; refresh: () => void; onScreens?: () => void }) {
  const [where, setWhere] = useState<"here" | "server">(view.linked ? "server" : "here");
  const set = async (body: object, url = "/api/admin/link/permissions") => {
    try {
      await api("PUT", url, body);
      refresh();
    } catch (e) {
      say(reason(e));
    }
  };
  const cancel = async () => {
    try {
      await api("POST", "/api/admin/link/cancel");
      refresh();
    } catch (e) {
      say(reason(e));
    }
  };
  if (!view.linked) {
    return (
      <Group id="where-host" title={t("hosting.where_host")} hint={t("hosting.where_host_hint")}>
        <div class="host-choices" role="radiogroup" aria-label={t("hosting.where_host")}>
          {([["here", "computer", "hosting.host_here", "hosting.host_here_hint"], ["server", "cloud", "hosting.host_server", "hosting.host_server_hint"]] as const).map(([id, icon, title, hint]) => (
            <button key={id} type="button" role="radio" aria-checked={where === id} class={`host-choice${where === id ? " on" : ""}`} onClick={() => setWhere(id)}>
              <Icon name={icon} size={22} />
              <b>{t(title)}</b>
              <span class="hint">{t(hint)}</span>
            </button>
          ))}
        </div>
        {where === "server" && <LinkForm view={view} refresh={refresh} />}
      </Group>
    );
  }
  return (
    <>
      {view.pending && (
        <div class="host-pending" role="alert">
          <Icon name="power" size={20} />
          <span>{t("hosting.pending_here", { what: t(POWER_LABEL[view.pending.what] ?? "hosting.power_shutdown"), time: new Date(view.pending.at * 1000).toLocaleTimeString() })}</span>
          <button type="button" class="btn primary" onClick={() => void cancel()}>{t("hosting.pending_cancel")}</button>
        </div>
      )}
      <ServerCard view={view} refresh={refresh} />
      <Pages view={view} set={set} />
      <Permissions view={view} set={set} />
      <LinkedDevices view={view} refresh={refresh} onScreens={onScreens} />
      <Fold id="link-log" title={t("hosting.recent")} hint={t("hosting.recent_hint")} count={view.recent.length}>
        <Log entries={view.recent} server={false} />
      </Fold>
    </>
  );
}

/** Settings, Server (on a DashHub server) or Linked server (on a PC). */
export function Hosting({ onScreens }: { onScreens?: () => void }) {
  const [view, setView] = useState<ServerView | { mode: "local"; link: LinkView } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = () => setTick((n) => n + 1);
  useEffect(() => {
    let alive = true;
    const load = () => api("GET", "/api/admin/hosting").then((v) => { if (alive) { setView(v); setFailed(null); } }, (e) => alive && setFailed(reason(e)));
    void load();
    const id = setInterval(() => document.visibilityState === "visible" && void load(), 4000);
    return () => { alive = false; clearInterval(id); };
  }, [tick]);
  if (failed && !view) return <p class="host-error" role="alert">{failed}</p>;
  if (!view) return <p class="hint" role="status">{t("hosting.loading")}</p>;
  return view.mode === "server" ? <ServerPanel view={view} refresh={refresh} onScreens={onScreens} /> : <LinkPanel view={view.link} refresh={refresh} onScreens={onScreens} />;
}

export const hostingTab = () => (hosting.value === "server" ? "hosting.tab_server" : "hosting.tab_linked");

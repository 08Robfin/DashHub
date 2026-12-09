import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { Switch } from "./ui";
import { getAccess, type AccessState, type Can, type Client, type Others, type Settings, type SettingsView } from "../core/server";

const OTHERS: { value: Others; label: string; hint: string }[] = [
  { value: "none", label: "access.no_one", hint: "access.other_devices_get_an_error_page" },
  { value: "view", label: "access.view", hint: "access.any_device_on_your_network_can_see" },
  { value: "control", label: "access.control", hint: "access.any_device_on_your_network_can_press" },
];
const CANS: { value: Can; label: string }[] = [
  { value: "view", label: "access.view" },
  { value: "control", label: "access.control" },
];
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

export function useAccess(every = 2000) {
  const [state, setState] = useState<AccessState>({ refused: [], connected: [] });
  useEffect(() => {
    let alive = true;
    const poll = () => getAccess().then((s) => alive && setState(s)).catch(() => {});
    void poll();
    const id = setInterval(poll, every);
    return () => { alive = false; clearInterval(id); };
  }, [every]);
  return state;
}

export function pageAddress(view: SettingsView, detected?: string) {
  const s = view.settings;
  const ip = s.pc_ip === "auto" ? detected ?? view.running.pc_ip : s.pc_ip;
  return `http://${ip}:${s.port}/`;
}

export function WebAddress({ view, detected, bare }: { view: SettingsView; detected?: string; bare?: boolean }) {
  const url = pageAddress(view, detected);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  const later = view.restart || view.settings.port !== view.running.port;
  return (
    <div class="field access-address">
      {!bare && <span class="label">{t("access.address_to_open")}</span>}
      <div class="row access-url">
        <input readOnly value={url} aria-label={t("access.address_to_open")} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" class="btn" onClick={() => void copy()}>
          <Icon name={copied ? "check" : "copy"} size={16} />{copied ? t("access.copied") : t("access.copy")}
        </button>
      </div>
      <span class="hint">{later ? t("access.it_will_work_after_dashhub_restarts") : t("access.open_it_in_the_browser_of")}</span>
    </div>
  );
}

export function AccessList({ settings, live, onSave, bare }: { settings: Settings; live: AccessState; onSave: (patch: Partial<Settings>) => Promise<unknown>; bare?: boolean }) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [risky, setRisky] = useState(false);
  const clients = settings.clients;
  const put = async (next: Client[]) => {
    setBusy(true);
    try {
      await onSave({ clients: next });
    } finally {
      setBusy(false);
    }
  };
  const allow = (ip: string, can: Can = "view") => put([...clients.filter((c) => c.ip !== ip), { ip, can }]);
  const add = async () => {
    const ip = draft.trim();
    if (!IPV4.test(ip)) return;
    await allow(ip);
    setDraft("");
  };
  const asking = live.refused.filter((ip) => !settings.casts.some((c) => c.ip === ip) && !clients.some((c) => c.ip === ip));
  const others = OTHERS.find((o) => o.value === settings.others) ?? OTHERS[0];

  return (
    <div class="access">
      <div class="access-list" role="list">
        {!bare && settings.casts.map((c) => (
          <div class="access-row" role="listitem" key={c.ip}>
            <span class={`access-dot${live.connected.includes(c.ip) ? " on" : ""}`} />
            <span class="access-ip" title={c.name || undefined}>{c.ip}</span>
            <span class="access-note">{t("access.cast_device_can_control")}</span>
          </div>
        ))}
        {clients.map((c) => {
          const on = live.connected.includes(c.ip);
          return (
            <div class="access-row" role="listitem" key={c.ip}>
              <span class={`access-dot${on ? " on" : ""}`} title={on ? t("access.connected") : t("access.not_connected")} />
              <span class="access-ip">{c.ip}</span>
              <div class="segmented small" role="radiogroup" aria-label={t("access.what_ip_can_do", { ip: c.ip })}>
                {CANS.map((o) => (
                  <button type="button" key={o.value} role="radio" aria-checked={c.can === o.value} class={c.can === o.value ? "on" : ""} disabled={busy}
                    onClick={() => void put(clients.map((x) => (x.ip === c.ip ? { ...x, can: o.value } : x)))}>{t(o.label)}</button>
                ))}
              </div>
              <label class="access-opt" title={t("access.show_agent_commands_hint")}>
                <span>{t("access.show_agent_commands")}</span>
                <Switch checked={c.commands !== false} disabled={busy} label={t("access.show_agent_commands")}
                  onChange={(v) => void put(clients.map((x) => (x.ip === c.ip ? { ...x, commands: v } : x)))} />
              </label>
              <button type="button" class="mini danger" disabled={busy} aria-label={t("access.remove_ip", { ip: c.ip })} title={t("access.remove_ip", { ip: c.ip })}
                onClick={() => void put(clients.filter((x) => x.ip !== c.ip))}><Icon name="x" size={14} /></button>
            </div>
          );
        })}
        {!clients.length && (bare || !settings.casts.length) && <p class="hint access-empty">{t("access.no_device_allowed_yet")}</p>}
      </div>

      {asking.length > 0 && (
        <div class="field access-asks" aria-live="polite">
          <span class="label">{t("access.tried_to_connect")}</span>
          <span class="chips">
            {asking.map((ip) => (
              <button type="button" class="chip" key={ip} disabled={busy} onClick={() => void allow(ip)}>
                <Icon name="plus" size={14} />{t("access.allow_ip", { ip })}
              </button>
            ))}
          </span>
        </div>
      )}

      <form class="row" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input inputMode="decimal" placeholder="192.168.1.30" aria-label={t("access.device_address")} value={draft}
          onInput={(e) => setDraft(e.currentTarget.value)} />
        <button type="submit" class="btn" disabled={busy || !IPV4.test(draft.trim())}><Icon name="plus" size={16} />{t("access.add")}</button>
      </form>
      <span class="hint">{t("access.view_the_device_sees_the_pages")}</span>

      <div class="field" id="set-others">
        <span class="label">{t("access.every_other_device_on_the_network")}</span>
        <div class="segmented" role="radiogroup" aria-label={t("access.every_other_device_on_the_network")}>
          {OTHERS.map((o) => (
            <button type="button" key={o.value} role="radio" aria-checked={settings.others === o.value} class={settings.others === o.value ? "on" : ""}
              disabled={busy} onClick={() => { setRisky(o.value === "control" && settings.others !== "control"); if (o.value !== "control") void onSave({ others: o.value }); }}>
              {t(o.label)}
            </button>
          ))}
        </div>
        {risky ? (
          <div class="access-risk" role="alert">
            <span class="hint warn">{t("access.any_device_on_your_network_can_press")}</span>
            <div class="row">
              <button type="button" class="btn danger" disabled={busy} onClick={() => void onSave({ others: "control" }).then(() => setRisky(false))}>
                {t("access.let_every_device_control_this_pc")}
              </button>
              <button type="button" class="btn ghost" onClick={() => setRisky(false)}>{t("access.cancel")}</button>
            </div>
          </div>
        ) : (
          <span class={`hint${settings.others === "control" ? " warn" : ""}`}>{t(others.hint)}</span>
        )}
      </div>
    </div>
  );
}

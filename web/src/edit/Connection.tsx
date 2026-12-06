import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { checkPort, getNetwork, getSettings, restartAndOpen, saveSettings, type Network, type Settings, type SettingsView } from "../core/server";
import { deck, say } from "../core/store";
import { AccessList, useAccess, WebAddress } from "./Access";
import { CastScreens } from "./Cast";
import { mutate } from "./model";
import { Select, Switch } from "./ui";

type Checks = { automations: number; system: number; focus: number };
type Speed = Checks & { id: "minimal" | "light" | "balanced" | "fast" | "custom"; profile?: string };

// Mirrors CHECKS and CUSTOM_RANGE in server/dashhub/deck.py and the screen's own check in deck/Deck.tsx.
const PRESETS: Speed[] = [
  { id: "minimal", profile: "≈ 5", automations: 3, system: 5, focus: 2 },
  { id: "light", profile: "≈ 2", automations: 1, system: 2, focus: 1 },
  { id: "balanced", profile: "< 1", automations: 0.5, system: 1, focus: 0.25 },
  { id: "fast", profile: "≈ 0.5", automations: 0.25, system: 0.5, focus: 0.1 },
];
const RANGE: Record<keyof Checks, [number, number]> = { automations: [0.1, 60], system: [0.25, 60], focus: [0.05, 60] };

const seconds = (n: number) => `${n.toLocaleString(locale())} s`;
const tick = (s: Checks) => Math.min(Math.max(s.focus * 1.5, 0.25), 3);

function profileTime(s: Speed) {
  if (s.profile) return s.profile.replace(/[\d.]+/, (n) => seconds(Number(n)));
  const guess = tick(s) * 1.5 + s.focus / 2;
  return guess < 1 ? `< ${seconds(1)}` : `≈ ${seconds(Math.round(guess))}`;
}

function load(s: Checks) {
  const busiest = Math.min(s.system, s.automations * 2, s.focus * 4);
  return busiest >= 4 ? 1 : busiest >= 2 ? 2 : busiest >= 1 ? 3 : 4;
}

function Seconds({ field, value, label }: { field: keyof Checks; value: number; label: string }) {
  const save = (input: HTMLInputElement) => {
    const n = Number(input.value.replace(",", "."));
    const [lo, hi] = RANGE[field];
    const next = input.value.trim() && Number.isFinite(n) ? Math.min(Math.max(n, lo), hi) : value;
    input.value = next.toLocaleString(locale());
    if (next !== value) mutate((d) => { d.checks_custom = { ...d.checks_custom, [field]: next }; });
  };
  return (
    <label class="speed-input">
      <input type="text" inputMode="decimal" value={value.toLocaleString(locale())} aria-label={label}
        onChange={(e) => save(e.currentTarget)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      <span aria-hidden="true">s</span>
    </label>
  );
}

function CheckSpeed() {
  const now = deck.value?.checks ?? "balanced";
  const speeds: Speed[] = [...PRESETS, { ...PRESETS[2], ...deck.value?.checks_custom, id: "custom", profile: undefined }];
  const pick = (s: Speed["id"]) => {
    if (s !== now) mutate((d) => { if (s === "balanced") delete d.checks; else d.checks = s; });
  };
  const row = (label: string, cell: (s: Speed) => ComponentChildren, cls = "") => (
    <tr class={cls}>
      <th scope="row">{t(label)}</th>
      {speeds.map((s) => <td key={s.id} class={now === s.id ? "on" : ""} onClick={() => pick(s.id)}>{cell(s)}</td>)}
    </tr>
  );
  const value = (field: keyof Checks, label: string) =>
    row(label, (s) => (s.id === "custom" && now === "custom" ? <Seconds field={field} value={s[field]} label={t(label)} /> : seconds(s[field])));
  return (
    <div class="field">
      <span class="label">{t("setup.check_speed")}</span>
      <table class="speeds" aria-label={t("setup.check_speed")}>
        <thead>
          <tr>
            <td />
            {speeds.map((s) => (
              <th key={s.id} scope="col" class={now === s.id ? "on" : ""}>
                <button type="button" aria-pressed={now === s.id} onClick={() => pick(s.id)}>{t(`setup.check_${s.id}`)}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row("setup.speed_profile", profileTime, "lead")}
          {row("setup.speed_checked_every", () => null, "group")}
          {value("automations", "setup.speed_automations")}
          {value("focus", "setup.speed_focus")}
          {value("system", "setup.speed_stats")}
          {row("setup.speed_load", (s) => (
            <span class="pips" role="img" aria-label={t("setup.speed_load_of", { n: load(s) })}>
              {[1, 2, 3, 4].map((i) => <i key={i} class={i <= load(s) ? "lit" : ""} />)}
            </span>
          ), "load")}
        </tbody>
      </table>
      <span class="hint">{t(`setup.check_${now}_hint`)}</span>
      <span class="hint">{t("setup.speed_events")}</span>
    </div>
  );
}

export function Connection({ part }: { part: "general" | "connection" | "access" }) {
  const [view, setView] = useState<SettingsView | null>(null);
  const [net, setNet] = useState<Network | null>(null);
  const [port, setPort] = useState("");
  const [portFree, setPortFree] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const live = useAccess(3000);

  useEffect(() => {
    void getSettings().then((v) => { setView(v); setPort(String(v.settings.port)); });
    void getNetwork().then(setNet);
  }, []);
  useEffect(() => {
    if (!view || port === String(view.running.port)) return setPortFree(null);
    const id = setTimeout(() => void checkPort(Number(port) || 0).then((r) => setPortFree(r.free)), 300);
    return () => clearTimeout(id);
  }, [port, view]);
  if (!view) return null;

  const s = view.settings;
  const save = async (patch: Parameters<typeof saveSettings>[0]) => {
    try {
      setView(await saveSettings(patch));
      return true;
    } catch (e) {
      say((e as Error).message);
      return false;
    }
  };
  const apply = async () => {
    setBusy(true);
    try {
      if (await save({ port: Number(port) })) await restartAndOpen("/edit");
    } catch (e) {
      say((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const changed = Number(port) !== s.port || view.restart;
  const auto = t("setup.automatic_ip", { ip: net?.detected ?? view.running.pc_ip });

  if (part === "general") return (
    <div class="fields conn">
      <div class="field">
        <span class="label">{t("setup.language")}</span>
        <Select label={t("setup.language")} value={s.language}
          options={[
            { value: "auto", label: t("setup.same_as_the_system_lang", { lang: view.languages[view.system_language] ?? view.system_language }) },
            ...Object.entries(view.languages).map(([value, label]) => ({ value, label })),
          ]}
          onChange={(language) => void save({ language })} />
      </div>
      <div class="field">
        <span class="label">{t("setup.screen_keyboard")}</span>
        <Select label={t("setup.screen_keyboard")} value={s.keyboard}
          options={[
            { value: "auto", label: t("setup.keyboard_auto") },
            { value: "azerty", label: "AZERTY", hint: t("setup.keyboard_french") },
            { value: "qwerty", label: "QWERTY", hint: t("setup.keyboard_english") },
            { value: "qwertz", label: "QWERTZ", hint: t("setup.keyboard_german") },
          ]}
          onChange={(keyboard) => void save({ keyboard: keyboard as Settings["keyboard"] })} />
        <span class="hint">{t("setup.screen_keyboard_hint")}</span>
      </div>
      <CheckSpeed />
      {view.managed && (
        <div class="field inline">
          <span class="label">{t("setup.start_dashhub_when_you_sign_in")}</span>
          <Switch checked={s.autostart} label={t("setup.start_dashhub_when_you_sign_in")} onChange={(autostart) => void save({ autostart })} />
        </div>
      )}
      <div class="row end">
        <a class="btn ghost" href="/setup?step=apps">{t("setup.run_setup_again")}</a>
      </div>
    </div>
  );

  if (part === "access") return (
    <div class="fields conn">
      <span class="hint">{t("access.only_devices_you_allow")}</span>
      <WebAddress view={view} detected={net?.detected} />
      <AccessList settings={s} live={live} onSave={save} />
    </div>
  );

  return (
    <div class="fields conn">
      <div class="field">
        <span class="label">{t("setup.cast_screens")}</span>
        <span class="hint">{t("setup.each_screen_can_follow_the_pc")}</span>
        <CastScreens settings={s} onSave={save} />
      </div>
      <div class="field">
        <span class="label">{t("setup.this_pcs_address")}</span>
        <Select label={t("setup.this_pcs_address")} value={s.pc_ip}
          options={[{ value: "auto", label: auto }, ...(net?.interfaces ?? []).map((i) => ({ value: i.ip, label: i.ip, hint: i.name }))]}
          onChange={(pc_ip) => void save({ pc_ip })} />
      </div>
      <div class="field">
        <label class="label" for="conn-port">{t("setup.port")}</label>
        <div class="row">
          <input id="conn-port" inputMode="numeric" value={port} onInput={(e) => setPort(e.currentTarget.value.replace(/\D/g, ""))} />
          <button type="button" class="btn" onClick={() => void checkPort("random").then((r) => setPort(String(r.port)))}>
            <Icon name="star" size={16} />{t("setup.random")}
          </button>
        </div>
        {portFree === false && <span class="hint warn">{t("setup.another_app_already_uses_this_port_2")}</span>}
      </div>
      <div class="row end">
        <button type="button" class="btn primary" disabled={busy || portFree === false} onClick={() => void apply()}>
          {busy ? t("setup.restarting") : changed ? t("setup.save_and_restart") : t("setup.restart_the_server")}
        </button>
      </div>
    </div>
  );
}

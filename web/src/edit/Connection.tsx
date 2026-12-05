import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { checkPort, discoverDevices, getNetwork, getSettings, restartAndOpen, saveSettings, type CastDevice, type Network, type Settings, type SettingsView } from "../core/server";
import { say } from "../core/store";
import { AccessList, useAccess, WebAddress } from "./Access";
import { CastStatus } from "./Cast";
import { Select, Switch } from "./ui";

export function Connection({ part }: { part: "general" | "connection" | "access" }) {
  const [view, setView] = useState<SettingsView | null>(null);
  const [net, setNet] = useState<Network | null>(null);
  const [hub, setHub] = useState("");
  const [port, setPort] = useState("");
  const [portFree, setPortFree] = useState<boolean | null>(null);
  const [devices, setDevices] = useState<CastDevice[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const live = useAccess(3000);

  useEffect(() => {
    void getSettings().then((v) => { setView(v); setHub(v.settings.hub_ip); setPort(String(v.settings.port)); });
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
  const scan = async () => {
    setScanning(true);
    try {
      setDevices((await discoverDevices()).devices);
    } finally {
      setScanning(false);
    }
  };
  const apply = async () => {
    setBusy(true);
    try {
      if (await save({ hub_ip: hub.trim(), port: Number(port) })) await restartAndOpen("/edit");
    } catch (e) {
      say((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const changed = hub.trim() !== s.hub_ip || Number(port) !== s.port || view.restart;
  const auto = t("setup.automatic_ip", { ip: net?.detected ?? view.running.pc_ip });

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
        <span class="label">{t("setup.cast_diagnosis")}</span>
        <CastStatus />
      </div>
      <div class="field">
        <label class="label" for="conn-hub">{t("setup.cast_device_address")}</label>
        <div class="row">
          <input id="conn-hub" inputMode="decimal" placeholder="192.168.1.20" value={hub} onInput={(e) => setHub(e.currentTarget.value)} />
          <button type="button" class="btn" disabled={scanning} onClick={() => void scan()}>
            <Icon name="broadcast" size={16} />{scanning ? t("setup.searching") : t("setup.search")}
          </button>
        </div>
        {devices && (devices.length
          ? <span class="chips">{devices.map((d) => (
              <button type="button" key={d.ip} class={`chip${hub === d.ip ? " on" : ""}`} onClick={() => setHub(d.ip)}>{d.name} · {d.ip}</button>
            ))}</span>
          : <span class="hint">{t("setup.no_cast_device_found_check_that")}</span>)}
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

// Réglages de connexion et de langue, dans la fenêtre Réglages de l'éditeur.
import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { checkPort, discoverDevices, getNetwork, getSettings, restartAndOpen, saveSettings, type CastDevice, type Network, type SettingsView } from "../core/server";
import { say } from "../core/store";
import { Select, Switch } from "./ui";

export function Connection() {
  const [view, setView] = useState<SettingsView | null>(null);
  const [net, setNet] = useState<Network | null>(null);
  const [hub, setHub] = useState("");
  const [port, setPort] = useState("");
  const [portFree, setPortFree] = useState<boolean | null>(null);
  const [devices, setDevices] = useState<CastDevice[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);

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
  const auto = t("Automatique ({ip})", { ip: net?.detected ?? view.running.pc_ip });

  return (
    <div class="fields conn">
      <h3 class="modal-sub">{t("Langue")}</h3>
      <div class="field">
        <Select label={t("Langue")} value={s.language}
          options={[
            { value: "auto", label: t("Comme le système ({lang})", { lang: view.languages[view.system_language] ?? view.system_language }) },
            ...Object.entries(view.languages).map(([value, label]) => ({ value, label })),
          ]}
          onChange={(language) => void save({ language })} />
      </div>

      <h3 class="modal-sub">{t("Connexion")}</h3>
      <div class="field">
        <label class="label" for="conn-hub">{t("Adresse du Nest Hub")}</label>
        <div class="row">
          <input id="conn-hub" inputMode="decimal" placeholder="192.168.1.20" value={hub} onInput={(e) => setHub(e.currentTarget.value)} />
          <button type="button" class="btn" disabled={scanning} onClick={() => void scan()}>
            <Icon name="broadcast" size={16} />{scanning ? t("Recherche…") : t("Rechercher")}
          </button>
        </div>
        {devices && (devices.length
          ? <span class="chips">{devices.map((d) => (
              <button type="button" key={d.ip} class={`chip${hub === d.ip ? " on" : ""}`} onClick={() => setHub(d.ip)}>{d.name} · {d.ip}</button>
            ))}</span>
          : <span class="hint">{t("Aucun appareil Cast trouvé. Vérifie que le Hub est allumé et sur le même réseau.")}</span>)}
        <span class="hint">{t("Seule cette adresse peut afficher les pages, en plus de ce PC.")}</span>
      </div>
      <div class="field">
        <span class="label">{t("Adresse de ce PC")}</span>
        <Select label={t("Adresse de ce PC")} value={s.pc_ip}
          options={[{ value: "auto", label: auto }, ...(net?.interfaces ?? []).map((i) => ({ value: i.ip, label: i.ip, hint: i.name }))]}
          onChange={(pc_ip) => void save({ pc_ip })} />
        <span class="hint">{t("Laisse en automatique, sauf si le PC a plusieurs réseaux et que le Hub n'est pas sur le premier.")}</span>
      </div>
      <div class="field">
        <label class="label" for="conn-port">{t("Port")}</label>
        <div class="row">
          <input id="conn-port" inputMode="numeric" value={port} onInput={(e) => setPort(e.currentTarget.value.replace(/\D/g, ""))} />
          <button type="button" class="btn" onClick={() => void checkPort("random").then((r) => setPort(String(r.port)))}>
            <Icon name="star" size={16} />{t("Au hasard")}
          </button>
        </div>
        <span class={`hint${portFree === false ? " warn" : ""}`}>
          {portFree === false ? t("Ce port est déjà pris par une autre appli.") : t("Le port sur lequel DashHub répond. Change-le seulement s'il entre en conflit avec une autre appli.")}
        </span>
      </div>
      {view.managed && (
        <div class="field inline">
          <span class="label">{t("Lancer DashHub à l'ouverture de session")}</span>
          <Switch checked={s.autostart} label={t("Lancer DashHub à l'ouverture de session")} onChange={(autostart) => void save({ autostart })} />
        </div>
      )}
      <div class="row end">
        <a class="btn ghost" href="/setup">{t("Relancer l'assistant")}</a>
        <button type="button" class="btn primary" disabled={busy || portFree === false} onClick={() => void apply()}>
          {busy ? t("Redémarrage…") : changed ? t("Enregistrer et redémarrer") : t("Redémarrer le serveur")}
        </button>
      </div>
    </div>
  );
}

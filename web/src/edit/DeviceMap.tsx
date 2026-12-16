import { useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { CAN_LABEL } from "./ScreenDialog";

/** One screen of the setup: a Cast display, an Android phone, a browser or a Stream Deck. */
export type Device = {
  id: string; kind: "cast" | "android" | "browser" | "streamdeck"; name: string; ip?: string; can: "view" | "control"; online: boolean | null; pages?: "server" | "pc";
};
export type Grants = Record<string, boolean>;
export type OverviewPC = { id: string; name: string; os?: string; online: boolean; pages?: string; devices: Device[]; grants: Grants };
export type Overview = {
  server: { name: string; devices: Device[] }; pcs: OverviewPC[]; denied: Record<string, string[]>; partners?: Record<string, string>; me?: string; grants?: Grants;
};

// Written out so the catalog checks can see every key.
const KIND_LABEL: Record<string, string> = {
  cast: "hosting.kind_cast", android: "hosting.kind_android", browser: "hosting.kind_browser", streamdeck: "hosting.kind_streamdeck",
};
export const KIND_ICON: Record<string, string> = { cast: "broadcast", android: "smartphone", browser: "globe", streamdeck: "keyboard" };
export const GRANT_LABEL: Record<string, string> = {
  show: "hosting.grant_show", edit: "hosting.grant_edit", control: "hosting.grant_control", see_devices: "hosting.grant_see_devices",
  manage_devices: "hosting.grant_manage_devices", manage_pcs: "hosting.grant_manage_pcs",
};
export const GRANT_HINT: Record<string, string> = {
  show: "hosting.grant_show_hint", edit: "hosting.grant_edit_hint", control: "hosting.grant_control_hint", see_devices: "hosting.grant_see_devices_hint",
  manage_devices: "hosting.grant_manage_devices_hint", manage_pcs: "hosting.grant_manage_pcs_hint",
};

type Props = {
  overview: Overview;
  /** Who is looking: the server's editor may change everything, a PC what the server lets it. */
  mayRule: (key: string) => boolean;
  mayCan: (key: string, owner: string | null) => boolean;
  onRule: (key: string, pc: string, allow: boolean) => void;
  onCan: (key: string, can: "view" | "control") => void;
  /** This PC's own screens are set in its Devices tab. */
  onOwnScreens?: () => void;
  /** On the server: the PC a screen of the server stands beside, the one its pages on Auto act on. */
  onPartner?: (key: string, pc: string) => void;
  mayRename?: (key: string, owner: string | null) => boolean;
  onRename?: (key: string, name: string) => void;
};

function Rename({ device, onRename }: { device: Device; onRename: (name: string) => void }) {
  const [name, setName] = useState<string | null>(null);
  if (name === null) {
    return <button type="button" class="btn ghost host-device-here" onClick={() => setName(device.name === device.ip ? "" : device.name)}>{t("hosting.rename")}</button>;
  }
  return (
    <form class="row host-device-rename" onSubmit={(e) => { e.preventDefault(); onRename(name.trim()); setName(null); }}>
      <input value={name} maxLength={80} placeholder={device.ip ?? device.name} aria-label={t("hosting.device_name", { name: device.name })}
        onInput={(e) => setName(e.currentTarget.value)} autoFocus />
      <button type="submit" class="btn primary">{t("hosting.save")}</button>
      <button type="button" class="btn ghost" onClick={() => setName(null)}>{t("hosting.cancel")}</button>
    </form>
  );
}

function DeviceRow({ device, owner, overview, mayRule, mayCan, onRule, onCan, onOwnScreens, onPartner, mayRename, onRename }: Props & { device: Device; owner: string | null }) {
  const key = owner ? `${owner}/${device.id}` : device.id;
  const denied = overview.denied[key] ?? [];
  const pcs = overview.pcs;
  const ruled = mayRule(key);
  const own = owner !== null && owner === overview.me;
  const ownerName = owner ? pcs.find((pc) => pc.id === owner)?.name ?? "PC" : overview.server.name;
  const state = device.online === true ? t("hosting.device_on") : device.online === false ? t("hosting.device_off") : null;
  const canLabel = t(CAN_LABEL[device.can]);
  return (
    <li class="host-device">
      <Icon name={KIND_ICON[device.kind] ?? "globe"} size={20} />
      <div class="host-device-text">
        <b>{device.name}</b>
        <span class="hint">
          {t(KIND_LABEL[device.kind] ?? "hosting.kind_browser")}{device.ip && device.ip !== device.name && ` · ${device.ip}`}{state && ` · ${state}`}
          {mayCan(key, owner) ? "" : ` · ${canLabel}`}
          {owner && device.pages && ` · ${t(device.pages === "server" ? "hosting.shows_server" : "hosting.shows_its_pc")}`}
          {` · ${owner ? t("hosting.off_with", { pc: ownerName }) : t("hosting.stays_on")}`}
        </span>
        {onRename && mayRename?.(key, owner) && <Rename device={device} onRename={(name) => onRename(key, name)} />}
        {mayCan(key, owner) && (
          <div class="chips host-device-can" role="radiogroup" aria-label={t("hosting.device_can", { name: device.name })}>
            {(["view", "control"] as const).map((c) => (
              <button key={c} type="button" role="radio" aria-checked={device.can === c} class={`chip${device.can === c ? " on" : ""}`}
                onClick={() => device.can !== c && onCan(key, c)}>
                {t(CAN_LABEL[c])}
              </button>
            ))}
          </div>
        )}
        {own && onOwnScreens && device.kind !== "streamdeck" && (
          <button type="button" class="btn ghost host-device-here" onClick={onOwnScreens}>{t("hosting.device_set_here")}</button>
        )}
        {owner === null && onPartner && pcs.length > 0 && (
          <div class="host-device-pcs">
            <span class="hint">{t("hosting.partner")}</span>
            <div class="chips" role="radiogroup" aria-label={t("hosting.partner_of", { name: device.name })}>
              {[{ id: "", name: t("hosting.partner_none") }, ...pcs].map((pc) => {
                const on = (overview.partners?.[key] ?? "") === pc.id;
                return (
                  <button key={pc.id || "server"} type="button" role="radio" aria-checked={on} class={`chip${on ? " on" : ""}`} onClick={() => !on && onPartner(key, pc.id)}>
                    {pc.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {pcs.length > 0 && device.can === "control" && (
          <div class="host-device-pcs">
            <span class="hint">{ruled ? t("hosting.device_controls") : t("hosting.device_controls_ruled", { by: ownerName })}</span>
            <div class="chips" role="group" aria-label={t("hosting.device_controls_label", { name: device.name })}>
              {pcs.map((pc) => {
                const allowed = !denied.includes(pc.id);
                return ruled ? (
                  <button key={pc.id} type="button" aria-pressed={allowed} class={`chip${allowed ? " on" : ""}`}
                    title={allowed ? t("hosting.device_may", { pc: pc.name }) : t("hosting.device_may_not", { pc: pc.name })}
                    onClick={() => onRule(key, pc.id, !allowed)}>
                    {allowed && <Icon name="check" size={14} />}{pc.name}
                  </button>
                ) : (
                  <span key={pc.id} class={`chip static${allowed ? "" : " off"}`}>
                    {allowed ? <Icon name="check" size={14} /> : <Icon name="x" size={14} />}{pc.name}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

/** Every screen of the setup, grouped by where it is paired, with what each may do. */
export function DeviceMap(props: Props) {
  const { overview } = props;
  const places: { id: string; owner: string | null; title: string; status?: boolean; devices: Device[] }[] = [
    ...overview.pcs.filter((pc) => pc.id === overview.me).map((pc) => ({ id: pc.id, owner: pc.id, title: t("hosting.place_this_pc", { name: pc.name }), status: pc.online, devices: pc.devices })),
    { id: "server", owner: null, title: t("hosting.place_server", { name: overview.server.name }), devices: overview.server.devices },
    ...overview.pcs.filter((pc) => pc.id !== overview.me).map((pc) => ({ id: pc.id, owner: pc.id, title: pc.name, status: pc.online, devices: pc.devices })),
  ];
  return (
    <div class="host-places">
      {places.map((place) => (
        <section key={place.id} class="host-place" aria-label={place.title}>
          <h5 class="host-sub">
            {place.title}
            {place.status !== undefined && <span class={`host-dot${place.status ? " on" : ""}`} role="img" aria-label={place.status ? t("hosting.online") : t("hosting.device_off")} />}
          </h5>
          {place.devices.length ? (
            <ul class="host-devices">
              {place.devices.map((d) => <DeviceRow key={d.id} {...props} device={d} owner={place.owner} />)}
            </ul>
          ) : (
            <p class="hint">{place.owner && place.status === false ? t("hosting.place_offline") : t("hosting.place_empty")}</p>
          )}
        </section>
      ))}
    </div>
  );
}

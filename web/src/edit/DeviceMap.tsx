import { useEffect } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { getSettings, saveSettings } from "../core/server";
import { api, say } from "../core/store";
import { loadSetup, setupOverview, setupView } from "./machines";
import { CAN_LABEL, openScreen } from "./ScreenDialog";
import { Menu, Select } from "./ui";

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

/** The settings tab a screen's window or its pairing lives in. */
export type ScreensTab = "devices" | "companions";

function Ruled({ text, by }: { text: string; by?: string }) {
  return <span class="screens-ruled">{text}{by && <small class="hint">{t("access.set_by", { by })}</small>}</span>;
}

function Name({ device, onRename }: { device: Device; onRename: (name: string) => void }) {
  const shown = device.name === device.ip ? "" : device.name;
  return (
    <input key={device.name} class="screens-name" defaultValue={shown} maxLength={80} placeholder={device.ip ?? device.name} title={device.name}
      aria-label={t("hosting.device_name", { name: device.name })}
      onBlur={(e) => { const name = e.currentTarget.value.trim(); if (name !== shown) onRename(name); }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
  );
}

/** Every screen of the setup in one table, the same in a PC's settings and on the server. A click on one of this
 * machine's screens opens its settings window for the rest. */
export function Screens({ go }: { go: (tab: ScreensTab) => void }) {
  useEffect(() => {
    loadSetup();
    const id = setInterval(() => document.visibilityState === "visible" && loadSetup(), 4000);
    return () => clearInterval(id);
  }, []);
  const view = setupView.value;
  const ov = setupOverview.value;
  if (!view || !ov) return <p class="hint">{t("editor.loading")}</p>;
  const server = view.mode === "server";
  const link = view.mode === "local" ? view.link : null;
  const linked = server || !!link?.linked;
  const grants = link?.grants ?? {};
  const me = ov.me ?? null;
  const pcs = ov.pcs.filter((pc) => pc.id);
  const pcName = (id: string) => ov.pcs.find((pc) => pc.id === id)?.name ?? "PC";
  const rows = [
    ...ov.pcs.filter((pc) => pc.id === me).flatMap((pc) => pc.devices.map((d) => ({ d, owner: pc.id as string | null }))),
    ...ov.server.devices.map((d) => ({ d, owner: null as string | null })),
    ...ov.pcs.filter((pc) => pc.id !== me).flatMap((pc) => pc.devices.map((d) => ({ d, owner: pc.id as string | null }))),
  ];

  const run = async (call: () => Promise<unknown>) => {
    try {
      await call();
    } catch (e) {
      say((e as Error).message);
    }
    loadSetup();
  };
  const setCan = (d: Device, owner: string | null, can: "view" | "control") => run(async () => {
    if (owner === null) {
      await (server ? api("PUT", "/api/admin/hosting/devices/can", { device: d.id, can }) : api("POST", "/api/admin/link/manage", { op: "can", device: d.id, can }));
    } else if (d.kind === "android") {
      await api("PATCH", `/api/admin/companion/${encodeURIComponent(d.id.slice(2))}`, { screen: { can } });
    } else {
      const { settings } = await getSettings();
      await saveSettings({ clients: settings.clients.map((c) => (`b:${c.ip}` === d.id ? { ...c, can } : c)) });
    }
  });
  const setRule = (key: string, pc: string, allow: boolean) => run(() => (server
    ? api("PUT", "/api/admin/hosting/rules", { device: key, pc, allow })
    : api("POST", "/api/admin/link/manage", { op: "rule", device: key, pc, allow })));
  const open = (d: Device) => {
    openScreen.value = d.id;
    go(d.kind === "android" ? "companions" : "devices");
  };
  const gear = (d: Device) => t(server ? "hosting.open_in_tab" : "settings.manage_name", { name: d.name, tab: t(d.kind === "android" ? "android.apps_title" : "settings.devices") });
  const reach = (tab: ScreensTab, section: string, input: string) => {
    go(tab);
    setTimeout(() => {
      document.getElementById(section)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      document.getElementById(input)?.focus({ preventScroll: true });
    }, 80);
  };

  return (
    <div class="screens">
      {rows.length > 0 && (
        <div class="screens-scroll">
          <table class="screens-table">
            <thead>
              <tr>
                <th scope="col">{t("access.col_screen")}</th>
                {linked && <th scope="col">{t("access.col_paired")}</th>}
                {linked && <th scope="col">{t("access.col_pages")}</th>}
                {linked && <th scope="col">{t("access.machine_of_screen")}</th>}
                <th scope="col">{t("access.col_can")}</th>
                {linked && pcs.length > 0 && <th scope="col">{t("access.col_commands")}</th>}
                <th scope="col"><span class="sr">{t("settings.devices")}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ d, owner }) => {
                const key = owner ? `${owner}/${d.id}` : d.id;
                const local = server ? owner === null : owner === me;
                const ownerName = owner === null ? ov.server.name : pcName(owner);
                const can = d.kind === "cast" || d.kind === "streamdeck" ? "control" : d.can;
                const openable = local && d.kind !== "streamdeck";
                const denied = ov.denied[key] ?? [];
                const rightful = d.kind === "browser" || d.kind === "android";
                const mayCan = rightful && (local || (owner === null && !!grants.manage_devices));
                const mayRule = server ? owner === null : owner === me || (owner === null && !!grants.manage_devices);
                const partner = ov.partners?.[d.id] ?? "";
                const state = d.online === true ? t("hosting.device_on") : d.online === false ? t("hosting.device_off") : null;
                return (
                  <tr key={key} class={openable ? "screens-open" : undefined}
                    onClick={(e) => openable && !(e.target as HTMLElement).closest("button, input, .select, .chips") && open(d)}>
                    <th scope="row">
                      <span class="screens-device">
                        <Icon name={KIND_ICON[d.kind] ?? "globe"} size={18} />
                        <span class="screens-device-text">
                          {openable ? <Name device={d} onRename={(name) => void run(() => api("PUT", "/api/admin/devices/name", { device: d.id, name }))} />
                            : <b>{d.name}</b>}
                          <small class="hint">
                            {t(KIND_LABEL[d.kind] ?? "hosting.kind_browser")}{d.ip && d.ip !== d.name && ` · ${d.ip}`}{state && ` · ${state}`}
                          </small>
                        </span>
                      </span>
                    </th>
                    {linked && (
                      <td data-label={t("access.col_paired")}>
                        <Ruled text={ownerName} />
                        <small class="hint">{owner === null ? t("hosting.stays_on") : t("hosting.off_with", { pc: ownerName })}</small>
                      </td>
                    )}
                    {linked && (
                      <td data-label={t("access.col_pages")}>
                        {owner === null ? <Ruled text={t("hosting.short_server")} />
                          : local && link && grants.show ? (
                            <Select label={t("hosting.pages_of", { name: d.name })} value={d.pages ?? link.pages}
                              options={[{ value: "server", label: t("hosting.short_server"), icon: "cloud" }, { value: "pc", label: t("hosting.edit_this_pc"), icon: "computer" }]}
                              onChange={(p) => void run(() => api("PUT", "/api/admin/link/pages", { device: d.id, pages: p === link.pages ? null : p }))} />
                          ) : <Ruled text={d.pages === "server" ? t("hosting.short_server") : local ? t("hosting.edit_this_pc") : ownerName} by={local ? undefined : ownerName} />}
                      </td>
                    )}
                    {linked && (
                      <td data-label={t("access.machine_of_screen")}>
                        {owner !== null ? <Ruled text={ownerName} />
                          : server || grants.manage_devices ? (
                            <Select label={t("access.machine_of_screen")} value={partner}
                              options={[{ value: "", label: t("hosting.short_server"), icon: "cloud" }, ...pcs.map((pc) => ({ value: pc.id, label: pc.name, icon: "computer" }))]}
                              onChange={(pc) => void run(() => (server ? api("PUT", "/api/admin/hosting/partner", { device: d.id, pc })
                                : api("POST", "/api/admin/link/manage", { op: "partner", device: d.id, pc })))} />
                          ) : <Ruled text={partner ? pcName(partner) : t("hosting.short_server")} by={ov.server.name} />}
                        {owner === null && partner && can === "view" && <small class="hint warn">{t("hosting.machine_view_only", { pc: pcName(partner) })}</small>}
                      </td>
                    )}
                    <td data-label={t("access.col_can")}>
                      {mayCan ? (
                        <Select label={t("hosting.device_can", { name: d.name })} value={can}
                          options={(["view", "control"] as const).map((c) => ({ value: c, label: t(CAN_LABEL[c]) }))}
                          onChange={(c) => c !== can && void setCan(d, owner, c as "view" | "control")} />
                      ) : <Ruled text={t(CAN_LABEL[can])} by={rightful ? ownerName : undefined} />}
                    </td>
                    {linked && pcs.length > 0 && (
                      <td data-label={t("access.col_commands")}>
                        {can === "control" && (
                          <span class="chips" role="group" aria-label={t("hosting.device_controls_label", { name: d.name })}>
                            {pcs.map((pc) => {
                              const allowed = !denied.includes(pc.id);
                              return mayRule ? (
                                <button key={pc.id} type="button" aria-pressed={allowed} class={`chip${allowed ? " on" : ""}`}
                                  title={allowed ? t("hosting.device_may", { pc: pc.name }) : t("hosting.device_may_not", { pc: pc.name })}
                                  onClick={() => void setRule(key, pc.id, !allowed)}>
                                  {allowed && <Icon name="check" size={14} />}{pc.name}
                                </button>
                              ) : (
                                <span key={pc.id} class={`chip static${allowed ? "" : " off"}`}>
                                  <Icon name={allowed ? "check" : "x"} size={14} />{pc.name}
                                </span>
                              );
                            })}
                          </span>
                        )}
                        {can === "control" && !mayRule && <small class="hint">{t("access.set_by", { by: ownerName })}</small>}
                      </td>
                    )}
                    <td class="screens-gear">
                      {openable && (
                        <button type="button" class="mini" aria-label={gear(d)} title={gear(d)} onClick={() => open(d)}>
                          <Icon name="settings" size={16} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!rows.length && <p class="hint">{t("access.no_screen")}</p>}
      <div class="row">
        <Menu label={t("access.add_screen")} icon="plus" text={t("access.add_screen")} class="primary" items={[
          { icon: "broadcast", label: t("access.add_cast"), run: () => reach("devices", "set-screens", "cast-ip") },
          { icon: "globe", label: t("access.add_browser"), run: () => reach("devices", "set-browsers", "access-ip") },
          { icon: "smartphone", label: t("access.add_android"), run: () => { openScreen.value = "pair"; go("companions"); } },
        ]} />
      </div>
    </div>
  );
}

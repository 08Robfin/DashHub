// Réglages du serveur (réseau, langue), partagés par l'assistant de configuration et l'éditeur.
import { t } from "./i18n";
import { api } from "./store";

export type Settings = {
  hub_ip: string; pc_ip: string; port: number; language: string; onboarded: boolean; autostart: boolean; disabled: string[];
};
export type SettingsView = {
  settings: Settings; running: { port: number; pc_ip: string; hub_ip: string };
  language: string; languages: Record<string, string>; system_language: string; managed: boolean; log: string;
  restart?: boolean;
};
export type CastDevice = { name: string; model: string; ip: string; hub: boolean };
export type Network = { detected: string; interfaces: { name: string; ip: string }[] };

export const getSettings = () => api<SettingsView>("GET", "/api/admin/settings");
export const getNetwork = () => api<Network>("GET", "/api/admin/network");
export const discoverDevices = () => api<{ devices: CastDevice[]; error?: string }>("GET", "/api/admin/discover");
export const checkPort = (port: number | "random") => api<{ port: number; free: boolean; current?: boolean }>("GET", `/api/admin/port?port=${port}`);
export const castTo = (hub_ip?: string) => api<{ ok: boolean; error?: string }>("POST", "/api/admin/cast", hub_ip ? { hub_ip } : {});

/** Enregistre des réglages. Les erreurs de saisie remontent comme une Error lisible. */
export async function saveSettings(patch: Partial<Settings>): Promise<SettingsView> {
  const res = await fetch("/api/admin/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body.errors ?? []).join(" ") || t("Erreur {status}", { status: res.status }));
  return body;
}

/** Relance le serveur, attend qu'il réponde sur son port (peut-être nouveau), puis ouvre `path` dessus. */
export async function restartAndOpen(path: string) {
  const { port } = await api<{ port: number }>("POST", "/api/admin/restart");
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try {
      // réponse opaque, mais elle prouve que le serveur écoute
      await fetch(`${base}/api/manifest`, { mode: "no-cors", cache: "no-store" });
      location.href = base + path;
      return;
    } catch {
      // pas encore prêt
    }
  }
  throw new Error(t("Le serveur ne répond pas sur le port {port}.", { port }));
}

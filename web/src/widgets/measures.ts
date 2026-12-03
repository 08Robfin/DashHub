// Les mesures qu'une jauge en anneau peut montrer: la charge du PC (une par carte graphique et par disque) et la batterie de chaque appareil.
import { t } from "../core/i18n";
import type { State } from "../core/logic";

export type Measure = {
  key: string;
  /** Nom court, sous ou au-dessus de l'anneau. */
  name: string;
  /** Nom complet, dans la liste de l'éditeur. */
  label: string;
  /** Icône de la mesure, et icône d'état (la batterie) quand il y en a une. */
  icon: string;
  glyph?: string;
  level?: number;
  /** Le niveau demande l'attention: charge haute, batterie faible. */
  high: boolean;
  /** Appareil déconnecté, ou mesure qu'on ne trouve plus. */
  off: boolean;
};

export const DEFAULT_METRICS = ["cpu", "ram", "gpu"];
const KIND_ICONS: Record<string, string> = { cpu: "cpu", ram: "memory", gpu: "monitor", vram: "layers", disk: "disk", battery: "battery" };
const LOW = 20;

/** Une clé comme "gpu:2" ou "battery:Souris": le genre de mesure, puis ce qui la distingue. */
const split = (key: string): [string, string] => {
  const i = key.indexOf(":");
  return i < 0 ? [key, ""] : [key.slice(0, i), key.slice(i + 1)];
};

const load = (key: string, name: string, icon: string, level: number | undefined, label = name): Measure =>
  ({ key, name, label, icon, level, high: (level ?? 0) >= 85, off: false });

/** Toutes les mesures disponibles en ce moment, d'après l'état en direct. */
export function measures(s: State): Measure[] {
  const sys = s.system ?? {};
  const gpus: any[] = sys.gpus?.length ? sys.gpus : [{ gpu: sys.gpu, vram: sys.vram }];
  const drives: any[] = sys.disks?.length ? sys.disks : [{ name: "", percent: sys.disk, system: true }];
  const out: Measure[] = [load("cpu", "CPU", "cpu", sys.cpu, t("hub.cpu")), load("ram", "RAM", "memory", sys.ram, t("hub.memory"))];
  gpus.forEach((g, i) => {
    const n = gpus.length > 1 ? ` ${i + 1}` : "", key = i ? `:${i + 1}` : "", card = g.name ? `, ${g.name}` : "";
    out.push(load(`gpu${key}`, `GPU${n}`, "monitor", g.gpu, `${t("hub.gpu")}${n}${card}`));
    out.push(load(`vram${key}`, `VRAM${n}`, "layers", g.vram, `${t("hub.video_memory")}${n}${card}`));
  });
  for (const d of drives) {
    const name = drives.length > 1 ? d.name : t("hub.disk");
    out.push(load(d.system ? "disk" : `disk:${d.name}`, name, "disk", d.percent, d.system ? t("hub.system_disk") : `${t("hub.disk")} ${d.name}`));
  }
  for (const d of (s.battery?.list ?? []) as any[]) out.push(battery(d));
  return out;
}

function battery(d: any, key = `battery:${d.name}`): Measure {
  const low = d.level <= LOW && !d.charging && !d.offline;
  const glyph = d.charging ? "battery-charging" : low ? "battery-low" : "battery";
  return { key, name: d.name, label: `${t("hub.battery")}, ${d.name}`, icon: d.charging ? "battery-charging" : d.icon || "battery", glyph, level: d.level, high: low, off: !!d.offline };
}

/** Une mesure choisie mais introuvable pour l'instant (appareil éteint, disque débranché): l'anneau reste, vide. */
function missing(key: string): Measure {
  const [kind, rest] = split(key);
  const name = rest || (kind === "battery" ? t("hub.battery") : kind === "disk" ? t("hub.disk") : kind.toUpperCase());
  return { key, name, label: name, icon: KIND_ICONS[kind] ?? "grid", level: undefined, high: false, off: true };
}

/** Les mesures que le widget a choisies, dans son ordre. "battery" seul (anciennes pages): l'appareil nommé dans `device`, ou le premier. */
export function chosen(s: State, keys: string[], device?: string): Measure[] {
  const all = measures(s);
  const list: any[] = s.battery?.list ?? [];
  return keys.flatMap((key) => {
    if (key === "battery") {
      const d = device ? list.find((x) => String(x.name).toLowerCase() === device.trim().toLowerCase()) : list[0];
      return d ? [battery(d, key)] : [];
    }
    return [all.find((m) => m.key === key) ?? missing(key)];
  });
}

/** Les choix de l'éditeur: tout ce qui est disponible, et ce qui est déjà choisi même si on ne le trouve plus, pour pouvoir le retirer. */
export function choices(s: State, current: string[]): [string, string][] {
  const all = measures(s);
  return [...all, ...current.filter((k) => !all.some((m) => m.key === k)).map(missing)].map((m) => [m.key, m.label]);
}

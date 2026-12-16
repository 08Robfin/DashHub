import { computed, signal } from "@preact/signals";
import { t } from "../core/i18n";
import { actionMeta, api, deck, editingServer, hosting, state, type Meta } from "../core/store";

// Where an action of the server's automations runs, seen from the server's own editor or from a linked PC editing them.

type Pc = { name?: string; online?: boolean };
export type RemoteGroup = { id: string; name: string; icon: string; actions: Meta[] };

type ServerCatalog = { actions: string[]; groups: RemoteGroup[]; zone: { zone?: string; utc?: string } | null };

/** The actions the server runs, its linked PCs' among them, for a PC editing the server's pages. */
export const serverActions = signal<Set<string> | null>(null);
/** The same actions labelled as the server's editor shows them, and the server's time zone. */
const serverCatalog = signal<ServerCatalog | null>(null);
export const serverZone = computed(() => serverCatalog.value?.zone ?? null);
let loading = false;

export function loadServerActions() {
  if (!editingServer || serverActions.value || loading) return;
  loading = true;
  api<ServerCatalog>("GET", "/api/admin/server-actions").then((c) => {
    serverCatalog.value = c;
    serverActions.value = new Set(c.actions);
  }).catch(() => {}).finally(() => (loading = false));
}

export const onServer = () => hosting.value === "server" || editingServer;
export const pcOf = (id: string) => (state.value as Record<string, Pc | undefined>)[id];
export const pcName = (id: string) => pcOf(id)?.name ?? id;

/** This PC as the server names it ("pc-<id>"), when it is linked. */
export const myPc = () => {
  const me = deck.value?.machine?.me;
  return me?.startsWith("pc:") ? `pc-${me.slice(3)}` : undefined;
};

/** "server", or the "pc-<id>" an action runs on. From a linked PC, an action only this PC has goes back to it, as mirror.py saves it. */
export function machineOf(id: string): string {
  if (id.startsWith("pc-")) return id.split(".")[0];
  const all = serverActions.value, mine = myPc();
  if (editingServer && all && mine && !all.has(id) && all.has(`${mine}.${id}`)) return mine;
  return "server";
}

export const machineLabel = (machine: string) => (machine === "server" ? t("hosting.short_server") : pcName(machine));

/** The actions only the server or another PC has, as the server labels them. An older server sends no labels: the other
 * PCs' actions are then labelled with this PC's own catalogue. */
export const remoteGroups = computed((): RemoteGroup[] => {
  const all = serverActions.value;
  if (!editingServer || !all) return [];
  const sent = serverCatalog.value?.groups ?? [];
  if (sent.length) {
    const local = new Set(actionMeta.value.keys());
    return sent.map((g) => ({ ...g, icon: g.id.startsWith("pc-") ? "computer" : g.icon, actions: g.actions.filter((a) => !local.has(a.id)) }))
      .filter((g) => g.actions.length);
  }
  const mine = myPc();
  const byPc = new Map<string, Meta[]>();
  for (const id of all) {
    const dot = id.indexOf(".");
    const pc = id.slice(0, dot);
    const local = pc.startsWith("pc-") && pc !== mine ? actionMeta.value.get(id.slice(dot + 1)) : undefined;
    if (local) byPc.set(pc, [...(byPc.get(pc) ?? []), { ...local, id }]);
  }
  return [...byPc].map(([id, actions]) => ({ id, name: pcName(id), icon: "computer", actions }));
});

export const remoteMeta = (id: string) => remoteGroups.value.flatMap((g) => g.actions).find((a) => a.id === id);

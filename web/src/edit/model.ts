// État de l'éditeur et opérations sur la configuration.
import { signal } from "@preact/signals";
import { t } from "../core/i18n";
import { allWidgets } from "../core/registry";
import { api, deck, pageIndex, say, type Deck, type Page, type Widget } from "../core/store";

export const selected = signal<string | null>(null);
export const dialog = signal<"plugins" | "settings" | "automations" | null>(null);
export const saving = signal<"saved" | "saving" | "error">("saved");

export const uid = () => Math.random().toString(16).slice(2, 10);

let timer = 0;
function scheduleSave() {
  saving.value = "saving";
  clearTimeout(timer);
  timer = window.setTimeout(async () => {
    try {
      await api("PUT", "/api/admin/deck", deck.value);
      saving.value = "saved";
    } catch (e) {
      saving.value = "error";
      say(t("Enregistrement impossible: {error}", { error: (e as Error).message }));
    }
  }, 350);
}

/** Modifie une copie de la configuration, puis l'enregistre. Le Hub se met à jour dans la foulée. */
export function mutate(change: (draft: Deck) => void) {
  if (!deck.value) return;
  const draft = structuredClone(deck.value);
  change(draft);
  deck.value = draft;
  scheduleSave();
}

export const currentPage = () => deck.value?.pages[Math.min(pageIndex.value, (deck.value?.pages.length ?? 1) - 1)];

export function findWidget(d: Deck, id: string | null): Widget | undefined {
  for (const p of d.pages) for (const w of p.widgets) if (w.id === id) return w;
}

export function patchWidget(id: string, patch: Record<string, unknown>) {
  mutate((d) => {
    const w = findWidget(d, id);
    if (w) Object.assign(w, patch);
  });
}

export function overlaps(page: Page, box: { x: number; y: number; w: number; h: number }, ignore?: string) {
  return page.widgets.some(
    (o) => o.id !== ignore && box.x < o.x + o.w && o.x < box.x + box.w && box.y < o.y + o.h && o.y < box.y + box.h,
  );
}

export function fits(page: Page, box: { x: number; y: number; w: number; h: number }, ignore?: string) {
  return box.x >= 0 && box.y >= 0 && box.w >= 1 && box.h >= 1 && box.x + box.w <= page.cols * 2 && box.y + box.h <= page.rows * 2 && !overlaps(page, box, ignore);
}

function freeSpot(page: Page, w: number, h: number) {
  for (let y = 0; y + h <= page.rows * 2; y++) for (let x = 0; x + w <= page.cols * 2; x++) if (!overlaps(page, { x, y, w, h })) return { x, y };
  return null;
}

/** Pose un widget sur la page en cours, à la première place libre. Réduit sa taille si la sienne ne rentre pas. */
function drop(base: Record<string, any> & { type: string; w: number; h: number }) {
  const page = currentPage();
  if (!page) return;
  const size = [[base.w, base.h], [2, 2], [1, 1]].find(([w, h]) => freeSpot(page, w, h));
  if (!size) return say(t("Cette page est pleine. Libère de la place ou ajoute une page."));
  const widget = { ...structuredClone(base), id: uid(), ...freeSpot(page, size[0], size[1])!, w: size[0], h: size[1] } as Widget;
  mutate((d) => d.pages[pageIndex.value].widgets.push(widget));
  selected.value = widget.id;
}

export function addWidget(type: string) {
  const meta = allWidgets().find((m) => m.type === type);
  if (!meta) return;
  const defaults = Object.fromEntries(meta.fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]));
  const extra = type === "button" ? { label: t("Bouton"), icon: "star", actions: [] } : type === "slider" ? { label: t("Volume"), icon: "volume" } : {};
  drop({ type, w: meta.w, h: meta.h, ...defaults, ...extra });
}

/** Ajoute un bouton ou un curseur préfait fourni par une extension, déjà réglé. */
export function addPreset(widget: Record<string, any>) {
  drop(widget as { type: string; w: number; h: number });
}

export function removeWidget(id: string) {
  mutate((d) => d.pages.forEach((p) => (p.widgets = p.widgets.filter((w) => w.id !== id))));
  selected.value = null;
}

export function duplicateWidget(id: string) {
  const page = currentPage();
  const source = page?.widgets.find((w) => w.id === id);
  if (!page || !source) return;
  const spot = freeSpot(page, source.w, source.h);
  if (!spot) return say(t("Pas assez de place pour une copie sur cette page."));
  const copy = { ...structuredClone(source), id: uid(), ...spot };
  mutate((d) => d.pages[pageIndex.value].widgets.push(copy));
  selected.value = copy.id;
}

export function addPage() {
  mutate((d) => d.pages.push({ id: uid(), name: t("Page {n}", { n: d.pages.length + 1 }), icon: "grid", cols: 8, rows: 5, widgets: [] }));
  pageIndex.value = (deck.value?.pages.length ?? 1) - 1;
  selected.value = null;
}

export function removePage(index: number) {
  if ((deck.value?.pages.length ?? 0) < 2) return say(t("Il faut garder au moins une page."));
  mutate((d) => d.pages.splice(index, 1));
  pageIndex.value = Math.max(0, index - 1);
  selected.value = null;
}

export function movePage(index: number, by: number) {
  const target = index + by;
  if (target < 0 || target >= (deck.value?.pages.length ?? 0)) return;
  mutate((d) => d.pages.splice(target, 0, d.pages.splice(index, 1)[0]));
  pageIndex.value = target;
}

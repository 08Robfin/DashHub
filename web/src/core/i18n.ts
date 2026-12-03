// Traductions de l'interface.
//
// Le code n'écrit que des clés: t("editor.save"). Chaque langue a un dossier src/i18n/<langue>/ avec un fichier JSON par
// zone (agents, editor, hub, logic, setup), et chaque clé commence par le nom de son fichier. Une clé absente d'une langue
// prend le texte français. Les extensions fournissent leurs propres fichiers (locales/<langue>.json), reçus avec le manifeste.
import { signal } from "@preact/signals";

const bundles = import.meta.glob<Record<string, string>>("../i18n/*/*.json", { eager: true, import: "default" });

function load(code: string) {
  const out: Record<string, string> = {};
  for (const [path, data] of Object.entries(bundles)) if (path.split("/").at(-2) === code) Object.assign(out, data);
  return out;
}

const FALLBACK = load("fr");

/** Langue en cours. La lire dans un composant le fait se redessiner quand elle change. */
export const lang = signal("fr");
let table = FALLBACK;
let fromPlugins: Record<string, string> = {};

export function setLanguage(code: string, pluginStrings: Record<string, string> = {}) {
  table = { ...FALLBACK, ...load(code) };
  fromPlugins = pluginStrings;
  document.documentElement.lang = code;
  lang.value = code;
}

/** Traduit une clé, puis remplace les {noms} par leurs valeurs: t("editor.n_items", { n: 3 }). Un texte qui n'est pas une clé revient tel quel. */
export function t(key: string, values?: Record<string, unknown>): string {
  void lang.value; // abonne le composant qui appelle t() au changement de langue
  let out = table[key] ?? fromPlugins[key] ?? key;
  if (values) out = out.replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all));
  return out;
}

/** Code de langue pour les dates et les nombres (toLocaleDateString, Intl). */
export function locale() {
  return { fr: "fr-FR", en: "en-US" }[lang.value] ?? lang.value;
}

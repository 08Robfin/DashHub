// Traductions de l'interface.
//
// Le texte source est en français, écrit tel quel dans le code: t("Enregistrer"). Chaque langue a un dossier
// src/i18n/<langue>/ de fichiers JSON qui associent le texte français à sa traduction. Un texte absent reste
// en français. Les extensions fournissent leurs propres traductions (locales/<langue>.json), reçues avec le manifeste.
import { signal } from "@preact/signals";

const bundles = import.meta.glob<Record<string, string>>("../i18n/*/*.json", { eager: true, import: "default" });

/** Langue en cours. La lire dans un composant le fait se redessiner quand elle change. */
export const lang = signal("fr");
let table: Record<string, string> = {};
let fromPlugins: Record<string, string> = {};

export function setLanguage(code: string, pluginStrings: Record<string, string> = {}) {
  table = {};
  for (const [path, data] of Object.entries(bundles)) if (path.split("/").at(-2) === code) Object.assign(table, data);
  fromPlugins = pluginStrings;
  document.documentElement.lang = code;
  lang.value = code;
}

/** Traduit un texte, puis remplace les {noms} par leurs valeurs: t("{n} éléments", { n: 3 }). */
export function t(text: string, values?: Record<string, unknown>): string {
  void lang.value; // abonne le composant qui appelle t() au changement de langue
  let out = table[text] ?? fromPlugins[text] ?? text;
  if (values) out = out.replace(/\{(\w+)\}/g, (all, key) => (key in values ? String(values[key]) : all));
  return out;
}

/** Code de langue pour les dates et les nombres (toLocaleDateString, Intl). */
export function locale() {
  return { fr: "fr-FR", en: "en-US" }[lang.value] ?? lang.value;
}

// Registre des widgets, et API offerte aux extensions (window.DashHub).
import { locale, t } from "./i18n";
import { effect, signal } from "@preact/signals";
import htm from "htm";
import { h, type ComponentType } from "preact";
import * as hooks from "preact/hooks";
import { Icon } from "./icons";
import { Approval } from "../widgets/Approval";
import { lookup, render, resolve, test } from "./logic";
import { choices, DEFAULT_METRICS } from "../widgets/measures";
import { ambient, closeSheet, deck, editing, now, openSheet, plugins, send, state, type Field, type Widget, type WidgetMeta } from "./store";

export type WidgetProps = { w: Widget };

const registry = new Map<string, ComponentType<WidgetProps>>();
export const registered = signal(0); // change quand une extension ajoute un widget après le premier rendu

export function registerWidget(type: string, component: ComponentType<WidgetProps>) {
  registry.set(type, component);
  registered.value++;
}

export function widgetFor(type: string) {
  registered.value; // abonne l'appelant
  return registry.get(type);
}

const text = (key: string, label: string, extra: Partial<Field> = {}): Field => ({ key, label, kind: "text", ...extra });
const bool = (key: string, label: string, value: boolean): Field => ({ key, label, kind: "bool", default: value });
const choice = (key: string, label: string, choices: [string, string][], value: string): Field => ({ key, label, kind: "select", choices, default: value });

// Les libellés se traduisent à la lecture, pas au chargement du module: la langue arrive plus tard.
/** Champ commun à tous les widgets: le fond de la tuile. */
export const BACKGROUND: Field = { key: "bg", get label() { return t("Couleur de fond"); }, kind: "bgcolor" };

/** Champ commun à tous les widgets: la taille des textes, en proportion de la taille d'origine. */
export const TEXT_SIZES: Record<string, number> = { s: 0.85, m: 1, l: 1.2, xl: 1.45 };
export const TEXT_SIZE: Field = {
  key: "textSize", get label() { return t("Taille du texte"); }, kind: "select", default: "m",
  get choices(): [string, string][] { return [["s", t("Petit")], ["m", t("Normal")], ["l", t("Grand")], ["xl", t("Très grand")]]; },
};

/** Champ commun à tous les widgets: n'apparaître que si une variable le demande. */
export const SHOW_WHEN: Field = { key: "showWhen", get label() { return t("Afficher seulement si"); }, kind: "condition" };

/** Widgets du noyau, décrits comme ceux des extensions pour que l'éditeur les traite pareil. Textes en français: allWidgets() les traduit. */
export const CORE_WIDGETS: WidgetMeta[] = [
  {
    type: "button", label: "Bouton vide", icon: "app", w: 2, h: 2,
    fields: [
      text("label", "Texte", { help: "Tu peux y glisser une variable, par exemple {system.cpu} %." }),
      bool("showLabel", "Afficher le texte", true),
      { key: "icon", label: "Icône", kind: "icon" },
      { key: "iconOn", label: "Icône quand il est allumé", kind: "icon" },
      choice("iconSize", "Taille de l'icône", [["s", "Petite"], ["m", "Moyenne"], ["l", "Grande"], ["fill", "Image sur toute la touche"]], "m"),
      { key: "bgOn", label: "Couleur de fond quand il est allumé", kind: "bgcolor", source: "on" },
      { key: "actions", label: "Au toucher", kind: "actions" },
      { key: "holdActions", label: "À l'appui long", kind: "actions" },
      { key: "holdTime", label: "Durée de l'appui long", kind: "range", default: 0.6, min: 0.3, max: 3, step: 0.1, plus: "s",
        help: "Le temps à garder le doigt posé. Un anneau se remplit sur la touche pendant ce temps." } as Field,
      { key: "doubleActions", label: "Au double appui", kind: "actions" },
      { key: "rules", label: "États", kind: "rules" },
      bool("cycle", "Changer d'état à chaque appui", false),
    ],
  },
  {
    type: "slider", label: "Curseur", icon: "sliders", w: 2, h: 6,
    fields: [
      { key: "control", label: "Réglage", kind: "control" },
      text("label", "Texte"),
      { key: "icon", label: "Icône", kind: "icon" },
      choice("design", "Style", [["fill", "Remplissage: la tuile se remplit"], ["glass", "Verre: rail gradué et bulle de valeur"],
        ["rail", "Rail fin: un trait et une pastille"], ["seg", "Segments: barres de niveau"]], "fill"),
      choice("direction", "Sens", [["auto", "Selon la forme de la tuile"], ["v", "Vertical"], ["h", "Horizontal"]], "auto"),
      bool("showValue", "Afficher le pourcentage", true),
    ],
  },
  {
    type: "clock", label: "Horloge", icon: "clock", w: 4, h: 2,
    fields: [
      bool("seconds", "Afficher les secondes", false),
      bool("date", "Afficher la date", true),
      choice("hours", "Format", [["24", "24 heures"], ["12", "12 heures"]], "24"),
    ],
  },
  {
    type: "timer", label: "Minuteur", icon: "clock", w: 4, h: 2,
    fields: [
      text("label", "Titre"),
      choice("mode", "Mode", [["down", "Compte à rebours"], ["up", "Chronomètre"]], "down"),
      { key: "minutes", label: "Durée en minutes", kind: "number", default: 5 },
    ],
  },
  {
    type: "value", label: "Valeur", icon: "type", w: 2, h: 2,
    fields: [
      text("label", "Titre"),
      { key: "icon", label: "Icône", kind: "icon" },
      text("text", "Texte", { default: "{system.cpu} %", help: "Mets une variable entre accolades." }),
      bool("fit", "Adapter le texte à la case", true),
    ],
  },
  {
    type: "gauge", label: "Jauge", icon: "battery", w: 4, h: 2,
    fields: [
      text("label", "Titre"),
      { key: "path", label: "Variable", kind: "path", default: "system.cpu" },
      { key: "max", label: "Valeur maximale", kind: "number", default: 100 },
      text("unit", "Unité", { default: "%" }),
      { key: "alert", label: "Passer en rouge à partir de (en % du maximum)", kind: "number", default: 85 },
    ],
  },
  {
    type: "graph", label: "Graphique", icon: "sliders", w: 4, h: 2,
    fields: [
      text("label", "Titre"),
      { key: "path", label: "Variable suivie", kind: "path", default: "system.cpu" },
      { key: "max", label: "Valeur maximale", kind: "number", default: 100 },
      text("unit", "Unité", { default: "%" }),
    ],
  },
  {
    type: "rings", label: "Jauges en anneau", icon: "cpu", w: 4, h: 2,
    fields: [
      { key: "metrics", label: "Mesures affichées", kind: "multi", default: DEFAULT_METRICS, choicesFrom: choices,
        help: "Chaque carte graphique, chaque disque et chaque appareil sans fil a sa propre jauge." },
      choice("design", "Présentation", [["ring", "Anneau compact"], ["card", "Carte: titre, grand anneau et chiffre au centre"]], "ring"),
    ],
  },
  {
    type: "text", label: "Texte", icon: "type", w: 4, h: 2,
    fields: [
      text("text", "Texte", { kind: "textarea", help: "Une note, un titre, ou des variables entre accolades." }),
      choice("size", "Taille", [["s", "Petit"], ["m", "Moyen"], ["l", "Grand"]], "m"),
      choice("align", "Alignement", [["left", "À gauche"], ["center", "Centré"]], "left"),
    ],
  },
];

const translateField = (f: Field): Field => ({
  ...f,
  label: t(f.label),
  ...(f.help && { help: t(f.help) }),
  ...(f.choices && { choices: f.choices.map(([value, label]): [any, string] => [value, t(label)]) }),
});

/** Widgets du noyau traduits dans la langue en cours, puis ceux des extensions (déjà traduits par le serveur). */
export function allWidgets(): WidgetMeta[] {
  const core = CORE_WIDGETS.map((m) => ({ ...m, label: t(m.label), fields: m.fields.map(translateField) }));
  return [...core, ...plugins.value.flatMap((p) => p.widgets)];
}

export const html = htm.bind(h);

// Les extensions écrivent leurs widgets sans étape de compilation, avec cette API.
(window as any).DashHub = {
  h, html, hooks, effect, Icon, Approval, registerWidget, state, deck, editing, ambient, resolve, render, test, lookup,
  /** Traduit un texte de l'extension (voir locales/ dans son dossier), et code de langue pour les dates. */
  t, locale,
  /** L'heure du PC en secondes, pour comparer à un relevé daté par une extension. */
  now,
  /** Lance une action de l'extension propriétaire du widget, par exemple run(w, "media.next"). */
  run: (w: Widget, action: string, params: Record<string, unknown> = {}) => send(`/api/do/${w.id}`, { do: action, ...params }),
  /** Ouvre un composant en grand par-dessus les pages. Il reçoit ses props et une fonction close. */
  openSheet, closeSheet,
};

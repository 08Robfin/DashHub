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
export const BACKGROUND: Field = { key: "bg", get label() { return t("editor.background_color"); }, kind: "bgcolor" };

/** Champ commun à tous les widgets: la taille des textes, en proportion de la taille d'origine. */
export const TEXT_SIZES: Record<string, number> = { s: 0.85, m: 1, l: 1.2, xl: 1.45 };
export const TEXT_SIZE: Field = {
  key: "textSize", get label() { return t("hub.text_size"); }, kind: "select", default: "m",
  get choices(): [string, string][] { return [["s", t("hub.small_2")], ["m", t("hub.normal")], ["l", t("hub.large_2")], ["xl", t("hub.extra_large")]]; },
};

/** Champ commun à tous les widgets: n'apparaître que si une variable le demande. */
export const SHOW_WHEN: Field = { key: "showWhen", get label() { return t("hub.show_only_if"); }, kind: "condition" };

/** Widgets du noyau, décrits comme ceux des extensions pour que l'éditeur les traite pareil. Textes en français: allWidgets() les traduit. */
export const CORE_WIDGETS: WidgetMeta[] = [
  {
    type: "button", label: "hub.empty_button", icon: "app", w: 2, h: 2,
    fields: [
      text("label", "hub.text", { help: "hub.you_can_add_a_variable_for" }),
      bool("showLabel", "hub.show_text", true),
      { key: "icon", label: "editor.icon", kind: "icon" },
      { key: "iconOn", label: "hub.icon_when_on", kind: "icon" },
      choice("iconSize", "hub.icon_size", [["s", "hub.small"], ["m", "hub.medium"], ["l", "hub.large"], ["fill", "hub.image_fills_the_key"]], "m"),
      { key: "bgOn", label: "hub.background_color_when_on", kind: "bgcolor", source: "on" },
      { key: "actions", label: "hub.on_tap", kind: "actions" },
      { key: "holdActions", label: "hub.on_long_press", kind: "actions" },
      { key: "holdTime", label: "hub.long_press_duration", kind: "range", default: 0.6, min: 0.3, max: 3, step: 0.1, plus: "s",
        help: "hub.how_long_to_keep_your_finger" } as Field,
      { key: "doubleActions", label: "hub.on_double_tap", kind: "actions" },
      { key: "rules", label: "hub.states", kind: "rules" },
      bool("cycle", "hub.next_state_on_each_tap", false),
    ],
  },
  {
    type: "slider", label: "editor.slider", icon: "sliders", w: 2, h: 6,
    fields: [
      { key: "control", label: "hub.setting", kind: "control" },
      text("label", "hub.text"),
      { key: "icon", label: "editor.icon", kind: "icon" },
      choice("design", "hub.style", [["fill", "hub.fill_the_tile_fills_up"], ["glass", "hub.glass_graduated_rail_and_value_bubble"],
        ["rail", "hub.thin_rail_a_line_and_a"], ["seg", "hub.segments_level_bars"]], "fill"),
      choice("direction", "hub.direction", [["auto", "hub.based_on_tile_shape"], ["v", "hub.vertical"], ["h", "hub.horizontal"]], "auto"),
      bool("showValue", "hub.show_percentage", true),
    ],
  },
  {
    type: "clock", label: "hub.clock", icon: "clock", w: 4, h: 2,
    fields: [
      bool("seconds", "hub.show_seconds", false),
      bool("date", "hub.show_date", true),
      choice("hours", "hub.format", [["24", "hub.24_hour"], ["12", "hub.12_hour"]], "24"),
    ],
  },
  {
    type: "timer", label: "hub.timer", icon: "clock", w: 4, h: 2,
    fields: [
      text("label", "hub.title"),
      choice("mode", "hub.mode", [["down", "hub.countdown"], ["up", "hub.stopwatch"]], "down"),
      { key: "minutes", label: "hub.duration_in_minutes", kind: "number", default: 5 },
    ],
  },
  {
    type: "value", label: "editor.value_2", icon: "type", w: 2, h: 2,
    fields: [
      text("label", "hub.title"),
      { key: "icon", label: "editor.icon", kind: "icon" },
      text("text", "hub.text", { default: "{system.cpu} %", help: "hub.put_a_variable_in_curly_braces" }),
      bool("fit", "hub.fit_the_text_to_the_tile", true),
    ],
  },
  {
    type: "gauge", label: "hub.gauge", icon: "battery", w: 4, h: 2,
    fields: [
      text("label", "hub.title"),
      { key: "path", label: "hub.variable", kind: "path", default: "system.cpu" },
      { key: "max", label: "hub.maximum_value", kind: "number", default: 100 },
      text("unit", "hub.unit", { default: "%" }),
      { key: "alert", label: "hub.turn_red_at_of_maximum", kind: "number", default: 85 },
    ],
  },
  {
    type: "graph", label: "hub.graph", icon: "sliders", w: 4, h: 2,
    fields: [
      text("label", "hub.title"),
      { key: "path", label: "hub.tracked_variable", kind: "path", default: "system.cpu" },
      { key: "max", label: "hub.maximum_value", kind: "number", default: 100 },
      text("unit", "hub.unit", { default: "%" }),
    ],
  },
  {
    type: "rings", label: "hub.ring_gauges", icon: "cpu", w: 4, h: 2,
    fields: [
      { key: "metrics", label: "hub.metrics_shown", kind: "multi", default: DEFAULT_METRICS, choicesFrom: choices,
        help: "hub.each_graphics_card_each_disk_and" },
      choice("design", "hub.layout", [["ring", "hub.compact_ring"], ["card", "hub.card_title_large_ring_and_number"]], "ring"),
    ],
  },
  {
    type: "text", label: "hub.text", icon: "type", w: 4, h: 2,
    fields: [
      text("text", "hub.text", { kind: "textarea", help: "hub.a_note_a_title_or_variables" }),
      choice("size", "hub.size", [["s", "hub.small_2"], ["m", "hub.medium_2"], ["l", "hub.large_2"]], "m"),
      choice("align", "hub.alignment", [["left", "hub.left"], ["center", "hub.centered"]], "left"),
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

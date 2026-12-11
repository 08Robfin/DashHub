import { signal } from "@preact/signals";

const bundles = import.meta.glob<Record<string, string>>("../i18n/*/*.json", { eager: true, import: "default" });

function load(code: string) {
  const out: Record<string, string> = {};
  for (const [path, data] of Object.entries(bundles)) if (path.split("/").at(-2) === code) Object.assign(out, data);
  return out;
}

const FALLBACK = load("en");

export const lang = signal("en");
let table = FALLBACK;
let fromPlugins: Record<string, string> = {};

export function setLanguage(code: string, pluginStrings: Record<string, string> = {}) {
  table = { ...FALLBACK, ...load(code) };
  fromPlugins = pluginStrings;
  document.documentElement.lang = code;
  lang.value = code;
}

export function t(key: string, values?: Record<string, unknown>): string {
  void lang.value; 
  let out = table[key] ?? fromPlugins[key] ?? key;
  if (values) out = out.replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all));
  return out;
}

export function locale() {
  const regions: Record<string, string> = { fr: "fr-FR", en: "en-US", pt: "pt-BR", zh: "zh-CN", de: "de-DE", es: "es-ES", ja: "ja-JP", ko: "ko-KR" };
  return regions[lang.value] ?? lang.value;
}

// Formulaires de l'éditeur, générés à partir de la description des champs (noyau et extensions).
import { signal } from "@preact/signals";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { Icon, ICONS } from "../core/icons";
import { paths, resolve } from "../core/logic";
import { actionMeta, api, controlMeta, deck, plugins, say, state, type Action, type Field, type Rule } from "../core/store";
import { ColorPop, Modal, Select, Switch, Track, type Option } from "./ui";

type Values = Record<string, any>;
type Change = (patch: Values) => void;
type App = { name: string; path: string; process: string; title?: string; exe?: string };

const userIcons = signal<string[] | null>(null);

const ops = (): [string, string][] => [
  ["true", t("est vrai")], ["false", t("est faux")], ["==", t("est égal à")], ["!=", t("est différent de")],
  [">", t("est supérieur à")], ["<", t("est inférieur à")], [">=", t("est au moins")], ["<=", t("est au plus")], ["contains", t("contient")],
];

/** Fonds de tuile: des teintes sombres, pour que l'écran reste doux la nuit. */
const TILE_COLORS: [string, string][] = [
  ["", "Par défaut"], ["#2a1618", "Rouge"], ["#2b1c12", "Orange"], ["#2a2212", "Ambre"], ["#14241a", "Vert"], ["#112526", "Sarcelle"],
  ["#141f2e", "Bleu"], ["#1b1b33", "Indigo"], ["#251a30", "Violet"], ["#2c1826", "Rose"], ["#2a2a2d", "Gris"],
];
/** Fonds d'un bouton allumé: les mêmes teintes, plus soutenues. */
const ON_COLORS: [string, string][] = [
  ["", "Accent"], ["#6b1a22", "Rouge"], ["#6b3413", "Orange"], ["#5c4a12", "Ambre"], ["#1c5133", "Vert"], ["#145055", "Sarcelle"],
  ["#1c3f6e", "Bleu"], ["#2f2f7a", "Indigo"], ["#4c2470", "Violet"], ["#6b1d4d", "Rose"], ["#4a4a50", "Gris"],
];

const defaultsOf = (fields: Field[]) => Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]));
const toOptions = (choices: [any, string][] = []): Option[] => choices.map(([value, label]) => ({ value: String(value), label }));

export function Fields({ fields, values, onChange }: { fields: Field[]; values: Values; onChange: Change }) {
  const advanced = fields.filter((f) => f.advanced);
  return (
    <div class="fields">
      {fields.filter((f) => !f.advanced).map((f) => <FieldRow key={f.key} field={f} values={values} onChange={onChange} />)}
      {advanced.length > 0 && (
        <details class="advanced">
          <summary>{t("Options avancées")}<Icon name="chevron-down" size={14} /></summary>
          <div class="fields">{advanced.map((f) => <FieldRow key={f.key} field={f} values={values} onChange={onChange} />)}</div>
        </details>
      )}
    </div>
  );
}

/** Vignette d'une appli: son icône Windows, ou son initiale si elle n'en a pas. */
function AppBadge({ exe, name, process }: { exe?: string; name: string; process?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [exe, process]);
  return (
    <span class="app-badge">
      {((exe && /\.exe$/i.test(exe)) || process) && !failed
        ? <img src={`/api/admin/app-icon?path=${encodeURIComponent(exe ?? "")}&process=${encodeURIComponent(process ?? "")}`} width={24} height={24} alt="" loading="lazy" onError={() => setFailed(true)} />
        : name ? name.slice(0, 1).toUpperCase() : <Icon name="app" size={16} />}
    </span>
  );
}

function FieldRow({ field: f, values, onChange }: { field: Field; values: Values; onChange: Change }) {
  const value = values[f.key] ?? f.default;
  const set = (v: unknown) => onChange({ [f.key]: v });
  const id = `f-${useId().replace(/[^a-z0-9]/gi, "")}`;
  if (f.kind === "bool") {
    return (
      <div class="field inline">
        <span class="label">{f.label}</span>
        <Switch checked={Boolean(value)} onChange={set} label={f.label} />
      </div>
    );
  }
  if (f.kind === "actions") {
    return (
      <div class="field">
        <span class="label">{f.label}</span>
        <ActionList actions={value ?? []} onChange={set} />
      </div>
    );
  }
  if (f.kind === "rules") {
    return (
      <div class="field">
        <span class="label">{f.label}</span>
        <RuleList rules={value ?? []} onChange={set} />
      </div>
    );
  }
  if (f.kind === "control") return <ControlField value={value ?? ""} values={values} onChange={onChange} />;

  let control;
  switch (f.kind) {
    case "textarea":
      control = <textarea id={id} rows={3} value={value ?? ""} onInput={(e) => set(e.currentTarget.value)} />;
      break;
    case "number":
      control = <input id={id} type="number" value={value ?? ""} onInput={(e) => set(e.currentTarget.value === "" ? null : Number(e.currentTarget.value))} />;
      break;
    case "secret":
      control = <input id={id} type="password" autocomplete="off" placeholder={t("Laisse vide pour garder la valeur actuelle")} value={value ?? ""} onInput={(e) => set(e.currentTarget.value)} />;
      break;
    case "select":
      control = <Select id={id} value={String(value ?? "")} options={toOptions(f.choices)} onChange={set} />;
      break;
    case "bgcolor":
      control = <ColorField value={value ?? ""} set={set} colors={f.source === "on" ? ON_COLORS : TILE_COLORS} label={f.label} />;
      break;
    case "page":
      control = (
        <Select id={id} value={value ?? ""} onChange={set} placeholder={t("Choisir une page")} options={[
          { value: "next", label: t("Page suivante"), icon: "chevron-right" },
          { value: "prev", label: t("Page précédente"), icon: "chevron-left" },
          ...(deck.value?.pages ?? []).map((p) => ({ value: p.id, label: p.name, icon: p.icon, group: t("Tes pages") })),
        ]} />
      );
      break;
    case "path":
      control = (
        <>
          <Select id={id} value={value ?? ""} onChange={set} custom placeholder={t("Choisir une variable")}
            options={paths(state.value).map((p) => ({ value: p, label: p, group: p.split(".")[0] }))} />
          {value && <span class="hint">{t("Valeur actuelle: {value}", { value: String(resolve(state.value, value) ?? t("aucune")) })}</span>}
        </>
      );
      break;
    case "remote":
      control = f.multi
        ? <RemoteList field={f} value={value ?? []} values={values} set={set} />
        : <RemoteField id={id} field={f} value={value ?? ""} values={values} set={set} />;
      break;
    case "condition":
      control = <ConditionField value={value} set={set} />;
      break;
    case "range": {
      // réglette avec sa valeur en clair: « 0,5 s d'avance », « 0,3 s de retard », « Aucun décalage »
      const x = f as Field & { min?: number; max?: number; step?: number; plus?: string; minus?: string; zero?: string };
      const v = Number(value) || 0;
      const text = v === 0 && x.zero ? x.zero : `${Math.abs(v).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${v < 0 ? x.minus ?? "" : x.plus ?? ""}`;
      control = (
        <>
          <span class="range-value">{text}</span>
          <Track label={f.label} value={v} min={x.min ?? 0} max={x.max ?? 1} step={x.step ?? 0.1}
            onChange={(n) => set(Math.round(n / (x.step ?? 0.1)) * (x.step ?? 0.1) === 0 ? 0 : Number((Math.round(n / (x.step ?? 0.1)) * (x.step ?? 0.1)).toFixed(2)))} />
        </>
      );
      break;
    }
    case "multi":
      control = (
        <span class="chips">
          {(f.choices ?? []).map(([v, label]) => {
            const on = (value ?? []).includes(v);
            return (
              <button type="button" key={v} class={`chip${on ? " on" : ""}`} aria-pressed={on}
                onClick={() => set(on ? value.filter((x: string) => x !== v) : [...(value ?? []), v])}>
                {label}
              </button>
            );
          })}
        </span>
      );
      break;
    case "list":
      control = <ListField value={value ?? []} suggestions={f.source ? resolve(state.value, f.source) ?? [] : []} set={set} />;
      break;
    case "keys":
      control = <KeysField id={id} value={value ?? ""} set={set} />;
      break;
    case "app":
      control = <AppField value={value ?? ""} process={values.process ?? ""} onChange={onChange} />;
      break;
    case "process":
      control = <ProcessField value={value ?? ""} set={set} />;
      break;
    case "icon":
      control = <IconField value={value ?? ""} set={set} />;
      break;
    default:
      control = <input id={id} type="text" value={value ?? ""} onInput={(e) => set(e.currentTarget.value)} />;
  }
  return (
    <div class="field">
      <label class="label" for={id}>{f.label}</label>
      {control}
      {f.help && <span class="hint">{f.help}</span>}
    </div>
  );
}

function ColorField({ value, set, colors, label }: { value: string; set: (v: string) => void; colors: [string, string][]; label: string }) {
  const custom = value && !colors.some(([c]) => c === value);
  return (
    <span class="swatches" role="group" aria-label={label}>
      {colors.map(([color, name]) => (
        <button type="button" key={name} class={`swatch${value === color ? " on" : ""}${color ? "" : " base"}`} style={color ? { background: color } : undefined}
          title={t(name)} aria-label={t(name)} aria-pressed={value === color} onClick={() => set(color)} />
      ))}
      <ColorPop value={custom ? value : ""} onChange={set} active={Boolean(custom)} label={t("Autre couleur")}
        lightness={colors === ON_COLORS ? [0.3, 0.46] : [0.2, 0.36]} chroma={colors === ON_COLORS ? 0.11 : 0.045} />
    </span>
  );
}

/** Liste de choix fournie par une extension (serveurs et salons Discord, par exemple). */
function RemoteField({ id, field, value, values, set }: { id: string; field: Field; value: string; values: Values; set: (v: string) => void }) {
  const url = (field.url ?? "").replace(/\{(\w+)\}/g, (_, key) => encodeURIComponent(values[key] ?? ""));
  const [options, setOptions] = useState<Option[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setOptions(null);
    setError("");
    api<Option[]>("GET", url).then((list) => alive && setOptions(list)).catch((e) => alive && (setOptions([]), setError(e.message)));
    return () => { alive = false; };
  }, [url]);
  return (
    <>
      <Select id={id} value={value} onChange={set} options={options ?? []} loading={options === null} search
        placeholder={options && !options.length ? t("Rien à choisir pour l'instant") : t("Choisir")} />
      {error && <span class="hint">{error}</span>}
    </>
  );
}

function useRemote(field: Field, values: Values) {
  const url = (field.url ?? "").replace(/\{(\w+)\}/g, (_, key) => encodeURIComponent(values[key] ?? ""));
  const [options, setOptions] = useState<Option[] | null>(null);
  useEffect(() => {
    let alive = true;
    setOptions(null);
    api<Option[]>("GET", url).then((list) => alive && setOptions(list)).catch(() => alive && setOptions([]));
    return () => { alive = false; };
  }, [url]);
  return options;
}

/** Plusieurs choix dans une liste fournie par une extension: des pastilles, et un bouton pour en ajouter. */
function RemoteList({ field, value, values, set }: { field: Field; value: Option[]; values: Values; set: (v: Option[]) => void }) {
  const options = useRemote(field, values);
  const free = (options ?? []).filter((o) => !value.some((v) => v.value === o.value));
  return (
    <>
      {value.length > 0 && (
        <span class="chips">
          {value.map((v) => (
            <button type="button" key={v.value} class="chip on" aria-label={t("Retirer {name}", { name: v.label })} onClick={() => set(value.filter((x) => x.value !== v.value))}>
              {v.label} <Icon name="x" size={12} />
            </button>
          ))}
        </span>
      )}
      <Select value="" adder search options={free} loading={options === null}
        placeholder={options && !options.length ? t("Choisis d'abord au-dessus") : t("Ajouter")}
        onChange={(id) => { const o = free.find((x) => x.value === id); if (o) set([...value, { value: o.value, label: o.label }]); }} />
    </>
  );
}

/** Condition d'affichage: une variable, une comparaison, et une valeur si besoin. */
function ConditionField({ value, set }: { value?: { path?: string; op?: string; value?: string }; set: (v: unknown) => void }) {
  const rule = value ?? {};
  const patch = (p: Values) => set({ op: "true", ...rule, ...p });
  return (
    <>
      <Select value={rule.path ?? ""} custom placeholder={t("Toujours affiché")} onChange={(path) => (path ? patch({ path }) : set(undefined))}
        options={[{ value: "", label: t("Toujours affiché") }, ...paths(state.value).map((p) => ({ value: p, label: p, group: p.split(".")[0] }))]} />
      {rule.path && (
        <span class="row">
          <Select value={rule.op ?? "true"} options={toOptions(ops())} onChange={(op) => patch({ op })} />
          {!["true", "false"].includes(rule.op ?? "true") && (
            <input value={rule.value ?? ""} placeholder={t("valeur")} aria-label={t("Valeur à comparer")} onInput={(e) => patch({ value: e.currentTarget.value })} />
          )}
        </span>
      )}
      {rule.path && <span class="hint">{t("En ce moment: {value}. L'élément apparaît et disparaît en douceur, sans déplacer les autres.", { value: String(resolve(state.value, rule.path) ?? t("aucune valeur")) })}</span>}
    </>
  );
}

function ListField({ value, suggestions, set }: { value: string[]; suggestions: string[]; set: (v: string[]) => void }) {
  return (
    <>
      {value.length > 0 && (
        <span class="chips">
          {value.map((v) => (
            <button type="button" key={v} class="chip on" aria-label={t("Retirer {name}", { name: v })} onClick={() => set(value.filter((x) => x !== v))}>
              {v} <Icon name="x" size={12} />
            </button>
          ))}
        </span>
      )}
      <Select value="" adder custom placeholder={t("Ajouter")} onChange={(v) => v && !value.includes(v) && set([...value, v])}
        options={suggestions.filter((s) => !value.includes(s)).map((s) => ({ value: s, label: s }))} />
    </>
  );
}

const KEY_NAMES: Record<string, string> = {
  " ": "space", Escape: "esc", ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
  PageUp: "pageup", PageDown: "pagedown", PrintScreen: "printscreen", CapsLock: "capslock",
  AudioVolumeUp: "volumeup", AudioVolumeDown: "volumedown", AudioVolumeMute: "volumemute",
  MediaTrackNext: "medianext", MediaTrackPrevious: "mediaprev", MediaPlayPause: "mediaplay", MediaStop: "mediastop",
};

function KeysField({ id, value, set }: { id: string; value: string; set: (v: string) => void }) {
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return; // on attend la touche principale
      const mods = [e.ctrlKey && "ctrl", e.shiftKey && "shift", e.altKey && "alt", e.metaKey && "win"].filter(Boolean);
      const code = e.code.startsWith("Numpad") && /\d$/.test(e.code) ? `numpad${e.code.slice(-1)}` : "";
      set([...mods, code || KEY_NAMES[e.key] || e.key.toLowerCase()].join("+"));
      setListening(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listening]);
  const keys = value.split("+").filter(Boolean);
  return (
    <>
      <button type="button" class={`keys${listening ? " listening" : ""}`} onClick={() => setListening(!listening)}>
        {listening ? <span class="keys-wait">{t("Appuie sur le raccourci…")}</span>
          : keys.length ? keys.map((k) => <kbd key={k}>{k}</kbd>) : <span class="keys-wait">{t("Cliquer pour enregistrer un raccourci")}</span>}
      </button>
      <input id={id} class="quiet" value={value} placeholder={t("ou saisis-le, par exemple ctrl+shift+m")} aria-label={t("Raccourci au clavier")}
        onInput={(e) => set(e.currentTarget.value)} />
    </>
  );
}

/** Choix d'une appli: celles qui sont ouvertes, celles qui sont installées, ou un programme à chercher sur le disque. */
function AppField({ value, process, onChange }: { value: string; process: string; onChange: Change }) {
  const [open, setOpen] = useState(false);
  const [apps, setApps] = useState<{ running: App[]; installed: App[] } | null>(null);
  const [tab, setTab] = useState<"running" | "installed">("running");
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (open) api("GET", "/api/admin/apps").then(setApps).catch((e) => say(e.message));
  }, [open]);
  const pick = (app: Pick<App, "path" | "process">) => {
    onChange({ path: app.path, process: app.process, args: "" });
    setOpen(false);
  };
  const browse = async () => {
    const out = await api("POST", "/api/admin/browse").catch((e) => (say(e.message), null));
    if (out?.path) pick(out);
  };
  const q = query.trim().toLowerCase();
  const list = (apps?.[tab] ?? []).filter((a) => !q || `${a.name} ${a.title ?? ""} ${a.process}`.toLowerCase().includes(q));
  // le nom du processus dit mieux quelle appli c'est que le fichier lancé (Discord passe par Update.exe)
  const name = (process || value.split(/[\\/]/).pop() || "").replace(/\.(exe|lnk)$/i, "");
  return (
    <>
      <button type="button" class="picker" title={value || undefined} onClick={() => setOpen(true)}>
        <AppBadge exe={value} name={name} process={process} />
        <span class="picker-text"><span>{name || t("Choisir une appli")}</span></span>
        <Icon name="chevron-right" size={14} />
      </button>
      {open && (
        <Modal title={t("Choisir une appli")} onClose={() => setOpen(false)}
          footer={<>
            <span class="hint">{t("Ton appli n'est pas dans la liste ?")}</span>
            <button type="button" class="btn" onClick={browse}><Icon name="folder" size={16} />{t("Parcourir le PC")}</button>
          </>}>
          <div class="segmented" role="tablist">
            {([["running", t("Ouvertes")], ["installed", t("Installées")]] as const).map(([id, label]) => (
              <button type="button" key={id} role="tab" aria-selected={tab === id} class={tab === id ? "on" : ""} onClick={() => setTab(id)}>
                {label}{apps && <span class="count">{apps[id].length}</span>}
              </button>
            ))}
          </div>
          <input class="search" autofocus placeholder={t("Chercher une appli")} aria-label={t("Chercher une appli")} value={query} onInput={(e) => setQuery(e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Enter" && list[0] && pick(list[0])} />
          <ul class="picklist">
            {!apps && <li class="pick-empty">{t("Recherche des applis…")}</li>}
            {list.map((a) => (
              <li key={a.path}>
                <button type="button" class={`pickrow${a.path === value ? " on" : ""}`} onClick={() => pick(a)}>
                  <AppBadge exe={a.exe} name={a.name} />
                  <span class="picker-text"><span>{a.name}</span><span class="picker-sub">{a.title || a.process}</span></span>
                </button>
              </li>
            ))}
            {apps && !list.length && <li class="pick-empty">{q ? t("Aucune appli ne correspond.") : t("Aucune appli ouverte pour l'instant.")}</li>}
          </ul>
        </Modal>
      )}
    </>
  );
}

/** Choix d'un processus parmi ceux qui tournent, ou saisie libre. */
function ProcessField({ value, set }: { value: string; set: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<{ name: string; count: number; exe?: string }[] | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (open) api("GET", "/api/admin/processes").then(setList).catch((e) => say(e.message));
  }, [open]);
  const pick = (v: string) => {
    set(v);
    setOpen(false);
  };
  const q = query.trim();
  const shown = (list ?? []).filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <button type="button" class="picker" onClick={() => setOpen(true)}>
        <span class="app-badge"><Icon name="cpu" size={16} /></span>
        <span class="picker-text"><span>{value || t("Choisir un processus")}</span></span>
        <Icon name="chevron-right" size={14} />
      </button>
      {open && (
        <Modal title={t("Choisir un processus")} onClose={() => setOpen(false)}>
          <input class="search" autofocus placeholder={t("Chercher, ou saisir un nom comme jeu.exe")} aria-label={t("Chercher un processus")} value={query}
            onInput={(e) => setQuery(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && q && pick(q)} />
          <ul class="picklist">
            {q && !shown.some((p) => p.name.toLowerCase() === q.toLowerCase()) && (
              <li><button type="button" class="pickrow" onClick={() => pick(q)}>
                <span class="app-badge"><Icon name="plus" size={16} /></span>
                <span class="picker-text"><span>{t("Utiliser « {value} »", { value: q })}</span><span class="picker-sub">{t("Ce processus ne tourne pas en ce moment")}</span></span>
              </button></li>
            )}
            {!list && <li class="pick-empty">{t("Lecture des processus…")}</li>}
            {shown.map((p) => (
              <li key={p.name}>
                <button type="button" class={`pickrow${p.name === value ? " on" : ""}`} onClick={() => pick(p.name)}>
                  <AppBadge exe={p.exe} name={p.name} />
                  <span class="picker-text"><span>{p.name}</span></span>
                  {p.count > 1 && <span class="count">{p.count}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}

function IconField({ value, set }: { value: string; set: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open && !userIcons.value) api("GET", "/api/admin/icons").then((l) => (userIcons.value = l)).catch(() => (userIcons.value = []));
  }, [open]);
  const pick = (name: string) => {
    set(name);
    setOpen(false);
  };
  const upload = async (f: File) => {
    try {
      const res = await fetch(`/api/admin/icon?name=${encodeURIComponent(f.name)}`, { method: "POST", body: f });
      if (!res.ok) throw new Error(await res.text());
      const { name } = await res.json();
      userIcons.value = [...new Set([...(userIcons.value ?? []), name])];
      pick(`img:${name}`);
    } catch (e) {
      say((e as Error).message);
    }
  };
  const names = Object.keys(ICONS).filter((n) => n.includes(query.trim().toLowerCase()));
  return (
    <>
      <button type="button" class="picker" onClick={() => setOpen(true)}>
        <span class="app-badge">{value ? <Icon name={value} size={18} /> : null}</span>
        <span class="picker-text"><span>{value ? (value.startsWith("img:") ? value.slice(4) : value) : t("Aucune icône")}</span></span>
        <Icon name="chevron-right" size={14} />
      </button>
      {open && (
        <Modal title={t("Choisir une icône")} onClose={() => setOpen(false)}
          footer={<>
            <button type="button" class="btn ghost" onClick={() => pick("")}>{t("Aucune icône")}</button>
            <button type="button" class="btn" onClick={() => file.current?.click()}><Icon name="image" size={16} />{t("Importer une image")}</button>
            <input ref={file} type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.svg" hidden onChange={(e) => e.currentTarget.files?.[0] && upload(e.currentTarget.files[0])} />
          </>}>
          <input class="search" autofocus placeholder={t("Chercher une icône (en anglais: mic, play, lock)")} aria-label={t("Chercher une icône")} value={query}
            onInput={(e) => setQuery(e.currentTarget.value)} />
          {(userIcons.value?.length ?? 0) > 0 && !query && (
            <>
              <h3 class="modal-sub">{t("Tes images")}</h3>
              <div class="icongrid">
                {userIcons.value!.map((name) => (
                  <button type="button" key={name} class={`icon-opt${value === `img:${name}` ? " on" : ""}`} title={name} aria-label={name} onClick={() => pick(`img:${name}`)}>
                    <Icon name={`img:${name}`} size={26} />
                  </button>
                ))}
              </div>
              <h3 class="modal-sub">{t("Icônes DashHub")}</h3>
            </>
          )}
          <div class="icongrid">
            {names.map((name) => (
              <button type="button" key={name} class={`icon-opt${value === name ? " on" : ""}`} title={name} aria-label={name} onClick={() => pick(name)}>
                <Icon name={name} size={22} />
              </button>
            ))}
          </div>
          {!names.length && <p class="pick-empty">{t("Aucune icône ne porte ce nom.")}</p>}
        </Modal>
      )}
    </>
  );
}

function ControlField({ value, values, onChange }: { value: string; values: Values; onChange: Change }) {
  const meta = controlMeta.value.get(value);
  const options = plugins.value.flatMap((p) => p.controls.map((c) => ({ value: c.id, label: c.label, group: p.name, icon: c.icon ?? p.icon })));
  return (
    <>
      <div class="field">
        <span class="label">{t("Ce que le curseur règle")}</span>
        <Select value={value} options={options} placeholder={t("Choisir un réglage")} onChange={(v) => {
          const next = controlMeta.value.get(v);
          onChange({ control: v, ...(next ? defaultsOf(next.fields) : {}) });
        }} />
      </div>
      {meta && meta.fields.length > 0 && <Fields fields={meta.fields} values={values} onChange={onChange} />}
    </>
  );
}

export function ActionList({ actions, onChange }: { actions: Action[]; onChange: (v: Action[]) => void }) {
  const patch = (i: number, p: Values) => onChange(actions.map((a, j) => (j === i ? { ...a, ...p } : a)));
  const move = (i: number, by: number) => {
    const next = [...actions];
    next.splice(i + by, 0, next.splice(i, 1)[0]);
    onChange(next);
  };
  const options = plugins.value.flatMap((p) =>
    p.actions.filter((a) => !a.hidden).map((a) => ({ value: a.id, label: a.label, group: p.name, icon: a.icon ?? p.icon })));
  return (
    <div class="stack">
      {actions.map((a, i) => {
        const meta = actionMeta.value.get(a.do);
        return (
          <div key={i} class="card">
            <div class="card-head">
              <span class="step">{i + 1}</span>
              <Icon name={meta?.icon ?? "alert"} size={16} />
              <span class="card-title">{meta?.label ?? t("Action indisponible ({id})", { id: a.do })}</span>
              {actions.length > 1 && <>
                <button type="button" class="mini" aria-label={t("Monter")} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="chevron-up" size={14} /></button>
                <button type="button" class="mini" aria-label={t("Descendre")} disabled={i === actions.length - 1} onClick={() => move(i, 1)}><Icon name="chevron-down" size={14} /></button>
              </>}
              <button type="button" class="mini" aria-label={t("Retirer l'action")} onClick={() => onChange(actions.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button>
            </div>
            {meta && meta.fields.length > 0 && <Fields fields={meta.fields} values={a} onChange={(p) => patch(i, p)} />}
          </div>
        );
      })}
      <span class="row">
        <Select value="" adder search options={options} placeholder={actions.length ? t("Ajouter une action à la suite") : t("Ajouter une action")}
          onChange={(id) => {
            const meta = actionMeta.value.get(id);
            if (meta) onChange([...actions, { do: meta.id, ...defaultsOf(meta.fields) }]);
          }} />
        {actions.length > 0 && (
          <button type="button" class="btn" onClick={async () => {
            const out = await api("POST", "/api/admin/run", { actions }).catch((e) => ({ errors: [e.message] }));
            say(out.errors?.length ? out.errors[0] : t("Actions lancées sur le PC."));
          }}><Icon name="play" size={14} />{t("Essayer")}</button>
        )}
      </span>
    </div>
  );
}

function RuleList({ rules, onChange }: { rules: Rule[]; onChange: (v: Rule[]) => void }) {
  const patch = (i: number, p: Values) => onChange(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const when: Field[] = [
    { key: "path", label: t("Quand la variable"), kind: "path" },
    { key: "op", label: t("Condition"), kind: "select", choices: ops(), default: "true" },
    { key: "value", label: t("Valeur"), kind: "text" },
  ];
  const look: Field[] = [
    { key: "label", label: t("Texte affiché"), kind: "text" },
    { key: "icon", label: t("Icône"), kind: "icon" },
    { key: "color", label: t("Couleur de fond"), kind: "bgcolor", source: "on" },
    { key: "active", label: t("Allumage"), kind: "select", choices: [["", t("Ne pas changer")], ["on", t("Allumé")], ["off", t("Éteint")]] },
  ];
  return (
    <div class="stack">
      {rules.map((r, i) => {
        const values = { ...r, active: r.active === true ? "on" : r.active === false ? "off" : "" };
        const change = (p: Values) => patch(i, "active" in p ? { active: p.active === "on" ? true : p.active === "off" ? false : undefined } : p);
        return (
          <div key={i} class="card">
            <div class="card-head">
              <span class="step">{i + 1}</span>
              <span class="card-title">{t("Règle d'apparence")}</span>
              <button type="button" class="mini" aria-label={t("Retirer la règle")} onClick={() => onChange(rules.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button>
            </div>
            <Fields fields={["true", "false"].includes(r.op) ? when.slice(0, 2) : when} values={values} onChange={change} />
            <Fields fields={look} values={values} onChange={change} />
          </div>
        );
      })}
      <button type="button" class="btn dashed" onClick={() => onChange([...rules, { path: "", op: "true" }])}><Icon name="plus" size={14} />{t("Ajouter une règle")}</button>
      {rules.length > 1 && <span class="hint">{t("La première règle vraie s'applique.")}</span>}
    </div>
  );
}

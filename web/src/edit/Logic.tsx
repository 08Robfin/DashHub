import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { resolve } from "../core/logic";
import { actionMeta, api, deck, ink, plugins, say, state, type Action, type Field, type Widget } from "../core/store";
import { MAX_LABELS } from "../widgets/labels";
import { saveAsSequence } from "./Sequences";
import { Fields, variableOptions } from "./Fields";
import { carried, Palette } from "./Palette";
import { actionLabels } from "./catalog";
import { Modal, Select, Switch } from "./ui";

import type { ComponentChildren } from "preact";
import type { VisionSource } from "./VisionAutomation";

export type Cond = { path: string; op: string; value?: string; vision?: VisionSource };
type Branch = { join?: "and" | "or"; conds: Cond[]; then: Action[] };
type Values = Record<string, any>;

export const ops = (): [string, string][] => [
  ["true", t("editor.is_true")], ["false", t("editor.is_false")], ["==", t("editor.equals")], ["!=", t("editor.is_not")],
  [">", t("editor.is_greater_than")], ["<", t("editor.is_less_than")], [">=", t("editor.is_at_least")], ["<=", t("editor.is_at_most")], ["contains", t("editor.contains")],
];
const needsValue = (op: string) => op !== "true" && op !== "false";
const defaultsOf = (fields: Field[]) => Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]));


function show(v: unknown): string {
  if (Array.isArray(v)) return v.map((x) => (typeof x === "object" && x ? x.label ?? x.value ?? "" : String(x))).filter(Boolean).join(", ");
  return String(v);
}

export function condText(c: Cond) {
  const op = ops().find(([k]) => k === c.op)?.[1] ?? c.op;
  return c.path ? `${c.path} ${op}${needsValue(c.op) ? ` ${c.value ?? ""}` : ""}` : t("logic.condition_to_pick");
}

export function summarize(a: Action): string {
  if (a.do === "flow.if") {
    const first = branchesOf(a).branches[0];
    return first ? `${t("logic.if")} ${first.conds.map(condText).join(first.join === "or" ? ` ${t("logic.or")} ` : ` ${t("logic.and")} `)}` : "";
  }
  if (a.do === "flow.call") return deck.value?.sequences?.find((s) => s.id === a.sequence)?.name ?? t("sequences.sequence_missing");
  if (a.do === "flow.repeat") {
    const k = (a.actions ?? []).length;
    return t(k === 1 ? "logic.n_times_1_action" : "logic.n_times_k_actions", { n: a.times ?? 2, k });
  }
  const meta = actionMeta.value.get(a.do);
  if (!meta) return "";
  return meta.fields
    .filter((f) => !["actions", "branches"].includes(f.kind))
    .map((f) => {
      const v = a[f.key];
      if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return "";
      if (f.kind === "bool") return v ? f.label : "";
      if (f.kind === "select" || f.kind === "variant") return f.choices?.find(([k]) => String(k) === String(v))?.[1] ?? show(v);
      if (f.kind === "keys") return String(v).split("+").join(" + ");
      if (f.kind === "app" || f.kind === "path") return String(v).split(/[\\/]/).pop() ?? "";
      return show(v);
    })
    .filter(Boolean)
    .join(" · ");
}


let dragging: { list: object; index: number } | null = null;

// The main action list on screen, so the docked palette can add to it with a click.
export const root: { add?: (id: string) => void } = {};

export function ActionList({ actions, onChange, nested, inSequence }: { actions: Action[]; onChange: (v: Action[]) => void; nested?: boolean; inSequence?: string }) {
  const [naming, setNaming] = useState<string | null>(null);
  const list = useRef({}).current; 
  const [over, setOver] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const [version, setVersion] = useState(0); 
  const [picking, setPicking] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const add = (id: string, at = actions.length) => {
    const meta = actionMeta.value.get(id);
    if (!meta) return;
    const next = [...actions];
    next.splice(at, 0, { do: meta.id, ...defaultsOf(meta.fields) });
    onChange(next);
    setFresh(at);
    if (at < actions.length) setVersion(version + 1);
  };
  useEffect(() => {
    if (nested) return;
    root.add = add;
    return () => { if (root.add === add) root.add = undefined; };
  });
  // A palette item dragged over this list, and not over a list nested in one of its cards.
  const offered = (e: DragEvent) => carried.pick?.kind === "action" && (e.target as Element).closest(".acts") === box.current;
  const patch = (i: number, a: Action) => onChange(actions.map((x, j) => (j === i ? a : x)));
  const drop = (to: number) => {
    if (!dragging || dragging.list !== list || dragging.index === to) return;
    const next = [...actions];
    const [moved] = next.splice(dragging.index, 1);
    next.splice(to > dragging.index ? to - 1 : to, 0, moved);
    onChange(next);
    setVersion(version + 1);
  };
  return (
    <div ref={box} class={`acts${nested ? " nested" : ""}`}
      onDragOver={(e) => { if (offered(e) && !(e.target as Element).closest(".act, .acts")?.classList.contains("act")) { e.preventDefault(); setOver(actions.length); } }}
      onDragLeave={(e) => { if (!box.current?.contains(e.relatedTarget as Node | null)) setOver(null); }}
      onDrop={(e) => { if (offered(e) && over === actions.length) { add(carried.pick!.id); setOver(null); } }}>
      {actions.map((a, i) => (
        <ActionCard key={`${version}-${i}`} a={a} startOpen={fresh === i} over={over === i}
          onChange={(x) => patch(i, x)} onRemove={() => onChange(actions.filter((_, j) => j !== i))}
          onDragStart={() => (dragging = { list, index: i })} onDragEnd={() => { dragging = null; setOver(null); }}
          onDragOver={(e) => { if (dragging?.list === list || offered(e)) { e.preventDefault(); setOver(i); } }}
          onDrop={(e) => { if (offered(e)) { e.stopPropagation(); add(carried.pick!.id, i); } else drop(i); setOver(null); }} />
      ))}
      {(actions.length > 1 || over === actions.length) && (
        <div class={`acts-end${over === actions.length ? " drop" : ""}`}
          onDragOver={(e) => { if (dragging?.list === list) { e.preventDefault(); setOver(actions.length); } }}
          onDrop={() => { drop(actions.length); setOver(null); }} />
      )}
      <div class="acts-foot">
        <button type="button" class="btn dashed" onClick={() => setPicking(true)}><Icon name="plus" size={14} />{t("editor.add_an_action")}</button>
        {!nested && actions.length > 0 && (
          <button type="button" class="btn" onClick={async () => {
            const out = await api("POST", "/api/admin/run", { actions }).catch((e) => ({ errors: [e.message] }));
            say(out.errors?.length ? out.errors[0] : t("editor.actions_ran_on_the_pc"));
          }}><Icon name="play" size={14} />{t("editor.try_it")}</button>
        )}
        {!nested && !inSequence && actions.length > 0 && !(actions.length === 1 && actions[0].do === "flow.call") && naming === null && (
          <button type="button" class="btn ghost" onClick={() => setNaming("")}><Icon name="copy" size={14} />{t("sequences.save_as_sequence")}</button>
        )}
      </div>
      {picking && (
        <Modal title={t("editor.add_an_action")} onClose={() => setPicking(false)}>
          <Palette autofocus onPick={(pick) => { add(pick.id); setPicking(false); }} />
        </Modal>
      )}
      {naming !== null && (
        <form class="row seq-name" onSubmit={(e) => { e.preventDefault(); onChange(saveAsSequence(naming, actions)); setNaming(null); say(t("sequences.saved_reuse_it")); }}>
          <input autofocus value={naming} placeholder={t("sequences.sequence_name")} aria-label={t("sequences.sequence_name")} onInput={(e) => setNaming(e.currentTarget.value)} />
          <button type="submit" class="btn" disabled={!naming.trim()}>{t("sequences.save")}</button>
          <button type="button" class="btn ghost" onClick={() => setNaming(null)}>{t("profiles.cancel")}</button>
        </form>
      )}
    </div>
  );
}

type CardProps = {
  a: Action; startOpen: boolean; over: boolean;
  onChange: (a: Action) => void; onRemove: () => void;
  onDragStart: () => void; onDragEnd: () => void; onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void;
};

function ActionCard({ a, startOpen, over, onChange, onRemove, onDragStart, onDragEnd, onDragOver, onDrop }: CardProps) {
  const meta = actionMeta.value.get(a.do);
  const label = actionLabels.value.get(a.do) ?? meta?.label;
  const block = a.do === "flow.if" || a.do === "flow.repeat";
  const [open, setOpen] = useState(startOpen || block);
  const [noting, setNoting] = useState(Boolean(a.note));
  const sum = summarize(a);
  let body = null;
  if (a.do === "flow.if") body = <IfBlock a={a} onChange={onChange} />;
  else if (a.do === "flow.repeat") {
    body = (
      <>
        <label class="act-inline">
          <span>{t("logic.repeat")}</span>
          <input type="number" min={1} max={50} value={a.times ?? 2} aria-label={t("logic.number_of_repeats")}
            onInput={(e) => onChange({ ...a, times: Math.min(50, Math.max(1, Number(e.currentTarget.value) || 1)) })} />
          <span>{t("logic.times")}</span>
        </label>
        <ActionList nested actions={a.actions ?? []} onChange={(actions) => onChange({ ...a, actions })} />
      </>
    );
  } else if (meta?.fields.length) {
    body = <Fields fields={meta.fields} values={a} onChange={(p: Values) => onChange({ ...a, ...p })} />;
  }
  return (
    <div class={`act${a.off ? " off" : ""}${block ? " block" : ""}${over ? " drop" : ""}`} onDragOver={onDragOver} onDrop={onDrop}>
      <div class="act-row">
        <span class="act-grip" draggable title={t("logic.drag_to_move")}
          onDragStart={(e) => { e.dataTransfer?.setData("text/plain", a.do); onDragStart(); }} onDragEnd={onDragEnd}>
          <Icon name="grip" size={16} />
        </span>
        <Switch checked={!a.off} label={t("logic.action_on")} onChange={(on) => onChange({ ...a, off: on ? undefined : true, review: on ? undefined : a.review, todo: on ? undefined : a.todo })} />
        <button type="button" class="act-main" aria-expanded={open} disabled={!body} onClick={() => setOpen(!open)}>
          <Icon name={meta?.icon ?? "alert"} size={16} />
          <span class="act-name" title={label}>{label ?? t("editor.action_unavailable_id", { id: a.do })}</span>
          {a.review ? <span class="act-review" title={t("sequences.imported_review_hint")}>{t("sequences.imported_check_it")}</span>
            : <span class="act-sum" title={sum}>{sum}</span>}
          {body && <span class={`act-chev${open ? " open" : ""}`}><Icon name="chevron-right" size={14} /></span>}
        </button>
        <button type="button" class={`mini act-notebtn${noting ? " on" : ""}`} aria-label={t("logic.note")} title={t("logic.note")} aria-pressed={noting}
          onClick={() => { if (noting && a.note) onChange({ ...a, note: undefined }); setNoting(!noting); }}>
          <Icon name="note" size={14} />
        </button>
        <button type="button" class="mini danger" aria-label={t("editor.remove_action")} title={t("editor.remove_action")} onClick={onRemove}><Icon name="trash" size={14} /></button>
      </div>
      {noting && (
        <input class="act-note" placeholder={t("logic.a_note_for_yourself_never_run")} aria-label={t("logic.note")} value={a.note ?? ""}
          onInput={(e) => onChange({ ...a, note: e.currentTarget.value || undefined })} />
      )}
      {open && body && <div class="act-body">{body}</div>}
    </div>
  );
}


export function CondList({ conds, join, onChange, onVision, onEditVision }: {
  conds: Cond[]; join?: string; onChange: (conds: Cond[], join: "and" | "or") => void;
  onVision?: () => void; onEditVision?: (index: number) => ComponentChildren;
}) {
  const j = join === "or" ? "or" : "and";
  const set = (i: number, c: Partial<Cond>) => onChange(conds.map((x, k) => (k === i ? { ...x, ...c } : x)), j);
  const vars = variableOptions();
  return (
    <div class="conds">
      {conds.length > 1 && (
        <div class="segmented small" role="radiogroup" aria-label={t("logic.how_conditions_combine")}>
          <button type="button" role="radio" aria-checked={j === "and"} class={j === "and" ? "on" : ""} onClick={() => onChange(conds, "and")}>{t("logic.all_true")}</button>
          <button type="button" role="radio" aria-checked={j === "or"} class={j === "or" ? "on" : ""} onClick={() => onChange(conds, "or")}>{t("logic.at_least_one")}</button>
        </div>
      )}
      {conds.map((c, i) => {
        if (c.vision && onEditVision) return <div key={i} class="cond">
          {i > 0 && <span class="cond-join">{t(j === "or" ? "logic.or" : "logic.and")}</span>}
          <div class="cond-path">
            {onEditVision(i)}
            <button type="button" class="mini" aria-label={t("logic.remove_the_condition")} onClick={() => onChange(conds.filter((_, k) => k !== i), j)}><Icon name="x" size={14} /></button>
          </div>
        </div>;
        const now = c.path ? resolve(state.value, c.path) : undefined;
        const options = c.path && !vars.some((v) => v.value === c.path) ? [{ value: c.path, label: c.path, group: c.path.split(".")[0] }, ...vars] : vars;
        return (
          <div key={i} class="cond">
            {i > 0 && <span class="cond-join">{j === "or" ? t("logic.or") : t("logic.and")}</span>}
            <div class="cond-path">
              <Select value={c.path ?? ""} custom search options={options} placeholder={t("editor.choose_a_variable")} onChange={(path) => set(i, { path })} />
              {conds.length > 1 && (
                <button type="button" class="mini" aria-label={t("logic.remove_the_condition")} onClick={() => onChange(conds.filter((_, k) => k !== i), j)}><Icon name="x" size={14} /></button>
              )}
            </div>
            <div class="cond-test">
              <Select value={c.op ?? "true"} options={ops().map(([value, label]) => ({ value, label }))} onChange={(op) => set(i, { op })} />
              {needsValue(c.op ?? "true") && <input value={c.value ?? ""} placeholder={t("editor.value_2")} aria-label={t("editor.value_2")} onInput={(e) => set(i, { value: e.currentTarget.value })} />}
            </div>
            {c.path && <span class="cond-now">{t("logic.now_value", { value: now === undefined ? t("editor.no_value") : show(now) })}</span>}
          </div>
        );
      })}
      <div class={onVision ? "vision-actions" : undefined}>
        <button type="button" class="btn dashed small" onClick={() => onChange([...conds, { path: "", op: "true" }], j)}><Icon name="plus" size={14} />{t("editor.condition")}</button>
        {onVision && <button type="button" class="btn dashed small" disabled={conds.filter(c => c.vision).length >= 8}
          onClick={onVision}><Icon name="eye" size={14} />{t("vision.add_condition")}</button>}
      </div>
    </div>
  );
}


function branchesOf(a: Action): { branches: Branch[]; otherwise: Action[] | undefined } {
  const branches: Branch[] = Array.isArray(a.branches) && a.branches.length
    ? a.branches.map((b: Branch) => ({ join: b.join, conds: b.conds?.length ? b.conds : [{ path: "", op: "true" }], then: b.then ?? [] }))
    : [{ join: "and", conds: [{ path: a.path ?? "", op: a.op ?? "true", value: a.value }], then: a.then ?? [] }];
  return { branches, otherwise: Array.isArray(a.else) ? a.else : undefined };
}

function IfBlock({ a, onChange }: { a: Action; onChange: (a: Action) => void }) {
  const { branches, otherwise } = branchesOf(a);
  const save = (b: Branch[], e: Action[] | undefined) => {
    const { path: _p, op: _o, value: _v, then: _t, ...rest } = a;
    onChange({ ...rest, branches: b, else: e });
  };
  const setBranch = (i: number, patch: Partial<Branch>) => save(branches.map((b, k) => (k === i ? { ...b, ...patch } : b)), otherwise);
  return (
    <div class="if">
      {branches.map((b, i) => (
        <section key={i} class="if-branch">
          <header class="if-head">
            <span class="if-kw">{i === 0 ? t("logic.if") : t("logic.else_if")}</span>
            {i > 0 && (
              <button type="button" class="mini" aria-label={t("logic.remove_this_else_if")} onClick={() => save(branches.filter((_, k) => k !== i), otherwise)}>
                <Icon name="x" size={14} />
              </button>
            )}
          </header>
          <CondList conds={b.conds} join={b.join} onChange={(conds, join) => setBranch(i, { conds, join })} />
          <span class="if-kw then">{t("logic.then")}</span>
          <ActionList nested actions={b.then} onChange={(then) => setBranch(i, { then })} />
        </section>
      ))}
      {otherwise !== undefined && (
        <section class="if-branch">
          <header class="if-head">
            <span class="if-kw">{t("logic.else")}</span>
            <button type="button" class="mini" aria-label={t("logic.remove_the_else")} onClick={() => save(branches, undefined)}><Icon name="x" size={14} /></button>
          </header>
          <ActionList nested actions={otherwise} onChange={(e) => save(branches, e)} />
        </section>
      )}
      <div class="if-add">
        <button type="button" class="btn dashed small" onClick={() => save([...branches, { join: "and", conds: [{ path: "", op: "true" }], then: [] }], otherwise)}>
          <Icon name="plus" size={14} />{t("logic.else_if")}
        </button>
        {otherwise === undefined && (
          <button type="button" class="btn dashed small" onClick={() => save(branches, [])}><Icon name="plus" size={14} />{t("logic.else")}</button>
        )}
      </div>
    </div>
  );
}


const GESTURES: [keyof Widget & string, string, string][] = [
  ["actions", "logic.tap", ""],
  ["holdActions", "logic.long_press", "logic.keep_your_finger_down_for_the"],
  ["doubleActions", "logic.double_tap", "logic.two_quick_taps_when_this_list"],
];

export function Gestures({ w, onChange, hold }: { w: Widget; onChange: (patch: Values) => void; hold?: ComponentChildren }) {
  const [tab, setTab] = useState(0);
  const [key, , hint] = GESTURES[tab];
  return (
    <div class="gestures">
      <div class="segmented" role="tablist" aria-label={t("logic.gesture")}>
        {GESTURES.map(([k, label], i) => (
          <button type="button" key={k} role="tab" aria-selected={i === tab} class={i === tab ? "on" : ""} onClick={() => setTab(i)}>
            {t(label)}{(w[k]?.length ?? 0) > 0 && <span class="badge">{w[k].length}</span>}
          </button>
        ))}
      </div>
      {hint && <span class="hint">{t(hint)}</span>}
      <ActionList key={key} actions={w[key] ?? []} onChange={(v) => onChange({ [key]: v })} />
      {key === "holdActions" && hold}
    </div>
  );
}


const look = (w: Widget): Field[] => [
  { key: "label", label: t("editor.text_shown"), kind: "text" },
  ...(w.labels ?? []).slice(1, MAX_LABELS).map((_: unknown, i: number): Field => ({ key: `label${i + 2}`, label: t("hub.text_n", { n: i + 2 }), kind: "text" })),
  { key: "icon", label: t("editor.icon"), kind: "icon" },
  { key: "color", label: t("editor.background_color"), kind: "bgcolor", source: "on" },
  { key: "active", label: t("editor.on_or_off"), kind: "select", choices: [["", t("editor.dont_change")], ["on", t("editor.on")], ["off", t("editor.off")]] },
];

function KeyPreview({ bg, icon, label, on }: { bg?: string; icon?: string; label?: string; on?: boolean }) {
  return (
    <span class={`state-key${on ? " on" : ""}`} style={ink(bg, on)} aria-hidden="true">
      {icon && <Icon name={icon} size={18} />}
      {label && <span>{label}</span>}
    </span>
  );
}

export function States({ w, onChange }: { w: Widget; onChange: (patch: Values) => void }) {
  const rules: Values[] = w.rules ?? [];
  const cycle = Boolean(w.cycle);
  const set = (i: number, p: Values) => onChange({ rules: rules.map((r, k) => (k === i ? { ...r, ...p } : r)) });
  return (
    <div class="states">
      <div class="field inline">
        <span class="label">{t("hub.next_state_on_each_tap")}</span>
        <Switch checked={cycle} label={t("hub.next_state_on_each_tap")} onChange={(v) => onChange({ cycle: v || undefined })} />
      </div>
      <span class="hint">
        {cycle ? t("logic.each_tap_moves_to_the_next") : t("logic.the_first_state_whose_condition_is")}
      </span>
      <div class="state">
        <div class="state-head">
          <KeyPreview bg={w.bg} icon={w.icon} label={w.showLabel === false ? "" : w.label} />
          <span class="state-name">{t("editor.default")}</span>
        </div>
        <span class="hint">{t("logic.the_buttons_base_look_set_in")}</span>
      </div>
      {rules.map((r, i) => {
        const conds: Cond[] = r.conds ?? (r.path !== undefined ? [{ path: r.path, op: r.op ?? "true", value: r.value }] : [{ path: "", op: "true" }]);
        const values = { ...r, active: r.active === true ? "on" : r.active === false ? "off" : "" };
        return (
          <div key={i} class="state">
            <div class="state-head">
              <KeyPreview bg={r.color} icon={r.icon || w.icon} label={r.label || w.label} on={r.active === true && !r.color} />
              <input class="state-name" value={r.name ?? ""} placeholder={t("logic.state_n", { n: i + 2 })} aria-label={t("logic.state_name")}
                onInput={(e) => set(i, { name: e.currentTarget.value || undefined })} />
              <button type="button" class="mini danger" aria-label={t("logic.remove_the_state")} onClick={() => onChange({ rules: rules.filter((_, k) => k !== i) })}>
                <Icon name="trash" size={14} />
              </button>
            </div>
            {!cycle && (
              <>
                <span class="if-kw">{t("logic.when")}</span>
                <CondList conds={conds} join={r.join} onChange={(c, join) => {
                  const { path: _p, op: _o, value: _v, ...rest } = r;
                  onChange({ rules: rules.map((x, k) => (k === i ? { ...rest, conds: c, join } : x)) });
                }} />
              </>
            )}
            <Fields fields={look(w)} values={values}
              onChange={(p: Values) => set(i, "active" in p ? { active: p.active === "on" ? true : p.active === "off" ? false : undefined } : p)} />
          </div>
        );
      })}
      <button type="button" class="btn dashed" onClick={() => onChange({ rules: [...rules, { conds: [{ path: "", op: "true" }] }] })}>
        <Icon name="plus" size={14} />{t("logic.add_a_state")}
      </button>
    </div>
  );
}

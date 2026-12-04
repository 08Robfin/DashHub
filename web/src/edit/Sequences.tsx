import { useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { deck, type Action, type Sequence } from "../core/store";
import { ActionList } from "./Logic";
import { mutate, uid } from "./model";

const list = (): Sequence[] => deck.value?.sequences ?? [];
const save = (next: Sequence[]) => mutate((d) => (d.sequences = next));

function* everyAction(): Generator<Action> {
  const walk = function* (actions?: Action[]): Generator<Action> {
    for (const a of actions ?? []) {
      yield a;
      yield* walk(a.then);
      yield* walk(a.else);
      yield* walk(a.actions);
      for (const b of a.branches ?? []) yield* walk(b.then);
    }
  };
  const d = deck.value!;
  for (const p of d.pages) for (const w of p.widgets) for (const key of ["actions", "holdActions", "doubleActions"]) yield* walk(w[key]);
  for (const a of d.automations ?? []) yield* walk(a.actions);
  for (const s of d.sequences ?? []) yield* walk(s.actions);
}

export const usesOf = (id: string) => [...everyAction()].filter((a) => a.do === "flow.call" && a.sequence === id).length;

export function saveAsSequence(name: string, actions: Action[]): Action[] {
  const seq: Sequence = { id: uid(), name: name.trim() || t("sequences.new_sequence"), actions: structuredClone(actions) };
  mutate((d) => (d.sequences = [...(d.sequences ?? []), seq]));
  return [{ do: "flow.call", sequence: seq.id }];
}

export function Sequences() {
  const items = list();
  const [current, setCurrent] = useState<string | undefined>(items[0]?.id);
  const [confirm, setConfirm] = useState(false);
  const selected = items.find((s) => s.id === current) ?? items[0];
  const replace = (s: Sequence) => save(items.map((x) => (x.id === s.id ? s : x)));
  const add = () => {
    const s: Sequence = { id: uid(), name: t("sequences.new_sequence"), actions: [] };
    save([...items, s]);
    setCurrent(s.id);
  };
  const used = selected ? usesOf(selected.id) : 0;
  return (
    <div class="ext">
      <div class="auto-side">
        <ul class="ext-list" role="tablist" aria-label={t("sequences.sequences")}>
          {items.map((s) => (
            <li key={s.id}>
              <button type="button" role="tab" aria-selected={s.id === selected?.id} class={`ext-row auto-row${s.id === selected?.id ? " on" : ""}`}
                onClick={() => { setCurrent(s.id); setConfirm(false); }}>
                <Icon name="play" size={18} />
                <span class="auto-row-text">
                  <span class="ext-name">{s.name || t("logic.untitled")}</span>
                  <span class="auto-row-when">{t(s.actions.length === 1 ? "sequences.n_action" : "sequences.n_actions", { n: s.actions.length })}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" class="btn dashed" onClick={add}><Icon name="plus" size={14} />{t("sequences.new_sequence")}</button>
      </div>
      {selected ? (
        <div class="ext-detail auto-detail" key={selected.id}>
          <header class="auto-head">
            <input class="auto-name" value={selected.name} aria-label={t("sequences.sequence_name")} onInput={(e) => replace({ ...selected, name: e.currentTarget.value })} />
          </header>
          <p class="auto-when">{used ? t(used === 1 ? "sequences.used_once" : "sequences.used_n_times", { n: used }) : t("sequences.not_used_yet")}</p>
          <div class="row">
            <button type="button" class="btn danger" onClick={() => {
              if (!confirm) return setConfirm(true);
              save(items.filter((x) => x.id !== selected.id));
              setCurrent(undefined);
              setConfirm(false);
            }}><Icon name="trash" size={14} />{confirm ? t("editor.confirm") : t("editor.delete")}</button>
          </div>
          {confirm && used > 0 && <span class="hint warn">{t("sequences.keys_that_call_it_will_show")}</span>}
          <section>
            <h4>{t("logic.actions")}</h4>
            <ActionList actions={selected.actions} onChange={(actions) => replace({ ...selected, actions })} inSequence={selected.id} />
          </section>
        </div>
      ) : (
        <div class="ext-detail auto-empty">
          <span class="es-icon"><Icon name="play" size={26} /></span>
          <h3>{t("sequences.no_sequence_yet")}</h3>
          <p>{t("sequences.a_sequence_is_a_list")}</p>
          <button type="button" class="btn primary" onClick={add}><Icon name="plus" size={14} />{t("sequences.create_a_sequence")}</button>
        </div>
      )}
    </div>
  );
}

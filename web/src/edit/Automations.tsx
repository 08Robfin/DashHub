import { useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api, deck, say, type Action } from "../core/store";
import { ActionList, CondList, type Cond } from "./Logic";
import { mutate, uid } from "./model";
import { Sequences } from "./Sequences";
import { Modal, Select, Switch } from "./ui";

type Trigger = { kind: "time" | "when" | "start"; at?: string; days?: number[]; conds?: Cond[]; join?: "and" | "or" };
type Automation = { id: string; name: string; enabled: boolean; trigger: Trigger; actions: Action[]; review?: boolean };

const dayName = (d: number, style: "long" | "narrow") => new Date(2026, 0, 4 + d).toLocaleDateString(locale(), { weekday: style });

const list = (): Automation[] => (deck.value as any)?.automations ?? [];
const save = (next: Automation[]) => mutate((d) => ((d as any).automations = next));

function describe(a: Automation): string {
  const tr = a.trigger;
  if (tr.kind === "start") return t("logic.when_dashhub_starts");
  if (tr.kind === "when") return tr.conds?.some((c) => c.path) ? t("logic.when_a_condition_becomes_true") : t("logic.condition_to_pick_2");
  const days = tr.days?.length && tr.days.length < 7 ? tr.days.map((d) => dayName(d, "long")).join(", ") : t("logic.every_day");
  return t("logic.at_time_days", { time: tr.at || "--:--", days });
}

function Detail({ a, onChange, onRemove, onDuplicate }: { a: Automation; onChange: (a: Automation) => void; onRemove: () => void; onDuplicate: () => void }) {
  const tr = a.trigger;
  const setTrigger = (p: Partial<Trigger>) => onChange({ ...a, trigger: { ...tr, ...p } });
  const run = async () => {
    const out = await api("POST", `/api/admin/automation/${a.id}/run`).catch((e) => ({ errors: [e.message] }));
    say(out.errors?.length ? out.errors[0] : t("logic.automation_started_on_the_pc"));
  };
  return (
    <div class="ext-detail auto-detail">
      <header class="auto-head">
        <input class="auto-name" value={a.name} aria-label={t("logic.automation_name")} onInput={(e) => onChange({ ...a, name: e.currentTarget.value })} />
        <Switch checked={a.enabled} label={t("logic.automation_on")} onChange={(enabled) => onChange({ ...a, enabled, review: enabled ? undefined : a.review })} />
      </header>
      <p class="auto-when">{a.enabled ? describe(a) : a.review ? t("sequences.imported_automation_paused") : t("logic.paused_it_wont_run_on_its")}</p>
      <div class="row">
        <button type="button" class="btn" onClick={() => void run()}><Icon name="play" size={14} />{t("logic.run")}</button>
        <button type="button" class="btn" onClick={onDuplicate}><Icon name="copy" size={14} />{t("editor.duplicate")}</button>
        <button type="button" class="btn danger" onClick={onRemove}><Icon name="trash" size={14} />{t("editor.delete")}</button>
      </div>

      <section>
        <h4>{t("logic.trigger")}</h4>
        <Select value={tr.kind} onChange={(kind) => setTrigger({ kind: kind as Trigger["kind"] })} options={[
          { value: "time", label: t("logic.at_a_set_time"), icon: "clock" },
          { value: "when", label: t("logic.when_a_condition_becomes_true"), icon: "branch" },
          { value: "start", label: t("logic.when_dashhub_starts"), icon: "power" },
        ]} />
        {tr.kind === "time" && (
          <div class="auto-time">
            <label class="field">
              <span class="label">{t("logic.time")}</span>
              <input type="time" value={tr.at ?? ""} onInput={(e) => setTrigger({ at: e.currentTarget.value })} />
            </label>
            <div class="field">
              <span class="label">{t("logic.days")}</span>
              <span class="chips">
                {[1, 2, 3, 4, 5, 6, 7].map((d, i) => {
                  const on = !tr.days?.length || tr.days.includes(i + 1);
                  return (
                    <button type="button" key={i} class={`chip day${on ? " on" : ""}`} aria-pressed={on} aria-label={dayName(d, "long")} title={dayName(d, "long")}
                      onClick={() => {
                        const all = tr.days?.length ? tr.days : [1, 2, 3, 4, 5, 6, 7];
                        const days = on ? all.filter((x) => x !== i + 1) : [...all, i + 1].sort();
                        setTrigger({ days: days.length === 7 ? [] : days });
                      }}>{dayName(d, "narrow")}</button>
                  );
                })}
              </span>
              <span class="hint">{t("logic.the_pcs_time_24_hour_clock")}</span>
            </div>
          </div>
        )}
        {tr.kind === "when" && (
          <>
            <CondList conds={tr.conds?.length ? tr.conds : [{ path: "", op: "true" }]} join={tr.join} onChange={(conds, join) => setTrigger({ conds, join })} />
            <span class="hint">{t("logic.it_runs_the_moment_the_condition")}</span>
          </>
        )}
        {tr.kind === "start" && <span class="hint">{t("logic.once_the_extensions_are_ready_a")}</span>}
      </section>

      <section>
        <h4>{t("logic.actions")}</h4>
        <ActionList actions={a.actions} onChange={(actions) => onChange({ ...a, actions })} />
      </section>
    </div>
  );
}

export function Automations({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<"automations" | "sequences">("automations");
  return (
    <Modal title={t("logic.automations")} wide onClose={onClose}>
      <div class="segmented auto-tabs" role="tablist" aria-label={t("logic.automations")}>
        <button type="button" role="tab" aria-selected={tab === "automations"} class={tab === "automations" ? "on" : ""} onClick={() => setTab("automations")}>{t("logic.automations")}</button>
        <button type="button" role="tab" aria-selected={tab === "sequences"} class={tab === "sequences" ? "on" : ""} onClick={() => setTab("sequences")}>{t("sequences.sequences")}</button>
      </div>
      {tab === "automations" ? <AutomationList /> : <Sequences />}
    </Modal>
  );
}

function AutomationList() {
  const items = list();
  const [current, setCurrent] = useState<string | undefined>(items[0]?.id);
  const selected = items.find((a) => a.id === current) ?? items[0];
  const replace = (a: Automation) => save(items.map((x) => (x.id === a.id ? a : x)));
  const add = (base?: Automation) => {
    const a: Automation = base
      ? { ...structuredClone(base), id: uid(), name: t("logic.name_copy", { name: base.name }) }
      : { id: uid(), name: t("logic.new_automation"), enabled: true, trigger: { kind: "time", at: "18:00", days: [] }, actions: [] };
    save([...items, a]);
    setCurrent(a.id);
  };
  return (
      <div class="ext">
        <div class="auto-side">
          <ul class="ext-list" role="tablist" aria-label={t("logic.automations")}>
            {items.map((a) => (
              <li key={a.id}>
                <button type="button" role="tab" aria-selected={a.id === selected?.id} class={`ext-row auto-row${a.id === selected?.id ? " on" : ""}${a.enabled ? "" : " off"}`}
                  onClick={() => setCurrent(a.id)}>
                  <Icon name={a.trigger.kind === "time" ? "clock" : a.trigger.kind === "when" ? "branch" : "power"} size={18} />
                  <span class="auto-row-text">
                    <span class="ext-name">{a.name || t("logic.untitled")}</span>
                    <span class="auto-row-when">{a.enabled ? describe(a) : t("logic.paused")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" class="btn dashed" onClick={() => add()}><Icon name="plus" size={14} />{t("logic.new_automation")}</button>
        </div>
        {selected ? (
          <Detail key={selected.id} a={selected} onChange={replace} onDuplicate={() => add(selected)}
            onRemove={() => { save(items.filter((x) => x.id !== selected.id)); setCurrent(undefined); }} />
        ) : (
          <div class="ext-detail auto-empty">
            <span class="es-icon"><Icon name="bolt" size={26} /></span>
            <h3>{t("logic.no_automations")}</h3>
            <p>{t("logic.run_actions_without_touching_the_hub")}</p>
            <button type="button" class="btn primary" onClick={() => add()}><Icon name="plus" size={14} />{t("logic.create_an_automation")}</button>
          </div>
        )}
      </div>
  );
}

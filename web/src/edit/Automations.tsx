// Automatisations: des enchaînements qui se lancent sans bouton (à une heure, quand une condition devient vraie, au démarrage).
// La liste à gauche, le détail à droite, comme la fenêtre Extensions. Format: docs/LOGIC.md.
import { useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api, deck, say, type Action } from "../core/store";
import { ActionList, CondList, type Cond } from "./Logic";
import { mutate, uid } from "./model";
import { Modal, Select, Switch } from "./ui";

type Trigger = { kind: "time" | "when" | "start"; at?: string; days?: number[]; conds?: Cond[]; join?: "and" | "or" };
type Automation = { id: string; name: string; enabled: boolean; trigger: Trigger; actions: Action[] };

// noms des jours dans la langue choisie: 1 lundi ... 7 dimanche (le 5 janvier 2026 est un lundi)
const dayName = (d: number, style: "long" | "narrow") => new Date(2026, 0, 4 + d).toLocaleDateString(locale(), { weekday: style });

const list = (): Automation[] => (deck.value as any)?.automations ?? [];
const save = (next: Automation[]) => mutate((d) => ((d as any).automations = next));

function describe(a: Automation): string {
  const tr = a.trigger;
  if (tr.kind === "start") return t("Au démarrage de DashHub");
  if (tr.kind === "when") return tr.conds?.some((c) => c.path) ? t("Quand une condition devient vraie") : t("Condition à choisir");
  const days = tr.days?.length && tr.days.length < 7 ? tr.days.map((d) => dayName(d, "long")).join(", ") : t("chaque jour");
  return t("À {time}, {days}", { time: tr.at || "--:--", days });
}

function Detail({ a, onChange, onRemove, onDuplicate }: { a: Automation; onChange: (a: Automation) => void; onRemove: () => void; onDuplicate: () => void }) {
  const tr = a.trigger;
  const setTrigger = (p: Partial<Trigger>) => onChange({ ...a, trigger: { ...tr, ...p } });
  const run = async () => {
    const out = await api("POST", `/api/admin/automation/${a.id}/run`).catch((e) => ({ errors: [e.message] }));
    say(out.errors?.length ? out.errors[0] : t("Automatisation lancée sur le PC."));
  };
  return (
    <div class="ext-detail auto-detail">
      <header class="auto-head">
        <input class="auto-name" value={a.name} aria-label={t("Nom de l'automatisation")} onInput={(e) => onChange({ ...a, name: e.currentTarget.value })} />
        <Switch checked={a.enabled} label={t("Automatisation active")} onChange={(enabled) => onChange({ ...a, enabled })} />
      </header>
      <p class="auto-when">{a.enabled ? describe(a) : t("En pause: elle ne se lancera pas toute seule.")}</p>
      <div class="row">
        <button type="button" class="btn" onClick={() => void run()}><Icon name="play" size={14} />{t("Lancer")}</button>
        <button type="button" class="btn" onClick={onDuplicate}><Icon name="copy" size={14} />{t("Dupliquer")}</button>
        <button type="button" class="btn danger" onClick={onRemove}><Icon name="trash" size={14} />{t("Supprimer")}</button>
      </div>

      <section>
        <h4>{t("Déclencheur")}</h4>
        <Select value={tr.kind} onChange={(kind) => setTrigger({ kind: kind as Trigger["kind"] })} options={[
          { value: "time", label: t("À une heure"), icon: "clock" },
          { value: "when", label: t("Quand une condition devient vraie"), icon: "branch" },
          { value: "start", label: t("Au démarrage de DashHub"), icon: "power" },
        ]} />
        {tr.kind === "time" && (
          <div class="auto-time">
            <label class="field">
              <span class="label">{t("Heure")}</span>
              <input type="time" value={tr.at ?? ""} onInput={(e) => setTrigger({ at: e.currentTarget.value })} />
            </label>
            <div class="field">
              <span class="label">{t("Jours")}</span>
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
              <span class="hint">{t("Heure du PC, sur 24 heures.")}</span>
            </div>
          </div>
        )}
        {tr.kind === "when" && (
          <>
            <CondList conds={tr.conds?.length ? tr.conds : [{ path: "", op: "true" }]} join={tr.join} onChange={(conds, join) => setTrigger({ conds, join })} />
            <span class="hint">{t("Elle se lance au moment où la condition devient vraie, pas tant qu'elle le reste.")}</span>
          </>
        )}
        {tr.kind === "start" && <span class="hint">{t("Une fois les extensions prêtes, quelques secondes après le démarrage du PC.")}</span>}
      </section>

      <section>
        <h4>{t("Actions")}</h4>
        <ActionList actions={a.actions} onChange={(actions) => onChange({ ...a, actions })} />
      </section>
    </div>
  );
}

export function Automations({ onClose }: { onClose: () => void }) {
  const items = list();
  const [current, setCurrent] = useState<string | undefined>(items[0]?.id);
  const selected = items.find((a) => a.id === current) ?? items[0];
  const replace = (a: Automation) => save(items.map((x) => (x.id === a.id ? a : x)));
  const add = (base?: Automation) => {
    const a: Automation = base
      ? { ...structuredClone(base), id: uid(), name: t("{name} (copie)", { name: base.name }) }
      : { id: uid(), name: t("Nouvelle automatisation"), enabled: true, trigger: { kind: "time", at: "18:00", days: [] }, actions: [] };
    save([...items, a]);
    setCurrent(a.id);
  };
  return (
    <Modal title={t("Automatisations")} wide onClose={onClose}>
      <div class="ext">
        <div class="auto-side">
          <ul class="ext-list" role="tablist" aria-label={t("Automatisations")}>
            {items.map((a) => (
              <li key={a.id}>
                <button type="button" role="tab" aria-selected={a.id === selected?.id} class={`ext-row auto-row${a.id === selected?.id ? " on" : ""}${a.enabled ? "" : " off"}`}
                  onClick={() => setCurrent(a.id)}>
                  <Icon name={a.trigger.kind === "time" ? "clock" : a.trigger.kind === "when" ? "branch" : "power"} size={18} />
                  <span class="auto-row-text">
                    <span class="ext-name">{a.name || t("Sans nom")}</span>
                    <span class="auto-row-when">{a.enabled ? describe(a) : t("En pause")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" class="btn dashed" onClick={() => add()}><Icon name="plus" size={14} />{t("Nouvelle automatisation")}</button>
        </div>
        {selected ? (
          <Detail key={selected.id} a={selected} onChange={replace} onDuplicate={() => add(selected)}
            onRemove={() => { save(items.filter((x) => x.id !== selected.id)); setCurrent(undefined); }} />
        ) : (
          <div class="ext-detail auto-empty">
            <span class="es-icon"><Icon name="bolt" size={26} /></span>
            <h3>{t("Aucune automatisation")}</h3>
            <p>{t("Lance des actions sans toucher le Hub: à une heure précise, quand Discord te met en sourdine, quand un appareil se connecte, ou au démarrage du PC.")}</p>
            <button type="button" class="btn primary" onClick={() => add()}><Icon name="plus" size={14} />{t("Créer une automatisation")}</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

import { useId, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { actionMeta, api, deck, plugins, type Action, type Deck } from "../core/store";
import { Fields } from "./Fields";
import { saving } from "./model";
import { Select } from "./ui";

type Mode = "color" | "gauge" | "ocr" | "digits";
type Op = "==" | ">=" | "<=" | "contains";
const OPS: Record<Op, string> = {
  "==": "editor.equals", ">=": "editor.is_at_least", "<=": "editor.is_at_most", contains: "editor.contains",
};

export function VisionAutomation({ monitor, mode, spec, ready, aspect, onCreated }: {
  monitor: number; mode: Mode; spec: Record<string, unknown>; ready: boolean; aspect?: string; onCreated: (id: string) => void;
}) {
  const opId = useId();
  const actionId = useId();
  const colorId = useId();
  const [name, setName] = useState("");
  const [action, setAction] = useState<Action>();
  const [op, setOp] = useState<Op>(mode === "ocr" || mode === "color" ? "==" : ">=");
  const [target, setTarget] = useState(mode === "gauge" ? "50" : mode === "color" ? "present" : "");
  const [hz, setHz] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const actions = plugins.value.flatMap((p) => p.actions.filter((a) => !a.hidden && a.id !== "flow.if" && a.id !== "flow.repeat" &&
    !a.fields.some((f) => f.kind === "actions" || f.kind === "branches"))
    .map((a) => ({ value: a.id, label: a.label, group: p.name, icon: a.icon ?? p.icon })));
  const meta = action && actionMeta.value.get(action.do);
  const numberTarget = Number(target);
  const compareValid = mode === "color" || (mode === "ocr" ? !!target.trim() : !!target.trim() && Number.isFinite(numberTarget) &&
    numberTarget >= 0 && (mode === "gauge" ? numberTarget <= 100 : Number.isSafeInteger(numberTarget) && numberTarget <= 999999999));
  const compareValue = mode === "color" ? target === "present" : mode === "ocr" ? target.trim() : numberTarget;
  const comparison = { op, value: compareValue };
  const stillSaving = saving.value !== "saved";
  const canCreate = ready && !!aspect && !!name.trim() && !!meta && !!action && (action.do !== "flow.call" || !!action.sequence)
    && compareValid && Number.isInteger(hz) && hz >= 1 && hz <= 5 && !stillSaving;

  async function create() {
    if (!canCreate || !action || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string; deck: Deck }>("POST", "/api/admin/vision/automations",
        { confirmed: true, name: name.trim(), monitor, spec, action, hz, comparison, ...(aspect ? { aspect } : {}) });
      deck.value = result.deck;
      onCreated(result.id);
    } catch {
      setError(t("vision.automation_failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section class="vision-automation" aria-label={t("vision.automation")}>
      <p class="hint">{t("vision.automation_hint")}</p>
        <fieldset class="vision-fields" disabled={busy}>
          <div class="vision-name">
            <label class="field"><span class="label">{t("logic.automation_name")}</span>
              <input value={name} maxlength={80} onInput={(e) => setName(e.currentTarget.value)} />
            </label>
          </div>
          {mode === "color" ? <div class="field">
            <label class="label" for={colorId}>{t("vision.automation_condition")}</label>
            <Select id={colorId} value={target} options={[
              { value: "present", label: t("vision.automation_color_present") },
              { value: "absent", label: t("vision.automation_color_absent") },
            ]} onChange={setTarget} />
          </div> : <div class="vision-grid">
            <div class="field">
              <label class="label" for={opId}>{t("vision.automation_condition")}</label>
              <Select id={opId} value={op} options={(mode === "ocr" ? ["==", "contains"] as Op[] : [">=", "<=", "=="] as Op[])
                .map((v) => ({ value: v, label: t(OPS[v]) }))} onChange={(v) => setOp(v as Op)} />
            </div>
            <label class="field"><span class="label">{t(mode === "gauge" ? "vision.automation_fill_target" : "vision.automation_target")}</span>
              {mode === "ocr" ? <input value={target} maxlength={120} onInput={(e) => setTarget(e.currentTarget.value)} />
                : <input type="number" min={0} max={mode === "gauge" ? 100 : 999999999} step={mode === "gauge" ? .1 : 1}
                    value={target} onInput={(e) => setTarget(e.currentTarget.value)} />}
            </label>
          </div>}
          <div class="field">
            <label class="label" for={actionId}>{t("vision.automation_action")}</label>
            <Select id={actionId} value={action?.do ?? ""} options={actions} search
              placeholder={t("editor.add_an_action")} onChange={(id) => {
                const details = actionMeta.value.get(id);
                if (details) setAction({ do: id, ...Object.fromEntries(details.fields.filter((f) => f.default !== undefined)
                  .map((f) => [f.key, f.default])) });
              }} />
          </div>
          {meta?.fields.length && action ? <Fields fields={meta.fields} values={action} onChange={(patch) => setAction({ ...action, ...patch })} /> : null}
          <details class="vision-advanced">
            <summary>{t("vision.automation_frequency")}</summary>
            <label class="field"><span class="label">{t("vision.automation_frequency")}</span>
              <input type="number" min={1} max={5} step={1} value={hz} onInput={(e) => setHz(Number(e.currentTarget.value))} />
            </label>
          </details>
        </fieldset>
        {meta && compareValid && <p class="vision-automation-summary">
          {mode === "color"
            ? t(target === "present" ? "vision.automation_preview_color" : "vision.automation_preview_color_absent", { action: meta.label })
            : t("vision.automation_preview_value", { op: t(OPS[op]), value: compareValue, action: meta.label })}
        </p>}
        {stillSaving && <p class="hint">{t("vision.automation_wait_save")}</p>}
        {!ready && <p class="hint">{t("vision.automation_need_region")}</p>}
        {!aspect && <p class="hint">{t("vision.automation_need_preview")}</p>}
        {error && <p class="hint warn" role="alert">{error}</p>}
        <div class="vision-actions">
          <button type="button" class="btn primary" disabled={!canCreate || busy} onClick={() => void create()}>
            <Icon name="plus" size={16} />{t(busy ? "vision.automation_creating" : "vision.automation_create")}
          </button>
        </div>
    </section>
  );
}

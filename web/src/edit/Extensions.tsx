// Extensions: la liste à gauche, le détail à droite. Chaque extension a la même fiche, qu'elle ait des réglages ou non.
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api, plugins, say, type PluginInfo } from "../core/store";
import { AgentHooks } from "./AgentHooks";
import { Fields } from "./Fields";
import { Modal, Switch } from "./ui";

const put = (id: string, body: unknown) => api("PUT", `/api/admin/plugin/${id}`, body).catch((e) => say(e.message));

function Detail({ p }: { p: PluginInfo }) {
  const [draft, setDraft] = useState<Record<string, any>>(p.config ?? {});
  const [dirty, setDirty] = useState(false);
  const widgets = p.widgets.length, presets = p.presets?.length ?? 0, controls = p.controls.length;
  const actions = p.actions.filter((a) => !a.hidden).length;
  const provides = [
    widgets && (widgets > 1 ? t("editor.n_widgets", { n: widgets }) : t("editor.n_widget", { n: widgets })),
    presets && (presets > 1 ? t("editor.n_ready_made_items", { n: presets }) : t("editor.n_ready_made_item", { n: presets })),
    actions && (actions > 1 ? t("editor.n_actions", { n: actions }) : t("editor.n_action", { n: actions })),
    controls && (controls > 1 ? t("editor.n_slider_settings", { n: controls }) : t("editor.n_slider_setting", { n: controls })),
  ].filter(Boolean) as string[];
  return (
    <div class="ext-detail">
      <header class="ext-head">
        <span class="lib-key"><Icon name={p.icon} size={24} /></span>
        <div class="ext-title">
          <h3>{p.name}</h3>
          <p>{p.description}</p>
        </div>
        {p.builtin ? <span class="tag">{t("editor.always_on")}</span> : <Switch checked={p.enabled} label={t("editor.turn_on_name", { name: p.name })} onChange={(on) => put(p.id, { enabled: on })} />}
      </header>
      {p.enabled && p.status && <p class="plugin-status">{p.status}</p>}
      <section>
        <h4>{t("editor.what_it_adds")}</h4>
        {provides.length ? <span class="chips">{provides.map((x) => <span key={x} class="chip static">{x}</span>)}</span>
          : <p class="hint">{t("editor.nothing_to_add_to_a_page")}</p>}
      </section>
      <section>
        <h4>{t("editor.settings")}</h4>
        {!p.enabled ? <p class="hint">{t("editor.turn_on_the_extension_to_set")}</p>
          : !(p.settings?.length) ? <p class="hint">{t("editor.this_extension_has_no_settings")}</p>
          : (
            <>
              <Fields fields={p.settings!} values={draft} onChange={(patch) => { setDraft({ ...draft, ...patch }); setDirty(true); }} />
              {p.secrets_set?.length ? <span class="hint">{t("editor.a_secret_is_already_saved_its")}</span> : null}
              <div class="row end">
                <button type="button" class="btn primary" disabled={!dirty} onClick={async () => { await put(p.id, { config: draft }); setDirty(false); say(t("editor.settings_saved")); }}>
                  {t("editor.save")}
                </button>
              </div>
            </>
          )}
      </section>
      {p.id === "agents" && (
        <section>
          <h4>{t("hooks.agent_hooks")}</h4>
          <AgentHooks />
        </section>
      )}
    </div>
  );
}

export function Extensions({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState(plugins.value.find((p) => !p.builtin)?.id ?? plugins.value[0]?.id);
  const selected = plugins.value.find((p) => p.id === current) ?? plugins.value[0];
  return (
    <Modal title={t("editor.extensions")} wide onClose={onClose}>
      <div class="ext">
        <ul class="ext-list" role="tablist" aria-label={t("editor.extensions")}>
          {plugins.value.map((p) => (
            <li key={p.id}>
              <button type="button" role="tab" aria-selected={p.id === selected?.id} class={`ext-row${p.id === selected?.id ? " on" : ""}${p.enabled ? "" : " off"}`}
                onClick={() => setCurrent(p.id)}>
                <Icon name={p.icon} size={18} />
                <span class="ext-name">{p.name}</span>
                {!p.enabled && <span class="tag">{t("editor.off_2")}</span>}
              </button>
            </li>
          ))}
        </ul>
        {selected && <Detail key={`${selected.id}-${JSON.stringify(selected.config)}`} p={selected} />}
      </div>
    </Modal>
  );
}

/** Réglages d'une extension montrés directement dans les réglages d'un de ses widgets. Enregistrés au fil de l'eau. */
export function QuickSettings({ p }: { p: PluginInfo }) {
  const fields = (p.settings ?? []).filter((f) => f.quick);
  const [draft, setDraft] = useState<Record<string, any>>(p.config ?? {});
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  // un réglage changé ailleurs (autre onglet, fenêtre Extensions) arrive ici aussi, sinon on enregistrerait une vieille valeur par-dessus
  const saved = JSON.stringify(p.config ?? {});
  useEffect(() => setDraft(JSON.parse(saved)), [saved]);
  if (!fields.length) return null;
  return (
    <Fields fields={fields} values={draft} onChange={(patch) => {
      const next = { ...draft, ...patch };
      setDraft(next);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => put(p.id, { config: next }), 400);
    }} />
  );
}

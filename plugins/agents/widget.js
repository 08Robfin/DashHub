// Sessions Claude Code et Codex, détail d'une session en grand, et niveaux d'usage.
const { html, hooks, state, editing, registerWidget, Icon, openSheet, Approval, t, locale, Empty } = window.DashHub;

// traduits au rendu: la langue arrive après le chargement
const STATUS = {
  approval: "{who} attend une permission",
  waiting: "{who} attend ta réponse",
  error: "{who} s'est arrêté sur une erreur",
  working: "{who} travaille",
  done: "{who} a terminé",
  idle: "{who} au repos",
};
const status = (s) => t(STATUS[s.status], { who: NAMES[s.agent] });
const NAMES = { claude: "Claude", codex: "Codex" };
const ATTENTION = ["approval", "waiting", "error"];
const hour = (t) => new Date(t * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Détail d'une session: où elle en est, ce qu'elle demande, et ses dernières étapes. */
function SessionSheet({ agent, id }) {
  const s = (state.value.agents?.sessions ?? []).find((x) => x.agent === agent && x.id === id);
  if (!s) return html`<div class="sheet-body"><h2 class="sheet-title">${t("Cette session est terminée")}</h2></div>`;
  const log = [...(s.log ?? [])].reverse();
  return html`
    <div class="sheet-body as">
      <h2 class="sheet-title">${s.project}</h2>
      <p class="sheet-sub">${status(s)}</p>
      ${s.approvals?.length ? s.approvals.map((id) => html`<${Approval} key=${id} id=${id} expanded />`) : ATTENTION.includes(s.status) && html`
        <div class="as-ask">
          <span class="as-ask-title">${t(s.status === "approval" ? "Permission demandée" : s.status === "waiting" ? "Une réponse est attendue" : "La session s'est arrêtée")}</span>
          ${s.detail && html`<code class="as-ask-detail">${s.detail}</code>`}
          <span class="as-ask-how">${t("Réponds dans {who} sur le PC.", { who: NAMES[s.agent] })}</span>
        </div>`}
      <ol class="as-log" aria-label=${t("Dernières étapes")}>
        ${log.length
          ? log.map((e, i) => html`<li key=${e.t + i} class=${e.status}><span class="as-time">${hour(e.t)}</span><span class="as-text">${e.text}</span></li>`)
          : html`<li><span class="as-text">${t("Pas encore d'étape enregistrée pour cette session.")}</span></li>`}
      </ol>
    </div>`;
}

function Sessions({ w }) {
  const all = state.value.agents?.sessions ?? [];
  const sessions = w.only && w.only !== "all" ? all.filter((s) => s.agent === w.only) : all;
  if (!sessions.length) {
    return html`<${Empty} icon="bot" title=${t("Aucune session en cours")} hint=${t("Tes sessions Claude Code et Codex apparaîtront ici.")} />`;
  }
  return html`
    <ul class="ag">
      ${sessions.map((s) => html`
        <li key=${s.agent + s.id}>
          <button class=${`ag-item ${s.status}`} disabled=${w.expand === false}
            onClick=${() => !editing.value && openSheet(SessionSheet, { agent: s.agent, id: s.id })}>
            <span class="ag-dot" />
            <span class="ag-main">
              <span class="ag-project">${s.project}</span>
              <span class="ag-status">${status(s)}${s.detail ? `, ${s.detail}` : ""}</span>
            </span>
          </button>
          ${s.approvals?.map((id) => html`<${Approval} key=${id} id=${id} />`)}
        </li>`)}
    </ul>`;
}

function when(resetsAt, now) {
  const minutes = Math.max(0, Math.round((resetsAt * 1000 - now) / 60000));
  if (minutes < 60) return t("revient dans {n} min", { n: minutes });
  if (minutes < 48 * 60) return t("revient dans {n} h", { n: Math.round(minutes / 60) });
  return t("revient dans {n} j", { n: Math.round(minutes / 1440) });
}

function Usage() {
  const a = state.value.agents ?? {};
  const [now, setNow] = hooks.useState(Date.now());
  hooks.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const rows = [];
  for (const agent of ["claude", "codex"]) {
    for (const [key, label] of [["five_hour", t("5 h")], ["seven_day", t("7 j")]]) {
      const w = a[agent]?.[key];
      if (w) rows.push({ label: `${NAMES[agent]}, ${label}`, pct: w.pct, note: when(w.resets_at, now) });
    }
  }
  if (!rows.length) {
    return html`<${Empty} icon="battery" title=${t("Usage pas encore connu")} hint=${t("Il s'affichera après ton prochain message à Claude ou à Codex.")} />`;
  }
  return html`
    <div class="au">
      ${rows.map((r) => html`
        <div key=${r.label} class=${`au-row${r.pct >= 80 ? " high" : ""}`}>
          <span class="au-label">${r.label}</span>
          <span class="au-pct">${r.pct} %</span>
          <span class="au-track"><span class="au-fill" style=${{ width: `${Math.min(100, r.pct)}%` }} /></span>
          <span class="au-note">${r.note}</span>
        </div>`)}
    </div>`;
}

registerWidget("agents.sessions", Sessions);
registerWidget("agents.usage", Usage);

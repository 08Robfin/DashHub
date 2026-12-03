// Sessions des agents IA, détail d'une session en grand, et niveaux d'usage.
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
const NAMES = {
  claude: "Claude", codex: "Codex", copilot: "Copilot", gemini: "Gemini", cursor: "Cursor",
  muse: "Muse", antigravity: "Antigravity", opencode: "OpenCode", amp: "Amp", hermes: "Hermes",
};
const ATTENTION = ["approval", "waiting", "error"];
const hour = (t) => new Date(t * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const MAX_SHOWN = 400; // lines drawn per diff, the Hub stays smooth with long files
const cache = new Map(); // diff id -> fetched diff, the last few only

async function loadDiff(id) {
  if (!cache.has(id)) {
    const r = await fetch(`/p/agents/diff?id=${encodeURIComponent(id)}`);
    cache.set(id, r.ok ? await r.json() : null);
    if (cache.size > 12) cache.delete(cache.keys().next().value);
  }
  return cache.get(id);
}

/** Lines with their number in the new file (old file for a removed line), read from the @@ headers. */
function numbered(text) {
  let oldN = 0, newN = 0;
  return text.split("\n").map((line) => {
    if (line.startsWith("@@")) { // Codex patches give no line numbers
      const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
      oldN = head ? +head[1] : 0;
      newN = head ? +head[2] : 0;
      return { kind: "hunk", text: head ? line.replace(/^(@@[^@]*@@).*/, "$1") : line.slice(2).trim() || "···", n: "" };
    }
    const sign = line[0];
    if (sign === "+") return { kind: "add", text: line.slice(1), n: newN ? newN++ : "" };
    if (sign === "-") return { kind: "del", text: line.slice(1), n: oldN ? oldN++ : "" };
    const n = newN ? newN++ : "";
    if (oldN) oldN++;
    return { kind: "ctx", text: line.slice(1), n };
  });
}

/** Five blocks like a code review: lit in proportion to the added and removed lines. */
function Blocks({ add, del }) {
  const total = add + del || 1;
  const lit = Math.round((add / total) * 5);
  const dim = Math.min(5 - lit, Math.round((del / total) * 5));
  return html`<span class="as-blocks" aria-hidden="true">
    ${[0, 1, 2, 3, 4].map((i) => html`<i class=${i < lit ? "a" : i < lit + dim ? "d" : ""} />`)}
  </span>`;
}

function Counts({ add, del }) {
  return html`<span class="as-counts"><b class="a">+${add}</b> <b class="d">−${del}</b></span>`;
}

function DiffView({ entry }) {
  const [diff, setDiff] = hooks.useState(undefined);
  hooks.useEffect(() => {
    let live = true;
    setDiff(cache.get(entry.diff));
    loadDiff(entry.diff).then((d) => live && setDiff(d)).catch(() => live && setDiff(null));
    return () => { live = false; };
  }, [entry.diff]);
  const lines = diff ? numbered(diff.diff) : [];
  const parts = entry.file.replace(/\\/g, "/").split("/");
  return html`
    <section class="as-diff" aria-label=${t("Modification de {file}", { file: entry.text })}>
      <header class="as-diff-head">
        <span class="as-diff-name">${entry.text}</span>
        <span class="as-diff-path">${parts.slice(0, -1).join("/")}</span>
        <${Counts} add=${entry.add} del=${entry.del} />
      </header>
      ${diff === undefined ? html`<p class="as-diff-note">${t("Chargement…")}</p>`
        : diff === null ? html`<p class="as-diff-note">${t("Ce détail n'est plus disponible.")}</p>`
        : html`<div class="as-code">
            ${lines.slice(0, MAX_SHOWN).map((l, i) => html`
              <div key=${i} class=${`as-line ${l.kind}`}><span class="as-n">${l.n}</span><span class="as-src">${l.text || " "}</span></div>`)}
            ${(lines.length > MAX_SHOWN || diff.truncated) && html`<p class="as-diff-note">${t("La suite est trop longue pour s'afficher ici.")}</p>`}
          </div>`}
    </section>`;
}

/** Détail d'une session: où elle en est, ce qu'elle demande, ses fichiers modifiés en direct et ses étapes. */
function SessionSheet({ agent, id }) {
  const [picked, setPicked] = hooks.useState(null);
  const s = (state.value.agents?.sessions ?? []).find((x) => x.agent === agent && x.id === id);
  if (!s) return html`<div class="sheet-body"><h2 class="sheet-title">${t("Cette session est terminée")}</h2></div>`;
  const log = [...(s.log ?? [])].reverse();
  const changes = log.filter((e) => e.diff);
  // sans choix, la vue suit la dernière modification
  const shown = changes.find((e) => e.diff === picked) ?? changes[0];
  const files = new Set(changes.map((e) => e.file)).size;
  const added = changes.reduce((n, e) => n + e.add, 0), removed = changes.reduce((n, e) => n + e.del, 0);
  return html`
    <div class="sheet-body as">
      <header class="as-head">
        <h2 class="sheet-title">${s.project}</h2>
        <p class="as-sub">
          <span class=${`as-dot ${s.status}`} />${status(s)}
          ${changes.length > 0 && html`<span class="as-total">${t(files > 1 ? "{n} fichiers" : "{n} fichier", { n: files })} <${Counts} add=${added} del=${removed} /></span>`}
        </p>
      </header>
      ${s.approvals?.length ? s.approvals.map((id) => html`<${Approval} key=${id} id=${id} expanded />`) : ATTENTION.includes(s.status) && html`
        <div class="as-ask">
          <span class="as-ask-title">${t(s.status === "approval" ? "Permission demandée" : s.status === "waiting" ? "Une réponse est attendue" : "La session s'est arrêtée")}</span>
          ${s.detail && html`<code class="as-ask-detail">${s.detail}</code>`}
          <span class="as-ask-how">${t("Réponds dans {who} sur le PC.", { who: NAMES[s.agent] })}</span>
        </div>`}
      <div class=${`as-body${shown ? " split" : ""}`}>
        <ol class="as-log" aria-label=${t("Dernières étapes")}>
          ${log.length ? log.map((e, i) => e.diff ? html`
            <li key=${e.diff} class="edit">
              <button class=${`as-edit${e === shown ? " on" : ""}`} aria-pressed=${e === shown} onClick=${() => setPicked(e.diff)}>
                <span class="as-edit-main">
                  <span class="as-edit-name">${e.text}</span>
                  <span class="as-time">${hour(e.t)}</span>
                </span>
                <${Counts} add=${e.add} del=${e.del} />
                <${Blocks} add=${e.add} del=${e.del} />
              </button>
            </li>` : html`
            <li key=${e.t + "-" + i} class=${`step ${e.status}`}>
              <span class="as-time">${hour(e.t)}</span><span class="as-text">${e.text}</span>
            </li>`)
            : html`<li class="step"><span class="as-text">${t("Pas encore d'étape enregistrée pour cette session.")}</span></li>`}
        </ol>
        ${shown && html`<${DiffView} entry=${shown} />`}
      </div>
    </div>`;
}

function Sessions({ w }) {
  const all = state.value.agents?.sessions ?? [];
  const sessions = w.only && w.only !== "all" ? all.filter((s) => s.agent === w.only) : all;
  if (!sessions.length) {
    return html`<${Empty} icon="bot" title=${t("Aucune session en cours")} hint=${t("Les sessions de tes agents apparaîtront ici.")} />`;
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

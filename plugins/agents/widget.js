// Sessions des agents IA, détail d'une session en grand, et niveaux d'usage.
const { html, hooks, state, editing, registerWidget, Icon, openSheet, closeSheet, Approval, t, locale, Empty } = window.DashHub;

// traduits au rendu: la langue arrive après le chargement
const STATUS = {
  approval: "{who} attend une permission",
  waiting: "{who} attend ta réponse",
  error: "{who} s'est arrêté sur une erreur",
  working: "{who} travaille",
  done: "{who} a terminé",
  idle: "{who} au repos",
  ended: "Session de {who} terminée",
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

const askTitle = (s) => s.approvals?.length || s.status === "approval" ? "Permission demandée"
  : s.status === "waiting" ? "Une réponse est attendue" : "La session s'est arrêtée";
const askIcon = (s) => s.status === "error" ? "alert" : s.status === "waiting" ? "chat" : "lock";

/** Ce que la session attend de toi: la demande de permission avec ses boutons, ou une question à régler sur le PC. */
function AskPane({ s }) {
  const [first, ...others] = s.approvals ?? [];
  return html`
    <section class="as-pane as-ask">
      <header class="as-ask-head">
        <${Icon} name=${askIcon(s)} size=${22} />
        <span class="as-ask-title">${t(askTitle(s))}</span>
        ${others.length > 0 && html`<span class="as-ask-more">${t("+{n} autres", { n: others.length })}</span>`}
      </header>
      ${first ? html`<${Approval} key=${first} id=${first} expanded />` : html`
        <div class="as-ask-body">
          ${s.detail && html`<code class="as-ask-detail">${s.detail}</code>`}
          <span class="as-ask-how">${t("Réponds dans {who} sur le PC.", { who: NAMES[s.agent] })}</span>
        </div>`}
    </section>`;
}

function EmptyPane({ s }) {
  const who = NAMES[s.agent];
  return html`
    <section class="as-pane as-empty">
      ${s.status === "working"
        ? html`<${Empty} icon="branch" title=${t("Aucun fichier modifié pour l'instant")}
            hint=${t("Chaque fichier que {who} modifie s'affiche ici, avec ses lignes ajoutées et retirées.", { who })} />`
        : html`<${Empty} icon="folder" title=${t("Aucun fichier modifié")}
            hint=${t(s.status === "ended" ? "{who} n'a modifié aucun fichier dans cette session."
              : "{who} n'a encore rien modifié dans cette session.", { who })} />`}
    </section>`;
}

/** Détail d'une session: ses étapes à gauche, à droite la demande en attente, le diff choisi ou un état calme. */
function SessionSheet({ agent, id }) {
  const [picked, setPicked] = hooks.useState(null);
  const s = (state.value.agents?.sessions ?? []).find((x) => x.agent === agent && x.id === id);
  const request = s?.approvals?.[0];
  hooks.useEffect(() => { if (request) setPicked(null); }, [request]); // une nouvelle demande passe devant le diff
  hooks.useEffect(() => { // la session est finie: la vue n'a plus rien à montrer
    if (s) return;
    const timer = setTimeout(closeSheet, 1500);
    return () => clearTimeout(timer);
  }, [!s]);
  if (!s) return html`<div class="sheet-body"><${Empty} icon="check" title=${t("Cette session est terminée")} /></div>`;
  const log = [...(s.log ?? [])].reverse();
  const changes = log.filter((e) => e.diff);
  const asking = Boolean(request) || ATTENTION.includes(s.status);
  // sans choix, la vue suit la dernière modification, sauf quand la session attend quelque chose
  const shown = changes.find((e) => e.diff === picked) ?? (asking ? null : changes[0]);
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
      <div class="as-body">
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
            : html`<li class="as-log-empty">${t("Pas encore d'étape enregistrée pour cette session.")}</li>`}
        </ol>
        <div class="as-side">
          ${asking && shown && html`
            <button class="as-back" onClick=${() => setPicked(null)}>
              <${Icon} name=${askIcon(s)} size=${20} /><span>${t(askTitle(s))}</span><span class="as-back-go">${t("Voir")}</span>
            </button>`}
          ${shown ? html`<${DiffView} entry=${shown} />` : asking ? html`<${AskPane} s=${s} />` : html`<${EmptyPane} s=${s} />`}
        </div>
      </div>
    </div>`;
}

function Sessions({ w }) {
  const all = state.value.agents?.sessions ?? [];
  const sessions = w.only && w.only !== "all" ? all.filter((s) => s.agent === w.only) : all;
  if (!sessions.length) {
    return html`<${Empty} icon="bot" title=${t("Aucune session en cours")} hint=${t("Les sessions de tes agents apparaîtront ici.")} />`;
  }
  return html`<ul class="ag">${sessions.map((s) => html`<${SessionRow} key=${s.agent + s.id} s=${s} w=${w} />`)}</ul>`;
}

function dismiss(s) {
  return fetch("/p/agents/dismiss", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agent: s.agent, id: s.id }),
  }).catch(() => {});
}

/** Une session de la liste. Un glissé vers la gauche ou la croix la retire, un glissé vers la droite reste celui des pages. */
function SessionRow({ s, w }) {
  const [dx, setDx] = hooks.useState(0);
  const [leaving, setLeaving] = hooks.useState(false);
  const drag = hooks.useRef(null);
  const remove = () => {
    if (editing.value) return;
    setLeaving(true);
    setTimeout(() => dismiss(s), 200);
  };
  const down = (e) => { if (!editing.value) drag.current = { x: e.clientX, y: e.clientY, on: false, dx: 0 }; };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const x = e.clientX - d.x, y = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(y) > 12 && Math.abs(y) > Math.abs(x)) drag.current = null; // défilement de la liste
      if (x > -10 || Math.abs(x) < Math.abs(y) * 1.5) return;
      d.on = true;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    }
    e.stopPropagation(); // la page ne suit pas ce glissé
    d.dx = Math.min(0, x);
    setDx(d.dx);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    if (d.dx < -90) remove();
    else setDx(0);
  };
  return html`
    <li class=${`${s.status}${leaving ? " leaving" : ""}${dx ? " dragging" : ""}`} style=${dx ? { transform: `translateX(${dx}px)` } : undefined}
      onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { drag.current = null; setDx(0); }}>
      <button class=${`ag-item ${s.status}`} disabled=${w.expand === false}
        onClick=${() => !editing.value && !dx && openSheet(SessionSheet, { agent: s.agent, id: s.id })}>
        <span class="ag-dot" />
        <span class="ag-main">
          <span class="ag-project">${s.project}</span>
          <span class="ag-status">${status(s)}${s.detail ? `, ${s.detail}` : ""}</span>
        </span>
      </button>
      <button class="ag-x" aria-label=${t("Retirer {project} de la liste", { project: s.project })} onClick=${remove}>
        <${Icon} name="x" size=${18} />
      </button>
      ${s.approvals?.map((id) => html`<${Approval} key=${id} id=${id} />`)}
    </li>`;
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

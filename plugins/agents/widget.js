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
  const [talk, setTalk] = hooks.useState(null); // the sub-agent whose conversation is open
  const s = (state.value.agents?.sessions ?? []).find((x) => x.agent === agent && x.id === id);
  const request = s?.approvals?.[0];
  hooks.useEffect(() => { if (request) { setPicked(null); setTalk(null); } }, [request]); // une nouvelle demande passe devant le reste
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
        <h2 class="sheet-title">${s.title || s.project}</h2>
        <p class="as-sub">
          <span class=${`as-dot ${s.status}`} />${status(s)}
          ${s.title && html`<span class="as-project"><${Icon} name="folder" size=${14} />${s.project}</span>`}
          ${changes.length > 0 && html`<span class="as-total">${t(files > 1 ? "{n} fichiers" : "{n} fichier", { n: files })} <${Counts} add=${added} del=${removed} /></span>`}
        </p>
      </header>
      <${SubAgents} subs=${s.subagents} open=${talk} onOpen=${(sub) => setTalk(talk === sub ? null : sub)} />
      <div class="as-body">
        <ol class="as-log" aria-label=${t("Dernières étapes")}>
          ${log.length ? log.map((e, i) => e.diff ? html`
            <li key=${e.diff} class="edit">
              <button class=${`as-edit${e === shown && !talk ? " on" : ""}`} aria-pressed=${e === shown && !talk} onClick=${() => { setPicked(e.diff); setTalk(null); }}>
                <span class="as-edit-main">
                  <span class="as-edit-name">${e.text}</span>
                  ${e.by && html`<span class="as-by">${e.by}</span>`}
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
          ${asking && (shown || talk) && html`
            <button class="as-back" onClick=${() => { setPicked(null); setTalk(null); }}>
              <${Icon} name=${askIcon(s)} size=${20} /><span>${t(askTitle(s))}</span><span class="as-back-go">${t("Voir")}</span>
            </button>`}
          ${talk && s.subagents?.[talk] ? html`<${SubTalk} s=${s} sub=${talk} onClose=${() => setTalk(null)} />`
            : shown ? html`<${DiffView} entry=${shown} />` : asking ? html`<${AskPane} s=${s} />` : html`<${EmptyPane} s=${s} />`}
        </div>
      </div>
    </div>`;
}

/** La conversation d'un sous-agent: sa consigne, ses réponses, ses outils. Relue toutes les 3 s tant qu'il travaille. */
function SubTalk({ s, sub, onClose }) {
  const x = s.subagents[sub];
  const [talk, setTalk] = hooks.useState(undefined);
  const end = hooks.useRef(null);
  const follow = hooks.useRef(true); // stays at the bottom unless the reader scrolled up
  hooks.useEffect(() => {
    let live = true;
    setTalk(undefined);
    follow.current = true;
    const load = () => fetch(`/p/agents/subagent?${new URLSearchParams({ agent: s.agent, id: s.id, sub })}`)
      .then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => live && setTalk(d));
    load();
    const timer = x.status === "working" ? setInterval(load, 3000) : null;
    return () => { live = false; if (timer) clearInterval(timer); };
  }, [sub, x.status]);
  hooks.useEffect(() => { if (follow.current) end.current?.scrollIntoView({ block: "end" }); }, [talk]);
  const scroll = (e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };
  return html`
    <section class="as-talk" aria-label=${t("Conversation de {name}", { name: x.name || x.type })}>
      <header class="as-diff-head">
        <span class=${`as-dot ${x.status}`} />
        <span class="as-diff-name">${x.name || x.type}</span>
        ${x.name && html`<span class="as-diff-path">${x.type}</span>`}
        <button class="as-talk-x" aria-label=${t("Fermer la conversation")} onClick=${onClose}><${Icon} name="x" size=${18} /></button>
      </header>
      ${talk === undefined ? html`<p class="as-diff-note">${t("Chargement…")}</p>`
        : !talk?.messages?.length ? html`<p class="as-diff-note">${t("Rien à lire pour l'instant dans cette conversation.")}</p>`
        : html`<ol class="as-talk-list" onScroll=${scroll}>
            ${talk.cut && html`<li class="as-talk-cut">${t("Le début de la conversation est trop long, seule la fin est affichée.")}</li>`}
            ${talk.messages.map((m, i) => m.role === "tool" ? html`
              <li key=${i} class="tool"><span class="as-talk-tool">${m.name}</span><span class="as-talk-arg">${m.text}</span></li>`
              : m.role === "result" ? html`<li key=${i} class=${`result${m.error ? " error" : ""}`}>${m.text || t("(sans sortie)")}</li>`
              : html`<li key=${i} class=${m.role}>${m.text}</li>`)}
            <li ref=${end} class="as-talk-end" aria-hidden="true" />
          </ol>`}
    </section>`;
}

const running = (s) => Object.values(s.subagents ?? {}).filter((x) => x.status === "working").length;

/** Les sous-agents d'une session, ceux qui travaillent d'abord. Rien n'est affiché tant que la session n'en a pas lancé. */
function SubAgents({ subs, open, onOpen }) {
  const list = Object.entries(subs ?? {})
    .sort(([, a], [, b]) => (a.status === "working" ? 0 : 1) - (b.status === "working" ? 0 : 1) || b.since - a.since);
  if (!list.length) return null;
  const busy = list.filter(([, x]) => x.status === "working").length;
  return html`
    <section class="as-subs" aria-label=${t("Sous-agents")}>
      <p class="as-subs-head">
        <${Icon} name="bot" size=${16} />
        <span>${busy ? t(busy > 1 ? "{n} sous-agents au travail" : "{n} sous-agent au travail", { n: busy }) : t("Sous-agents terminés")}</span>
      </p>
      <ul class="as-subs-list" data-noswipe>
        ${list.map(([id, x]) => html`
          <li key=${id}>
            <button class=${`as-sub-card ${x.status}${open === id ? " on" : ""}`} disabled=${!x.conv} aria-pressed=${open === id}
              onClick=${() => onOpen(id)}>
              <span class="as-sub-top">
                <span class=${`as-dot ${x.status}`} /><span class="as-sub-name">${x.name || x.type}</span>
                ${x.conv && html`<span class="as-sub-go"><${Icon} name="chat" size=${14} /></span>`}
              </span>
              <span class="as-sub-info">${x.name && x.type !== "Agent" ? x.type : ""}${x.name && x.type !== "Agent" && x.detail ? ", " : ""}${x.detail || (x.status === "working" ? t("Démarre…") : t("Terminé"))}</span>
            </button>
          </li>`)}
      </ul>
    </section>`;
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
          <span class="ag-project">${s.title || s.project}${running(s) > 0 && html`<span class="ag-subs"><${Icon} name="bot" size=${14} />${running(s)}</span>`}</span>
          <span class="ag-status">${s.title ? `${s.project} · ` : ""}${status(s)}${s.detail ? `, ${s.detail}` : ""}</span>
        </span>
      </button>
      <button class="ag-x" aria-label=${t("Retirer {project} de la liste", { project: s.title || s.project })} onClick=${remove}>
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
  const top = rows.reduce((a, b) => (b.pct > a.pct ? b : a));
  const resets = a.codex?.resets?.length ?? 0;
  const open = () => !editing.value && openSheet(UsageSheet);
  // a div, not a button: the list scrolls when the tile is too small for it
  return html`
    <div class="au" role="button" tabIndex="0" aria-label=${t("Ouvrir l'usage des agents")} onClick=${open}
      onKeyDown=${(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}>
      <span class=${`au-top${top.pct >= 80 ? " high" : ""}`} aria-hidden="true">
        <b>${top.pct}<small> %</small></b><span>${top.label}</span>
      </span>
      ${rows.map((r) => html`
        <div key=${r.label} class=${`au-row${r.pct >= 80 ? " high" : ""}`}>
          <span class="au-label">${r.label}</span>
          <span class="au-pct">${r.pct} %</span>
          <span class="au-track"><span class="au-fill" style=${{ width: `${Math.min(100, r.pct)}%` }} /></span>
          <span class="au-note">${r.note}</span>
        </div>`)}
      ${resets > 0 && html`
        <span class="au-resets"><${Icon} name="repeat" size=${16} /><span class="long">${t(resets > 1 ? "{n} resets Codex en réserve" : "{n} reset Codex en réserve", { n: resets })}</span><span class="short">${t(resets > 1 ? "{n} resets" : "{n} reset", { n: resets })}</span></span>`}
    </div>`;
}

// fenêtres connues d'abord, dans cet ordre; une autre fenêtre envoyée par l'agent garde son nom
const WINDOW_NAMES = { five_hour: "5 heures", seven_day: "7 jours", seven_day_opus: "7 jours, Opus", seven_day_sonnet: "7 jours, Sonnet", spend_limit: "Usage supplémentaire" };
const windowsOf = (usage) => Object.entries(usage ?? {})
  .filter(([, w]) => w && typeof w.pct === "number")
  .sort(([a], [b]) => (Object.keys(WINDOW_NAMES).indexOf(a) + 1 || 99) - (Object.keys(WINDOW_NAMES).indexOf(b) + 1 || 99));
const at = (resetsAt) => new Date(resetsAt * 1000).toLocaleString(locale(), resetsAt * 1000 - Date.now() > 20 * 3600e3
  ? { weekday: "short", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" });

const day = (seconds) => new Date(seconds * 1000).toLocaleDateString(locale(), { day: "numeric", month: "long" });
const OUTCOMES = {
  nothingToReset: "Rien à remettre à zéro pour l'instant. Le reset reste en réserve.",
  noCredit: "Ce reset n'est plus disponible.",
  alreadyRedeemed: "Ce reset a déjà été utilisé.",
};

/** Les resets de quota que Codex garde sur le compte. Un reset utilisé remet les deux fenêtres à zéro, puis la vue se ferme. */
function Resets({ resets, reading, failed }) {
  const [confirming, setConfirming] = hooks.useState(null);
  const [busy, setBusy] = hooks.useState(false);
  const [note, setNote] = hooks.useState("");
  async function use(credit) {
    setBusy(true);
    setNote("");
    try {
      const r = await fetch("/p/agents/codex-reset", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credit }),
      });
      const body = await r.json().catch(() => ({}));
      if (body.outcome === "reset") return closeSheet();
      setNote(t(OUTCOMES[body.outcome] ?? "Codex n'a pas pu utiliser ce reset. Réessaie dans un moment."));
    } catch {
      setNote(t("Codex n'a pas pu utiliser ce reset. Réessaie dans un moment."));
    }
    setBusy(false);
    setConfirming(null);
  }
  return html`
    <div class="us-resets">
      <p class="us-resets-head">
        <${Icon} name="repeat" size=${18} /><span>${t("Resets en réserve")}</span>
        ${resets && html`<b>${resets.length}</b>`}
      </p>
      ${!resets ? html`<p class="us-quiet">${failed ? t("Codex n'a pas répondu. Les resets s'afficheront à la prochaine ouverture.") : t("Lecture des resets…")}</p>`
        : !resets.length ? html`<p class="us-quiet">${t("Aucun reset en réserve pour l'instant.")}</p>`
        : resets.map((c) => html`
          <div key=${c.id} class=${`us-credit${confirming === c.id ? " on" : ""}`}>
            ${confirming === c.id ? html`
              <p class="us-confirm">${t("Utiliser ce reset ? Les limites de 5 heures et de la semaine de Codex reviennent à zéro, et ce reset sera consommé.")}</p>
              <div class="us-actions">
                <button class="us-btn" disabled=${busy} onClick=${() => setConfirming(null)}>${t("Annuler")}</button>
                <button class="us-btn primary" disabled=${busy} onClick=${() => use(c.id)}>${busy ? t("Utilisation…") : t("Utiliser")}</button>
              </div>` : html`
              <span class="us-credit-main">
                <span class="us-credit-title">${c.title || t("Reset complet")}</span>
                ${c.expires && html`<span class="us-quiet">${t("expire le {date}", { date: day(c.expires) })}</span>`}
              </span>
              <button class="us-btn" disabled=${reading} onClick=${() => { setNote(""); setConfirming(c.id); }}>${t("Utiliser")}</button>`}
          </div>`)}
      ${note && html`<p class="us-note" role="status">${note}</p>`}
    </div>`;
}

/** Une carte par agent: chaque fenêtre avec son niveau et son retour, l'offre, les crédits, et pour Codex les resets en réserve. */
function UsageCard({ agent, usage, now, reading, failed }) {
  const name = NAMES[agent];
  const credits = usage.credits;
  return html`
    <section class="us-card" aria-label=${name}>
      <header class="us-head">
        <span class="us-name">${name}</span>
        ${usage.plan && html`<span class="us-plan">${usage.plan[0].toUpperCase() + usage.plan.slice(1)}</span>`}
      </header>
      <div class="us-windows">
        ${windowsOf(usage).map(([key, w]) => html`
          <div key=${key} class=${`us-window${w.pct >= 80 ? " high" : ""}`}>
            <span class="us-label">${t(WINDOW_NAMES[key] ?? key.replace(/_/g, " "))}</span>
            <span class="us-pct">${w.pct}<small> %</small></span>
            <span class="us-track"><span class="us-fill" style=${{ width: `${Math.min(100, w.pct)}%` }} /></span>
            <span class="us-reset">${when(w.resets_at, now)}<span class="us-at">${t("à {time}", { time: at(w.resets_at) })}</span></span>
          </div>`)}
      </div>
      ${credits && html`<p class="us-credits"><span>${t("Crédits")}</span><b>${credits.unlimited ? t("Illimités") : credits.balance}</b></p>`}
      ${agent === "codex" && html`<${Resets} resets=${usage.resets ?? (reading || failed ? null : [])} reading=${reading} failed=${failed} />`}
    </section>`;
}

function UsageSheet() {
  const a = state.value.agents ?? {};
  const [reading, setReading] = hooks.useState(true);
  const [failed, setFailed] = hooks.useState(false);
  const [now, setNow] = hooks.useState(Date.now());
  hooks.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    // levels and resets straight from Codex, once per opening: the answer lands in the shared state
    fetch("/p/agents/codex-limits").then((r) => setFailed(!r.ok), () => setFailed(true)).finally(() => setReading(false));
    return () => clearInterval(id);
  }, []);
  const agents = ["claude", "codex"].filter((agent) => windowsOf(a[agent]).length || (agent === "codex" && a.codex?.resets));
  return html`
    <div class="sheet-body us">
      <h2 class="sheet-title">${t("Usage des agents")}</h2>
      <p class="sheet-sub">${t("Les quotas reviennent à zéro tout seuls, à l'heure indiquée par chaque agent.")}</p>
      ${agents.length ? html`
        <div class="us-grid">
          ${agents.map((agent) => html`<${UsageCard} key=${agent} agent=${agent} usage=${a[agent]} now=${now} reading=${reading} failed=${failed} />`)}
        </div>`
        : reading ? html`<${Empty} icon="battery" title=${t("Lecture de l'usage…")} />`
        : html`<${Empty} icon="battery" title=${t("Usage pas encore connu")} hint=${t("Il s'affichera après ton prochain message à Claude ou à Codex.")} />`}
    </div>`;
}

registerWidget("agents.sessions", Sessions);
registerWidget("agents.usage", Usage);

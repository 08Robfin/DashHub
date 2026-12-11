const { html, state, editing, registerWidget, run, Key, Icon, Empty, openSheet, t, locale, now } = window.DashHub;

const slack = () => state.value.slack;

function when(ts) {
  const d = new Date(ts * 1000);
  const today = new Date(now() * 1000).toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(locale(), { day: "numeric", month: "short" });
}

const shown = (w) => (slack()?.recent ?? []).filter((m) => w.dms !== false || m.kind === "mention");

function Row({ w, m }) {
  const open = m.permalink && !editing.value;
  const label = m.channel === m.author
    ? t("slack.message_from", { author: m.author })
    : t("slack.author_in_channel", { author: m.author, channel: m.channel });
  return html`
    <li>
      <button class=${`slack-row${m.unread ? " unread" : ""}`} disabled=${!m.permalink} aria-label=${label}
        onClick=${() => open && run(w, "slack.open_message", { id: m.id })}>
        <span class="slack-dot" aria-hidden="true"><${Icon} name=${m.kind === "dm" ? "send" : "chat"} size=${14} /></span>
        <span class="slack-author">${m.author}</span>
        ${m.channel !== m.author && html`<span class="slack-where">${m.channel}</span>`}
        <span class="slack-time">${when(m.ts)}</span>
        ${w.text !== false && m.text && html`<span class="slack-text">${m.text}</span>`}
      </button>
    </li>`;
}

function Counts({ s, w }) {
  return html`
    <div class="slack-counts">
      <span class=${`slack-count${s.mentions ? " on" : ""}`}>
        <b>${s.mentions}</b><span class="slack-word">${t(s.mentions === 1 ? "slack.mention_one" : "slack.mention_many")}</span>
      </span>
      ${w.dms !== false && html`
        <span class=${`slack-count${s.unread_dms ? " on" : ""}`}>
          <b>${s.unread_dms}</b><span class="slack-word">${t(s.unread_dms === 1 ? "slack.message_one" : "slack.message_many")}</span>
        </span>`}
    </div>`;
}

function Rows({ w }) {
  const items = shown(w);
  if (!items.length) return html`<${Empty} icon="check" title=${t("slack.nothing_yet")} hint=${t("slack.nothing_yet_hint")} />`;
  return html`<ul class="slack-list">${items.map((m) => html`<${Row} key=${m.id} w=${w} m=${m} />`)}</ul>`;
}

function Sheet({ w }) {
  const s = slack();
  return html`
    <div class="sheet-body slack-sheet">
      <h2 class="sheet-title">${t("slack.name")}</h2>
      ${s?.connected ? html`<${Counts} s=${s} w=${w} /><div class="slack-body"><${Rows} w=${w} /></div>` : html`<p class="sheet-sub">${t("slack.not_connected")}</p>`}
    </div>`;
}

function Mentions({ w }) {
  const s = slack();
  if (!s?.connected) return html`<${Empty} icon="chat" title=${t("slack.not_connected")} hint=${t("slack.not_connected_hint")} />`;
  if (w.w <= 2 || w.h <= 2) {
    const total = s.mentions + (w.dms !== false ? s.unread_dms : 0);
    return html`
      <${Key} class="slack-compact" active=${total > 0} label=${t("slack.open_the_list")} onPress=${() => openSheet(Sheet, { w })}>
        <${Icon} name="chat" size=${22} />
        <${Counts} s=${s} w=${w} />
        <b class="slack-total">${total}</b>
      <//>`;
  }
  return html`
    <div class="slack">
      <${Counts} s=${s} w=${w} />
      <div class="slack-body"><${Rows} w=${w} /></div>
    </div>`;
}

registerWidget("slack.mentions", Mentions);

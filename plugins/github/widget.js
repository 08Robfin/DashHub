const { html, state, editing, registerWidget, run, Key, Icon, Empty, openSheet, t, locale } = window.DashHub;

const github = () => state.value.github;

const REVIEW = { approved: "github.review_approved", changes: "github.review_changes", required: "github.review_required" };
const CI = { success: "github.ci_success", failure: "github.ci_failure", pending: "github.ci_pending", none: "github.ci_none" };

const count = (n) => (n == null ? "–" : n.toLocaleString(locale()));

function Row({ w, p, mine }) {
  const open = p.url && !editing.value;
  const badge = p.draft ? "github.draft" : mine ? REVIEW[p.review] : null;
  const label = t("github.pr_label", {
    title: p.title, repo: p.repo, number: p.number,
    state: [mine ? t(CI[p.ci] ?? CI.none) : null, badge ? t(badge) : null].filter(Boolean).join(", "),
  });
  return html`
    <li>
      <button class="github-row" disabled=${!p.url} aria-label=${label} onClick=${() => open && run(w, "github.open_pr", { id: p.id })}>
        ${mine ? html`<i class=${`github-dot github-${p.ci}`} aria-hidden="true"></i>` : html`<${Icon} name="eye" size=${14} />`}
        <span class="github-title">${p.title}</span>
        ${badge && html`<span class=${`github-badge github-${p.draft ? "draft" : p.review}`}>${t(badge)}</span>`}
        ${w.repo !== false && html`
          <span class="github-where">${p.repo} #${p.number}${!mine && p.author ? " · " + p.author : ""}</span>`}
      </button>
    </li>`;
}

function Section({ w, title, items, total, mine }) {
  const shown = w.drafts === false ? items.filter((p) => !p.draft) : items;
  return html`
    <section class="github-section">
      <h3 class="github-head">${title}<span>${count(total)}</span></h3>
      ${shown.length
        ? html`<ul>${shown.map((p) => html`<${Row} key=${p.id} w=${w} p=${p} mine=${mine} />`)}</ul>`
        : html`<p class="github-none">${t(mine ? "github.nothing_open" : "github.nothing_to_review")}</p>`}
    </section>`;
}

function Lists({ w }) {
  const s = github();
  const show = w.show || "both";
  return html`
    <div class="github-list">
      ${show !== "review" && html`<${Section} w=${w} title=${t("github.section_mine")} items=${s.prs ?? []} total=${s.mine} mine=${true} />`}
      ${show !== "mine" && html`<${Section} w=${w} title=${t("github.section_review")} items=${s.review_requests ?? []} total=${s.to_review} />`}
    </div>`;
}

function Counts() {
  const s = github();
  const items = [
    ["alert", s.failing, "github.count_failing", s.failing ? " lit" : ""],
    ["eye", s.to_review, "github.count_review", s.to_review ? " lit" : ""],
    ["bell", s.unread, "github.count_unread", ""],
  ];
  return html`
    <div class="github-counts">
      ${items.filter(([, n]) => n != null).map(([icon, n, key, tone]) => html`
        <span key=${key} class=${`github-count${tone}`} title=${t(key)}>
          <${Icon} name=${icon} size=${14} /><b>${count(n)}${key === "github.count_unread" && s.unread_more ? "+" : ""}</b>
        </span>`)}
    </div>`;
}

function Sheet({ w }) {
  return html`
    <div class="sheet-body github-sheet">
      <h2 class="sheet-title">${t("github.name")}</h2>
      <div class="github-sheet-counts"><${Counts} /></div>
      <div class="github-body"><${Lists} w=${{ ...w, show: "both" }} /></div>
    </div>`;
}

function PullRequests({ w }) {
  const s = github();
  if (!s?.connected) return html`<${Empty} icon="branch" title=${t("github.not_connected")} hint=${t("github.not_connected_hint")} />`;
  if (w.w <= 2 || w.h <= 2) {
    return html`
      <${Key} class="github-compact" label=${t("github.open_the_list")} onPress=${() => openSheet(Sheet, { w })}>
        <${Icon} name="branch" size=${20} />
        <${Counts} />
      <//>`;
  }
  return html`
    <div class="github">
      <div class="github-top"><${Counts} /></div>
      <div class="github-body"><${Lists} w=${w} /></div>
    </div>`;
}

function repoKey(name) {
  const key = String(name || "").trim().replace(/^(?:https?:\/\/)?github\.com\//i, "")
    .replace(/\/+$/, "").replace(/\.git$/i, "").toLowerCase();
  return /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}\/(?!\.{1,2}$)[a-z0-9._-]{1,100}$/.test(key) ? key : "";
}

function Stars({ w }) {
  const repo = repoKey(w.repository);
  const defaults = github()?.star_defaults;
  const list = (github()?.stars ?? []).filter((item) => repo ? item.repo.toLowerCase() === repo
    : !w.repository && (!defaults || defaults.includes(item.repo.toLowerCase())));
  if (repo && !list.length) return html`<${Empty} icon="star" title=${repo} hint=${t("github.stars_waiting")} />`;
  if (!list.length) return html`<${Empty} icon="star" title=${t("github.no_stars")} hint=${t("github.repository_help")} />`;
  return html`
    <ul class="github-stars">
      ${list.map((r) => html`
        <li key=${r.repo} class="github-star">
          <span class="github-star-repo">${r.repo}</span>
          ${r.stars == null
            ? html`<span class="github-star-note">${t(r.error === "missing" ? "github.stars_missing" : "github.stars_waiting")}</span>`
            : html`
              <span class="github-star-count"><${Icon} name="star" size=${14} /><b>${count(r.stars)}</b></span>
              ${r.today != null && html`
                <span class=${`github-star-delta${r.today > 0 ? " up" : ""}`}>
                  ${t("github.stars_today", { n: (r.today > 0 ? "+" : "") + count(r.today) })}
                </span>`}`}
        </li>`)}
    </ul>`;
}

function Feed({ w }) {
  const name = w.feed || "actions";
  const repo = repoKey(w.repository);
  const data = github()?.repos?.[`${repo}/${name}`];
  const items = (data?.items ?? []).filter((r) => name !== "actions" || !w.active_only || r.status === "pending");
  items.sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));
  const title = t(`github.feed_${name}`);
  const hint = !repo ? t("github.repository_help") : !data ? t("github.stars_waiting")
    : data.error ? t("github.feed_unavailable") : t("github.feed_empty");
  return html`
    <div class="github-section github-feed">
      <h3 class="github-head">${title}<span title=${repo}>${repo}</span></h3>
      ${items.length ? html`<ul>${items.map((item) => html`
        <li key=${item.id}>
          <button type="button" class="github-row" disabled=${!item.url}
            onClick=${() => !editing.value && run(w, "github.open_item", { id: item.id })}>
            <i class=${`github-dot github-${item.status}`} aria-hidden="true"></i>
            <span class="github-title">${item.title}</span>
            ${name === "actions" && html`<span class="github-badge">${t(CI[item.status] ?? CI.none)}</span>`}
            ${item.detail && html`<span class="github-where">${item.detail}</span>`}
          </button>
        </li>` )}</ul>` : html`<p class="github-none">${hint}</p>`}
    </div>`;
}

function FeedSheet({ w }) {
  return html`<div class="sheet-body"><${Feed} w=${w} /></div>`;
}

function Repository({ w }) {
  return w.w <= 2 || w.h <= 2
    ? html`<${Key} label=${t("github.repository_widget")} onPress=${() => openSheet(FeedSheet, { w })}>
        <${Icon} name="branch" size=${22} /><span>${t(`github.feed_${w.feed || "actions"}`)}</span><//>`
    : html`<div class="github"><div class="github-list github-feed-tile"><${Feed} w=${w} /></div></div>`;
}

registerWidget("github.prs", PullRequests);
registerWidget("github.stars", Stars);
registerWidget("github.repository", Repository);

const { html, hooks, state, registerWidget, run, Icon, Empty, openSheet, closeSheet, t, locale, editing, useCoverGrid } = window.DashHub;

const games = () => state.value.games;
const BRANDS = ["steam", "epic", "gog", "xbox", "heroic", "lutris"];
const brand = (source, other) => (BRANDS.includes(source) ? source : other);
const cover = (id) => `/p/games/cover?id=${encodeURIComponent(id)}`;
const day = (ts) => new Date(ts * 1000).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

function Cover({ game, cls }) {
  return html`
    <span class=${`steam-cover ${game.fit === "logo" ? "logo" : ""} ${cls ?? ""}`} aria-hidden="true">
      ${game.fit === "logo" && html`<span class="steam-cover-mark">${(game.name || "?").slice(0, 1).toUpperCase()}</span>`}
      <span class="steam-cover-name">${game.name}</span>
      <img src=${cover(game.id)} alt="" loading="lazy" decoding="async" onError=${(e) => e.currentTarget.remove()}
        onLoad=${(e) => game.fit === "logo" && e.currentTarget.parentElement?.classList.toggle("logo", e.currentTarget.naturalHeight < e.currentTarget.naturalWidth * 1.2)} />
    </span>`;
}

const launch = (w, game) => !editing.value && run(w, "games.launch", { game: game.id });

function useDetails(id) {
  const [page, setPage] = hooks.useState({});
  hooks.useEffect(() => {
    const abort = new AbortController();
    fetch(`/p/games/details?${new URLSearchParams({ id, lang: locale().split("-")[0] })}`, { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : {}))
      .then((p) => setPage(p ?? {}), () => {});
    return () => abort.abort();
  }, [id]);
  return page;
}

// The cover drawn at 8×12 and stretched gives a soft blur: a CSS blur on a layer this large breaks in WebKitGTK.
function Backdrop({ id }) {
  const canvas = hooks.useRef(null);
  hooks.useEffect(() => {
    const img = new Image();
    img.onload = () => canvas.current?.getContext("2d").drawImage(img, 0, 0, 8, 12);
    img.src = cover(id);
  }, [id]);
  return html`<canvas class="steam-backdrop" width="8" height="12" ref=${canvas} aria-hidden="true" />`;
}

const playtime = (m) => m < 60
  ? t("games.n_minutes", { n: m })
  : t("games.n_hours", { n: (m / 60).toLocaleString(locale(), { maximumFractionDigits: m < 600 ? 1 : 0 }) });

function Stat({ icon, label, value, children }) {
  return html`
    <li class="steam-stat">
      <${Icon} name=${icon} size=${22} />
      <span><small>${label}</small><b>${value}</b>${children}</span>
    </li>`;
}

function Achievements({ a }) {
  return html`
    <section class="steam-ach">
      <h3>${t("games.achievements")} <span>${a.done}/${a.total}</span></h3>
      <ul>
        ${a.list.map((x, i) => html`
          <li key=${i} class=${x.done ? "" : "locked"}>
            ${x.image ? html`<img src=${x.image} alt="" loading="lazy" referrerpolicy="no-referrer" onError=${(e) => e.currentTarget.remove()} />` : html`<${Icon} name="trophy" size=${26} />`}
            <span><b data-fit="0.8">${x.name}</b><small>${x.text}</small></span>
          </li>`)}
      </ul>
    </section>`;
}

function GameSheet({ w, id, close }) {
  const s = games() ?? {};
  const page = useDetails(id);
  const game = (state.value.games_library ?? []).find((g) => g.id === id);
  if (!game) return html`<div class="sheet-body"><h2 class="sheet-title">${t("games.no_longer_installed")}</h2></div>`;
  const running = s.running_id === game.id;
  const ach = page.achievements;
  const meta = [page.released && t("games.released_on", { date: page.released }), page.developer && t("games.by_developer", { name: page.developer })].filter(Boolean);
  return html`
    <div class="sheet-body steam-game">
      <${Backdrop} key=${`b${game.id}`} id=${game.id} />
      <div class="steam-side">
        <${Cover} key=${game.id} game=${game} cls="steam-game-cover" />
        <ul class="steam-stats">
          <${Stat} icon="history" label=${t("games.last_played")}
            value=${running ? t("games.playing_now") : game.last ? day(game.last) : t("games.never_played")} />
          ${game.minutes > 0 && html`<${Stat} icon="clock" label=${t("games.play_time")} value=${playtime(game.minutes)} />`}
          ${ach && html`
            <${Stat} icon="trophy" label=${t("games.achievements")} value=${`${ach.done}/${ach.total}`}>
              <i class="steam-progress"><i style=${{ width: `${(ach.done / ach.total) * 100}%` }} /></i>
            <//>`}
          ${game.source && html`<${Stat} icon=${brand(game.source, "layers")} label=${t("games.source")} value=${t(`games.source_${game.source}`)} />`}
          ${game.size > 0 && html`<${Stat} icon="download" label=${t("games.size")} value=${t("games.n_gb", { n: game.size.toLocaleString(locale()) })} />`}
          ${game.state !== "ready" && html`<${Stat} icon="download" label=${t(`games.game_${game.state}`)} value=${game.progress != null ? `${Math.round(game.progress * 100)}%` : "…"} />`}
        </ul>
      </div>
      <div class="steam-game-text">
        <h2 class="sheet-title">${game.name}</h2>
        ${running
          ? html`<button class="steam-play steam-stop" onClick=${() => !editing.value && run(w, "games.stop", { game: game.id })}>
              <${Icon} name="stop" size=${26} />${t("games.stop")}
            </button>`
          : html`<button class="steam-play" onClick=${() => { launch(w, game); (close ?? closeSheet)(); }}>
              <${Icon} name="play" size=${26} />${t(game.source === "custom" ? "games.start" : "games.play")}
            </button>`}
        <div class="steam-about">
          ${(page.score || page.genres?.length > 0) && html`
            <ul class="steam-tags">
              ${page.score && html`<li class="steam-score">Metacritic ${page.score}</li>`}
              ${(page.genres ?? []).map((g) => html`<li key=${g}>${g}</li>`)}
            </ul>`}
          ${meta.length > 0 && html`<p class="steam-meta">${meta.join(" · ")}</p>`}
          ${page.text && html`<p>${page.text}</p>`}
          ${page.shots?.length > 0 && html`
            <div class="steam-shots" role="group" aria-label=${t("games.screenshots")}>
              ${page.shots.map((src) => html`
                <img key=${src} src=${src} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onError=${(e) => e.currentTarget.remove()} />`)}
            </div>`}
          ${ach?.list.length > 0 && html`<${Achievements} a=${ach} />`}
        </div>
      </div>
    </div>`;
}

// The same choice as games_of in plugin.py: the libraries a widget names, all of them when it names none.
function pick(w) {
  const all = state.value.games_library ?? [];
  const programsOnly = w.type === "games.programs";
  if (!programsOnly && !w.mine) {
    const picked = new Set((w.games ?? []).map((g) => String(g.value ?? g)));
    return all.filter((g) => (!picked.size || picked.has(String(g.id))) && (!w.launcher || g.source === w.launcher));
  }
  const chosen = new Set((w.libraries ?? []).map(String));
  const shown = new Set();
  for (const lib of state.value.games_libraries ?? []) {
    if (chosen.size && !chosen.has(lib.id)) continue;
    const own = new Set(lib.programs), hidden = new Set(lib.hidden);
    for (const g of all) if (!hidden.has(g.id) && (own.has(g.id) || (!programsOnly && lib.sources.includes(g.source)))) shown.add(g.id);
  }
  return all.filter((g) => shown.has(g.id));
}

function Library({ w }) {
  const s = games();
  const programs = w.type === "games.programs";
  const shown = pick(w).slice(0, Math.max(1, Number(w.count) || 12));
  const [grid, fit] = useCoverGrid(shown.length, { ratio: 1.5, min: 72, ideal: 120, scroll: w.layout === "shelf" ? "horizontal" : "vertical", cover: ".steam-cover" });
  if (!s) return html`<${Empty} icon="gamepad" title=${t("games.is_off")} hint=${t("games.turn_it_on_in_extensions")} />`;
  if (programs && !shown.length) return html`<${Empty} icon="app" title=${t("games.no_programs_yet")} hint=${t("games.add_programs_in_settings")} />`;
  if (w.mine && !shown.length) return html`<${Empty} icon="gamepad" title=${t("games.nothing_in_these_libraries")} hint=${t("games.add_games_in_settings")} />`;
  if (!shown.length) return html`<${Empty} icon=${brand(w.launcher, "gamepad")} title=${w.launcher ? t("games.none_from", { name: t(`games.source_${w.launcher}`) }) : t("games.no_games_installed")} />`;
  const tap = (g) => {
    if (editing.value || w.tap === "none") return;
    if (w.tap === "launch") launch(w, g);
    else openSheet(GameSheet, { w, id: g.id });
  };
  return html`
    <div class=${`steam-grid${w.names ? " names" : ""}`} ref=${grid} style=${fit} role="group" aria-label=${t(programs ? "games.program_library" : "games.library")}>
      ${shown.map((g) => html`
        <button key=${g.id} class=${`steam-card${s.running_id === g.id ? " on" : ""}`} aria-label=${g.name}
          aria-disabled=${w.tap === "none"} onClick=${() => tap(g)}>
          <${Cover} game=${g} />
          ${g.state !== "ready" && html`
            <span class="steam-badge" title=${t(`games.game_${g.state}`)}><${Icon} name="download" size=${14} /></span>
            ${g.progress != null && html`<span class="steam-bar"><i style=${{ width: `${g.progress * 100}%` }} /></span>`}`}
          ${w.names && html`<span class="steam-card-name" data-fit="0.8">${g.name}</span>`}
        </button>`)}
    </div>`;
}

function Avatar({ f }) {
  return html`
    <span class=${`steam-avatar ${f.state}`} aria-hidden="true">
      <span>${(f.name || "?").slice(0, 1).toUpperCase()}</span>
      ${f.avatar && html`<img src=${`/p/steam/avatar?id=${f.id}`} alt="" loading="lazy" onError=${(e) => e.currentTarget.remove()} />`}
    </span>`;
}

function Friends({ w }) {
  const s = state.value.steam;
  if (!s) return html`<${Empty} icon="group" title=${t("steam.steam_is_off")} hint=${t("steam.turn_it_on_in_extensions")} />`;
  if (!s.api) return html`<${Empty} icon="group" title=${t("steam.friends_need_a_key")} hint=${t("steam.see_extensions")} />`;
  if (!s.connected) return html`<${Empty} icon="group" title=${t("steam.friends_unavailable")} hint=${t("steam.see_extensions")} />`;
  const all = state.value.steam_friends ?? [];
  const shown = w.offline ? all : all.filter((f) => f.state !== "offline");
  if (!shown.length) return html`<${Empty} icon="group" title=${t("steam.no_friends_online")} />`;
  return html`
    <div class="steam-friends">
      <h3 class="steam-friends-title">${t("steam.n_online", { n: s.friends_online })}</h3>
      <ul>
        ${shown.map((f) => html`
          <li key=${f.id} class=${`steam-friend ${f.state}`}>
            <${Avatar} f=${f} />
            <span class="steam-friend-text">
              <b>${f.name}</b>
              <small data-fit="0.8">${f.game ?? t(`steam.state_${f.state}`)}</small>
            </span>
          </li>`)}
      </ul>
    </div>`;
}

registerWidget("games.library", Library);
registerWidget("games.programs", Library);
registerWidget("steam.friends", Friends);

// Discord: salon vocal (qui est là, qui parle), réglages par personne, messages de plusieurs salons avec images et aperçus de liens.
const { html, hooks, state, editing, registerWidget, Icon, run, openSheet, t, locale, Empty } = window.DashHub;

// état de la connexion: un titre, et ce qu'il faut faire
const MESSAGES = {
  no_app: ["Discord n'est pas relié", "Relie-le depuis l'éditeur sur le PC, bouton Extensions."],
  connecting: ["Connexion à Discord…", ""],
  need_auth: ["Discord attend ton accord", "Accepte la demande dans la fenêtre ouverte sur le PC."],
  closed: ["Discord est fermé", "DashHub s'y reliera dès qu'il sera ouvert."],
  error: ["Discord ne répond pas", "Vérifie qu'il est lancé sur le PC."],
};

const empty = ([title, hint]) => html`<${Empty} icon="discord" title=${t(title)} hint=${hint && t(hint)} />`;

function Avatar({ m, size = 32 }) {
  const style = { width: `${size}px`, height: `${size}px` };
  return m.avatar
    ? html`<img class="dv-avatar" style=${style} src=${m.avatar} alt="" />`
    : html`<span class="dv-avatar dv-initial" style=${style}>${(m.name || "?").slice(0, 1).toUpperCase()}</span>`;
}

/** Réglette large, à glisser au doigt. snap: une valeur qui accroche. */
function Level({ value, max, snap, label, onSet }) {
  const [drag, setDrag] = hooks.useState(null);
  const shown = drag ?? value;
  const at = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const v = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * max);
    return snap !== undefined && Math.abs(v - snap) <= max * 0.03 ? snap : v; // le volume normal accroche, pour le retrouver sans viser
  };
  return html`
    <div class="dm-row"><span class="dm-label">${label}</span><span class="dm-value">${shown} %</span></div>
    <div class="dm-slider" role="slider" aria-label=${label} aria-valuemin="0" aria-valuemax=${max} aria-valuenow=${shown}
      onPointerDown=${(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag(at(e)); }}
      onPointerMove=${(e) => drag !== null && setDrag(at(e))}
      onPointerUp=${(e) => { if (drag === null) return; onSet(at(e)); setTimeout(() => setDrag(null), 700); }}
      onPointerCancel=${() => setDrag(null)}>
      <span class="dm-fill" style=${{ width: `${(shown / max) * 100}%` }} />
      ${snap !== undefined && html`<span class="dm-mark" style=${{ left: `${(snap / max) * 100}%` }} />`}
    </div>`;
}

const Toggle = ({ on, icon, iconOn, label, onClick }) => html`
  <button class=${`dm-mute${on ? " on" : ""}`} aria-pressed=${on} onClick=${onClick}>
    <${Icon} name=${on ? iconOn : icon} size=${24} />${label}
  </button>`;

/** Une personne du salon. Pour soi: micro, sourdine et volumes. Pour les autres: leur volume et les couper pour soi. */
function MemberSheet({ w, id }) {
  const d = state.value.discord ?? {};
  const m = (d.members ?? []).find((x) => x.id === id);
  if (!m) return html`<div class="sheet-body"><h2 class="sheet-title">${t("Cette personne a quitté le salon")}</h2></div>`;
  const self = m.id === d.user_id;
  return html`
    <div class="sheet-body dm">
      <div class="dm-head">
        <${Avatar} m=${m} size=${72} />
        <div>
          <h2 class="sheet-title">${m.name}</h2>
          <p class="dm-state">${t(m.deaf ? "En sourdine" : m.mute ? "Micro coupé" : m.speaking ? "Parle" : "Dans le salon")}</p>
        </div>
      </div>
      ${self
        ? html`
          <div class="dm-pair">
            <${Toggle} on=${d.mute} icon="mic" iconOn="mic-off" label=${t(d.mute ? "Micro coupé" : "Couper mon micro")} onClick=${() => run(w, "discord.mute")} />
            <${Toggle} on=${d.deaf} icon="headphones" iconOn="headphones-off" label=${t(d.deaf ? "En sourdine" : "Me mettre en sourdine")} onClick=${() => run(w, "discord.deafen")} />
          </div>
          <${Level} label=${t("Volume de mon micro")} value=${d.input ?? 100} max=${100} onSet=${(v) => run(w, "discord.set_volume", { side: "input", value: v })} />
          <${Level} label=${t("Volume de ce que j'entends")} value=${d.output ?? 100} max=${100} onSet=${(v) => run(w, "discord.set_volume", { side: "output", value: v })} />`
        : html`
          <${Level} label=${t("Son volume pour toi")} value=${m.volume} max=${200} snap=${100} onSet=${(v) => run(w, "discord.user_volume", { user: m.id, volume: v })} />
          <${Toggle} on=${m.local_mute} icon="volume" iconOn="volume-off" label=${t(m.local_mute ? "Coupé pour toi. Toucher pour rétablir" : "Couper cette personne pour toi")}
            onClick=${() => run(w, "discord.user_mute", { user: m.id, mute: !m.local_mute })} />`}
    </div>`;
}

function Voice({ w }) {
  const d = state.value.discord ?? { status: "connecting", members: [] };
  if (d.status !== "ready") return empty(MESSAGES[d.status] ?? MESSAGES.error);
  if (!d.channel) return empty(["Pas dans un salon vocal", "Rejoins un salon: il s'affichera ici, avec qui parle."]);
  const open = (m) => !editing.value && openSheet(MemberSheet, { w, id: m.id });
  if (w.compact) {
    return html`
      <div class="dv dv-compact">
        ${d.members.map((m) => html`
          <button key=${m.id} class=${`dv-face${m.speaking ? " speaking" : ""}${m.mute || m.deaf || m.local_mute ? " quiet" : ""}`}
            aria-label=${m.name} onClick=${() => open(m)}>
            <${Avatar} m=${m} size=${44} />
          </button>`)}
      </div>`;
  }
  return html`
    <div class="dv">
      <div class="dv-head">
        <${Icon} name="volume" size=${18} />
        <span class="dv-name">${d.channel}</span>
        <span class="dv-count">${d.members.length}</span>
      </div>
      <ul class="dv-list">
        ${d.members.map((m) => html`
          <li key=${m.id}>
            <button class=${`dv-member${m.speaking ? " speaking" : ""}`} onClick=${() => open(m)}>
              <${Avatar} m=${m} />
              <span class="dv-who">${m.name}</span>
              ${m.local_mute ? html`<${Icon} name="volume-off" size=${18} />` : null}
              ${m.deaf ? html`<${Icon} name="headphones-off" size=${18} />` : m.mute ? html`<${Icon} name="mic-off" size=${18} />` : null}
            </button>
          </li>`)}
      </ul>
    </div>`;
}

const hour = (iso) => (iso ? new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) : "");

/** Image ou vidéo ouverte en grand. */
function MediaSheet({ file }) {
  return html`
    <div class="dc-view">
      ${file.kind === "video"
        ? html`<video src=${file.url} poster=${file.preview} controls autoplay playsinline />`
        : html`<img src=${file.url || file.preview} alt=${file.name || ""} />`}
    </div>`;
}

function Attachments({ m }) {
  const open = (file) => !editing.value && openSheet(MediaSheet, { file });
  return html`
    ${(m.files ?? []).map((f) => f.kind === "file"
      ? html`<span key=${f.url} class="dc-file"><${Icon} name="folder" size=${16} />${f.name}</span>`
      : html`
        <button key=${f.url} class="dc-media" aria-label=${t(f.kind === "video" ? "Lire la vidéo {name}" : "Voir l'image {name}", { name: f.name })} onClick=${() => open(f)}>
          <img src=${f.preview} alt="" loading="lazy" />
          ${f.kind === "video" && html`<span class="dc-play"><${Icon} name="play" size=${22} /></span>`}
        </button>`)}
    ${(m.embeds ?? []).map((e, i) => html`
      <div key=${i} class="dc-embed">
        <div class="dc-embed-text">
          ${e.site && html`<span class="dc-site">${e.site}</span>`}
          ${e.title && html`<span class="dc-embed-title">${e.title}</span>`}
          ${e.text && html`<span class="dc-embed-desc">${e.text}</span>`}
          ${(e.fields ?? []).map((f) => html`<span key=${f.name} class="dc-field"><b>${f.name}</b> ${f.value}</span>`)}
        </div>
        ${e.image && html`
          <button class="dc-thumb" aria-label=${t("Voir l'image")} onClick=${() => open({ kind: "image", url: e.image, name: e.title })}>
            <img src=${e.image} alt="" loading="lazy" />
            ${e.video && html`<span class="dc-play"><${Icon} name="play" size=${18} /></span>`}
          </button>`}
      </div>`)}`;
}

/** Les messages d'un salon. Chaque salon a sa page, et reste calé sur son dernier message. */
function Page({ chat, media }) {
  const list = hooks.useRef(null);
  const count = chat?.messages?.length ?? 0;
  hooks.useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [count]);
  return html`
    <div class="dc-page">
      ${!chat
        ? html`<p class="dc-none">${t("Chargement du salon…")}</p>`
        : count
          ? html`<ul class="dc-list" ref=${list}>
              ${chat.messages.map((m) => html`
                <li key=${m.id} class="dc-msg">
                  <span class="dc-author">${m.author}</span>
                  <span class="dc-time">${hour(m.time)}</span>
                  ${m.text && html`<span class="dc-text">${m.text}</span>`}
                  ${media && html`<div class="dc-extra"><${Attachments} m=${m} /></div>`}
                </li>`)}
            </ul>`
          : html`<p class="dc-none">${t("Aucun message récent dans ce salon.")}</p>`}
    </div>`;
}

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function Channel({ w }) {
  const d = state.value.discord ?? { status: "connecting" };
  const chats = state.value.discord_chat ?? {};
  // plusieurs salons, de plusieurs serveurs: une page chacun, côte à côte. L'ancien réglage à un seul salon reste lu.
  const followed = [...(w.channels ?? []), ...(w.channel ? [{ value: w.channel, label: "" }] : [])];
  const many = followed.length > 1;
  const named = new Set(followed.map((c) => c.group).filter(Boolean)).size > 1; // le serveur ne se montre que s'il aide à s'y retrouver
  const [current, setCurrent] = hooks.useState(0);
  const at = Math.min(current, followed.length - 1);
  const track = hooks.useRef(null);
  const tabs = hooks.useRef(null);
  const now = hooks.useRef(0);
  const touched = hooks.useRef(0);
  now.current = at;

  const go = (i) => track.current?.scrollTo({ left: i * track.current.clientWidth, behavior: reduced() ? "auto" : "smooth" });
  const seen = (e) => {
    const i = Math.round(e.currentTarget.scrollLeft / (e.currentTarget.clientWidth || 1));
    if (i !== now.current) setCurrent(i);
  };
  // la barre d'onglets suit le salon affiché
  hooks.useEffect(() => {
    const el = tabs.current, tab = el?.children[at];
    if (tab) el.scrollTo({ left: tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2, behavior: reduced() ? "auto" : "smooth" });
  }, [at]);
  // défilement automatique: il attend un tour complet après chaque geste, et se tait pendant l'édition
  hooks.useEffect(() => {
    if (w.rotate !== true || followed.length < 2) return;
    const every = Math.max(3, Number(w.every) || 10) * 1000;
    const timer = setInterval(() => {
      if (editing.value || document.hidden || Date.now() - touched.current < every) return;
      go((now.current + 1) % followed.length);
    }, every);
    return () => clearInterval(timer);
  }, [w.rotate, w.every, followed.length]);

  if (d.status !== "ready") return empty(MESSAGES[d.status] ?? MESSAGES.error);
  if (!followed.length) return empty(["Aucun salon suivi", "Choisis un serveur et des salons dans l'éditeur."]);
  if (!d.messages) return empty(["Lecture des messages en attente", "Accepte la demande de Discord sur le PC."]);
  const touch = () => (touched.current = Date.now());
  return html`
    <div class="dc" onPointerDown=${touch} onWheel=${touch} onKeyDown=${touch}>
      <div class="dc-tabs" role="tablist" ref=${tabs}>
        ${followed.map((c, i) => html`
          <button key=${c.value} role="tab" aria-selected=${i === at} class=${`dc-tab${i === at ? " on" : ""}`} onClick=${() => go(i)}>
            <${Icon} name="chat" size=${16} /><span>${chats[c.value]?.name || c.label || t("Salon")}</span>
            ${named && c.group && html`<small>${c.group}</small>`}
          </button>`)}
      </div>
      <div class=${`dc-track${many ? "" : " one"}`} ref=${track} onScroll=${seen} data-noswipe=${many ? "" : null}>
        ${followed.map((c) => html`<${Page} key=${c.value} chat=${chats[c.value]} media=${w.media !== false} />`)}
      </div>
    </div>`;
}

registerWidget("discord.voice", Voice);
registerWidget("discord.channel", Channel);

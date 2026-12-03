// Lecture en cours: lecteur, vue en grand avec paroles, widget paroles, et teinte de l'interface selon la pochette.
const { html, hooks, effect, state, editing, ambient, now, registerWidget, Icon, run, openSheet, t, Empty } = window.DashHub;

const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
const artUrl = (m) => `/p/media/art?t=${encodeURIComponent(`${m.title}|${m.artist}`)}`;

// Après un déplacement fait ici, on garde la position choisie jusqu'au prochain relevé du PC.
let override = null;

/**
 * Où en est le titre maintenant: le dernier relevé du PC, avancé du temps écoulé depuis.
 * Le relevé est daté (m.at), donc le résultat est juste même pour un écran qui vient de s'ouvrir.
 */
function positionNow(m) {
  const base = override && override.key === `${m.title}|${m.at}` ? override : { pos: m.pos ?? 0, at: m.at ?? now() };
  const pos = m.playing ? base.pos + (now() - base.at) : base.pos;
  return Math.max(0, m.dur ? Math.min(m.dur, pos) : pos);
}

/** Position de lecture, rafraîchie à intervalle régulier pendant la lecture. */
function usePosition(m, every = 1000) {
  const [, tick] = hooks.useState(0);
  hooks.useEffect(() => {
    if (!m.playing) return;
    let id = 0;
    // le compteur se cale sur le changement de seconde du titre: un intervalle fixe glisse peu à peu et finit par sauter une seconde
    const arm = () => {
      id = setTimeout(() => { tick((n) => n + 1); arm(); }, every >= 1000 ? (1 - (positionNow(m) % 1)) * 1000 + 15 : every);
    };
    arm();
    return () => clearTimeout(id);
  }, [m.playing, m.at, m.title, every]);
  const jump = (target) => {
    override = { key: `${m.title}|${m.at}`, pos: target, at: now() };
    tick((n) => n + 1);
  };
  return [positionNow(m), jump];
}

function Buttons({ w, m }) {
  const button = (name, action, label, cls = "") => html`
    <button class="mp-btn ${cls}" aria-label=${label} onClick=${() => !editing.value && run(w, action)}>
      <${Icon} name=${name} size=${cls ? 28 : 24} />
    </button>`;
  return html`
    <div class="mp-ctrl">
      ${button("prev", "media.prev", t("Titre précédent"))}
      ${button(m.playing ? "pause" : "play", "media.toggle", t(m.playing ? "Pause" : "Lecture"), "mp-main")}
      ${button("next", "media.next", t("Titre suivant"))}
    </div>`;
}

function Seek({ w, m, pos, jump }) {
  const [scrub, setScrub] = hooks.useState(null);
  const shown = scrub ?? pos;
  const at = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (m.dur || 0);
  };
  return html`
    <div class="mp-seek" data-noswipe role="slider" aria-label=${t("Position dans le titre")} aria-valuemin="0"
      aria-valuemax=${Math.round(m.dur || 0)} aria-valuenow=${Math.round(shown)}
      onPointerDown=${(e) => { if (editing.value) return; e.currentTarget.setPointerCapture(e.pointerId); setScrub(at(e)); }}
      onPointerMove=${(e) => scrub !== null && setScrub(at(e))}
      onPointerUp=${(e) => { if (scrub === null) return; const target = at(e); jump(target); setScrub(null); run(w, "media.seek", { pos: target }); }}
      onPointerCancel=${() => setScrub(null)}>
      <span class="mp-time">${clock(shown)}</span>
      <span class="mp-track"><span class="mp-fill" style=${{ width: `${m.dur ? Math.min(100, (shown / m.dur) * 100) : 0}%` }} /></span>
      <span class="mp-time">${clock(m.dur || 0)}</span>
    </div>`;
}

function Art({ m, onClick, label }) {
  const img = html`<img class="mp-art" alt="" src=${artUrl(m)}
    onError=${(e) => (e.currentTarget.style.visibility = "hidden")} onLoad=${(e) => (e.currentTarget.style.visibility = "")} />`;
  return onClick ? html`<button class="mp-artbtn" aria-label=${label} onClick=${onClick}>${img}</button>` : img;
}

/** Paroles, avec la ligne en cours mise en avant quand elles sont synchronisées. */
function useLyrics(m) {
  const key = m.has ? `${m.title}|${m.artist}` : "";
  const [data, setData] = hooks.useState({ lines: [], synced: false, key: "" });
  hooks.useEffect(() => {
    if (!key) return;
    let alive = true;
    setData({ lines: [], synced: false, key: "", loading: true });
    fetch("/p/media/lyrics").then((r) => r.json()).then((d) => alive && setData(d)).catch(() => alive && setData({ lines: [], synced: false, key }));
    return () => { alive = false; };
  }, [key]);
  return data;
}

function Lines({ m, pos }) {
  const data = useLyrics(m);
  const box = hooks.useRef(null);
  const inner = hooks.useRef(null);
  let current = -1;
  // ligne par ligne, on affiche un peu en avance pour avoir le temps de lire. Mot par mot, on reste exact.
  // m.offset: l'avance choisie dans les réglages, pour rattraper le temps que met le son à sortir
  const lead = (m.offset ?? 0) + (data.words ? 0 : 0.3);
  if (data.synced) for (let i = 0; i < data.lines.length; i++) if (data.lines[i][0] <= pos + lead) current = i;
  hooks.useEffect(() => {
    const line = inner.current?.children[Math.max(0, current)];
    if (!data.synced || !line || !box.current) return;
    // la ligne en cours reste au milieu
    inner.current.style.transform = `translateY(${box.current.clientHeight / 2 - line.offsetTop - line.offsetHeight / 2}px)`;
  }, [current, data.key, data.synced]);
  // sans minutage mot par mot, la ligne en cours s'allume quand même lettre par lettre, au rythme estimé du chant
  const sung = hooks.useMemo(() => (data.synced && current >= 0 ? karaoke(data.lines, current) : null), [data.key, data.synced, current]);
  if (data.loading) return html`<${Empty} icon="music" title=${t("Recherche des paroles…")} />`;
  if (!data.lines.length) {
    return html`<${Empty} icon="music" title=${t("Pas de paroles pour ce titre")} hint=${t("C'est peut-être un instrumental, ou lrclib.net n'a pas ses paroles.")} />`;
  }
  return html`
    <div class=${`ly${data.synced ? " synced" : ""}`} ref=${box}>
      <div class="ly-inner" ref=${inner}>
        ${data.lines.map((line, i) => i === current && sung
          ? html`<${Words} key=${i} m=${m} line=${sung} />`
          : html`<p key=${i} class=${i === current ? "now" : i < current ? "past" : ""}>${line[1] || "♪"}</p>`)}
      </div>
    </div>`;
}

/** La ligne en cours prête pour Words: ses vrais mots minutés, ou, à défaut, des mots dont le moment est estimé:
 * la ligne est chantée à partir de son début, à un rythme d'à peu près 13 lettres par seconde, sans déborder sur la suivante. */
function karaoke(lines, i) {
  const [start, text, words] = lines[i];
  if (words?.length) return lines[i];
  const parts = String(text || "").split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  const letters = parts.reduce((n, w) => n + w.length, 0);
  const gap = (lines[i + 1]?.[0] ?? start + 6) - start;
  const span = Math.max(0.6, Math.min(gap * 0.85, 0.5 + letters * 0.075));
  let at = start;
  const timed = parts.map((w) => {
    const d = (span * w.length) / letters;
    const word = [at, at + d, w];
    at += d;
    return word;
  });
  return [start, text, timed];
}

/** La ligne en cours, lettre par lettre: chaque lettre s'allume en douceur pendant que son mot est chanté. */
function Words({ m, line }) {
  const ref = hooks.useRef(null);
  hooks.useEffect(() => {
    let frame = 0;
    const lit = []; // nombre de lettres déjà allumées dans chaque mot
    const paint = () => {
      const pos = positionNow(m) + (m.offset ?? 0);
      const words = ref.current?.children ?? [];
      line[2].forEach(([start, end, text], i) => {
        const p = pos >= end ? 1 : pos <= start ? 0 : (pos - start) / Math.max(0.05, end - start);
        const count = Math.ceil(p * text.trimEnd().length);
        // on ne touche aux lettres que quand leur nombre change: la transition CSS fait le fondu
        if (words[i] && lit[i] !== count) {
          lit[i] = count;
          const letters = words[i].children;
          for (let k = 0; k < letters.length; k++) letters[k].classList.toggle("lit", k < count);
        }
      });
      if (m.playing) frame = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [line, m.at, m.playing, m.title, m.offset]);
  return html`
    <p class="now words" ref=${ref}>
      ${line[2].map(([, , text], i) => html`<span key=${i} class="w">${[...text.trimEnd()].map((c, k) => html`<i key=${k}>${c}</i>`)}</span>${" "}`)}
    </p>`;
}

function PlayerSheet({ w }) {
  const m = state.value.media ?? {};
  const [pos, jump] = usePosition(m, 250);
  if (!m.has) return html`<${Empty} icon="music" title=${t("Rien en lecture")} hint=${t("Lance un titre sur Spotify ou dans ton navigateur: il s'affichera ici, avec ses paroles.")} />`;
  // immersif: la pochette, floutée et assombrie, sert de fond à toute la vue
  const immersive = w.immersive !== false;
  return html`
    <div class=${`ps${immersive ? " immersive" : ""}`}>
      ${immersive && html`<img class="ps-bg" src=${artUrl(m)} alt="" />`}
      <div class="ps-side">
        <${Art} m=${m} />
        <div class="mp-info">
          <span class="mp-title">${m.title || t("Sans titre")}</span>
          <span class="mp-artist">${m.artist}</span>
        </div>
        <${Buttons} w=${w} m=${m} />
        <${Seek} w=${w} m=${m} pos=${pos} jump=${jump} />
      </div>
      <${Lines} m=${m} pos=${pos} />
    </div>`;
}

function Player({ w }) {
  const m = state.value.media ?? {};
  const [pos, jump] = usePosition(m);
  if (!m.has) return html`<${Empty} icon="music" title=${t("Rien en lecture")} hint=${t("Lance un titre sur Spotify ou dans ton navigateur.")} />`;
  const design = w.design || "ambient";
  // au toucher de la pochette: la vue en grand, ou lecture et pause si elle est désactivée
  const tap = w.expand === false ? () => !editing.value && run(w, "media.toggle") : () => openSheet(PlayerSheet, { w });
  const seek = w.seek !== false && design !== "minimal" && design !== "art";
  return html`
    <div class=${`mp d-${design}${seek ? "" : " no-seek"}${m.playing ? " playing" : ""}`}>
      ${design === "ambient" && html`<img class="mp-bg" alt="" src=${artUrl(m)} onError=${(e) => (e.currentTarget.style.visibility = "hidden")} />`}
      ${design !== "bar" && html`<${Art} m=${m} onClick=${tap} label=${t(w.expand === false ? "Lecture ou pause" : "Ouvrir le lecteur en grand")} />`}
      ${design !== "art" && html`
        <div class="mp-info">
          <span class="mp-title">${m.title || t("Sans titre")}</span>
          <span class="mp-artist">${m.artist}</span>
        </div>`}
      ${design !== "minimal" && design !== "art" && html`<${Buttons} w=${w} m=${m} />`}
      ${seek && html`<${Seek} w=${w} m=${m} pos=${pos} jump=${jump} />`}
    </div>`;
}

function LyricsWidget() {
  const m = state.value.media ?? {};
  const [pos] = usePosition(m, 250);
  if (!m.has) return html`<${Empty} icon="music" title=${t("Les paroles s'afficheront ici")} hint=${t("Dès qu'un titre est en lecture.")} />`;
  return html`<${Lines} m=${m} pos=${pos} />`;
}

registerWidget("media.player", Player);
registerWidget("media.lyrics", LyricsWidget);

// Teinte de l'interface: la couleur la plus vive de la pochette devient l'accent (le thème la garde sombre).
let tinted = "";
effect(() => {
  const m = state.value.media;
  if (!m?.has || !m.ambient) {
    tinted = "";
    ambient.value = null;
    return;
  }
  const key = `${m.title}|${m.artist}`;
  if (key === tinted) return;
  tinted = key;
  const img = new Image();
  img.onload = () => {
    if (tinted !== key) return;
    const ctx = Object.assign(document.createElement("canvas"), { width: 24, height: 24 }).getContext("2d");
    ctx.drawImage(img, 0, 0, 24, 24);
    const px = ctx.getImageData(0, 0, 24, 24).data;
    let r = 0, g = 0, b = 0, total = 0;
    for (let i = 0; i < px.length; i += 4) {
      const max = Math.max(px[i], px[i + 1], px[i + 2]), min = Math.min(px[i], px[i + 1], px[i + 2]);
      const weight = (max - min) ** 2 + 1; // les pixels colorés comptent bien plus que les gris
      r += px[i] * weight; g += px[i + 1] * weight; b += px[i + 2] * weight; total += weight;
    }
    ambient.value = `rgb(${Math.round(r / total)} ${Math.round(g / total)} ${Math.round(b / total)})`;
  };
  img.src = artUrl(m);
});

// Pushed value and Custom HTML widgets. Values arrive under state.push.<key>, sent by POST /api/push/<key>.
const { html, hooks, state, registerWidget, Icon, Empty, t, now, resolve, editing } = window.DashHub;

// One hue: a value only stands out (in --accent-hi) when its level asks for attention.
const ALERT = new Set(["warn", "error"]);
const alertClass = (level) => (ALERT.has(level) ? " is-alert" : "");

function age(at) {
  if (!at) return "";
  const s = Math.max(0, Math.round(now() - at));
  if (s < 60) return t("push.just_now");
  if (s < 3600) return t("push.minutes_ago", { n: Math.round(s / 60) });
  if (s < 86400) return t("push.hours_ago", { n: Math.round(s / 3600) });
  return t("push.days_ago", { n: Math.round(s / 86400) });
}

function useTick(ms) {
  const [, set] = hooks.useState(0);
  hooks.useEffect(() => {
    const id = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

const shown = (v) => (typeof v === "boolean" ? t(v ? "push.on" : "push.off") : v == null ? "" : String(v));

function Ring({ ratio }) {
  const r = 42, c = 2 * Math.PI * r;
  return html`<svg class="push-ring" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r=${r} class="push-ring-track" />
    <circle cx="50" cy="50" r=${r} class="push-ring-fill" stroke-dasharray=${`${c * ratio} ${c}`} transform="rotate(-90 50 50)" />
  </svg>`;
}

function Spark({ series }) {
  const points = series.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (points.length < 2) return null;
  const lo = Math.min(...points), hi = Math.max(...points), span = hi - lo || 1;
  const x = (i) => (i / (points.length - 1)) * 100;
  const y = (v) => 38 - ((v - lo) / span) * 36;
  const line = points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join(" ");
  return html`<svg class="push-spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
    <path d=${`${line} L100 40 L0 40 Z`} /><path d=${line} />
  </svg>`;
}

function PushedValue({ w }) {
  useTick(30000);
  const key = (w.key || "").trim();
  if (!key) return html`<${Empty} icon="send" title=${t("push.pick_a_key")} hint=${t("push.pick_a_key_hint")} />`;
  const v = state.value.push?.[key];
  if (!v) return html`<${Empty} icon="send" title=${w.caption || key} hint=${t("push.waiting_for_key", { key })} />`;
  const title = w.caption || v.title || key;
  const style = w.style || "value";
  const alert = alertClass(v.level);
  const stale = w.stale !== false ? html`<span class="push-age">${age(v.at)}</span>` : null;
  const head = html`<div class="push-head">${v.icon ? html`<${Icon} name=${v.icon} />` : null}<span class="push-title">${title}</span>${stale}</div>`;

  if (style === "list" && Array.isArray(v.items)) {
    return html`<div class=${`push push-list${alert}`} role="group" aria-label=${title}>
      ${head}
      <ul>${v.items.map((it) => html`<li class=${alertClass(it.level).trim()}><span>${it.label}</span>${it.value != null ? html`<b>${shown(it.value)}</b>` : null}</li>`)}</ul>
    </div>`;
  }
  const ratio = typeof v.progress === "number" ? v.progress : null;
  const gauge = style === "gauge" && ratio != null;
  const chart = style === "chart" && Array.isArray(v.series);
  return html`<div class=${`push push-${gauge ? "gauge" : "value"}${alert}`} role="group" aria-label=${`${title}: ${shown(v.value)}${v.unit ? ` ${v.unit}` : ""}`}>
    ${gauge ? html`<${Ring} ratio=${ratio} />` : null}
    <div class="push-body">
      ${head}
      <div class="push-big"><span class="push-num">${shown(v.value)}</span>${v.unit ? html`<span class="push-unit">${v.unit}</span>` : null}</div>
      ${v.sub ? html`<div class="push-sub">${v.sub}</div>` : null}
      ${chart ? html`<${Spark} series=${v.series} />` : null}
      ${!gauge && !chart && ratio != null ? html`<div class="push-bar"><i style=${{ width: `${Math.round(ratio * 100)}%` }}></i></div>` : null}
    </div>
  </div>`;
}

// The page inside the frame gets `dashhub.state` (the paths the widget lists), `dashhub.on(fn)` and `dashhub.press()`,
// which runs the actions set on the widget. The frame is sandboxed without same-origin, so it can't reach DashHub itself.
const BRIDGE = `<script>(function(){var l=[];window.dashhub={state:{},on:function(f){l.push(f);try{f(window.dashhub.state)}catch(e){}},
press:function(){parent.postMessage({dashhub:"press"},"*")}};addEventListener("message",function(e){var d=e.data;
if(!d||d.dashhub!=="state")return;window.dashhub.state=d.state;l.forEach(function(f){try{f(d.state)}catch(x){}})})})();</script>`;

const pick = (paths) => {
  const out = {};
  for (const p of paths || []) if (p) out[p] = resolve(state.value, p);
  return out;
};

// The page gets the Hub's colours as CSS variables (var(--accent), var(--text)…), so it can match the deck. Each one is
// resolved to a plain colour first (the Hub's own variables refer to others the page doesn't have), and only plain colour
// text is copied, so nothing can break out of the style block.
const THEME = ["--accent", "--accent-hi", "--on-accent", "--ground", "--tile", "--raise", "--line", "--text", "--text-2"];
function theme() {
  const probe = document.createElement("i");
  probe.style.display = "none";
  document.body.append(probe);
  const out = THEME.map((name) => {
    probe.style.color = `var(${name})`;
    const value = getComputedStyle(probe).color;
    return /^[a-z]+\([\d\s.,%/a-z-]*\)$/i.test(value) ? `${name}:${value};` : "";
  }).join("");
  probe.remove();
  return out;
}

function CustomHtml({ w }) {
  const frame = hooks.useRef(null);
  // Read once: a new value would reload the page (the accent follows the album cover).
  const colours = hooks.useMemo(theme, []);
  const paths = Array.isArray(w.paths) ? w.paths : [];
  const values = pick(paths);
  const json = JSON.stringify(values);
  const post = () => frame.current?.contentWindow?.postMessage({ dashhub: "state", state: values }, "*");
  hooks.useEffect(post, [json]);
  hooks.useEffect(() => {
    const onMessage = (e) => {
      if (e.source !== frame.current?.contentWindow || e.data?.dashhub !== "press" || editing.value) return;
      if ((w.actions || []).length) fetch(`/api/press/${encodeURIComponent(w.id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [w.id, (w.actions || []).length]);

  const cls = `push-frame${w.transparent ? " is-clear" : ""}`;
  if (w.mode === "url") {
    const url = (w.url || "").trim();
    // A page of DashHub itself would get same-origin rights in this frame, so only other sites are shown.
    let other = false;
    try { other = /^https?:$/.test(new URL(url).protocol) && new URL(url).origin !== location.origin; } catch { /* not an address */ }
    if (!other) return html`<${Empty} icon="window" title=${t("push.custom_html")} hint=${t("push.give_an_address")} />`;
    return html`<iframe ref=${frame} class=${cls} src=${url} title=${t("push.custom_html")} sandbox="allow-scripts allow-same-origin allow-forms" referrerpolicy="no-referrer" loading="lazy"></iframe>`;
  }
  const code = w.html || "";
  if (!code.trim()) return html`<${Empty} icon="window" title=${t("push.custom_html")} hint=${t("push.write_some_html")} />`;
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>:root{${colours}}html,body{margin:0;height:100%;background:transparent;color:var(--text);font-family:system-ui,sans-serif}</style>${BRIDGE}</head><body>${code}</body></html>`;
  return html`<iframe ref=${frame} class=${cls} srcdoc=${doc} title=${t("push.custom_html")} sandbox="allow-scripts" onLoad=${post}></iframe>`;
}

registerWidget("push.value", PushedValue);
registerWidget("push.html", CustomHtml);

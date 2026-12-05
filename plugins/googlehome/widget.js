const { html, hooks, state, editing, now, registerWidget, Icon, Key, Empty, run, openSheet, t, locale, TextField, player } = window.DashHub;
const { useState, useEffect, useRef } = hooks;

const SWATCHES = ["#ff3b30", "#ff8a3d", "#ffd60a", "#34c759", "#32d3e6", "#3478f6", "#af52de", "#ff5fa2", "#ffffff", "#ffd9a8"];
const ICONS = { light: "lightbulb", plug: "plug", fan: "windy", blind: "window", thermostat: "thermometer", tv: "tv", speaker: "speaker",
  vacuum: "bot", lock: "lock", garage: "garage", scene: "star" };
const TOGGLES = ["light", "plug", "fan", "tv", "speaker"];
const NEST_MODES = ["HEAT", "COOL", "HEATCOOL", "ECO", "OFF"];

const link = () => state.value.googlehome ?? {};
const casts = () => state.value.googlehome_casts ?? {};
const slug = (text) => String(text ?? "").trim().toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, "_").replace(/^_+|_+$/g, "");
const known = (key) => state.value.googlehome_devices?.[key] ?? {};
const listOf = (v) => (Array.isArray(v) ? v : String(v ?? "").split("\n")).map((s) => String(s?.value ?? s).trim()).filter(Boolean);
const fmt = (n, digits = 1) => Number(n).toLocaleString(locale(), { maximumFractionDigits: digits });
const pct = (n) => t("googlehome.n_percent", { n: Math.round(n ?? 0) });
const degrees = (n, unit = "") => (n === undefined || n === null ? "…" : `${fmt(n)}°${unit}`);
const act = (w, name, params) => !editing.value && run(w, `googlehome.${name}`, params);
const say = (w, device, command, value) => act(w, "device", { device, command, ...(value === undefined ? {} : { value: String(value) }) });

function ago(at) {
  const s = Math.max(0, now() - at);
  if (s < 60) return t("googlehome.just_now");
  if (s < 3600) return t("googlehome.n_min_ago", { n: Math.floor(s / 60) });
  return t("googlehome.n_h_ago", { n: Math.floor(s / 3600) });
}

function onRelease(open) {
  const done = (ev) => {
    removeEventListener("pointerup", done);
    removeEventListener("pointercancel", done);
    if (ev.type === "pointerup") open();
  };
  addEventListener("pointerup", done);
  addEventListener("pointercancel", done);
}

function useMinute() {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);
}

function NotReady() {
  const s = link();
  if (!s.client) return html`<${Empty} icon="home" title=${t("googlehome.not_set_up")} hint=${t("googlehome.not_set_up_hint")} />`;
  return html`<${Empty} icon="home" title=${t("googlehome.not_signed_in")} hint=${t("googlehome.not_signed_in_hint")} />`;
}

function Range({ label, value, min = 0, max = 100, step = 1, show, onSet }) {
  const [local, setLocal] = useState(null);
  const shown = local ?? value ?? min;
  return html`
    <label class="gh-range">
      <span class="gh-range-head"><span>${label}</span><span>${show(shown)}</span></span>
      <input type="range" min=${min} max=${max} step=${step} value=${shown}
        style=${{ "--v": `${max > min ? ((shown - min) / (max - min)) * 100 : 0}%` }}
        onInput=${(ev) => setLocal(Number(ev.currentTarget.value))}
        onChange=${(ev) => { onSet(Number(ev.currentTarget.value)); setTimeout(() => setLocal(null), 2500); }} />
    </label>`;
}

function Button({ icon, text, on, onClick, wide, label }) {
  return html`
    <button class="gh-btn${on ? " on" : ""}${wide ? " wide" : ""}" aria-pressed=${on === undefined ? undefined : Boolean(on)}
      aria-label=${label} onClick=${onClick}>
      ${icon && html`<${Icon} name=${icon} size=${22} />`}${text && html`<span>${text}</span>`}
    </button>`;
}

function Choices({ title, options, current, onPick, show = String }) {
  if (!options?.length) return null;
  return html`
    <div class="gh-group" role="group" aria-label=${title}>
      <span class="gh-group-title">${title}</span>
      <div class="gh-chips">
        ${options.map((o) => html`<${Button} key=${o} text=${show(o)} on=${o === current} onClick=${() => onPick(o)} />`)}
      </div>
    </div>`;
}

function Colors({ onPick }) {
  return html`
    <div class="gh-group" role="group" aria-label=${t("googlehome.color")}>
      <span class="gh-group-title">${t("googlehome.color")}</span>
      <div class="gh-chips">
        ${SWATCHES.map((c) => html`<button key=${c} class="gh-swatch" style=${{ background: c }} aria-label=${c} onClick=${() => onPick(c)} />`)}
      </div>
    </div>`;
}

function Stepper({ target, text, sub, unit, onStep, big }) {
  return html`
    <div class="gh-stepper${big ? " big" : ""}">
      <button class="gh-round" aria-label=${t("googlehome.cooler")} onClick=${() => onStep(-1)}><${Icon} name="minus" size=${24} /></button>
      <span class="gh-target">
        <span class="gh-target-now">${text ?? degrees(target, unit)}</span>
        ${sub && html`<span class="gh-target-sub">${sub}</span>`}
      </span>
      <button class="gh-round" aria-label=${t("googlehome.warmer")} onClick=${() => onStep(1)}><${Icon} name="plus" size=${24} /></button>
    </div>`;
}

// Devices reached through Google Assistant

function describe(kind, d) {
  switch (kind) {
    case "scene":
      return "";
    case "thermostat":
      return [d.mode, d.temp !== undefined && degrees(d.temp)].filter(Boolean).join(", ");
    case "lock":
      return d.locked === undefined ? "" : t(d.locked ? "googlehome.s_locked" : "googlehome.s_unlocked");
    case "blind":
    case "garage":
      if (kind === "blind" && d.level !== undefined && d.open !== false) return pct(d.level);
      return d.open === undefined ? "" : t(d.open ? "googlehome.s_open" : "googlehome.s_closed");
    case "vacuum":
      return d.running === undefined ? "" : t(d.running ? "googlehome.s_cleaning" : "googlehome.s_docked");
  }
  if (d.on === undefined) return "";
  if (!d.on) return t("googlehome.s_off");
  if (d.level !== undefined && (kind === "light" || kind === "fan")) return pct(d.level);
  return d.mode ? String(d.mode) : t("googlehome.s_on");
}

const lit = (d) => Boolean(d.on || d.open || d.locked === false || d.running);

function tapFor(w, name, kind, d) {
  if (TOGGLES.includes(kind)) return () => say(w, name, "toggle");
  if (kind === "scene") return () => say(w, name, "activate");
  if (kind === "lock") return () => say(w, name, d.locked ? "unlock" : "lock");
  if (kind === "garage") return () => say(w, name, d.open ? "close" : "open");
  if (kind === "vacuum") return () => say(w, name, d.running ? "dock" : "start");
  return null;
}

function Device({ w }) {
  useMinute();
  if (!link().signed_in) return html`<${NotReady} />`;
  const name = String(w.device ?? "").trim();
  if (!name) return html`<${Empty} icon="lightbulb" title=${t("googlehome.write_the_device_name")} hint=${t("googlehome.in_the_editor")} />`;
  const kind = w.kind ?? "light";
  const d = known(slug(name));
  const shown = w.name || name;
  const text = describe(kind, d);
  const sheet = () => openSheet(DeviceSheet, { w, name, kind });
  const tap = tapFor(w, name, kind, d) ?? sheet;
  return html`
    <${Key} class="gh-tile" active=${lit(d)} label=${text ? `${shown}, ${text}` : shown} onPress=${tap} onHold=${() => onRelease(sheet)}>
      <${Icon} name=${w.icon || ICONS[kind]} size=${30} />
      <span class="key-label">${shown}</span>
      ${text && html`<span class="gh-state">${text}</span>`}
    <//>`;
}

function Row({ items }) {
  return html`<div class="gh-row">${items.map(([key, icon, text, onClick, on]) => html`
    <${Button} key=${key} icon=${icon} text=${text} on=${on} onClick=${onClick} />`)}</div>`;
}

function defaultModes() {
  return ["heat", "cool", "heatcool", "eco", "off"].map((m) => t(`googlehome.n_${m}`).toLowerCase());
}

function DeviceControls({ w, name, kind, d }) {
  const c = (command, value) => () => say(w, name, command, value);
  const onOff = html`<${Row} items=${[["on", "power", t("googlehome.c_on"), c("on"), d.on === true], ["off", "power", t("googlehome.c_off"), c("off"), d.on === false]]} />`;
  const modes = listOf(w.modes);
  const modeChips = html`<${Choices} title=${t("googlehome.mode")} options=${modes} current=${d.mode} onPick=${(m) => say(w, name, "mode", m)} />`;
  const level = (label) => w.dim !== false && html`<${Range} label=${label} value=${d.level ?? 50} show=${pct}
    onSet=${(v) => say(w, name, "level", v)} />`;
  switch (kind) {
    case "light":
      return html`${onOff}${level(t("googlehome.brightness"))}${w.color && html`<${Colors} onPick=${(col) => say(w, name, "color", col)} />`}${modeChips}`;
    case "plug":
      return onOff;
    case "fan":
      return html`${onOff}${level(t("googlehome.speed"))}${modeChips}`;
    case "blind":
      return html`
        <${Row} items=${[["open", "chevron-up", t("googlehome.c_open"), c("open"), d.open === true], ["stop", "pause", t("googlehome.c_stop"), c("stop")],
          ["close", "chevron-down", t("googlehome.c_close"), c("close"), d.open === false]]} />
        ${level(t("googlehome.position"))}`;
    case "garage":
      return html`<${Row} items=${[["open", "chevron-up", t("googlehome.c_open"), c("open"), d.open === true],
        ["close", "chevron-down", t("googlehome.c_close"), c("close"), d.open === false]]} />`;
    case "lock":
      return html`<${Row} items=${[["lock", "lock", t("googlehome.c_lock"), c("lock"), d.locked === true],
        ["unlock", "lock-open", t("googlehome.c_unlock"), c("unlock"), d.locked === false]]} />`;
    case "thermostat": {
      const target = d.temp ?? 20;
      return html`
        <${Stepper} big target=${target} sub=${d.mode} onStep=${(by) => say(w, name, "temp", target + by * 0.5)} />
        <${Choices} title=${t("googlehome.mode")} options=${modes.length ? modes : defaultModes()} current=${d.mode}
          onPick=${(m) => say(w, name, "mode", m)} />`;
    }
    case "tv":
    case "speaker":
      return html`
        ${onOff}
        <${Row} items=${[["volume_down", "minus", t("googlehome.c_volume_down"), c("volume_down")], ["mute", d.muted ? "volume-off" : "volume",
          t("googlehome.c_mute"), c("mute"), d.muted], ["volume_up", "plus", t("googlehome.c_volume_up"), c("volume_up")]]} />
        ${kind === "tv" && html`<${Row} items=${[["channel_down", "chevron-down", t("googlehome.c_channel_down"), c("channel_down")],
          ["channel_up", "chevron-up", t("googlehome.c_channel_up"), c("channel_up")]]} />`}
        ${modeChips}`;
    case "vacuum":
      return html`<${Row} items=${[["start", "play", t("googlehome.c_start"), c("start"), d.running === true], ["pause", "pause", t("googlehome.c_pause"), c("pause")],
        ["dock", "home", t("googlehome.c_dock"), c("dock"), d.running === false]]} />`;
    case "scene":
      return html`<${Button} wide icon="star" text=${t("googlehome.c_activate")} onClick=${c("activate")} />`;
  }
  return onOff;
}

function DeviceSheet({ w, name, kind }) {
  const d = known(slug(name));
  return html`
    <div class="sheet-body gh-sheet">
      <h2 class="sheet-title">${w.name || name}</h2>
      <p class="sheet-sub">${[describe(kind, d), d.at && ago(d.at)].filter(Boolean).join(" · ") || t("googlehome.state_unknown")}</p>
      <div class="gh-controls">
        <${DeviceControls} w=${w} name=${name} kind=${kind} d=${d} />
        ${d.said && html`<p class="gh-said"><${Icon} name="chat" size=${16} /><span>${d.said}</span></p>`}
        <p class="gh-note">${t("googlehome.state_is_what_dashhub_sent")}</p>
      </div>
    </div>`;
}

// Rooms

function parseDevice(line) {
  const m = line.match(/^(.*?)\s*[:=]\s*([a-z]+)$/i);
  const kind = m && ICONS[m[2].toLowerCase()] ? m[2].toLowerCase() : null;
  return { name: kind ? m[1] : line, kind: kind ?? "light" };
}

function Chip({ w, item }) {
  const timer = useRef(0);
  const held = useRef(false);
  const d = known(slug(item.name));
  const text = describe(item.kind, d);
  const sheet = () => openSheet(DeviceSheet, { w: { dim: true, color: w.color }, name: item.name, kind: item.kind });
  const tap = tapFor(w, item.name, item.kind, d) ?? sheet;
  return html`
    <button class="gh-chip${lit(d) ? " on" : ""}" aria-pressed=${lit(d)} aria-label=${text ? `${item.name}, ${text}` : item.name}
      onPointerDown=${() => { held.current = false; timer.current = setTimeout(() => (held.current = true), 600); }}
      onPointerUp=${() => clearTimeout(timer.current)} onPointerLeave=${() => clearTimeout(timer.current)}
      onPointerCancel=${() => clearTimeout(timer.current)} onContextMenu=${(ev) => ev.preventDefault()}
      onClick=${() => (held.current ? sheet() : tap())}>
      <${Icon} name=${ICONS[item.kind]} size=${20} />
      <span class="gh-chip-name">${item.name}</span>
      ${text && html`<span class="gh-chip-state">${text}</span>`}
    </button>`;
}

function Room({ w }) {
  if (!link().signed_in) return html`<${NotReady} />`;
  const room = String(w.room ?? "").trim();
  if (!room) return html`<${Empty} icon="sofa" title=${t("googlehome.write_the_room_name")} hint=${t("googlehome.in_the_editor")} />`;
  const r = known(`room_${slug(room)}`);
  const items = listOf(w.devices).map(parseDevice);
  const on = (command, value) => act(w, "room", { room, command, ...(value === undefined ? {} : { value: String(value) }) });
  return html`
    <div class="gh-room">
      <div class="gh-room-head">
        <span class="gh-room-name">${w.name || room}</span>
        <button class="gh-power${r.on ? " on" : ""}" aria-pressed=${Boolean(r.on)}
          aria-label=${t(r.on ? "googlehome.turn_off_the_lights" : "googlehome.turn_on_the_lights")} onClick=${() => on("toggle")}>
          <${Icon} name="lightbulb" size=${22} />
        </button>
      </div>
      <div class="gh-room-body" data-noswipe>
        <${Range} label=${t("googlehome.the_lights")} value=${r.level ?? (r.on ? 100 : 0)} show=${pct} onSet=${(v) => on("level", v)} />
        ${w.color && html`<div class="gh-chips gh-room-colors">${SWATCHES.map((c) => html`<button key=${c} class="gh-swatch" style=${{ background: c }}
          aria-label=${c} onClick=${() => on("color", c)} />`)}</div>`}
        ${items.length > 0 && html`<div class="gh-room-list">${items.map((item) => html`<${Chip} key=${item.name} w=${w} item=${item} />`)}</div>`}
      </div>
    </div>`;
}

// Thermostats

function Thermostat({ w }) {
  const nest = state.value.googlehome_nest?.[w.nest];
  if (nest) return html`<${NestThermostat} w=${w} id=${w.nest} r=${nest} />`;
  if (!link().signed_in) return html`<${NotReady} />`;
  const name = String(w.device ?? "").trim();
  if (!name) return html`<${Empty} icon="thermometer" title=${t("googlehome.pick_a_thermostat")} hint=${t("googlehome.in_the_editor")} />`;
  const d = known(slug(name));
  const target = d.temp ?? 20;
  return html`
    <div class="gh-thermo">
      <button class="gh-thermo-name" onClick=${() => openSheet(DeviceSheet, { w, name, kind: "thermostat" })}>
        <${Icon} name="thermometer" size=${16} /><span>${w.name || name}</span>
        ${d.mode && html`<span class="gh-thermo-mode">${d.mode}</span>`}
      </button>
      <${Stepper} target=${target} sub=${d.temp === undefined ? t("googlehome.state_unknown") : ""} onStep=${(by) => say(w, name, "temp", target + by * 0.5)} />
    </div>`;
}

const span = (r) => t("googlehome.from_to", { low: degrees(r.low, r.scale), high: degrees(r.high, r.scale) });
const nestMode = (m) => t(`googlehome.n_${String(m).toLowerCase()}`);

function NestThermostat({ w, id, r }) {
  const step = (by) => act(w, "thermostat", { nest: id, kind: "step", value: by * (r.scale === "F" ? 1 : 0.5) });
  const ranged = r.mode === "HEATCOOL";
  const doing = r.hvac && r.hvac !== "OFF" ? t(`googlehome.h_${r.hvac.toLowerCase()}`) : nestMode(r.mode ?? "OFF");
  const sub = [r.temp !== undefined && t("googlehome.now_n", { n: degrees(r.temp, r.scale) }), r.humidity !== undefined && `${r.humidity}%`]
    .filter(Boolean).join(" · ");
  return html`
    <div class="gh-thermo${r.hvac === "HEATING" ? " heating" : r.hvac === "COOLING" ? " cooling" : ""}">
      <button class="gh-thermo-name" onClick=${() => openSheet(NestSheet, { w, id })}>
        <${Icon} name="thermometer" size=${16} /><span>${w.name || r.name}</span><span class="gh-thermo-mode">${doing}</span>
      </button>
      ${["OFF", "ECO"].includes(r.mode) || (!ranged && r.target === undefined)
        ? html`<span class="gh-target"><span class="gh-target-now">${degrees(r.temp, r.scale)}</span><span class="gh-target-sub">${sub.split(" · ")[1] ?? ""}</span></span>`
        : html`<${Stepper} target=${r.target} text=${ranged ? span(r) : undefined} unit=${r.scale} sub=${sub} onStep=${step} />`}
    </div>`;
}

function NestSheet({ w, id }) {
  const r = state.value.googlehome_nest?.[id];
  if (!r) return html`<div class="sheet-body"><h2 class="sheet-title">${t("googlehome.not_found")}</h2></div>`;
  const step = (by) => act(w, "thermostat", { nest: id, kind: "step", value: by * (r.scale === "F" ? 1 : 0.5) });
  return html`
    <div class="sheet-body gh-sheet">
      <h2 class="sheet-title">${r.name}</h2>
      <p class="sheet-sub">${[r.room, r.online === false && t("googlehome.offline")].filter(Boolean).join(" · ")}</p>
      <div class="gh-controls">
        <div class="gh-facts">
          ${r.temp !== undefined && html`<span><${Icon} name="thermometer" size=${16} />${degrees(r.temp, r.scale)}</span>`}
          ${r.humidity !== undefined && html`<span><${Icon} name="drop" size=${16} />${r.humidity}%</span>`}
          ${r.hvac && html`<span><${Icon} name=${r.hvac === "COOLING" ? "snowflake" : "fire"} size=${16} />${t(`googlehome.h_${r.hvac.toLowerCase()}`)}</span>`}
        </div>
        ${!["OFF", "ECO"].includes(r.mode) && html`<${Stepper} big target=${r.target} text=${r.mode === "HEATCOOL" ? span(r) : undefined}
          unit=${r.scale} onStep=${step} />`}
        <${Choices} title=${t("googlehome.mode")} options=${NEST_MODES.filter((m) => r.modes?.includes(m))} current=${r.mode} show=${nestMode}
          onPick=${(m) => act(w, "thermostat_mode", { nest: id, mode: m })} />
      </div>
    </div>`;
}

// Speakers, screens and groups on the network

function castLine(c) {
  if (c.online === false) return t("googlehome.offline");
  if (c.hub) return t("googlehome.showing_dashhub");
  if (c.title) return [c.title, c.artist].filter(Boolean).join(" · ");
  return c.app ?? t("googlehome.idle");
}

function Speaker({ w, id, c }) {
  return html`
    <div class="gh-speaker${c.playing ? " on" : ""}">
      <div class="gh-speaker-head">
        ${c.art ? html`<img class="gh-art" src=${c.art} alt="" loading="lazy" />`
          : html`<span class="gh-art gh-art-icon"><${Icon} name=${c.kind === "group" ? "group" : c.kind === "screen" ? "tv" : "speaker"} size=${20} /></span>`}
        <span class="gh-speaker-text"><span class="gh-speaker-name">${c.name}</span><span class="gh-chip-state">${castLine(c)}</span></span>
        ${c.has && html`<button class="gh-round" aria-label=${t(c.playing ? "googlehome.m_pause" : "googlehome.m_play")}
          onClick=${() => act(w, "media", { device: id, command: "toggle" })}><${Icon} name=${c.playing ? "pause" : "play"} size=${22} /></button>`}
      </div>
      ${c.volume !== undefined && html`
        <div class="gh-speaker-volume">
          <button class="gh-mute${c.muted ? " on" : ""}" aria-pressed=${Boolean(c.muted)} aria-label=${t("googlehome.m_mute")}
            onClick=${() => act(w, "media", { device: id, command: "mute" })}><${Icon} name=${c.muted ? "volume-off" : "volume"} size=${18} /></button>
          <${Range} label=${t("googlehome.volume")} value=${Math.round(c.volume * 100)} show=${pct}
            onSet=${(v) => act(w, "set_volume", { device: id, percent: v })} />
        </div>`}
    </div>`;
}

function Speakers({ w }) {
  const all = casts();
  const picked = (w.devices ?? []).map((d) => d.value ?? d);
  const ids = (picked.length ? picked : Object.keys(all)).filter((id) => all[id]);
  ids.sort((a, b) => (all[b].playing - all[a].playing) || all[a].name.localeCompare(all[b].name));
  if (!ids.length) return html`<${Empty} icon="speaker" title=${t("googlehome.no_speakers")} hint=${t("googlehome.no_speakers_hint")} />`;
  return html`<div class="gh-speakers" data-noswipe>${ids.map((id) => html`<${Speaker} key=${id} w=${w} id=${id} c=${all[id]} />`)}</div>`;
}

player.register("googlehome.player", {
  read: (w) => {
    const c = casts()[w.device];
    return c && { has: c.has, title: c.title, artist: c.artist, playing: c.playing, pos: c.pos, dur: c.dur, at: c.at, app: c.app ?? "googlehome" };
  },
  art: (m, w) => casts()[w.device]?.art ?? "",
  actions: { toggle: "googlehome.media", next: "googlehome.media", prev: "googlehome.media", seek: "googlehome.seek" },
  params: (w, name) => ({ device: w.device, command: { toggle: "toggle", next: "next", prev: "previous" }[name] }),
  lyrics: (m) => `/p/media/lyrics?${new URLSearchParams({ title: m.title, artist: m.artist ?? "", dur: m.dur ?? 0 })}`,
  hint: () => t("googlehome.cast_something"),
});

// Talking to Google Assistant

function Assistant({ w }) {
  const [text, setText] = useState("");
  const [loud, setLoud] = useState(false);
  const [sent, setSent] = useState(false);
  if (!link().signed_in) return html`<${NotReady} />`;
  const quick = listOf(w.quick);
  const ask = (words) => {
    if (!words.trim() || editing.value) return;
    act(w, loud ? "broadcast" : "ask", loud ? { message: words } : { text: words });
    setText("");
    setSent(true);
    setTimeout(() => setSent(false), 1500);
  };
  const feed = (state.value.googlehome_feed ?? []).slice(-12);
  return html`
    <div class="gh-assistant">
      <form class="gh-ask" onSubmit=${(ev) => { ev.preventDefault(); ask(text); }}>
        ${w.broadcast !== false && html`<button type="button" class="gh-round${loud ? " on" : ""}" aria-pressed=${loud}
          aria-label=${t("googlehome.broadcast_mode")} onClick=${() => setLoud(!loud)}><${Icon} name="megaphone" size=${20} /></button>`}
        <${TextField} value=${text} label=${t(loud ? "googlehome.message" : "googlehome.command")}
          placeholder=${t(loud ? "googlehome.message_to_broadcast" : "googlehome.ask_placeholder")} disabled=${editing.value} onInput=${setText} />
        <button class="gh-round${sent ? " on" : ""}" aria-label=${t("googlehome.send")}><${Icon} name=${sent ? "check" : "send"} size=${20} /></button>
      </form>
      ${quick.length > 0 && html`<div class="gh-chips gh-quick" data-noswipe>${quick.map((q) => html`<${Button} key=${q} text=${q} onClick=${() => ask(q)} />`)}</div>`}
      <div class="gh-answers" data-noswipe>
        ${feed.length ? feed.slice().reverse().map((e) => html`
          <div key=${e.id} class="gh-answer">
            <span class="gh-asked"><${Icon} name=${e.icon} size=${14} />${e.title}</span>
            ${e.body && html`<span class="gh-replied">${e.body}</span>`}
          </div>`) : html`<span class="gh-none">${t("googlehome.ask_hint")}</span>`}
      </div>
    </div>`;
}

registerWidget("googlehome.speakers", Speakers);
registerWidget("googlehome.device", Device);
registerWidget("googlehome.room", Room);
registerWidget("googlehome.thermostat", Thermostat);
registerWidget("googlehome.assistant", Assistant);

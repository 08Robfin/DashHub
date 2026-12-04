const { html, hooks, state, editing, now, registerWidget, Icon, Key, Feed, Empty, run, openSheet, t, locale } = window.DashHub;
const { useState, useEffect, useRef } = hooks;

const STATES = {
  on: "homeassistant.s_on", off: "homeassistant.s_off", open: "homeassistant.s_open", closed: "homeassistant.s_closed",
  opening: "homeassistant.s_opening", closing: "homeassistant.s_closing", locked: "homeassistant.s_locked",
  unlocked: "homeassistant.s_unlocked", locking: "homeassistant.s_locking", unlocking: "homeassistant.s_unlocking",
  jammed: "homeassistant.s_jammed", home: "homeassistant.s_home", not_home: "homeassistant.s_away",
  playing: "homeassistant.s_playing", paused: "homeassistant.s_paused", idle: "homeassistant.s_idle",
  standby: "homeassistant.s_standby", buffering: "homeassistant.s_buffering", unavailable: "homeassistant.s_unavailable",
  unknown: "homeassistant.s_unknown", heat: "homeassistant.s_heat", cool: "homeassistant.s_cool",
  heat_cool: "homeassistant.s_heat_cool", auto: "homeassistant.s_auto", dry: "homeassistant.s_dry",
  fan_only: "homeassistant.s_fan_only", cleaning: "homeassistant.s_cleaning", docked: "homeassistant.s_docked",
  returning: "homeassistant.s_returning", error: "homeassistant.s_error", armed_home: "homeassistant.s_armed_home",
  armed_away: "homeassistant.s_armed_away", armed_night: "homeassistant.s_armed_night",
  armed_vacation: "homeassistant.s_armed_vacation", disarmed: "homeassistant.s_disarmed",
  triggered: "homeassistant.s_triggered", pending: "homeassistant.s_pending", arming: "homeassistant.s_arming",
  active: "homeassistant.s_running",
};
const OPENS = ["homeassistant.s_open", "homeassistant.s_closed"];
const SENSES = ["homeassistant.s_detected", "homeassistant.s_clear"];
const BINARY = {
  door: OPENS, window: OPENS, opening: OPENS, garage_door: OPENS, motion: SENSES, occupancy: SENSES, presence: SENSES,
  smoke: SENSES, gas: SENSES, carbon_monoxide: SENSES, moisture: SENSES, sound: SENSES, vibration: SENSES,
  problem: SENSES, safety: SENSES, tamper: SENSES,
};
const TOGGLES = ["light", "switch", "fan", "input_boolean", "siren", "humidifier"];
const RUNS = ["script", "scene", "button", "input_button"];
const PASSIVE = ["sensor", "binary_sensor", "person", "device_tracker", "zone", "sun", "weather", "todo", "event", "input_text", "text",
  "input_datetime", "calendar"];
const SWATCHES = ["#ff3b30", "#ff8a3d", "#ffd60a", "#34c759", "#32d3e6", "#3478f6", "#af52de", "#ff5fa2"];

const link = () => state.value.homeassistant ?? {};
const record = (id) => state.value.homeassistant_entities?.[0]?.[id];
const domainOf = (id) => String(id ?? "").split(".")[0];
const fmt = (n) => Number(n).toLocaleString(locale(), { maximumFractionDigits: 2 });
const pct = (ratio) => t("homeassistant.n_percent", { n: Math.round((ratio ?? 0) * 100) });
const degrees = (n) => (n === undefined || n === null ? "…" : t("homeassistant.n_degrees", { n: fmt(n) }));
const label = (value) => (STATES[value] ? t(STATES[value]) : String(value));
const act = (w, name, params) => !editing.value && run(w, `homeassistant.${name}`, params);
const command = (w, entity, name) => act(w, "command", { entity, command: name });
const span = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function describe(id, e) {
  const domain = domainOf(id);
  const s = e.state;
  if (s === "unavailable" || s === "unknown") return t(STATES[s]);
  if (domain === "binary_sensor" && BINARY[e.cls]) return t(BINARY[e.cls][s === "on" ? 0 : 1]);
  if (typeof s === "number") return e.unit ? `${fmt(s)} ${e.unit}` : fmt(s);
  if (e.cls === "timestamp" && !isNaN(Date.parse(s))) return new Date(s).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" });
  if (RUNS.includes(domain)) return "";
  if (domain === "light" && e.on && e.level) return pct(e.level);
  if (domain === "climate") return e.target === undefined ? label(s) : `${label(s)}, ${degrees(e.target)}`;
  if (domain === "cover" && e.on && e.level !== undefined) return pct(e.level);
  if (domain === "media_player" && e.title) return e.artist ? `${e.title}, ${e.artist}` : e.title;
  if (domain === "timer" && s === "active" && e.ends) return span(Math.max(0, e.ends - now()));
  if (domain === "timer" && s === "paused" && e.left) return `${t(STATES.paused)}, ${e.left}`;
  if (domain === "update") return t(e.on ? "homeassistant.update_ready" : "homeassistant.up_to_date");
  return label(s);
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

const asked = new Set();
function useEntity(id) {
  const e = record(id);
  const connected = link().connected;
  useEffect(() => {
    if (!id || !connected || e || asked.has(id)) return;
    asked.add(id);
    fetch(`/p/homeassistant/watch?entity=${encodeURIComponent(id)}`).catch(() => asked.delete(id));
  }, [id, connected, e === undefined]);
  const ticking = e?.state === "active" && e.ends;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return e;
}

function Missing({ picked, icon, pick }) {
  if (!link().connected) return html`<${Empty} icon="home" title=${t("homeassistant.not_connected")} hint=${t("homeassistant.check_the_extension")} />`;
  if (!picked) return html`<${Empty} icon=${icon} title=${pick} hint=${t("homeassistant.in_the_editor")} />`;
  return html`<${Empty} icon=${icon} title=${t("homeassistant.not_found")} hint=${picked} />`;
}

function tapOf(w, id, e) {
  const domain = domainOf(id);
  const mode = w.tap ?? "auto";
  const sheet = () => openSheet(Sheet, { w, id });
  if (mode === "none" || PASSIVE.includes(domain)) return null;
  if (mode === "sheet") return sheet;
  if (mode === "toggle" || TOGGLES.includes(domain)) return () => act(w, "entity", { entity: id, mode: "toggle" });
  if (RUNS.includes(domain)) return () => act(w, "entity", { entity: id, mode: "on" });
  if (domain === "media_player" && e.state !== "off") return () => command(w, id, "play_pause");
  return sheet;
}

function Tile({ w }) {
  const id = w.entity;
  const e = useEntity(id);
  if (!e) return html`<${Missing} picked=${id} icon="home" pick=${t("homeassistant.pick_a_device_first")} />`;
  const name = w.name || e.name;
  const text = describe(id, e);
  const tap = tapOf(w, id, e);
  if (!tap) {
    return html`
      <div class="value ha-value">
        <span class="value-head"><${Icon} name=${w.icon || e.icon} size=${18} /><span>${name}</span></span>
        <span class="value-text" style=${{ "--n": Math.max(4, text.length) }}>${text}</span>
      </div>`;
  }
  return html`
    <${Key} class="ha-tile" active=${e.on} label=${text ? `${name}, ${text}` : name} onPress=${tap}
      onHold=${() => onRelease(() => openSheet(Sheet, { w, id }))}>
      <${Icon} name=${w.icon || e.icon} size=${30} />
      <span class="key-label">${name}</span>
      ${text && html`<span class="ha-state">${text}</span>`}
    <//>`;
}

function Range({ label: name, value, min = 0, max = 100, step = 1, show, onSet }) {
  const [local, setLocal] = useState(null);
  const shown = local ?? value ?? min;
  return html`
    <label class="ha-range">
      <span class="ha-range-head"><span>${name}</span><span>${show(shown)}</span></span>
      <input type="range" min=${min} max=${max} step=${step} value=${shown}
        style=${{ "--v": `${max > min ? ((shown - min) / (max - min)) * 100 : 0}%` }}
        onInput=${(ev) => setLocal(Number(ev.currentTarget.value))}
        onChange=${(ev) => { onSet(Number(ev.currentTarget.value)); setTimeout(() => setLocal(null), 1500); }} />
    </label>`;
}

function Button({ icon, text, on, onClick, wide }) {
  return html`
    <button class="ha-btn${on ? " on" : ""}${wide ? " wide" : ""}" aria-pressed=${on === undefined ? undefined : Boolean(on)} onClick=${onClick}>
      ${icon && html`<${Icon} name=${icon} size=${22} />`}<span>${text}</span>
    </button>`;
}

function Choices({ title, options, current, onPick, named }) {
  if (!options?.length) return null;
  return html`
    <div class="ha-group" role="group" aria-label=${title}>
      <span class="ha-group-title">${title}</span>
      <div class="ha-chips">
        ${options.map((o) => html`<${Button} key=${o} text=${named ? label(o) : String(o)} on=${o === current} onClick=${() => onPick(o)} />`)}
      </div>
    </div>`;
}

function Stepper({ w, id, e, big }) {
  const step = (by) => act(w, "temperature", { entity: id, kind: "step", value: by * (e.step || 0.5) });
  return html`
    <div class="ha-stepper${big ? " big" : ""}">
      <button class="ha-round" aria-label=${t("homeassistant.cooler")} onClick=${() => step(-1)}><${Icon} name="minus" size=${24} /></button>
      <span class="ha-target">
        <span class="ha-target-now">${degrees(e.target ?? e.current)}</span>
        <span class="ha-target-sub">${e.target === undefined ? label(e.state) : t("homeassistant.now_n", { n: degrees(e.current) })}</span>
      </span>
      <button class="ha-round" aria-label=${t("homeassistant.warmer")} onClick=${() => step(1)}><${Icon} name="plus" size=${24} /></button>
    </div>`;
}

function Controls({ w, id, e }) {
  const domain = domainOf(id);
  const toggle = html`<${Button} wide icon="power" text=${t(e.on ? "homeassistant.turn_off" : "homeassistant.turn_on")} on=${e.on}
    onClick=${() => act(w, "entity", { entity: id, mode: "toggle" })} />`;
  const level = (name) => e.level !== undefined && html`<${Range} label=${name} value=${Math.round(e.level * 100)} show=${(v) => pct(v / 100)}
    onSet=${(v) => act(w, "set_level", { entity: id, percent: v })} />`;
  const option = (kind) => (o) => act(w, "option", { entity: id, option: `${kind}:${o}` });
  const row = (...names) => html`<div class="ha-row">${names.map(([name, icon, text]) => html`
    <${Button} key=${name} icon=${icon} text=${text} onClick=${() => command(w, id, name)} />`)}</div>`;
  switch (domain) {
    case "light":
      return html`
        ${toggle}
        ${e.dim && level(t("homeassistant.brightness"))}
        ${e.white && html`<${Range} label=${t("homeassistant.white_temperature")} value=${e.kelvin ?? e.min_k ?? 2700} min=${e.min_k ?? 2000}
          max=${e.max_k ?? 6500} step=${100} show=${(v) => `${v} K`}
          onSet=${(v) => act(w, "color", { light: id, kind: "white", kelvin: v })} />`}
        ${e.color && html`
          <div class="ha-group" role="group" aria-label=${t("homeassistant.color")}>
            <span class="ha-group-title">${t("homeassistant.color")}</span>
            <div class="ha-chips">
              ${SWATCHES.map((c) => html`<button key=${c} class="ha-swatch" style=${{ background: c }} aria-label=${c}
                onClick=${() => act(w, "color", { light: id, kind: "color", color: c })} />`)}
            </div>
          </div>`}
        <${Choices} title=${t("homeassistant.effect")} options=${e.effects} current=${e.effect} onPick=${option("effect")} />`;
    case "climate":
      return html`
        <${Stepper} w=${w} id=${id} e=${e} big />
        <${Choices} named title=${t("homeassistant.mode")} options=${e.modes} current=${e.state} onPick=${option("mode")} />
        <${Choices} title=${t("homeassistant.preset")} options=${e.presets} current=${e.preset} onPick=${option("preset")} />`;
    case "cover":
    case "valve":
      return html`
        ${row(["open", "chevron-up", t("homeassistant.open")], ["stop", "stop", t("homeassistant.stop")], ["close", "chevron-down", t("homeassistant.close")])}
        ${level(t("homeassistant.position"))}`;
    case "fan":
      return html`
        ${toggle}
        ${level(t("homeassistant.speed"))}
        ${e.turning !== undefined && html`<${Button} wide icon="refresh" text=${t("homeassistant.oscillation")} on=${e.turning}
          onClick=${() => act(w, "service", { service: "fan.oscillate", entity: id, data: JSON.stringify({ oscillating: !e.turning }) })} />`}
        <${Choices} title=${t("homeassistant.preset")} options=${e.presets} current=${e.preset} onPick=${option("preset")} />`;
    case "media_player":
      return html`
        ${row(["previous", "prev", t("homeassistant.previous_track")],
          ["play_pause", e.state === "playing" ? "pause" : "play", t(e.state === "playing" ? "homeassistant.pause" : "homeassistant.play")],
          ["next", "next", t("homeassistant.next_track")])}
        ${level(t("homeassistant.volume"))}
        <div class="ha-row">
          <${Button} icon=${e.muted ? "volume-off" : "volume"} text=${t("homeassistant.mute_or_unmute")} on=${e.muted} onClick=${() => command(w, id, "mute")} />
          <${Button} icon="power" text=${t(e.state === "off" ? "homeassistant.turn_on" : "homeassistant.turn_off")} on=${e.state !== "off"}
            onClick=${() => act(w, "entity", { entity: id, mode: e.state === "off" ? "on" : "off" })} />
        </div>
        <${Choices} title=${t("homeassistant.source")} options=${e.sources} current=${e.source} onPick=${option("source")} />`;
    case "lock":
      return row(["lock", "lock", t("homeassistant.lock")], ["unlock", "lock-open", t("homeassistant.unlock")]);
    case "alarm_control_panel":
      return html`
        ${row(["arm_home", "home", t("homeassistant.arm_home")], ["arm_away", "shield", t("homeassistant.arm_away")],
          ["arm_night", "moon", t("homeassistant.arm_night")])}
        ${row(["disarm", "lock-open", t("homeassistant.disarm")])}`;
    case "vacuum":
      return row(["start", "play", t("homeassistant.start")], ["pause", "pause", t("homeassistant.pause")],
        ["dock", "home", t("homeassistant.back_to_the_dock")], ["locate", "map-pin", t("homeassistant.locate")]);
    case "input_select":
    case "select":
      return html`<${Choices} title=${t("homeassistant.option")} options=${e.options} current=${e.state} onPick=${option("option")} />`;
    case "input_number":
    case "number":
      return html`<${Range} label=${t("homeassistant.value")} value=${e.state} min=${e.min} max=${e.max} step=${e.step}
        show=${(v) => (e.unit ? `${fmt(v)} ${e.unit}` : fmt(v))}
        onSet=${(v) => act(w, "set_level", { entity: id, percent: e.max > e.min ? ((v - e.min) / (e.max - e.min)) * 100 : 0 })} />`;
    case "humidifier":
      return html`${toggle}${level(t("homeassistant.humidity"))}`;
    case "counter":
      return row(["decrement", "minus", t("homeassistant.remove_one")], ["increment", "plus", t("homeassistant.add_one")],
        ["reset", "refresh", t("homeassistant.reset")]);
    case "timer":
      return row(["start", "play", t("homeassistant.start")], ["pause", "pause", t("homeassistant.pause")], ["cancel", "x", t("homeassistant.cancel")]);
    case "automation":
      return html`${row(["trigger", "play", t("homeassistant.run_now")])}${toggle}`;
    case "update":
      return e.on ? row(["install", "download", t("homeassistant.install")]) : null;
    case "camera":
      return html`<${Picture} id=${id} every=${2} />`;
    default:
      return RUNS.includes(domain)
        ? html`<${Button} wide icon="play" text=${t("homeassistant.run_now")} onClick=${() => act(w, "entity", { entity: id, mode: "on" })} />`
        : PASSIVE.includes(domain) ? null : toggle;
  }
}

function Sheet({ w, id }) {
  const e = useEntity(id);
  if (!e) return html`<div class="sheet-body"><h2 class="sheet-title">${t("homeassistant.not_found")}</h2></div>`;
  return html`
    <div class="sheet-body ha-sheet">
      <h2 class="sheet-title">${e.name}</h2>
      <p class="sheet-sub">${describe(id, e)}</p>
      <div class="ha-controls"><${Controls} w=${w} id=${id} e=${e} /></div>
    </div>`;
}

function Thermostat({ w }) {
  const id = w.entity;
  const e = useEntity(id);
  if (!e) return html`<${Missing} picked=${id} icon="thermometer" pick=${t("homeassistant.pick_a_thermostat_first")} />`;
  return html`
    <div class="ha-thermo">
      <button class="ha-thermo-name" onClick=${() => openSheet(Sheet, { w, id })} aria-label=${t("homeassistant.controls_of", { name: w.name || e.name })}>
        <${Icon} name="thermometer" size=${16} /><span>${w.name || e.name}</span><span class="ha-thermo-mode">${label(e.state)}</span>
      </button>
      <${Stepper} w=${w} id=${id} e=${e} />
    </div>`;
}

const inView = (el) => {
  if (!el || document.hidden || el.closest("[inert]")) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
};

function Picture({ id, every }) {
  const box = useRef(null);
  const [shot, setShot] = useState(0);
  const [broken, setBroken] = useState(false);
  const off = editing.value;
  useEffect(() => {
    if (off || !id) return;
    let last = 0;
    const look = () => {
      if (Date.now() - last < every * 1000 || !inView(box.current)) return;
      last = Date.now();
      setShot(last);
    };
    look();
    const timer = setInterval(look, 1000);
    return () => clearInterval(timer);
  }, [id, every, off]);
  return html`
    <div class="ha-cam" ref=${box}>
      ${shot && !broken
        ? html`<img alt="" src=${`/p/homeassistant/camera?entity=${encodeURIComponent(id)}&t=${shot}`} onError=${() => setBroken(true)} />`
        : html`<span class="ha-cam-wait"><${Icon} name=${broken ? "eye-off" : "video"} size=${28} /></span>`}
    </div>`;
}

function Camera({ w }) {
  const id = w.entity;
  const e = useEntity(id);
  if (!e) return html`<${Missing} picked=${id} icon="video" pick=${t("homeassistant.pick_a_camera_first")} />`;
  return html`
    <button class="ha-camera" aria-label=${t("homeassistant.larger_view_of", { name: e.name })} onClick=${() => openSheet(Sheet, { w, id })}>
      <${Picture} id=${id} every=${Math.max(2, Number(w.every) || 5)} />
      <span class="ha-camera-name">${e.name}</span>
    </button>`;
}

function Chip({ w, id }) {
  const e = record(id);
  const timer = useRef(0);
  const held = useRef(false);
  if (!e) return null;
  const tap = tapOf(w, id, e) ?? (() => {});
  const text = describe(id, e);
  return html`
    <button class="ha-chip${e.on ? " on" : ""}" aria-pressed=${e.on} aria-label=${text ? `${e.name}, ${text}` : e.name}
      onPointerDown=${() => { held.current = false; timer.current = setTimeout(() => (held.current = true), 600); }}
      onPointerUp=${() => clearTimeout(timer.current)} onPointerLeave=${() => clearTimeout(timer.current)}
      onPointerCancel=${() => clearTimeout(timer.current)} onContextMenu=${(ev) => ev.preventDefault()}
      onClick=${() => (held.current ? openSheet(Sheet, { w, id }) : tap())}>
      <${Icon} name=${e.icon} size=${20} />
      <span class="ha-chip-name">${e.name}</span>
      <span class="ha-chip-state">${text}</span>
    </button>`;
}

function Room({ w }) {
  const room = state.value.homeassistant_rooms?.[w.area];
  if (!room) return html`<${Missing} picked=${w.area} icon="sofa" pick=${t("homeassistant.pick_an_area_first")} />`;
  const lights = room.lights.filter((id) => record(id));
  const lit = lights.filter((id) => record(id).on).length;
  const temp = record(room.temp)?.state ?? room.devices.map((id) => record(id)?.current).find((n) => n !== undefined);
  const humidity = record(room.humidity)?.state;
  const picked = (w.devices ?? []).map((d) => d.value ?? d);
  return html`
    <div class="ha-room">
      <div class="ha-room-head">
        <span class="ha-room-name">${w.name || room.name}</span>
        <span class="ha-room-air">
          ${temp !== undefined && html`<span><${Icon} name="thermometer" size=${15} />${degrees(temp)}</span>`}
          ${humidity !== undefined && html`<span><${Icon} name="drop" size=${15} />${t("homeassistant.n_percent", { n: fmt(humidity) })}</span>`}
        </span>
      </div>
      <div class="ha-room-list" data-noswipe>
        ${lights.length > 0 && html`
          <button class="ha-chip ha-chip-all${lit ? " on" : ""}" aria-pressed=${lit > 0}
            onClick=${() => act(w, "area", { area: w.area, what: "lights", mode: "toggle" })}>
            <${Icon} name="lightbulb" size=${20} />
            <span class="ha-chip-name">${t("homeassistant.the_lights")}</span>
            <span class="ha-chip-state">${lit ? t("homeassistant.n_on", { n: lit }) : t(STATES.off)}</span>
          </button>`}
        ${[...(lights.length > 1 ? lights : []), ...(picked.length ? picked : room.devices)].map((id) => html`<${Chip} key=${id} w=${w} id=${id} />`)}
      </div>
    </div>`;
}

function Todo({ w }) {
  const id = w.entity;
  const e = useEntity(id);
  const [text, setText] = useState("");
  if (!e) return html`<${Missing} picked=${id} icon="list" pick=${t("homeassistant.pick_a_list_first")} />`;
  const items = (state.value.homeassistant_todo?.[id] ?? []).filter((i) => w.done || !i.done);
  const add = (ev) => {
    ev.preventDefault();
    if (!text.trim()) return;
    act(w, "todo_add", { entity: id, item: text.trim() });
    setText("");
  };
  return html`
    <div class="ha-todo">
      <span class="value-head"><${Icon} name="list" size=${18} /><span>${w.name || e.name}</span></span>
      <ul class="ha-todo-list" data-noswipe>
        ${items.map((i) => html`
          <li key=${i.uid}>
            <button class="ha-todo-item${i.done ? " done" : ""}" role="checkbox" aria-checked=${i.done}
              onClick=${() => act(w, "todo_check", { entity: id, uid: i.uid, done: !i.done })}>
              <span class="ha-tick">${i.done && html`<${Icon} name="check" size=${16} />`}</span><span>${i.summary}</span>
            </button>
          </li>`)}
        ${!items.length && html`<li class="ha-todo-none">${t("homeassistant.nothing_left")}</li>`}
      </ul>
      ${w.add !== false && html`
        <form class="ha-todo-add" onSubmit=${add}>
          <input value=${text} placeholder=${t("homeassistant.add_an_item")} aria-label=${t("homeassistant.add_an_item")}
            disabled=${editing.value} onInput=${(ev) => setText(ev.currentTarget.value)} />
          <button class="ha-round" aria-label=${t("homeassistant.add_an_item")}><${Icon} name="plus" size=${22} /></button>
        </form>`}
    </div>`;
}

function Activity() {
  return html`<${Feed} items=${state.value.homeassistant_feed}
    empty=${{ icon: "bell", title: t("homeassistant.nothing_yet"), hint: t("homeassistant.banners_show_up_here") }} />`;
}

registerWidget("homeassistant.entity", Tile);
registerWidget("homeassistant.thermostat", Thermostat);
registerWidget("homeassistant.camera", Camera);
registerWidget("homeassistant.room", Room);
registerWidget("homeassistant.todo", Todo);
registerWidget("homeassistant.activity", Activity);

window.DashHub.player.register("homeassistant.player", {
  read: (w) => {
    const m = state.value.homeassistant_media?.[w.entity];
    return m && { ...m, has: !!m.title, app: "homeassistant" };
  },
  art: (m, w) => (m.art ? `/p/homeassistant/art?entity=${encodeURIComponent(w.entity)}&t=${encodeURIComponent(m.title)}` : ""),
  actions: { toggle: "homeassistant.command", next: "homeassistant.command", prev: "homeassistant.command", seek: "homeassistant.seek" },
  params: (w, name) => ({ entity: w.entity, command: { toggle: "play_pause", next: "next", prev: "previous" }[name] }),
  lyrics: (m) => `/p/media/lyrics?${new URLSearchParams({ title: m.title, artist: m.artist, dur: m.dur })}`,
  hint: () => t("homeassistant.play_something_on_this_speaker"),
});

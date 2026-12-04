// A fictional community extension, only for the film: habit streaks drawn with the real plugin API.
const { html, state, registerWidget, run, Key, Icon } = window.DashHub;

const data = () => state.value.habits ?? { list: [], calendar: [], best: 0 };

function Calendar() {
  const h = data();
  const weeks = Math.ceil(h.calendar.length / 7);
  return html`
    <div class="hb-cal">
      <div class="hb-head"><span><${Icon} name="fire" size=${18} />Streaks</span><span class="hb-best">Best run <b>${h.best} days</b></span></div>
      <div class="hb-grid" style=${`grid-template-columns:repeat(${weeks},1fr)`}>
        ${h.calendar.map((v, i) => html`<i key=${i} class=${`l${v}${i === h.calendar.length - 1 ? " today" : ""}`}></i>`)}
      </div>
    </div>`;
}

function Today() {
  const h = data();
  const done = h.list.filter((x) => x.done).length, all = h.list.length || 1;
  const R = 40, C = 2 * Math.PI * R;
  return html`
    <div class="hb-today">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r=${R} class="hb-track" />
        <circle cx="50" cy="50" r=${R} class="hb-arc" stroke-dasharray=${`${(C * done) / all} ${C}`} transform="rotate(-90 50 50)" />
      </svg>
      <span class="hb-count"><b>${done}</b><span>of ${all}</span></span>
      <span class="hb-sub">${done === all ? "All done today" : "Done today"}</span>
    </div>`;
}

function Habit({ w }) {
  const x = data().list.find((h) => h.id === w.habit);
  if (!x) return null;
  return html`
    <${Key} class="hb-key" label=${x.label} active=${x.done} onPress=${() => run(w, "habits.tick", { habit: x.id })}>
      <${Icon} name=${x.done ? "check" : x.icon} size=${34} />
      <span class="hb-name">${x.label}</span>
      <span class="hb-streak"><${Icon} name="fire" size=${14} />${x.streak} days</span>
    <//>`;
}

registerWidget("habits.calendar", Calendar);
registerWidget("habits.today", Today);
registerWidget("habits.habit", Habit);

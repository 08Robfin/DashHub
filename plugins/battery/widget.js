// Batteries, la plus faible en premier. En liste dans une grande tuile, en jauge en arc dans une petite.
const { html, state, registerWidget, Icon, t, Empty } = window.DashHub;

// arc de 240 degrés, ouvert vers le bas
const ARC = "M13.6 71 A42 42 0 1 1 86.4 71";

function Batteries() {
  const b = state.value.battery ?? {};
  const list = b.list ?? [];
  const low = 20;
  if (!list.length) {
    return html`<${Empty} icon="battery" title=${t("Aucun appareil sans fil")} hint=${t("Souris, casques et manettes connectés apparaissent ici avec leur charge.")} />`;
  }
  return html`
    <ul class="bt">
      ${list.map((d) => html`
        <li key=${d.name} class=${`bt-item${d.level <= low && !d.charging && !d.offline ? " low" : ""}${d.offline ? " off" : ""}`}>
          <span class="bt-icon"><${Icon} name=${d.icon} size=${20} /></span>
          <span class="bt-name">${d.name}</span>
          ${d.charging && html`<span class="bt-bolt"><${Icon} name="bolt" size=${14} /></span>`}
          <span class="bt-level">${d.offline && html`<span class="bt-off">${t("déconnecté, ")}</span>`}${t("{level} %", { level: d.level })}</span>
          <span class="bt-track"><span class="bt-fill" style=${{ width: `${d.level}%` }} /></span>
          <svg class="bt-arc" viewBox="0 0 100 78" aria-hidden="true">
            <path d=${ARC} pathLength="100" />
            ${d.level > 0 && html`<path class="bt-arc-fill" d=${ARC} pathLength="100" stroke-dasharray=${`${d.level} 100`} />`}
          </svg>
        </li>`)}
    </ul>`;
}

registerWidget("battery.list", Batteries);

// Météo du moment, et prévisions en grand au toucher.
const { html, state, registerWidget, Icon, Key, openSheet, t, locale, Empty } = window.DashHub;

// appelée pendant le rendu, jamais au chargement: la langue arrive après
const dayName = (iso, i) => (i === 0 ? t("weather.today") : new Date(`${iso}T12:00`).toLocaleDateString(locale(), { weekday: "long" }));

function Forecast() {
  const w = state.value.weather ?? {};
  if (w.temp === undefined) return html`<div class="sheet-body"><h2 class="sheet-title">${t("weather.weather_unavailable")}</h2></div>`;
  return html`
    <div class="sheet-body wf">
      <div class="wf-head">
        <${Icon} name=${w.icon} size=${44} />
        <span class="wx-temp">${w.temp}°</span>
        <div>
          <h2 class="sheet-title">${w.city}</h2>
          <p class="sheet-sub">${t("weather.condition_feels_like_feels", { condition: w.condition, feels: w.feels })}</p>
        </div>
      </div>
      <ol class="wf-hours" aria-label=${t("weather.next_hours")}>
        ${(w.hours ?? []).map((h) => html`
          <li key=${h.time}>
            <span class="wf-time">${h.time}</span>
            <${Icon} name=${h.icon} size=${26} />
            <span class="wf-temp">${h.temp}°</span>
            <span class="wf-rain"><${Icon} name="drop" size=${13} />${t("weather.n", { n: h.rain ?? 0 })}</span>
          </li>`)}
      </ol>
      <ol class="wf-days" aria-label=${t("weather.next_days")}>
        ${(w.days ?? []).map((d, i) => html`
          <li key=${d.date}>
            <span class="wf-day">${dayName(d.date, i)}</span>
            <${Icon} name=${d.icon} size=${22} />
            <span class="wf-cond">${d.condition}</span>
            <span class="wf-rain"><${Icon} name="drop" size=${13} />${t("weather.n", { n: d.rain ?? 0 })}</span>
            <span class="wf-range">${d.low}° / ${d.high}°</span>
          </li>`)}
      </ol>
    </div>`;
}

function Now({ w: widget }) {
  const w = state.value.weather ?? {};
  if (w.temp === undefined) {
    return html`<${Empty} icon="cloud-sun" title=${t("weather.weather_not_set_up")} hint=${t("weather.set_your_city_in_the_editor")} />`;
  }
  const body = html`
    <${Icon} name=${w.icon} size=${40} />
    <span class="wx-temp">${w.temp}°</span>
    <span class="wx-text">
      <span class="wx-cond">${w.condition}</span>
      <span class="wx-more">${t("weather.city_low_to_high", { city: w.city, low: w.low, high: w.high })}</span>
    </span>`;
  if (widget.expand === false) return html`<div class="wx">${body}</div>`;
  return html`<${Key} class="wx" label=${t("weather.weather_in_city_open_the_forecast", { city: w.city })} onPress=${() => openSheet(Forecast)}>${body}<//>`;
}

registerWidget("weather.now", Now);

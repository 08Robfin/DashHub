// Ce que le Hub affiche quand le PC ne répond plus: une alerte, puis au choix une horloge de nuit.
import { useEffect, useState } from "preact/hooks";
import { locale, t } from "../core/i18n";
import { Icon } from "../core/icons";
import { PING_EVERY, carryOn, check, cycle, goToSleep, link, state } from "../core/store";

function useClock(on: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!on) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

export function LinkLayer() {
  const mode = link.value;
  const now = useClock(mode !== "up");
  if (mode === "up") return null;

  const asleep = mode === "sleep";
  const weather = state.value.weather; // dernier relevé reçu avant la coupure
  const time = now.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

  if (asleep) {
    return (
      <div class="link sleep" data-noswipe onPointerDown={() => void check(true)}>
        <time class="link-time">{time}</time>
        <span class="link-date">{now.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}</span>
        {weather?.temp !== undefined && (
          <span class="link-wx"><Icon name={weather.icon} size={28} />{weather.temp}° {weather.condition}</span>
        )}
      </div>
    );
  }
  return (
    <div class="link down" role="alertdialog" aria-modal="true" aria-label={t("hub.pc_not_reachable")} data-noswipe>
      <div class="link-bar" key={cycle.value} style={{ "--every": `${PING_EVERY}s` }} />
      <time class="link-time">{time}</time>
      <p class="link-msg">{t("hub.pc_not_reachable")}</p>
      <div class="link-actions">
        <button type="button" class="link-btn primary" onClick={carryOn}>{t("hub.continue")}</button>
        <button type="button" class="link-btn" onClick={goToSleep}>{t("hub.sleep")}</button>
      </div>
    </div>
  );
}

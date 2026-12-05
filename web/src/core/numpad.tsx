import { signal } from "@preact/signals";
import { useEffect, useRef, useState } from "preact/hooks";
import { lang, t } from "./i18n";
import { Icon } from "./icons";

type Options = { value?: number | null; label?: string; unit?: string; min?: number; max?: number; decimals?: number };
type Ask = Required<Pick<Options, "label" | "unit" | "decimals">> & Pick<Options, "min" | "max"> & { value: string; resolve: (n: number | null) => void };
const asking = signal<Ask | null>(null);
const MAX_DIGITS = 9;

export function numpad(options: Options = {}): Promise<number | null> {
  asking.value?.resolve(null);
  const decimals = Math.max(0, Math.min(6, Math.floor(options.decimals ?? 0)));
  return new Promise((resolve) => {
    asking.value = {
      value: options.value == null || !Number.isFinite(options.value) ? "" : String(+options.value.toFixed(decimals)),
      label: options.label ?? "", unit: options.unit ?? "", min: options.min, max: options.max, decimals, resolve,
    };
  });
}

function finish(n: number | null) {
  const ask = asking.value;
  asking.value = null;
  ask?.resolve(n);
}

export function NumpadLayer() {
  const ask = asking.value;
  const [text, setText] = useState("");
  const [fresh, setFresh] = useState(true);
  const live = useRef({ text, fresh });
  live.current = { text, fresh };
  const repeat = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!ask) return;
    setText(ask.value);
    setFresh(true);
  }, [ask]);

  const negative = ask?.min != null && ask.min < 0;
  const parsed = text === "" || text === "-" || text === "." ? null : Number(text);
  const fits = parsed != null && Number.isFinite(parsed) && (ask?.min == null || parsed >= ask.min) && (ask?.max == null || parsed <= ask.max);

  // The first key replaces the shown value, like a calculator, so a new target needs no erasing.
  const put = (key: string) => {
    if (!ask) return;
    const base = live.current.fresh ? "" : live.current.text;
    setFresh(false);
    if (key === "-") return setText(base.startsWith("-") ? base.slice(1) : `-${base}`);
    if (key === ".") return ask.decimals && !base.includes(".") && setText(`${base || "0"}.`);
    const [, after = ""] = base.split(".");
    if (base.replace(/\D/g, "").length >= MAX_DIGITS || (base.includes(".") && after.length >= ask.decimals)) return;
    setText(base === "0" ? key : base === "-0" ? `-${key}` : base + key);
  };
  const erase = () => {
    setFresh(false);
    setText((now) => now.slice(0, -1));
  };
  const done = () => {
    const { text: now } = live.current;
    const n = Number(now);
    if (now && Number.isFinite(n) && (ask?.min == null || n >= ask.min) && (ask?.max == null || n <= ask.max)) finish(n);
  };
  const stopRepeat = () => clearTimeout(repeat.current);

  useEffect(() => {
    if (!ask) return;
    // Capture phase, so Escape closes this layer and not the sheet under it.
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") finish(null);
      else if (e.key === "Enter") done();
      else if (e.key === "Backspace") erase();
      else if (/^\d$/.test(e.key)) put(e.key);
      else if (e.key === "." || e.key === ",") put(".");
      else if (e.key === "-" && negative) put("-");
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      stopRepeat();
    };
  }, [ask, negative]);

  if (!ask) return null;
  const holdErase = (e: PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    erase();
    const again = (wait: number) => { repeat.current = setTimeout(() => { erase(); again(70); }, wait); };
    again(450);
  };
  const fmt = (n: number) => n.toLocaleString(lang.value);
  const range = ask.min != null && ask.max != null ? t("hub.numpad_range", { min: fmt(ask.min), max: fmt(ask.max) })
    : ask.min != null ? t("hub.numpad_min", { min: fmt(ask.min) }) : ask.max != null ? t("hub.numpad_max", { max: fmt(ask.max) }) : "";
  const corner = ask.decimals ? "." : negative ? "-" : null;
  const key = (k: string) => <button type="button" key={k} class="np-key" onClick={() => put(k)}>{k === "-" ? "±" : k}</button>;

  return (
    <div class="kb np" role="dialog" aria-modal="true" aria-label={ask.label || t("hub.numpad")} data-noswipe
      onPointerDown={(e) => e.stopPropagation()}>
      <div class="np-panel">
        <div class="np-side">
          <div class="np-top">
            <span class="np-label">{ask.label}</span>
            <button type="button" class="kb-close" aria-label={t("editor.close")} onClick={() => finish(null)}>
              <Icon name="x" size={22} />
            </button>
          </div>
          <output class={`np-value${fresh && text ? " fresh" : ""}`} aria-live="polite">
            <span class="np-digits">{text || "0"}</span>{ask.unit && <span class="np-unit">{ask.unit}</span>}
          </output>
          <span class={`np-range${parsed != null && !fits ? " bad" : ""}`}>{range}</span>
          <button type="button" class="kb-done np-done" disabled={!fits} onClick={done}>
            <Icon name="check" size={24} />{t("hub.keyboard_done")}
          </button>
        </div>
        <div class="np-keys">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(key)}
          {corner ? key(corner) : <span />}
          {key("0")}
          <button type="button" class="np-key np-erase" aria-label={t("hub.keyboard_erase")}
            onPointerDown={holdErase} onPointerUp={stopRepeat} onPointerCancel={stopRepeat} onLostPointerCapture={stopRepeat}
            onClick={(e) => e.detail === 0 && erase()}><Icon name="backspace" size={26} /></button>
        </div>
      </div>
    </div>
  );
}

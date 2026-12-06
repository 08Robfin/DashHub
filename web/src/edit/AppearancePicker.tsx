import { t } from "../core/i18n";

export type AppearanceMode = "light" | "dark";

export function AppearancePicker({ value, onChange }: { value: AppearanceMode; onChange: (mode: AppearanceMode) => void }) {
  return (
    <div class="appearance-picker" role="group" aria-label={t("editor.color_mode")}>
      {(["light", "dark"] as const).map((mode) => (
        <button key={mode} type="button" class={"appearance-choice" + (value === mode ? " on" : "")}
          aria-pressed={value === mode} onClick={() => onChange(mode)}>
          <span class={"appearance-preview appearance-preview-" + mode} aria-hidden="true">
            <span class="appearance-preview-rail" />
            <span class="appearance-preview-card" /><span class="appearance-preview-card" />
          </span>
          <span class="appearance-choice-label">{t("editor.mode_" + mode)}<span aria-hidden="true">{value === mode ? "✓" : ""}</span></span>
        </button>
      ))}
    </div>
  );
}

import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api, say } from "../core/store";

type Phase = "off" | "idle" | "connecting" | "showing" | "failed";
export type CastState = {
  hub_ip: string; url: string; phase: Phase; error: string | null; failures: number; last_ok: number | null;
  page: boolean; can: "none" | "view" | "control"; reachable?: boolean;
};

export const getCast = (check = false) => api<CastState>("GET", `/api/admin/cast${check ? "?check=1" : ""}`);

export function useCast(every = 3000) {
  const [cast, setCast] = useState<CastState | null>(null);
  const [reachable, setReachable] = useState<boolean | undefined>(undefined);
  const check = async () => {
    const out = await getCast(true).catch(() => null);
    if (out) { setCast(out); setReachable(out.reachable); }
  };
  useEffect(() => {
    let alive = true;
    void check();
    const id = setInterval(() => void getCast().then((c) => alive && setCast(c)).catch(() => {}), every);
    return () => { alive = false; clearInterval(id); };
  }, [every]);
  return { cast: cast && { ...cast, reachable }, check };
}

export function PageCode({ url }: { url: string }) {
  return (
    <div class="cast-qr">
      <img src="/api/admin/qr" width={148} height={148} alt={t("setup.qr_code_of_the_page_address")} />
      <div class="cast-qr-text">
        <strong>{t("setup.open_it_in_a_browser")}</strong>
        <code dir="ltr">{url}</code>
        <span class="hint">{t("setup.scan_it_or_type_the_address")}</span>
      </div>
    </div>
  );
}

function Check({ on, label, pending }: { on: boolean; label: string; pending?: boolean }) {
  return (
    <li class={`cast-check${on ? " on" : ""}${pending ? " pending" : ""}`}>
      <span class="cast-dot" aria-hidden="true" />
      <span>{label}</span>
      <span class="sr">{on ? t("setup.done") : t("setup.not_yet")}</span>
    </li>
  );
}

function diagnose(c: CastState): string | null {
  if (c.reachable === false) return t("setup.the_device_doesnt_answer_at_ip", { ip: c.hub_ip });
  if (c.phase === "failed") return t("setup.the_device_answers_but_refused_the_cast");
  if (c.phase === "showing" && !c.page) return t("setup.the_page_shows_but_hasnt_connected");
  return null;
}

export function CastStatus() {
  const { cast, check } = useCast();
  const [busy, setBusy] = useState(false);
  if (!cast) return null;
  if (!cast.hub_ip) return <span class="hint">{t("setup.no_cast_device_chosen")}</span>;
  const problem = diagnose(cast);
  const recast = async () => {
    setBusy(true);
    try {
      const out = await api<{ ok: boolean; error?: string }>("POST", "/api/admin/cast", {});
      if (!out.ok) say(t("setup.the_device_didnt_answer_check_that"));
      await check();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="cast-status">
      <ul class="cast-checks" aria-label={t("setup.cast_diagnosis")}>
        <Check on={cast.reachable !== false && cast.phase !== "off"} pending={cast.reachable === undefined} label={t("setup.device_answers_on_the_network", { ip: cast.hub_ip })} />
        <Check on={cast.phase === "showing"} pending={cast.phase === "connecting" && cast.reachable !== false} label={t("setup.dashhub_page_showing")} />
        <Check on={cast.page} label={t("setup.page_connected_to_this_pc")} />
        <Check on={cast.can === "control"} label={cast.can === "control" ? t("setup.this_screen_can_act") : t("setup.this_screen_can_only_view")} />
      </ul>
      {problem && <p class="hint warn" role="status">{problem}</p>}
      <div class="row">
        <button type="button" class="btn" disabled={busy} onClick={() => void recast()}>
          <Icon name="broadcast" size={16} />{busy ? t("setup.showing") : t("setup.cast_again")}
        </button>
        <button type="button" class="btn ghost" onClick={() => void check()}>{t("setup.check_again")}</button>
      </div>
      {problem && <PageCode url={cast.url} />}
    </div>
  );
}

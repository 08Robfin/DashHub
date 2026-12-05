import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { discoverDevices, type CastDevice, type CastScreen, type Settings } from "../core/server";
import type { Profile } from "../core/profiles";
import { api, deck, say } from "../core/store";
import { Modal, Switch } from "./ui";

type Phase = "off" | "idle" | "connecting" | "showing" | "waiting" | "failed";
type Reason = "loading" | "missing" | "wrong" | "busy" | "unreachable" | "refused" | null;
export type Screen = CastScreen & {
  url: string; phase: Phase; error: string | null; failures: number; last_ok: number | null; reason: Reason; busy: string | null;
  page: boolean; confirmed: boolean; can: "none" | "view" | "control"; reachable?: boolean;
};
export type CastState = { url: string; casts: Screen[] };

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const PHASES: Record<Phase, string> = {
  off: "setup.cast_phase_idle", idle: "setup.cast_phase_idle", connecting: "setup.cast_phase_connecting",
  showing: "setup.cast_phase_showing", waiting: "setup.cast_phase_waiting", failed: "setup.cast_phase_failed",
};

export const getCast = (check = false) => api<CastState>("GET", `/api/admin/cast${check ? "?check=1" : ""}`);

export function useCast(every = 3000) {
  const [cast, setCast] = useState<CastState | null>(null);
  const [reachable, setReachable] = useState<Record<string, boolean | undefined>>({});
  const check = async () => {
    const out = await getCast(true).catch(() => null);
    if (out) { setCast(out); setReachable(Object.fromEntries(out.casts.map((c) => [c.ip, c.reachable]))); }
  };
  useEffect(() => {
    let alive = true;
    void check();
    const id = setInterval(() => void getCast().then((c) => alive && setCast(c)).catch(() => {}), every);
    return () => { alive = false; clearInterval(id); };
  }, [every]);
  return { cast: cast && { ...cast, casts: cast.casts.map((c) => ({ ...c, reachable: reachable[c.ip] })) }, check };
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

function diagnose(c: Screen): string | null {
  if (c.reachable === false || c.reason === "unreachable") return t("setup.the_device_doesnt_answer_at_ip", { ip: c.ip });
  if (c.phase === "failed") return t("setup.the_device_answers_but_refused_the_cast");
  if (c.phase === "waiting") return t("setup.cast_waits_for", { app: c.busy ?? "" });
  if (c.phase !== "showing" || c.confirmed) return null;
  if (c.reason === "loading") return t("setup.cast_loading");
  if (c.page) return t("setup.cast_wrong_pages");
  return c.reason === "missing" ? t("setup.cast_reloaded") : t("setup.the_page_shows_but_hasnt_connected");
}

function CastStatus({ screen, url, check }: { screen: Screen; url: string; check: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const problem = diagnose(screen);
  const recast = async () => {
    setBusy(true);
    try {
      const out = await api<{ ok: boolean; error?: string }>("POST", "/api/admin/cast", { ip: screen.ip });
      if (!out.ok) say(out.error ? t("setup.cast_failed_because", { error: out.error }) : t("setup.the_device_didnt_answer_check_that"));
      await check();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="cast-status">
      <ul class="cast-checks" aria-label={t("setup.cast_diagnosis")}>
        <Check on={screen.reachable !== false && screen.phase !== "off"} pending={screen.reachable === undefined} label={t("setup.device_answers_on_the_network", { ip: screen.ip })} />
        <Check on={screen.phase === "showing"} pending={screen.phase === "connecting" && screen.reachable !== false} label={t("setup.dashhub_page_showing")} />
        <Check on={screen.page} label={t("setup.page_connected_to_this_pc")} />
        <Check on={screen.confirmed} pending={screen.page && !screen.confirmed} label={t("setup.right_pages_loaded")} />
        <Check on={screen.can === "control"} label={screen.can === "control" ? t("setup.this_screen_can_act") : t("setup.this_screen_can_only_view")} />
      </ul>
      {problem && <p class="hint warn" role="status">{problem}</p>}
      <div class="row">
        <button type="button" class="btn" disabled={busy} onClick={() => void recast()}>
          <Icon name="broadcast" size={16} />{busy ? t("setup.showing") : t("setup.cast_again")}
        </button>
        <button type="button" class="btn ghost" onClick={() => void check()}>{t("setup.check_again")}</button>
      </div>
      {problem && <PageCode url={url} />}
    </div>
  );
}

type Show = "pc" | "profile" | "pages";
const SHOWS: [Show, string][] = [["pc", "setup.shows_follows_the_pc"], ["profile", "setup.a_profile"], ["pages", "setup.some_pages"]];
const showOf = (show: string): Show => (show.startsWith("profile:") ? "profile" : show.startsWith("pages:") ? "pages" : "pc");
const idsOf = (show: string) => show.slice(show.indexOf(":") + 1).split(",");

/** One line for a screen's row: what it shows, by name. */
function summary(show: string) {
  const d = deck.value;
  if (showOf(show) === "profile") {
    const profile = d?.profiles?.find((p) => p.id === idsOf(show)[0]);
    if (profile) return t("setup.shows_profile", { name: profile.name });
  }
  if (showOf(show) === "pages") {
    const pages = (d?.pages ?? []).filter((p) => idsOf(show).includes(p.id));
    if (pages.length === 1) return t("setup.shows_page", { name: pages[0].name });
    if (pages.length) return t("setup.shows_n_pages", { n: pages.length });
  }
  return t("setup.shows_follows_the_pc");
}

function ScreenDialog({ cast, screen, url, check, onSave, onRemove, onClose }: {
  cast: CastScreen; screen?: Screen; url?: string; check: () => Promise<void>;
  onSave: (patch: Partial<CastScreen>) => void; onRemove: () => void; onClose: () => void;
}) {
  const profiles = deck.value?.profiles ?? [];
  const pages = deck.value?.pages ?? [];
  const [kind, setKind] = useState<Show>(showOf(cast.show));
  const [profile, setProfile] = useState(kind === "profile" ? idsOf(cast.show)[0] : profiles[0]?.id ?? "");
  const [picked, setPicked] = useState<string[]>(kind === "pages" ? idsOf(cast.show) : []);
  const [patient, setPatient] = useState(!!cast.patient);
  const chosen = pages.filter((p) => picked.includes(p.id));
  const show = kind === "profile" && profiles.some((p) => p.id === profile) ? `profile:${profile}`
    : kind === "pages" && chosen.length ? `pages:${chosen.map((p) => p.id).join(",")}` : "";
  const ready = kind === "pc" || show !== "";
  const pagesIn = (p: Profile) => (p.pages.length ? pages.filter((x) => p.pages.includes(x.id)) : pages);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const name = cast.name || cast.ip;

  return (
    <Modal title={name} onClose={onClose} footer={<>
      <button type="button" class="btn ghost danger cast-remove" onClick={onRemove}><Icon name="x" size={16} />{t("setup.remove_this_screen")}</button>
      <button type="button" class="btn" onClick={onClose}>{t("setup.cancel")}</button>
      <button type="button" class="btn primary" disabled={!ready} onClick={() => onSave({ show, patient })}>{t("editor.save")}</button>
    </>}>
      <p class="hint">{cast.name ? `${cast.ip} · ` : ""}{screen ? t(PHASES[screen.phase]) : ""}</p>
      <span class="label">{t("setup.what_this_screen_shows")}</span>
      <div class="segmented" role="radiogroup" aria-label={t("setup.what_this_screen_shows")}>
        {SHOWS.map(([value, label]) => (
          <button type="button" key={value} role="radio" aria-checked={kind === value} class={kind === value ? "on" : ""} onClick={() => setKind(value)}>{t(label)}</button>
        ))}
      </div>
      {kind === "pc" && <p class="hint">{t("setup.follows_the_pc_hint")}</p>}
      {kind === "profile" && (profiles.length ? <>
        <div class="cast-choices" role="radiogroup" aria-label={t("setup.a_profile")}>
          {profiles.map((p) => (
            <button type="button" key={p.id} role="radio" aria-checked={profile === p.id} class={`cast-choice${profile === p.id ? " on" : ""}`} onClick={() => setProfile(p.id)}>
              <Icon name={p.icon} size={18} />
              <span class="cast-choice-text">
                <strong>{p.name}</strong>
                <span>{t("setup.pages_list", { pages: pagesIn(p).map((x) => x.name).join(", ") })}</span>
              </span>
              {profile === p.id && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
        <p class="hint">{t("setup.profile_pages_hint")}</p>
      </> : <p class="hint">{t("setup.no_profile_yet")}</p>)}
      {kind === "pages" && <>
        <span class="chips" role="group" aria-label={t("setup.some_pages")}>
          {pages.map((p) => (
            <button type="button" key={p.id} class={`chip${picked.includes(p.id) ? " on" : ""}`} aria-pressed={picked.includes(p.id)} onClick={() => toggle(p.id)}>{p.name}</button>
          ))}
        </span>
        <p class={`hint${chosen.length ? "" : " warn"}`}>{chosen.length ? t("setup.this_screen_shows_n_pages", { n: chosen.length }) : t("setup.pick_at_least_one_page")}</p>
      </>}
      <div class="field inline">
        <span class="label">{t("setup.dont_interrupt")}</span>
        <Switch checked={patient} label={t("setup.dont_interrupt")} onChange={setPatient} />
      </div>
      <p class="hint">{t("setup.dont_interrupt_hint")}</p>
      {screen && url && (
        <details class="cast-details" open={!!diagnose(screen)}>
          <summary>{t("setup.cast_diagnosis")}</summary>
          <CastStatus screen={screen} url={url} check={check} />
        </details>
      )}
    </Modal>
  );
}

/** The Cast screens DashHub keeps showing. A click on one opens what it shows: what the PC follows, one profile or some pages. */
export function CastScreens({ settings, onSave }: { settings: Settings; onSave: (patch: Partial<Settings>) => Promise<boolean> }) {
  const { cast, check } = useCast();
  const [devices, setDevices] = useState<CastDevice[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const saved = settings.casts;
  const live = new Map((cast?.casts ?? []).map((c) => [c.ip, c]));
  const put = async (casts: CastScreen[]) => {
    const ok = await onSave({ casts });
    if (ok) void check();
    return ok;
  };
  const scan = async () => {
    setScanning(true);
    try {
      setDevices((await discoverDevices()).devices);
    } finally {
      setScanning(false);
    }
  };
  const add = async (ip: string, name = "") => {
    if (!IPV4.test(ip)) return say(t("setup.enter_an_address_like"));
    if (await put([...saved.filter((c) => c.ip !== ip), { ip, name, show: "" }])) setOpen(ip);
  };
  const found = (devices ?? []).filter((x) => x.screen && !saved.some((c) => c.ip === x.ip));
  const editing = saved.find((c) => c.ip === open);

  return (
    <div class="access">
      <div class="access-list" role="list">
        {saved.map((c) => {
          const screen = live.get(c.ip);
          return (
            <div role="listitem" key={c.ip}>
              <button type="button" class="access-row cast-row" aria-haspopup="dialog" title={c.ip} onClick={() => setOpen(c.ip)}>
                <span class={`access-dot${screen?.phase === "showing" ? " on" : ""}`} />
                <span class="access-ip">{c.name || c.ip}</span>
                {screen && <span class="access-note">{screen.phase === "showing" && screen.page && !screen.confirmed ? t("setup.cast_wrong_pages_short") : t(PHASES[screen.phase])}</span>}
                <span class="cast-row-show">{summary(c.show)}</span>
                <Icon name="chevron-right" size={16} />
              </button>
            </div>
          );
        })}
        {!saved.length && <p class="hint access-empty">{t("setup.no_cast_device_chosen")}</p>}
      </div>
      {found.length > 0 && (
        <div class="field">
          <span class="label">{t("setup.found_on_the_network")}</span>
          <span class="chips">
            {found.map((x) => (
              <button type="button" key={x.ip} class="chip" onClick={() => void add(x.ip, x.name)}>
                <Icon name="plus" size={14} />{x.name} · {x.ip}
              </button>
            ))}
          </span>
        </div>
      )}
      {devices?.length === 0 && <span class="hint">{t("setup.no_cast_device_found_check_that")}</span>}
      <div class="row">
        <input inputMode="decimal" placeholder="192.168.1.20" aria-label={t("setup.cast_device_address")} value={draft}
          onInput={(e) => setDraft(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && void add(draft.trim()).then(() => setDraft(""))} />
        <button type="button" class="btn" onClick={() => void add(draft.trim()).then(() => setDraft(""))}><Icon name="plus" size={16} />{t("setup.add_screen")}</button>
        <button type="button" class="btn ghost" disabled={scanning} onClick={() => void scan()}>
          <Icon name="broadcast" size={16} />{scanning ? t("setup.searching") : t("setup.search")}
        </button>
      </div>
      {editing && (
        <ScreenDialog key={editing.ip} cast={editing} screen={live.get(editing.ip)} url={cast?.url} check={check} onClose={() => setOpen(null)}
          onRemove={() => void put(saved.filter((x) => x.ip !== editing.ip)).then(() => setOpen(null))}
          onSave={(patch) => void put(saved.map((x) => (x.ip === editing.ip ? { ...x, ...patch } : x))).then((ok) => ok && setOpen(null))} />
      )}
    </div>
  );
}

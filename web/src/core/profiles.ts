import type { Cond } from "./logic";

export type Trigger = "foreground" | "fullscreen" | "launch" | "manual";
export type Profile = { id: string; name: string; icon: string; pages: string[]; defaultPage?: string; apps: string[]; trigger?: Trigger; anyFullscreen?: boolean; exclude?: string[]; immersive?: boolean; review?: boolean; machine?: string; only?: { conds: Cond[]; join?: "and" | "or" } };
export type Foreground = { app: string; fullscreen?: boolean };
type Activity = Foreground & { started: string[] };

export type Choice = {
  active: string | null;
  automatic?: string;
  dismissed?: string;
  locked: boolean;
  follow: boolean;
  manual?: boolean;
  /** The machine whose app chose the profile on screen, for pages aimed at "profile". */
  by?: string;
};

export const START: Choice = { active: null, locked: false, follow: true };

export function restoreChoice(saved: Partial<Choice> & { version?: number; previous?: string | null; auto?: boolean }): Choice {
  return {
    active: (saved.auto && !saved.locked ? saved.previous : saved.active) ?? null,
    manual: saved.manual,
    locked: saved.locked === true,
    follow: saved.version === 2 ? saved.follow !== false : true,
  };
}

export const appName = (app: string) => app.trim().toLowerCase().split(/[\\/]/).pop()!.replace(/\.(exe|app)$/, "");
const context = (front: Foreground) => `${appName(front.app)}:${front.fullscreen === true}`;
const mode = (p: Profile) => p.trigger ?? "foreground";

export function follow(profiles: Profile[], activity: Activity, now: Choice, busy: boolean, by?: string): Choice {
  if (!now.follow || now.locked || busy) return now;
  const started = new Set(activity.started.map(appName));
  const launched = profiles.find((p) => mode(p) === "launch" && p.apps.some((app) => started.has(appName(app))));
  if (launched) return { ...pick(now, launched.id, activity), by };
  const name = appName(activity.app);
  const focus = name ? context(activity) : undefined;
  if (focus === now.dismissed && focus !== undefined) return now;

  const matching = profiles.filter((p) => name && p.apps.some((app) => appName(app) === name));
  const previous = profiles.find((p) => p.id === now.automatic);
  const anyFull = (p: Profile) => !!p.anyFullscreen && mode(p) !== "manual";
  const keep = previous && (anyFull(previous) || (previous.apps.length && (mode(previous) === "foreground" || mode(previous) === "fullscreen")));
  const match = activity.fullscreen === true ? matching.find((p) => mode(p) === "fullscreen") : undefined;
  const any = activity.fullscreen === true && name ? profiles.find((p) => anyFull(p) && !p.exclude?.some((app) => appName(app) === name)) : undefined;
  const automatic = !name && keep ? previous.id
    : activity.fullscreen === undefined && previous && (anyFull(previous) || (mode(previous) === "fullscreen" && matching.includes(previous))) ? previous.id
    : (match ?? matching.find((p) => mode(p) === "foreground") ?? any)?.id;
  const dismissed = name ? undefined : now.dismissed;
  return automatic === now.automatic && dismissed === now.dismissed ? now : { ...now, automatic, dismissed, by: automatic ? by : now.automatic ? undefined : now.by };
}

/** Whether a profile follows a machine: by default the screen's own (its Auto), "any" for every machine in sight. */
export const watches = (p: Profile, machine: string, auto: string) => p.machine === "any" || (p.machine || auto) === machine;

export type Watched = Foreground & { id: string; started: string[]; changed: number; steady: boolean; gone: boolean };

/** Follows every machine the profiles watch, oldest change first so the latest one wins. Another machine's app that
 * chooses no profile leaves the shown one alone, and a profile whose machine is gone goes back to the default. */
export function followAll(profiles: Profile[], machines: Watched[], auto: string, now: Choice, busy: boolean): Choice {
  if (!now.follow || now.locked || busy) return now;
  let choice = now;
  if (choice.by && machines.find((m) => m.id === choice.by)?.gone !== false)
    choice = { ...choice, automatic: undefined, by: undefined, ...(choice.automatic ? {} : { active: null, manual: false }) };
  for (const m of [...machines].sort((a, b) => a.changed - b.changed)) {
    const mine = profiles.filter((p) => watches(p, m.id, auto));
    if (!m.steady || !mine.length) continue;
    const activity = { app: m.app, fullscreen: m.fullscreen, started: m.started };
    const lead = machines.find((x) => x.id === choice.by);
    if (!choice.by || choice.by === m.id) choice = follow(mine, activity, choice, busy, m.id);
    else if (!lead || lead.changed < m.changed) {
      const next = follow(mine, activity, { ...choice, automatic: undefined, dismissed: undefined }, busy, m.id);
      if (next.by === m.id) choice = next;
    }
  }
  return choice;
}

export function pick(now: Choice, id: string | null, front?: Foreground): Choice {
  return { ...now, active: id, automatic: undefined, dismissed: front?.app ? context(front) : undefined, manual: true, by: undefined };
}

export function activeProfile(profiles: Profile[], choice: Choice, fallback?: string) {
  if (choice.automatic && profiles.some((p) => p.id === choice.automatic)) return choice.automatic;
  if (choice.active === null && choice.manual) return null;
  return profiles.some((p) => p.id === choice.active) ? choice.active : fallback ?? null;
}

/** Profiles whose Only if conditions hold right now, so a value such as the vehicle in a game can choose between profiles of the same app. */
export const eligible = (profiles: Profile[], holds: (only: NonNullable<Profile["only"]>) => boolean) => profiles.filter((p) => !p.only?.conds?.length || holds(p.only));

export const hidesNav = (profile: Profile | undefined, shownFor: string | null) => !!profile?.immersive && shownFor !== profile.id;

export function pagesOf<T extends { id: string }>(pages: T[], profiles: Profile[], active: string | null): T[] {
  const profile = active ? profiles.find((p) => p.id === active) : undefined;
  const shown = profile ? pages.filter((page) => profile.pages.includes(page.id)) : [];
  return shown.length ? shown : pages;
}

/** A profile opens on its default page, else the first page of its own list, so a page it shares from elsewhere can sit first in the rail. */
export function landingPage(shown: { id: string }[], profiles: Profile[], active: string | null) {
  const profile = profiles.find((p) => p.id === active);
  const first = [profile?.defaultPage, ...(profile?.pages ?? [])].find((id) => shown.some((page) => page.id === id));
  return Math.max(0, shown.findIndex((page) => page.id === first));
}

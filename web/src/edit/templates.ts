import { t } from "../core/i18n";
import { plugins, type Action } from "../core/store";
import type { Automation } from "./Automations";

export type Template = { id: string; name: string; desc: string; kind: "automation" | "sequence"; icon: string; needs?: string[]; make: () => Partial<Automation> & { actions: Action[] } };

const notify = (title: string, body = ""): Action => ({ do: "flow.notify", title, body });
const when = (path: string, op: string, then: Action[], value?: string): Action =>
  ({ do: "flow.if", branches: [{ join: "and", conds: [{ path, op, value }], then }], else: [] });
const pauseMusic = when("media.playing", "true", [{ do: "media.toggle" }]);

export const TEMPLATES: Template[] = [
  {
    id: "night", name: "automate.tpl_night", desc: "automate.tpl_night_desc", kind: "automation", icon: "moon",
    make: () => ({
      trigger: { kind: "time", at: "23:30", days: [] },
      actions: [when("windows.muted", "false", [{ do: "windows.mute" }]), notify(t("automate.tpl_night_note")), { do: "flow.delay", ms: 5000 }, { do: "windows.screen_off" }],
    }),
  },
  {
    id: "break", name: "automate.tpl_break", desc: "automate.tpl_break_desc", kind: "automation", icon: "timer",
    make: () => ({ trigger: { kind: "interval", every: 60 }, actions: [notify(t("automate.tpl_break_note"), t("automate.tpl_break_body"))] }),
  },
  {
    id: "cpu", name: "automate.tpl_cpu", desc: "automate.tpl_cpu_desc", kind: "automation", icon: "thermometer",
    make: () => ({
      trigger: { kind: "when", conds: [{ path: "system.cpu", op: ">", value: "90" }], join: "and", hold: 30 }, cooldown: 600,
      actions: [notify(t("automate.tpl_cpu_note"), t("automate.tpl_cpu_body"))],
    }),
  },
  {
    id: "morning", name: "automate.tpl_morning", desc: "automate.tpl_morning_desc", kind: "automation", icon: "sun",
    make: () => ({
      trigger: { kind: "time", at: "09:00", days: [1, 2, 3, 4, 5] },
      actions: [notify(t("automate.tpl_morning_note")), { do: "windows.open", target: "https://calendar.google.com" }],
    }),
  },
  {
    id: "song", name: "automate.tpl_song", desc: "automate.tpl_song_desc", kind: "automation", icon: "music", needs: ["media"],
    make: () => ({
      trigger: { kind: "change", path: "media.title" }, only: { conds: [{ path: "media.playing", op: "true" }], join: "and" },
      actions: [notify("{media.title}", "{media.artist}")],
    }),
  },
  {
    id: "live", name: "automate.tpl_live", desc: "automate.tpl_live_desc", kind: "automation", icon: "broadcast", needs: ["obs"],
    make: () => ({ trigger: { kind: "when", conds: [{ path: "obs.streaming", op: "true" }], join: "and", hold: 0 }, actions: [pauseMusic, notify(t("automate.tpl_live_note"))] }),
  },
  {
    id: "afk", name: "automate.tpl_afk", desc: "automate.tpl_afk_desc", kind: "sequence", icon: "walk",
    make: () => ({ actions: [pauseMusic, when("windows.mic_muted", "false", [{ do: "windows.mic_mute" }]), { do: "windows.lock" }] }),
  },
  {
    id: "golive", name: "automate.tpl_golive", desc: "automate.tpl_golive_desc", kind: "sequence", icon: "rocket",
    make: () => ({ actions: [{ do: "obs.stream", mode: "start" }, { do: "obs.record", mode: "start" }, notify(t("automate.tpl_golive_note"))] }),
  },
  {
    id: "endlive", name: "automate.tpl_endlive", desc: "automate.tpl_endlive_desc", kind: "sequence", icon: "stop",
    make: () => ({ actions: [{ do: "obs.stream", mode: "stop" }, { do: "obs.record", mode: "stop" }, notify(t("automate.tpl_endlive_note"))] }),
  },
  {
    id: "meeting", name: "automate.tpl_meeting", desc: "automate.tpl_meeting_desc", kind: "sequence", icon: "group",
    make: () => ({ actions: [pauseMusic, { do: "windows.volume_step", step: -20 }, notify(t("automate.tpl_meeting_note"))] }),
  },
  {
    id: "counter", name: "automate.tpl_counter", desc: "automate.tpl_counter_desc", kind: "sequence", icon: "plus",
    make: () => ({ actions: [{ do: "flow.set", name: "count", op: "add", value: "1" }, notify(t("automate.tpl_counter_note"), "{vars.count}")] }),
  },
];

function* walk(actions?: Action[]): Generator<Action> {
  for (const a of actions ?? []) {
    yield a;
    yield* walk(a.then);
    yield* walk(a.else);
    yield* walk(a.actions);
    for (const b of a.branches ?? []) yield* walk(b.then);
  }
}

export function missing(tpl: Template): string[] {
  const ready = new Set(plugins.value.filter((p) => p.enabled).map((p) => p.id));
  const ids = new Set([...(tpl.needs ?? []), ...[...walk(tpl.make().actions)].map((a) => a.do.split(".")[0])].filter((id) => !ready.has(id)));
  return [...ids].map((id) => plugins.value.find((p) => p.id === id)?.name ?? id);
}

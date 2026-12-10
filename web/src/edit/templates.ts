import { t } from "../core/i18n";
import { plugins, type Action } from "../core/store";
import type { Automation } from "./Automations";

export type Template = { id: string; name: string; desc: string; kind: "automation" | "sequence"; icon: string; needs?: string[]; make: () => Partial<Automation> & { actions: Action[] } };

const notify = (title: string, body = ""): Action => ({ do: "flow.notify", title, body });
const when = (path: string, op: string, then: Action[], value?: string): Action =>
  ({ do: "flow.if", branches: [{ join: "and", conds: [{ path, op, value }], then }], else: [] });
const onDesktop = (title: string, body: string, position: string): Action => ({ do: "flow.desktop_message", title, body, position, seconds: 5 });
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
  {
    id: "ram", name: "automate.tpl_ram", desc: "automate.tpl_ram_desc", kind: "automation", icon: "cpu",
    make: () => ({
      trigger: { kind: "when", conds: [{ path: "system.ram", op: ">", value: "90" }], join: "and", hold: 30 }, cooldown: 600,
      actions: [notify(t("automate.tpl_ram_note"), t("automate.tpl_ram_body"))],
    }),
  },
  {
    id: "lunch", name: "automate.tpl_lunch", desc: "automate.tpl_lunch_desc", kind: "automation", icon: "clock",
    make: () => ({ trigger: { kind: "time", at: "12:30", days: [1, 2, 3, 4, 5] }, actions: [pauseMusic, notify(t("automate.tpl_lunch_note"))] }),
  },
  {
    id: "call", name: "automate.tpl_call", desc: "automate.tpl_call_desc", kind: "automation", icon: "headphones", needs: ["discord"],
    make: () => ({ trigger: { kind: "when", conds: [{ path: "discord.channel", op: "true" }], join: "and", hold: 0 }, actions: [pauseMusic] }),
  },
  {
    id: "focusquiet", name: "automate.tpl_focusquiet", desc: "automate.tpl_focusquiet_desc", kind: "automation", icon: "volume-off", needs: ["activity"],
    make: () => ({
      trigger: { kind: "when", conds: [{ path: "activity.focus_session", op: "true" }], join: "and", hold: 0 },
      actions: [when("windows.muted", "false", [{ do: "windows.mute" }]), notify(t("automate.tpl_focusquiet_note"))],
    }),
  },
  {
    id: "twitchhello", name: "automate.tpl_twitchhello", desc: "automate.tpl_twitchhello_desc", kind: "automation", icon: "chat",
    make: () => ({
      trigger: { kind: "when", conds: [{ path: "twitch.live", op: "true" }], join: "and", hold: 0 },
      actions: [{ do: "twitch.chat", text: t("automate.tpl_twitchhello_chat") }],
    }),
  },
  {
    id: "sllive", name: "automate.tpl_sllive", desc: "automate.tpl_sllive_desc", kind: "automation", icon: "broadcast", needs: ["streamlabs"],
    make: () => ({ trigger: { kind: "when", conds: [{ path: "streamlabs.streaming", op: "true" }], join: "and", hold: 0 }, actions: [pauseMusic, notify(t("automate.tpl_live_note"))] }),
  },
  {
    id: "micwarn", name: "automate.tpl_micwarn", desc: "automate.tpl_micwarn_desc", kind: "automation", icon: "mic-off",
    make: () => ({
      trigger: { kind: "when", conds: [{ path: "windows.mic_muted", op: "true" }], join: "and", hold: 0 },
      actions: [onDesktop(t("automate.tpl_micwarn_note"), "", "bottom-right")],
    }),
  },
  {
    id: "songpc", name: "automate.tpl_songpc", desc: "automate.tpl_songpc_desc", kind: "automation", icon: "music", needs: ["media"],
    make: () => ({
      trigger: { kind: "change", path: "media.title" }, only: { conds: [{ path: "media.playing", op: "true" }], join: "and" },
      actions: [onDesktop("{media.title}", "{media.artist}", "bottom-left")],
    }),
  },
  {
    id: "livepc", name: "automate.tpl_livepc", desc: "automate.tpl_livepc_desc", kind: "automation", icon: "broadcast", needs: ["obs"],
    make: () => ({
      trigger: { kind: "when", conds: [{ path: "obs.streaming", op: "true" }], join: "and", hold: 0 },
      actions: [onDesktop(t("automate.tpl_live_note"), "", "top-right"), { do: "flow.pc_notify", title: t("automate.tpl_live_note"), body: "" }],
    }),
  },
  {
    id: "dayend", name: "automate.tpl_dayend", desc: "automate.tpl_dayend_desc", kind: "sequence", icon: "power",
    make: () => ({ actions: [pauseMusic, notify(t("automate.tpl_dayend_note")), { do: "flow.delay", ms: 5000 }, { do: "windows.sleep" }] }),
  },
  {
    id: "silence", name: "automate.tpl_silence", desc: "automate.tpl_silence_desc", kind: "sequence", icon: "mic-off",
    make: () => ({ actions: [when("windows.muted", "false", [{ do: "windows.mute" }]), when("discord.mute", "false", [{ do: "discord.mute" }]), when("discord.deaf", "false", [{ do: "discord.deafen" }])] }),
  },
  {
    id: "hangup", name: "automate.tpl_hangup", desc: "automate.tpl_hangup_desc", kind: "sequence", icon: "phone-off",
    make: () => ({ actions: [{ do: "discord.leave" }, when("media.playing", "false", [{ do: "media.toggle" }])] }),
  },
  {
    id: "focus", name: "automate.tpl_focus", desc: "automate.tpl_focus_desc", kind: "sequence", icon: "clock",
    make: () => ({ actions: [{ do: "activity.start_focus" }, notify(t("automate.tpl_focus_note"))] }),
  },
  {
    id: "clip", name: "automate.tpl_clip", desc: "automate.tpl_clip_desc", kind: "sequence", icon: "scissors",
    make: () => ({ actions: [{ do: "twitch.clip" }, { do: "twitch.marker" }, notify(t("automate.tpl_clip_note"))] }),
  },
  {
    id: "replay", name: "automate.tpl_replay", desc: "automate.tpl_replay_desc", kind: "sequence", icon: "download",
    make: () => ({ actions: [{ do: "obs.save_replay" }, notify(t("automate.tpl_replay_note"))] }),
  },
  {
    id: "brb", name: "automate.tpl_brb", desc: "automate.tpl_brb_desc", kind: "sequence", icon: "timer",
    make: () => ({ actions: [when("obs.mic_muted", "false", [{ do: "obs.mic" }]), { do: "twitch.chat", text: t("automate.tpl_brb_chat") }] }),
  },
  {
    id: "slgolive", name: "automate.tpl_slgolive", desc: "automate.tpl_slgolive_desc", kind: "sequence", icon: "rocket",
    make: () => ({ actions: [{ do: "streamlabs.stream", mode: "start" }, { do: "streamlabs.record", mode: "start" }, notify(t("automate.tpl_golive_note"))] }),
  },
  {
    id: "slendlive", name: "automate.tpl_slendlive", desc: "automate.tpl_slendlive_desc", kind: "sequence", icon: "stop",
    make: () => ({ actions: [{ do: "streamlabs.stream", mode: "stop" }, { do: "streamlabs.record", mode: "stop" }, notify(t("automate.tpl_endlive_note"))] }),
  },
  {
    id: "like", name: "automate.tpl_like", desc: "automate.tpl_like_desc", kind: "sequence", icon: "heart",
    make: () => ({ actions: [{ do: "spotify.like" }, notify(t("automate.tpl_like_note"), "{media.title}")] }),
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

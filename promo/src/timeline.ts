// One timeline for both formats. Everything is written in bars and beats of the soundtrack
// (analysis/beat_data.json: 130.00 BPM, first beat at 0 s in public/audio/bgm.wav).
export const FPS = 30;
export const BEAT_SEC = 0.461537;
export const beatF = (beats: number) => Math.round(beats * BEAT_SEC * FPS);
export const bar = (bars: number, beats = 0) => beatF(bars * 4 + beats);

export const TOTAL = bar(22, 2);
export const BOOT = beatF(0.5); // the screen wakes almost at once: a feed decides in the first second

export const SHOTS = {
  wake: { from: bar(0), to: bar(2) }, // the Hub wakes in the dark, DashHub's own boot logo
  hero: { from: bar(2), to: bar(4) }, // the Home page lights up tile by tile
  pages: { from: bar(4), to: bar(6) }, // the drop: push in, swipe through pages
  lyrics: { from: bar(6), to: bar(8) }, // synced lyrics close-up
  agents: { from: bar(8), to: bar(10) }, // a permission request, answered with a tap
  mixer: { from: bar(10), to: bar(12) }, // faders
  card: { from: bar(12), to: bar(13) }, // breathing card on the music's half-bar break
  editor: { from: bar(13), to: bar(15) }, // the real editor adds a widget
  works: { from: bar(15), to: bar(17, 2) }, // integrations, one pill every beat and a half
  group: { from: bar(17, 2), to: bar(19) }, // every page gathers around the Hub
  lockup: { from: bar(19), to: TOTAL }, // logo, name, where to get it
} as const;

// The Hub take (public/textures/journey) starts on the first frame of "pages".
export const JOURNEY = { from: SHOTS.pages.from, frames: 455 };
// The editor take is held on its first frame for two beats, so the window can be read before the pointer moves.
export const EDITOR_TAKE = { from: SHOTS.editor.from + beatF(2), frames: 123 };

export type Line = { from: number; to: number; text: string; tall: string; accent?: string };
// Captions, rewritten against the final picture. `tall` is the 9:16 wording with its line break (|),
// `accent` the one phrase in the accent colour.
export const CAPTIONS: Line[] = [
  { from: SHOTS.pages.from + beatF(1), to: SHOTS.pages.to - 6, text: 'A page for everything.', tall: 'A page|for everything.', accent: 'everything.' },
  { from: SHOTS.lyrics.from + beatF(1), to: SHOTS.lyrics.to - 6, text: 'Lyrics, synced word by word.', tall: 'Lyrics, synced|word by word.', accent: 'word by word.' },
  { from: SHOTS.agents.from + beatF(1), to: SHOTS.agents.to - 6, text: 'Answer your AI agents from your desk.', tall: 'Answer your AI agents|from your desk.', accent: 'AI agents' },
  { from: SHOTS.mixer.from + beatF(1), to: SHOTS.mixer.to - 8, text: 'Mix game, chat and music by touch.', tall: 'Mix game, chat|and music by touch.', accent: 'by touch.' },
  { from: SHOTS.editor.from + beatF(1), to: SHOTS.editor.to - 8, text: 'Build every page in the editor. No code.', tall: 'Build every page|in the editor. No code.', accent: 'No code.' },
];

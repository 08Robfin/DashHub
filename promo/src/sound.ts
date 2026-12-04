import { BOOT, EDITOR_TAKE, SHOTS, bar, beatF } from './timeline';

// Every sound effect, pinned to the action it belongs to. All are CC0 from Freesound
// (public/audio/sfx/FREESOUND-CREDITS.md). `at` is the frame where the sound's peak must land.
// `lead` is how far into the file that peak sits, in frames, from the measurements in audio-manifest.json.
export const FILES = {
  whoosh: { src: 'fs-877978.mp3', lead: 8.85, frames: 30 }, // Whoosh Fast Pass-By
  swish: { src: 'fs-878248.mp3', lead: 1.05, frames: 7 }, // UI Hover Micro Swish
  thud: { src: 'fs-879272.mp3', lead: 0.45, frames: 16 }, // Low Thud
  drop: { src: 'fs-428073.mp3', lead: 14.85, frames: 100 }, // Sub Drop Smooth
  riser: { src: 'fs-859482.mp3', lead: 68.55, frames: 82 }, // Cinematic Riser #3 subtle
  relay: { src: 'fs-384698.mp3', lead: 2.25, frames: 6 }, // a relay switch
  flip: { src: 'fs-278204.mp3', lead: 1.05, frames: 10 }, // Switch Flip #2
  mouse: { src: 'fs-534103.mp3', lead: 1.05, frames: 9 }, // a single mouse click
  ping: { src: 'fs-878247.mp3', lead: 0.15, frames: 12 }, // glass ping
} as const;

export type Sfx = { at: number; src: string; volume: number; lead: number; frames: number; what: string };
export const cue = (file: keyof typeof FILES, at: number, volume: number, what: string): Sfx => ({ ...FILES[file], at, volume, what });

// The encoded audio track runs this many frames late (AAC priming). Measured on the render: analysis/av-sync.json says 1.28.
export const OUTPUT_AUDIO_OFFSET = 1.3;
export const sfxFrom = (s: Sfx) => Math.max(0, Math.round(s.at - s.lead - OUTPUT_AUDIO_OFFSET));

const { wake, hero, pages, lyrics, agents, mixer, card, editor, works, group, lockup } = SHOTS;
const J = pages.from; // the Hub take starts here; its events are in public/textures/journey.json
const tile = (i: number) => hero.from + 10 + i * 8 + 6; // when tile i of the Home page lights up (Bento in Film.tsx)
const pill = (i: number) => works.from + beatF(1) + i * beatF(1.5);

export const SFX: Sfx[] = [
  cue('thud', wake.from + BOOT, 0.42, 'the screen wakes, logo plate lands'),
  // nine tiles light up: two samples in turn, fading, so it reads as a run and not a machine gun
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => cue(i % 2 ? 'swish' : 'relay', tile(i), (i % 2 ? 0.34 : 0.2) - i * 0.012, `tile ${i + 1} lights up`)),
  cue('riser', pages.from, 0.46, 'build into the drop'),
  cue('drop', pages.from, 0.3, 'the drop: camera pushes into the screen'),
  cue('whoosh', pages.from + 5, 0.3, 'push in'),
  cue('swish', J + bar(0, 2) + 2, 0.5, 'swipe to Discord & games'),
  cue('swish', J + bar(1, 2) + 2, 0.5, 'swipe to Music'),
  cue('whoosh', lyrics.from + beatF(1), 0.2, 'camera glides to the lyrics'),
  cue('swish', J + bar(4) + 2, 0.5, 'swipe to Work'),
  cue('ping', J + bar(4, 2), 0.5, 'the permission request arrives'),
  cue('flip', J + bar(5, 2), 0.5, 'tap on Allow'),
  cue('swish', J + bar(6) + 2, 0.5, 'swipe to Mixer'),
  cue('whoosh', mixer.from + 7, 0.18, 'camera swings to the faders'),
  cue('whoosh', card.from + 3, 0.26, 'title card'),
  cue('swish', editor.from + 2, 0.4, 'the editor window comes up'),
  cue('mouse', EDITOR_TAKE.from + beatF(1), 0.85, 'click on Now playing'),
  cue('mouse', EDITOR_TAKE.from + beatF(3), 0.85, 'click on Player'),
  ...[0, 1, 2, 3].map((i) => cue('swish', pill(i) + 2, 0.46 - i * 0.05, `pill ${i + 1} rolls in`)),
  cue('thud', pill(4) + 9, 0.3, 'the sentence closes'),
  cue('whoosh', group.from + 9, 0.3, 'pages fly back around the Hub'),
  ...[1, 3, 5].map((i, n) => cue('swish', group.from + 5 + i * 4 + 11, 0.36 - n * 0.07, `page ${i + 1} lands`)),
  cue('riser', lockup.from, 0.46, 'build into the name'),
  cue('drop', lockup.from, 0.32, 'logo lands'),
  cue('ping', lockup.from + beatF(5.5) + 4, 0.5, 'rule under the tagline'),
];
void lyrics; void agents;

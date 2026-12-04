# DashHub launch film

A 41.5 s product film in two formats, built with Remotion from the real Hub and the real editor.

- `out/dashhub-launch-16x9.mp4` (1920 × 1080) and `out/dashhub-launch-9x16.mp4` (1080 × 1920)
- `*-nobgm.mp4`: the same cut with sound effects only, to put your own music on.

## Rebuild

```sh
npm install
../server/.venv/bin/python capture/gen-manifest.py   # English manifest, only after an extension changes
npm run capture        # shoots the Hub and the editor: needed once after a clone, the takes are not in git
capture/render.sh Launch16x9 out/dashhub-launch-16x9.mp4
capture/render.sh Launch9x16 out/dashhub-launch-9x16.mp4
capture/nobgm.sh Launch16x9 out/dashhub-launch-16x9.mp4    # sound effects only, same picture
capture/nobgm.sh Launch9x16 out/dashhub-launch-9x16.mp4
```

`npm run capture` needs the built Hub (`../web/dist`) and Playwright's `chromium-headless-shell`.
`capture/render.sh` is `remotion render` with a memory watchdog: it stops the render if the machine has under
1.5 GB left. A render tab uses about 3 GB, so `remotion.config.ts` caps concurrency at 2; pass `--concurrency=3`
when nothing else is running. Run one render at a time. A full render takes 10 to 15 minutes: every frame is a
3D scene drawn by a headless browser at twice its size, and using the GPU (`--gl=angle-egl`) did not make it faster.

## Where the pictures come from

Nothing on the Hub's screen is drawn by hand. `capture/server.mjs` serves the built Hub (`web/dist`) and the
real extension widgets, with an English manifest (`capture/gen-manifest.py`, no plugin is started) and a
fictional data set: Neon Harbor by Glass Coast, Nova, Mika, Juno and Rafa, a `storefront` project. It never
talks to the running DashHub, to Discord or to Sonar. `capture/deck.json` is the author's page layout with
labels in English and every action emptied.

`capture/capture.mjs` drives a headless browser under virtual time, 30 frames a second:

| Output | What it is |
|---|---|
| `public/textures/page-*.png`, `backplate.png`, `layout.json` | six pages at 4096 × 2400 and the coordinates of every tile |
| `public/textures/journey/` | one 455-frame take: swipes, synced lyrics, a permission request answered with a tap, the mixer |
| `public/textures/editor/` | the real editor: the pointer opens Now playing and adds a Player |

The Nest Hub itself is CSS 3D (`src/Hub.tsx`). Type is Google Sans Flex (SIL OFL), the open sibling of the
Google Sans a Nest Hub renders DashHub with.

## Look and motion

Every colour is a DashHub token (`src/theme.ts`, from `DESIGN.md`): ground `#08070d`, accent `#6b1a22`,
accent-hi `#e57175`, text `#d8d0cd`. The room is the README art's red haze. Motion uses the curves of the
product's own logo animation: `cubic-bezier(0.16, 1, 0.3, 1)` to arrive, `(0.33, 0, 0.2, 1)` to move, no
bounce beyond the logo's own 5 %.

## Timeline

Written in bars of the soundtrack (130 BPM, `analysis/beat_data.json`), in `src/timeline.ts`. One bar is 55 frames.

| # | Bars | Shot | Main move | Caption |
|---|---|---|---|---|
| 1 | 0–2 | The Hub wakes in the first quarter second, DashHub's boot logo | slow push | The screen on your desk |
| 2 | 2–4 | Home lights up tile by tile (wall-reveal-moves, bento) | slow orbit | is now a control deck for your PC. |
| 3 | 4–6 | The drop: push into the screen, swipe Home → Discord & games (held a bar and a half) → Music | push in one beat | A page for everything. |
| 4 | 6–8 | Synced lyrics, letter by letter | glide to the tile | Lyrics, synced word by word. |
| 5 | 8–10 | A Claude Code permission request, answered with a tap | pull back, push to the banner | Answer your AI agents from your desk. |
| 6 | 10–12 | The mixer, two faders ridden by a finger | three-quarter view | Mix game, chat and music by touch. |
| 7 | 12–13 | Breathing card on the music's half-bar break (paper-title-card) | words pressed in | Every page is yours. |
| 8 | 13–15 | The editor adds a Player | window in space, push to the preview | Build every page in the editor. No code. |
| 9 | 15–17½ | Integrations (pill-slot-cycle) | one pill every beat and a half | Works with … what you already use. |
| 10 | 17½–19 | Every page flies back around the Hub (outro-group-photo-launch) | crane down | none |
| 11 | 19–22½ | Logo, name, tagline, where to get it | hold | Everything on your PC, one tap away. |

Shots 1 to 6 are one unbroken camera move. Captions in 9:16 use the `tall` wording in `CAPTIONS`.

## Sound

- Music: "Cat Walk" by Arulo, Mixkit Stock Music Free License, cut from 22.86 s of the track (`public/audio/bgm.wav`).
- Effects: nine CC0 sounds from Freesound, listed in `public/audio/sfx/FREESOUND-CREDITS.md`. They are MP3
  previews, not the uploaders' originals. Each cue is pinned to its action in `src/sound.ts`.
- The encoded audio track runs 1.28 frames late (AAC priming, `analysis/av-sync.json`). `sfxFrom` subtracts it.

## Licences to check before a commercial release

Remotion is free for individuals and small teams, and needs a company licence above that:
https://github.com/remotion-dev/remotion/blob/main/LICENSE.md

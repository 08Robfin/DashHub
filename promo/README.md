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

## The store film

A second, 21 s film for the extension store (`src/Store.tsx`, compositions `Store16x9` and `Store9x16`). Same room,
Hub, type, colours and soundtrack. The click on Install falls on the drop at bar 4.

| Bars | Shot | Caption |
|---|---|---|
| 0–2 | The catalog in a browser window scrolls back to its hero, the pointer opens Habit Streaks | Meet the DashHub store. |
| 2–4 | The camera pushes to Install, the pointer clicks on the drop | Pick an extension. Tap Install. |
| 4–5 | The icon lifts off the page and flies along a curve into the Hub's rail (shot card bezier-source-converge-merge: real curve, three-stage shrink, a +12 % pulse where it lands). The new page opens from that point, the tiles light up in turn | none |
| 5–7 | A finger ticks off Walk, the day is complete | Its widgets land on your Hub. |
| 7–9 | The store's grid as a wall going by | From DashHub and the community. All free. |
| 9–11½ | Logo, name, where to find the store | New widgets, one tap away. |

Habit Streaks is not a real extension. Its widgets (`capture/ext/habits`) are written against the real plugin API
and drawn by the built Hub, because every extension that exists today ships with DashHub and has no Install button.
The other community listings (Soundboard, Moon Phase, Air Quality, Fan Curves, Plant Care) and their authors are made
up too, and live only in a throwaway database.

```sh
docker run -d --name dashhub-promo-pg -e POSTGRES_PASSWORD=promo -e POSTGRES_DB=market -p 55433:5432 postgres:17-alpine
# in market/, without its .env: SYNC_MINUTES under 35000, or Node's timer overflows and the sync runs in a loop
DATABASE_URL=postgres://postgres:promo@localhost:55433/market PUBLIC_URL=https://dashhub.alexistb.com SYNC_MINUTES=30000 \
  node ./node_modules/@react-router/dev/bin.cjs dev --port 5190 --strictPort
# in promo/: the Hub before and after, the tap take, then the store (it empties the database's users and community listings)
MARKET_DB=postgres://postgres:promo@localhost:55433/market node capture/market.mjs
npx remotion render src/index.ts Store16x9 out/dashhub-store-16x9.mp4 --crf=17
capture/nobgm.sh Store16x9 out/dashhub-store-16x9.mp4
```

Set `CHROME` to a `chrome-headless-shell` binary if Playwright asks for a browser version you don't have.
`node capture/stills.mjs Store16x9 222 249` renders single frames to `out/qa/` for checking.

## The automations film

A 24 s film in 9:16 only, for social media (`src/Automate.tsx`, composition `Automate9x16`). Same room, Hub, type and colours, but its own,
calmer soundtrack, and most of it happens in the editor. Bars are 3 s here (80 BPM), and the full band comes in at bar 2, on the click
that picks the trigger.

| Bars | Shot | Caption |
|---|---|---|
| 0–1 | The editor window comes up on the automation list | Ever wanted your PC to do things on its own? |
| 1–2 | The pointer clicks New automation | Build an automation in a few clicks. |
| 2–3 | It picks "A condition is met", then Steam running | Pick what starts it: an app, a time, a value. |
| 3–4 | Three actions are added one per beat: open Discord, join a voice channel, a Hue scene | Then chain what it does. |
| 4–5 | Steam opens, the Hub goes to Discord & games | Steam opens. Your setup follows. |
| 5–6 | The automation list, each row lights up as it fires | It all runs on its own, right on your PC. |
| 6–8 | Logo, name, where to get it | Your PC, on autopilot. |

Each click cuts to the editor's next real state. `node capture/automations.mjs` shoots those states (`public/textures/auto/`) from the
mock server, each one the film's deck with the automation built that far, and writes where the pointer clicks to `auto.json`.
The Hub pages are the launch film's stills. Only the Steam pill is drawn in the film.

Music: "Curiosity" by Diego Nava, Mixkit Stock Music Free License, cut from 6.02 s of the track (`public/audio/curiosity.wav`).

```sh
node capture/automations.mjs           # or name the steps to reshoot: list new kind cond act1 act2 act3
npx remotion render src/index.ts Automate9x16 out/dashhub-automations-9x16.mp4 --crf=17
capture/nobgm.sh Automate9x16 out/dashhub-automations-9x16.mp4
```

## Licences to check before a commercial release

Remotion is free for individuals and small teams, and needs a company licence above that:
https://github.com/remotion-dev/remotion/blob/main/LICENSE.md

## The approvals film

A 16 s film in 16:9 (`src/Approve.tsx`, composition `Approve16x9`): Claude Code asks for permission, and every request is
answered on the Hub. Same room, Hub, type, colours and soundtrack as the launch film. The music's drop at bar 4 lands on the
second request.

| Bars | Shot | Caption |
|---|---|---|
| 0–2 | A terminal: Claude Code fixes the checkout, then asks to run `git push origin main` | Claude Code needs your OK. |
| 2–4 | The Hub's Work page, the request arrives as a banner, a finger taps Allow | Give it from your Nest Hub. |
| 4–5 | An Edit request, allowed the same way | Allow a command or an edit. |
| 5–7 | A question: Answer opens it, the finger picks Stripe, taps Send, closes the sheet | Answer its questions too. |
| 7–8½ | Logo, name, where to get it | Claude asks. You tap. |

The terminal is drawn in the film. The Hub is the real one: `node capture/capture.mjs approvals` shoots the take
(`public/textures/approvals/`, `approvals.json`) from the mock server, with the request fields the agents extension sends.

```sh
node capture/capture.mjs approvals
npx remotion render src/index.ts Approve16x9 out/dashhub-approvals-16x9.mp4 --crf=17
```

## The "You Rock My World" film

A 46 s feature film in 16:9 (`src/Rock.tsx`, composition `Rock16x9`) on Michael Jackson's "You Rock My World" (radio edit):
one unbroken stretch of the song, from the "Oh, oh, oh" pickup into the pre-chorus to the end of the first chorus.
95 BPM, one beat is 19 frames, one bar 2.53 s. `analysis/rock_beats.py` maps every beat of `public/audio/rock.wav` and
writes the frame of each kick to `src/rockBeats.json`. Every cut and every accent sits on one of those frames.

Each feature gets one bar: its name on the left, the real page on the right. The page comes in on the
downbeat, a tile lights up on beats 2 and 3, and beat 4, the hardest kick, cuts in close. Only three moments move the
whole frame: the chorus, the store and the logo.

| Bars | Shot |
|---|---|
| 1 | DashHub turns the screen on your desk into a control deck for your PC, a phrase a beat |
| 2 to 7 | Dashboard, AI agents (Claude Code asks, a tap on Allow, the session goes back to work), Discord, Home Assistant, OBS, Automations (an action added on each beat) |
| 8 | Music, the page with the song playing |
| 9 to 12 | The chorus on the lyrics widget in Glow style, as big as the screen |
| 13 to 14 | Extensions: the store scrolls one row a beat |
| 15 to 16 | Profiles: one listing lit a beat |
| 17 to 18 | Logo, name, where to get it |

The song is not in the repository, nor is its cut `public/audio/rock.wav`. Put the MP3 somewhere and rebuild:

```sh
ffmpeg -i "You Rock My World - Radio Edit.mp3" -ar 48000 -ac 2 capture/.tmp/song.wav
ffmpeg -i "You Rock My World - Radio Edit.mp3" -an -c:v copy capture/.tmp/cover.jpg
python capture/lyrics.py "You Rock My World" "Michael Jackson" 266   # the Media extension's own lookup, into capture/.tmp/lyrics.json
python analysis/rock_cut.py capture/.tmp/song.wav public/audio/rock.wav
python analysis/rock_beats.py   # the beat map and src/rockBeats.json
# the web demo on 5199 (pnpm --dir web site:dev --port 5199) and the store film's throwaway store on 5190 (see above)
MARKET_DB=postgres://postgres:promo@localhost:55433/market node capture/rock.mjs
npx remotion render src/index.ts Rock16x9 out/dashhub-rock-16x9.mp4 --crf=17
```

The lyrics come from lrc.red through the Media extension and are only kept in `capture/.tmp` and in the take's frames,
neither of which is in git. They were measured 0.1 s late against the singing, so the take plays them with 0.08 s of lead.
The Home Assistant, OBS and Discord pages are the web demo's shot files. The profiles on the store (Streamer Deck, Cozy Smart Home,
Squad Night, Dev Desk, Music Corner, Sim Pit) and their authors are made up, and live only in the throwaway database.

The song and its cover belong to their rights holders: posting the film publicly needs a licence for the music, or a platform
that clears it.

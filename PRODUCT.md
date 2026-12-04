# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person, the owner of the PC. They sit at a desk, mostly at night in a dim room, with a screen beside the keyboard. The reference screen is a Google Nest Hub (1024x600 touch screen, Chrome 152 on Fuchsia). Others work too: another Google Cast display, a TV with Chromecast for display only, or a browser on a tablet, a phone or a second computer. They glance at it and tap it while gaming, streaming or talking on Discord. The same person edits the layout from a browser on the PC.

## Product Purpose

DashHub turns that screen into a personal Stream Deck. It was designed for the Nest Hub first. A grid of widgets controls the PC: audio mixing through SteelSeries Sonar, Spotify playback, Discord voice, apps, hotkeys and commands. It also shows Windows and Discord notifications. Success means the owner reaches any control in one tap without looking away from the game for long, and can rebuild any layout without touching code.

## Positioning

It runs on hardware the owner already has, talks to the local APIs of the tools they already use (Sonar, the Windows media session, Discord's local RPC pipe), and is fully theirs to lay out.

## Operating Context

- The PC serves the interface on the local network. A Cast display shows it through DashCast. Any other device opens `http://<PC address>:<port>/` in a browser.
- A desktop app (Tauri) starts the server, keeps the page cast, sits in the tray with recovery actions, and opens the editor in its own window. A first-run assistant picks the screen (a Cast device found on the network, or a browser and the devices allowed to use it) and links Discord, Claude Code and Codex.
- Editing happens on the PC only, in a browser on the loopback address.
- Sonar runs in streamer mode, so every channel has a monitoring mix and a streaming mix.

## Capabilities and Constraints

- Pages (tabs) with a free grid. Widget sizes go in half-button steps (0.5x2, 1x1, 2x2, 4x2 and so on).
- Core widgets: button, slider, clock, timer, value, gauge, graph, text, system load.
- Extension widgets: media player, lyrics, Discord voice channel, Discord text channel, notifications, weather, batteries, Claude and Codex sessions, Claude and Codex usage.
- Large views: a widget can open full screen over the pages. Shipped ones: player with synced lyrics, weather forecast, Discord member volume, agent session log.
- Button actions: open, close or toggle an app, hotkey, typed text, mouse, media keys, Sonar mute and volume, Discord mute, deafen, push to talk, join and leave, page change, shell command, lock, sleep, HTTP request. A button can chain several actions, branch on a variable, and run a second list on long press.
- Each extension declares ready-made buttons and sliders. The editor lists them by category.
- Optional accent tint taken from the current album cover.
- The Hub displays AI agent permission requests and answers them: allow, deny, or allow for the rest of the session. This works for Claude Code, Codex, GitHub Copilot CLI, Muse Code and OpenCode. The other agents are tracked only.
- Network rule: by default only the PC itself and the chosen Cast device may connect. The owner can allow more devices by IP, each with view (read only) or control. They can also open the pages to the whole local network, view only or with control. Both are off by default and full control asks for confirmation. Public addresses are always refused. The editor and anything that changes configuration answer on loopback only, whatever is allowed.
- Discord needs a developer application created by the owner. Discord's local API does not expose who watches a stream.
- Idle behaviour: the interface dims after a delay and wakes on touch.
- Notifications appear as a short banner and in a list widget, with a per-app filter.

## Brand Commitments

Name: DashHub. Interface languages: English and French. English is the default and the fallback for any missing text; the owner can pick French or follow the system. Pinned look, in the owner's words (translated from French): "clean", "Bento design, but minimalist", "dark mode", "a very dark red accent colour, one that almost blends into the black", "it must not hurt my eyes". The accent colour is user-editable.

## Evidence on Hand

Live data only: the owner's own Spotify session, Sonar mix, Discord client and Windows notifications. No demo content ships.

## Product Principles

1. One tap, no reading. Controls are large and say their state by fill, not by text.
2. Night first. Low luminance everywhere, nothing flashes.
3. The owner decides the layout. Nothing is fixed except the grid.
4. Local and closed. Only the screens the owner allows may connect, and none may change the setup. Nothing leaves the PC except what an integration needs and states: the city name to Open-Meteo for weather, the track title and artist to the lyrics sites (LRCLIB, Unison, lrc.red, lrcmux), Discord's own token exchange.
5. State is real. A button shows the actual state of the thing it controls.

## Accessibility & Inclusion

Touch targets of at least 44px on the Hub. Text contrast of at least 4.5:1 despite the low luminance. Motion respects `prefers-reduced-motion`.

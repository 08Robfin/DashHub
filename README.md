<p align="center">
  <img src="docs/media/logo.svg" alt="" width="112">
</p>

<h1 align="center">DashHub</h1>

<p align="center">
  <strong>Turn a screen on your desk into a touch control deck for your PC.</strong><br>
  Built for the Google Nest Hub, and it runs on other Cast displays and in any browser on your network.<br>
  Music, Discord, audio mixing, apps, notifications and your AI coding agents, one tap away.
</p>

<p align="center">
  <a href="https://github.com/alexistb2904/DashHub/releases/latest"><img src="https://img.shields.io/github/v/release/alexistb2904/DashHub?label=release" alt="Latest release"></a>
  <a href="https://github.com/alexistb2904/DashHub/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/alexistb2904/DashHub/release.yml?label=build" alt="Build status"></a>
  <a href="https://github.com/alexistb2904/DashHub/releases"><img src="https://img.shields.io/github/downloads/alexistb2904/DashHub/total" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-informational" alt="Platforms: Windows, macOS, Linux">
  <a href="https://github.com/alexistb2904/DashHub/commits/main"><img src="https://img.shields.io/github/last-commit/alexistb2904/DashHub" alt="Last commit"></a>
  <a href="https://www.youtube.com/watch?v=jbH5P3Oc31g"><img src="https://img.shields.io/badge/demo-YouTube-FF0000?logo=youtube&logoColor=white" alt="Watch the demo on YouTube"></a>
</p>

<p align="center">
  <img src="docs/media/hero.webp" alt="Two Nest Hub screens running DashHub: a home page with the clock, Discord voice, weather, a music player and synced lyrics, and a work page with AI agent sessions, usage quotas and notifications" width="100%">
</p>

DashHub runs on your PC and shows a grid of widgets on another screen over your local network. That screen can be a Nest Hub or another Google Cast device, or a browser on a tablet, a phone or a second computer. You build the pages yourself in a desktop editor: drag a widget in, resize it, wire a button to a hotkey or an app, and the screen updates while you edit. Everything stays on your network, and no account is needed. The only data that leaves the PC is what an integration needs, listed under Privacy below.

## What it does

### Keep an eye on your AI agents

<img src="docs/media/agents.webp" alt="The work page with agent sessions and a pending permission request, next to the agent usage sheet with Claude and Codex quotas and two stored Codex resets" width="100%">

DashHub follows Claude Code, Codex, GitHub Copilot CLI, Gemini CLI, Cursor, Muse, Antigravity, OpenCode, Amp and Hermes Agent through their hooks. Each session shows its real name and what it's doing right now.

- Answer permission requests from the Hub: allow, deny, or allow for the rest of the session, without switching windows on the PC.
- The usage tile shows Claude and Codex limits and when they reset. It warns you when a stored Codex reset expires within three days, and you can spend one from the usage sheet after a confirmation.
- Swipe a finished session away, or let it clear itself twelve hours after its last activity.

<img src="docs/media/sessions.webp" alt="A session sheet showing a live diff of the file the agent just edited, and a sub-agent conversation with its tool calls" width="100%">

Tap a session to open its log. Every file the agent touches shows up with a live diff, and sub-agents get their own cards. When the agent supports it, you can open a sub-agent's conversation and read what it was asked and what it found.

### Pages for everything else

<img src="docs/media/pages.webp" alt="Four DashHub pages: Discord voice and text chat, a full cover player with synced lyrics, a SteelSeries Sonar mixer with vertical faders, and a PC page with power buttons, system load and batteries" width="100%">

- **Discord:** see who's in your voice channel and who's talking, mute, deafen or leave, and read a text channel.
- **Now playing:** cover art, controls and lyrics synced word by word when they're available. Works with Spotify and your browser.
- **Mixing:** SteelSeries Sonar channel volumes and mutes, Windows volume and Discord output, as faders or buttons.
- **Your PC:** open and close apps, lock, sleep, turn the screen off, run commands, and watch CPU, RAM, GPU, disk and network load.
- **Notifications:** Windows or Linux desktop notifications, with a short banner and a list you can filter by app.
- **Batteries:** Bluetooth devices, Logitech G HUB, Xbox controllers and PS5 controllers.
- **Weather:** current conditions and an hourly forecast.

### An editor that stays out of the way

<img src="docs/media/editor.webp" alt="The DashHub editor with a widget library on the left, a live preview of the Hub in the middle and the settings of the selected music player on the right" width="100%">

Pages slide with a swipe. Widgets go anywhere on a free grid in half-button steps, from 0.5 × 2 up to 4 × 2 and beyond.

A button can run several actions in a row, branch on a condition, do something else on a long press or a double tap, and change its look when a variable changes. Automations run actions on their own at startup, at a set time, or when a condition turns true.

Every integration lives in its own extension folder, and you turn each one on or off in the editor. A simple extension is a Python file of about thirty lines: start from the template in [plugins/_template/](plugins/_template/) and read [docs/PLUGINS.md](docs/PLUGINS.md).

## Get started

Download the latest installer from the Releases page: `DashHub_x.y.z_x64-setup.exe` for Windows. It installs for your account only, without admin rights. Linux gets a `.deb`, a `.rpm` and an AppImage, set up as described in [docs/LINUX.md](docs/LINUX.md). A macOS build exists too, with fewer integrations.

On first launch, an assistant walks you through:

1. the language: English by default, French, or the same as your system
2. this PC's address and a port, picked for you
3. your screen: a Cast device found on the network, with a button to show DashHub on it right away, or the address to open in a browser and the devices allowed to use it
4. linking Discord
5. linking your AI agents
6. your city for the weather, and which extensions to turn on.

You can skip any step and change it later in the editor's **Settings**.

DashHub lives in the notification area. Closing the window doesn't stop it, so your screen keeps working. From the tray icon you can reopen the editor, cast the page to your Cast device again, restart the server or quit.

Your settings and pages are stored in `%APPDATA%\com.dashhub.desktop` on Windows and `~/.local/share/com.dashhub.desktop` on Linux.

### Platforms

|                                                                        | Windows                       | Linux                                                     | macOS |
| ---------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------- | ----- |
| Hub, pages, editor, weather, HTTP, Discord, AI agents                  | yes                           | yes                                                       | yes   |
| Apps, keyboard, mouse, PC sound, now playing, notifications, batteries | yes                           | yes                                                       | no    |
| SteelSeries                                                            | Sonar, through SteelSeries GG | Arctis headsets, through Arctis Sound Manager or directly | no    |

On Linux, each integration uses the desktop's own services: PipeWire, MPRIS, UPower, logind, KDE or GNOME. [docs/LINUX.md](docs/LINUX.md) lists them, with the install steps.

### Screens

DashHub was designed on a first-generation Nest Hub: a 1024 × 600 touch screen. Any screen that can load a web page works too, and the grid stretches to fill it. Landscape works best.

**Google Cast displays with touch.** DashHub casts the page with DashCast, and you use it with your fingers.

| Device                                                       | Status                                                                                |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Google Nest Hub (1st gen)                                    | Tested every day with DashHub                                                         |
| Google Nest Hub (2nd gen)                                    | Same Cast software as the first one. Should behave the same, not tested here          |
| Google Nest Hub Max                                          | Shows web pages with touch, reported by others. Not tested here                       |
| Lenovo Smart Display 7 and 10                                | Touch works on cast pages, reported by Home Assistant users. Not tested here          |
| Lenovo Smart Display 8, JBL Link View, LG XBOOM AI ThinQ WK9 | Google Assistant displays built on the same platform. Nobody has reported a test yet. |

**Google Cast devices without touch.** The page shows, and you watch it: a clock, your music, notifications, agent sessions. Use the PC or another screen for the buttons. This covers the Chromecast with a screen attached, Chromecast with Google TV, Google TV Streamer, and TVs with Chromecast built in (Google TV and Android TV sets from Sony, TCL, Philips and others). Speakers such as the Nest Mini, Nest Audio and Google Home have no screen and can't show anything.

**Any browser.** Open the address that DashHub shows (`http://<PC address>:<port>/`) in Chrome, Firefox, Safari or Edge on a tablet, a phone, an old laptop or a Raspberry Pi with a touch screen in kiosk mode. You pick which devices may do that, and whether they can only view or also control (see below).

A Nest Hub sometimes drops a cast after a while. DashHub notices and puts the page back by itself. The Lenovo Smart Clock can't show cast web pages.

## Privacy and security

- By default, only the PC itself and the Cast device you picked can connect. Every other device on the network is refused.
- You can allow more devices by IP address, each one either **view** (it sees the pages, its taps do nothing) or **control** (it can press your keys). A device that was refused shows up in the settings, so you can allow it in one click.
- You can also open the pages to the whole local network, view only or with control. Both are off by default, and full control asks you to confirm first, because a key can start apps and run commands on your PC. Addresses outside your local network are always refused.
- The editor and anything that changes your setup answer only on `127.0.0.1`, whatever you allow.
- A screen can only run the actions of widgets you set up. It can't send arbitrary commands.
- The server checks the `Host` header and the origin of each request, so a web page open on your PC can't drive it.
- Data leaves your PC only when an integration needs it: your city name goes to Open-Meteo for the weather, the track title and artist go to lrclib.net for lyrics, and Discord runs its own sign-in.

The server uses about 50 MB of memory and less than 0.2% of the CPU. The compiled interface is under 20 KB compressed.

## Link Discord

1. Open https://discord.com/developers/applications and create an application.
2. In OAuth2, add the redirect `http://localhost`.
3. Paste the Client ID and Client Secret in the assistant, or later in the editor under **Extensions**.
4. Discord shows an authorization window on your PC. Accept it.

The ID, secret and token stay on your PC.

## Link your AI agents

Install the hooks in the **AI agents** step of the first run, or later in **Editor → Extensions → AI agents**. Each agent has its own card that shows the state of its hooks and lets you install, update or remove them. DashHub backs up every settings file before it changes it.

| Agent              | File changed                                    | Permissions from DashHub |
| ------------------ | ----------------------------------------------- | ------------------------ |
| Claude Code        | `~/.claude/settings.json`                       | yes                      |
| Codex              | `~/.codex/hooks.json`                           | yes                      |
| GitHub Copilot CLI | `~/.copilot/hooks/dashhub.json`                 | yes                      |
| Muse Code          | `~/.config/muse/settings.json`                  | yes                      |
| OpenCode           | `~/.config/opencode/plugins/dashhub.js`         | yes                      |
| Gemini CLI         | `~/.gemini/settings.json`                       | no, tracking only        |
| Cursor             | `~/.cursor/hooks.json`                          | no, tracking only        |
| Antigravity        | `~/.gemini/config/hooks.json` (group `dashhub`) | no, tracking only        |
| Amp                | `~/.config/amp/plugins/dashhub.ts`              | no, tracking only        |
| Hermes Agent       | `~/.hermes/plugins/dashhub/`                    | no, tracking only        |

After that, open a new Claude Code session, approve the Codex hook in `/hooks` (CLI) or **Settings → Hooks** (desktop app), turn on the Hermes extension with `hermes plugins enable dashhub`, and restart the other agents.

The banner, the **Notifications** widget and the **AI agent sessions** widget can all allow or deny a pending request. **Details and options** shows the full action and, for Claude, any suggested permission rules with their scope. **Answer in the agent** hands the request back to the agent's own dialog, as if it had timed out.

DashHub reads Codex session files for task state and usage levels, and asks the Codex app for your stored resets. The **Show Claude usage limits** switch on the Claude card adds a small Claude Code status line that passes your quotas to DashHub. It works when your plan exposes those quotas, and DashHub leaves your own status line alone if you already have one.

## Batteries

- **Bluetooth:** read from Windows. Only connected devices that report their battery show up.
- **Logitech:** read from G HUB, which needs to be running.
- **Xbox controllers:** four levels only, which is all Windows provides.
- **PS5 controllers:** read straight from the controller, over USB or Bluetooth.

## Build from source

You need Python 3.11, Node.js with pnpm, and Rust for the desktop app.

```powershell
cd server
python -m pip install -r requirements.txt
```

```powershell
cd web
pnpm install
pnpm build
```

```powershell
cd server
python -m dashhub
```

This starts the server alone, with its data in `data/` at the root of the repository. Open `http://127.0.0.1:<port>/app` for the first-run assistant, then the editor. The port is in `data/settings.json`. To build the desktop app and the installers, see [docs/BUILD.md](docs/BUILD.md).

```
server/dashhub/           the core: web server, action engine, extension loader, casting, translations
server/dashhub/builtin/   Windows, keyboard, mouse, hardware, action chains
plugins/                  one extension per folder (plugin.py, plus widget.js when it has a widget); _template/ is a starting point
web/                      the interface: Hub, editor and assistant (Preact, Vite, TypeScript)
desktop/                  the desktop app (Tauri): window and tray icon
packaging/                the server bundle (PyInstaller)
data/                     your data in development, created on first launch (never committed)
```

Writing an extension is covered in [docs/PLUGINS.md](docs/PLUGINS.md), with the full reference in [docs/PLUGIN_API.md](docs/PLUGIN_API.md). Button logic is documented in [docs/LOGIC.md](docs/LOGIC.md). [docs/](docs/README.md) lists everything.

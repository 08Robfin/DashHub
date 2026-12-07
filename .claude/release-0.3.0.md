DashHub 0.3.0 is a big release. The editor gets a widget library with live previews, Discord gets new layouts and a view of every voice channel on a server, and the weather goes from one widget to ten. Clocks come in five styles with time zones, timers keep running through a reload, and a Pomodoro widget joins them. Commands can run as administrator, an HTTP response can start an automation, and DashHub now runs on an Amazon Echo Show. DashHub installs this update by itself: click **Restart to update** in Settings or in the tray menu.

## What's new

### 🧱 A widget library with live previews

- **Extensions stay on the left and list their widgets.** Hover a widget to see it at its real size before you add it. One that still needs setting up shows a placeholder.
- **Favorites and recents.** Star the widgets you use most. The last ones you added come back under Recent.
- **Panels fold away.** Both side panels fold, and selecting a widget always opens its settings. On a small screen the panels open over the page, one at a time.
- **Search no longer hides the page** behind the idle overlay.

### 🎧 Discord layouts and server voice channels

- **Four layouts for the voice channel:** List, Grid with a large tile per person, Spotlight on whoever is talking, and Faces with avatars only. A widget that used the compact view switches to Faces on its own.
- **Four styles for channel messages:** List, Chat with avatars like in Discord, Compact on one line per message, and Latest with only the last message in large type.
- **Voice controls:** a new widget with mic, deafen and leave.
- **Server voice channels:** every voice channel of a server with who's in it, refreshed every 15 seconds. Tap one to join. Empty channels can be hidden.

### 🌦️ Ten weather widgets

Next hours, the week, details, wind, sunrise and sunset, the moon, rain in the next two hours, air quality and location now sit next to current conditions. A new weather widget shows Paris until you pick your city, instead of an error.

### 🕰️ Five clock styles and a world clock

- **Digital, analog, hour only, in words ("it's quarter past three") or binary.** Each style has its own entry in the library.
- **Another city's time**, with the place name under the clock.
- **A world clock** lists several cities with their offset.

### ⏱️ Timers that keep going, and a Pomodoro widget

- **Timers survive a reload.** The PC keeps every timer and Pomodoro, so a reload or another screen picks them up where they were.
- **They ring where you choose:** on a screen or a speaker, set in the widget, with a sound when they start and when they end.
- **Hold a timer** to type its duration on the number pad.
- **A timer that ends can start an automation**, through a new trigger.
- **The Pomodoro widget** runs focus and break rounds and plays a sound at each switch.

### 🛡️ Commands as administrator

A command can now run with administrator rights. When your deck has one, DashHub asks once at launch (UAC on Windows, pkexec on Linux) and keeps a hidden helper until you quit. If you refuse, each press asks again. Imported commands still waiting for your review never trigger the prompt.

### 🌐 HTTP responses that start automations

- **GET, POST, PUT and DELETE buttons** in the HTTP column of the library. Each keeps its answer under `http.response`.
- **Every answer sets `http.<name>.at`**, so an automation that watches it runs on each response.
- **A new Start an automation action** for buttons, sequences and other automations. The automation's Only if and cooldown still apply.

### 📺 DashHub on an Amazon Echo Show

Open the address DashHub shows in the Echo Show's Silk browser and allow it in **Access**. You don't need Cast, an Alexa skill or Home Assistant. The README, the website, the FAQ and the setup explain how. Silk can go back to the Echo's home screen after a while or after a restart, so you may have to open the page again.

## Changed

- **A clearer update panel in Settings.** The installed version sits next to the logo, and the status, a progress bar and the actions share one card. Release notes stay open under it, with real headings, inline code and links that open in your browser.
- **Extension updates.** You can check a single extension for updates and see which version you have, and DashHub checks them all every 15 minutes. Manual checks are spaced out so the store isn't flooded.
- **Switches in the settings panel show their help text.**
- **A widget that runs into an error says so in its tile**, and the rest of the page keeps working.

## For extension authors

- Nothing breaks: extensions written for 0.2.9 keep working.
- **A `sound` settings field** lets people pick one of the built-in sounds, with a button to hear it.
- **`window.DashHub.sound(name)`** plays a built-in sound on the screen, such as the value of a `sound` field. Set `"dashhub": "0.3.0"` to rely on it, or check that it exists.

See [PLUGIN_API.md](https://github.com/alexistb2904/DashHub/blob/v0.3.0/docs/PLUGIN_API.md) for the details.

## On the website

- **A guide for AI agents.** [/docs/guide.md](https://dashhub.alexistb.com/docs/guide.md) explains how to install DashHub, install an extension, import a profile, and write, publish and share your own. Extension and profile pages answer in Markdown when an agent asks for it, and `llms.txt` and the sitemap now list profiles.
- **Changelogs on Discord** post as one colored card per section and ping the Notifications role.
- **The store answers faster.** Searches and install info are cached, and API calls are limited per address.

## Download

Easiest: [dashhub.alexistb.com/download](https://dashhub.alexistb.com/download) picks the right file for your computer.

| System | File | Notes |
| --- | --- | --- |
| **Windows** 10/11 (x64) | `DashHub_0.3.0_x64-setup.exe` | Recommended. Installs for your account only, no admin rights. |
| Windows (x64) | `DashHub_0.3.0_x64_en-US.msi` | For managed or scripted installs. |
| **Linux** Debian, Ubuntu, Mint, Pop!_OS | `DashHub_0.3.0_amd64.deb` | `sudo apt install ./DashHub_0.3.0_amd64.deb` |
| **Linux** Fedora, openSUSE | `DashHub-0.3.0-1.x86_64.rpm` | `sudo dnf install ./DashHub-0.3.0-1.x86_64.rpm` |
| **Linux** Arch, Manjaro, anything else | `DashHub_0.3.0_amd64.AppImage` | `chmod +x` it and run it. The setup offers to install the missing tools. See [docs/LINUX.md](https://github.com/alexistb2904/DashHub/blob/v0.3.0/docs/LINUX.md). |
| **macOS** (Apple Silicon) | `DashHub_0.3.0_aarch64.dmg` | Signed ad hoc, not notarized: the first time, click Open Anyway in System Settings → Privacy & Security. Fewer integrations than Windows and Linux. |

The `.sig`, `.tar.gz` and `latest.json` files are used by the built-in updater. You don't need to download them.

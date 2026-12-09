DashHub 0.3.5 adds Activity, which tracks the time you spend in apps, code and games and shows it on your screens. The settings window is rebuilt with a search, the sleep clock can show the date and the weather, and the hub reads your graphics card's temperature. DashHub installs this update by itself: click **Restart to update** in Settings or in the tray menu.

## What's new

### ⏱️ Activity

Activity is a new extension that ships with DashHub. It is off until you turn it on in **Extensions → Activity**, and its history stays in a file on your PC.

- **See where your time on the PC goes.** Activity records which app is in front, and groups the time by app, category, project, programming language and game. It keeps recording with the editor closed and the Nest Hub off.
- **Add a widget and it shows your data right away.** The library has one Activity tab with ten items. A widget's **Report** setting reaches all 51 reports, grouped under General, Development and AI, and Gaming.
- **Your paired screens show the same widgets as the PC.** Under **What your screens see** you can limit them to totals, or show them nothing. Export and deletion only work on the PC.
- **Agent time is counted next to yours.** With the Agents extension on, Activity shows how long your AI agents worked and how much of your development time overlapped with them.
- **Set a daily goal and use your time in automations.** A rule can start when your coding or gaming time passes a threshold, when a goal is reached or when you change project.
- **Three starter pages for General, Developer and Gaming are in Profiles.** A starter adds a new profile and leaves your layout alone.

### ⚙️ Settings

- **The settings window has tabs and one row per setting.** Each row has a name, a short explanation and its control. The tabs are General, Appearance, Sounds, Devices, Performance, Vision, Updates and Help.
- **Search the settings with Ctrl K.** Type what you're looking for, "dark" or "nest hub" for example. The search forgives accents, word order and one typo.
- **Connection and Access are now one Devices tab.** Your Cast screens come first, then the tablets, phones and computers you allowed.

### 🌙 Sleep clock

- **The clock shown while the PC is off or asleep can add the date, the weather and the next hours.** Pick what goes with the time in **Settings → Appearance**.
- **The weather stays current with the PC off.** The screen asks Open-Meteo for it directly, with your city's coordinates. You need the Weather extension on.

### 🖥️ Hub

- **The system widget shows your graphics card's temperature and fan speed.** They work with NVIDIA cards on Windows and Linux and with AMD cards on Linux. There is also a gauge preset for the temperature.
- **The CPU temperature shows on Linux.** Windows doesn't give it to apps without a driver, so DashHub doesn't show one there.
- **Swiping between pages is smoother.** A short flick changes the page, and the page always glides into place when you let go, even with animations off.

### 📺 Cast screens

- **A screen that stops answering is marked Not connected after about a minute.** Before, it could stay shown as connected while it displayed something else.
- **Each screen shows one status and a Reconnect button.** The status is Connected, Checking, Waiting or Not connected. Reconnect stops what is on the screen and puts your pages back.

### 🤖 Agents

- **The usage tile tells you when you'll run out.** If your current pace fills a Claude or Codex limit before it resets, the tile says how long is left and at what time.
- **Conversations are easier to read.** Lists, code blocks and bold text in an agent's messages are now formatted.
- **Read OpenCode and Copilot conversations from the widget.** They open the same way as the ones from Claude.
- **Swipe a session left or right to remove it from the list.** Before, only a swipe to the left worked.
- **Account usage is read by default.** You can turn it off in the Agents extension settings.

### 💬 After an update

- **DashHub shows what changed, once, after each update.** The window lists the main changes of the new version and links to the full notes. A new install doesn't see it.
- **Send a suggestion from that window.** The message is anonymous. DashHub sends your text, its version, your system (Windows, macOS or Linux) and your language, and nothing else.

## Download

Easiest: [dashhub.alexistb.com/download](https://dashhub.alexistb.com/download) picks the right file for your computer.

| System | File | Notes |
| --- | --- | --- |
| **Windows** 10/11 (x64) | `DashHub_0.3.5_x64-setup.exe` | Recommended. Installs for your account only, no admin rights. |
| Windows (x64) | `DashHub_0.3.5_x64_en-US.msi` | For managed or scripted installs. |
| **Linux** Debian, Ubuntu, Mint, Pop!_OS | `DashHub_0.3.5_amd64.deb` | `sudo apt install ./DashHub_0.3.5_amd64.deb` |
| **Linux** Fedora, openSUSE | `DashHub-0.3.5-1.x86_64.rpm` | `sudo dnf install ./DashHub-0.3.5-1.x86_64.rpm` |
| **Linux** Arch, Manjaro, anything else | `DashHub_0.3.5_amd64.AppImage` | `chmod +x` it and run it. The setup offers to install the missing tools. See [docs/LINUX.md](https://github.com/alexistb2904/DashHub/blob/v0.3.5/docs/LINUX.md). |
| **macOS** (Apple Silicon) | `DashHub_0.3.5_aarch64.dmg` | Signed ad hoc, not notarized: the first time, click Open Anyway in System Settings → Privacy & Security. |
| **macOS** (Intel) | `DashHub_0.3.5_x64.dmg` | Same first launch as above. |

The `.sig`, `.tar.gz` and `latest.json` files are used by the built-in updater. You don't need to download them.

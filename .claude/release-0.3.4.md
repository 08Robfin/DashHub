DashHub 0.3.4 can now read your screen with Vision (experimental), adds a Dynamic lyrics style that moves with the music, and brings latency and packet loss widgets. It also makes sharing safer and gives you more control over what each screen shows. DashHub installs this update by itself: click **Restart to update** in Settings or in the tray menu.

## What's new

### 👁️ Vision (experimental)

Vision reads a region of your screen and lets a key, a widget or an automation react to it. It runs on your PC, and nothing leaves it. You'll find it under **Settings → Vision**.

- **Four ways to read a region.** Sample its colors, match a color, measure how full a gauge is, or find an image (an icon, for example).
- **A preview to work with.** Take a screen preview, draw a rectangle around what DashHub should read, and test it before you use it.
- **Automations that watch the screen.** In the automation editor, a region can start a rule or be a condition. A rule made this way is created paused, so you decide when it starts.
- **Extensions can ask for zones.** An extension that supports it lists the zones it needs, and you place each one on your screen once.
- **Color picker.** Pick the target color from the preview, or click any pixel on any display. Only that pixel is read.
- **Optional OCR pack.** To read text and digits, install the OCR pack from the Vision tab. It is a separate download, checked against a signature before anything is installed, and it works offline afterwards. DashHub downloads nothing until you ask. OCR is better on small regions than in the first version.

### 🎵 Dynamic lyrics

- **A new lyrics style.** Pick **Dynamic** in the lyrics settings for layered typography that follows each word and moves with the music. Backing vocals and duets get their own lanes.
- **It reacts to the sound of your PC.** DashHub listens to what your PC plays and only uses numbers that describe it (loudness, pitch and so on). Without audio access, the timed lyrics still drive the animation. On macOS 13 or later, allow DashHub under **Screen & System Audio Recording**, then restart it.
- **A smaller credit.** The lyrics credit now stays small in the bottom right corner, for every lyrics style. LRCLIB and lrcmux are credited too, where before only some sources were.
- **The blurred cover** in the full screen player now tints the whole screen, with no paler frame along the edges.

### 🌐 Network

- **Latency and packet loss widgets.**
- **Each monitor widget picks its own addresses.** Type a new address in the widget and it is saved in the extension settings.
- **Wake a new device from a key.** Type its name and its MAC address, and DashHub can ping it afterwards to tell you when it's up.
- The **Download speed** and **Upload speed** key presets now come from the Network extension.

### 🖥️ Hub

- **Full screen button** in the side rail. It is hidden on Cast screens and in the installed app.

### 🧩 Extensions and logs

- **Uninstall an extension** from its page. Its settings are kept, so reinstalling brings it back as it was.
- **A failing extension says so.** It shows an Error tag, and its page explains why it could not load.
- **Application logs.** **Settings → Application logs** shows the end of the log, with a Refresh button, so you can see what went wrong without hunting for the file.

### 🔒 Safer sharing

- **Exported profiles keep your layout and drop the secrets.** Header values, address parameters, request bodies, scripts and the text of typed texts and commands are left out, along with any odd-looking part of an address path, since a token can sit there. Whatever was left out shows up on import as a field to fill in, and the key, automation or request stays off until you do.
- **Export no longer copies the file to your clipboard.**
- **Clear messages when an API request fails.** DashHub now says what went wrong (bad address, server unreachable, timeout, certificate problem, too many redirects) and no longer shows the raw error, which could contain a key.

### 🤖 Agents

- **Show agent commands.** A new switch in **Access**, and in each cast screen's settings, hides the commands your agents run on that screen. The activity, the time and the result stay visible. The switch never gives a screen the right to approve anything.
- **A device you didn't add never receives a command**, even when you open the pages to the local network.
- Extension authors get an optional `hide_commands()` method and a `safe` text for banners. Existing extensions keep working as they are.

## Download

Easiest: [dashhub.alexistb.com/download](https://dashhub.alexistb.com/download) picks the right file for your computer.

| System | File | Notes |
| --- | --- | --- |
| **Windows** 10/11 (x64) | `DashHub_0.3.4_x64-setup.exe` | Recommended. Installs for your account only, no admin rights. |
| Windows (x64) | `DashHub_0.3.4_x64_en-US.msi` | For managed or scripted installs. |
| **Linux** Debian, Ubuntu, Mint, Pop!_OS | `DashHub_0.3.4_amd64.deb` | `sudo apt install ./DashHub_0.3.4_amd64.deb` |
| **Linux** Fedora, openSUSE | `DashHub-0.3.4-1.x86_64.rpm` | `sudo dnf install ./DashHub-0.3.4-1.x86_64.rpm` |
| **Linux** Arch, Manjaro, anything else | `DashHub_0.3.4_amd64.AppImage` | `chmod +x` it and run it. The setup offers to install the missing tools. See [docs/LINUX.md](https://github.com/alexistb2904/DashHub/blob/v0.3.4/docs/LINUX.md). |
| **macOS** (Apple Silicon) | `DashHub_0.3.4_aarch64.dmg` | Signed ad hoc, not notarized: the first time, click Open Anyway in System Settings → Privacy & Security. |
| **macOS** (Intel) | `DashHub_0.3.4_x64.dmg` | Same first launch as above. |

The `.sig`, `.tar.gz` and `latest.json` files are used by the built-in updater. You don't need to download them.

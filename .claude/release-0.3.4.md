DashHub 0.3.4 makes sharing safer. Exported profiles no longer carry anything that could hold a secret, each screen can hide what your AI agents are running, and Vision gets a color picker. DashHub installs this update by itself: click **Restart to update** in Settings or in the tray menu.

## What's new

### 🔒 Safer sharing

- **Exported profiles keep your layout and drop the secrets.** Header values, address parameters, request bodies, scripts and the text of typed texts and commands are left out, along with any odd-looking part of an address path, since a token can sit there. Whatever was left out shows up on import as a field to fill in, and the key, automation or request stays off until you do.
- **Export no longer copies the file to your clipboard.**
- **Clear messages when an API request fails.** DashHub now says what went wrong (bad address, server unreachable, timeout, certificate problem, too many redirects) and no longer shows the raw error, which could contain a key.

### 🤖 Agents

- **Show agent commands.** A new switch in **Access**, and in each cast screen's settings, hides the commands your agents run on that screen. The activity, the time and the result stay visible. The switch never gives a screen the right to approve anything.
- **A device you didn't add never receives a command**, even when you open the pages to the local network.
- Extension authors get an optional `hide_commands()` method and a `safe` text for banners. Existing extensions keep working as they are.

### 👁️ Vision

- **Color picker.** Pick the target color from the screen preview, or click any pixel on any display. Only that pixel is read.
- **Vision and OCR are labeled experimental** in the editor. OCR is a separate pack and only downloads when you install it.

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

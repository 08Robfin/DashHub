DashHub 0.3.3 adds a light theme, a clearer way to fix a Cast screen that does not show the deck, and a setting that makes page changes lighter on slow screens. DashHub installs this update by itself: click **Restart to update** in Settings or in the tray menu.

## What's new

### ☀️ Light theme

- **Dark, Light or Auto.** Pick the theme in **Settings → Appearance**, or in the last step of the setup. Auto switches on set hours, or from sunrise to sunset when the weather extension knows your city.
- **Everything follows.** Surfaces, shadows, key colours, text and the colour picker are drawn for the light theme, and your accent colour keeps its hue. Text on a key with a colour you picked stays readable.
- **A better colour picker.** One area for saturation and brightness, a hue strip and a field for the colour code.

The light theme comes from a contribution by [@08Robfin](https://github.com/08Robfin) in [#5](https://github.com/alexistb2904/DashHub/pull/5). Thank you!

### 📺 Cast

- **The connection steps are listed one by one.** The first one that fails says why and has its own button: show DashHub, connect it, or reload the page.

### ⚡ Smoother deck

- **Page change animation.** Under **Settings → Appearance**, choose Smooth, Fast or None. None helps on a Cast screen or another slow device.
- **Only the page on screen is drawn**, so decks with many pages use less of a slow screen.
- **A tap that updates several extensions redraws the screen once.**

## Download

Easiest: [dashhub.alexistb.com/download](https://dashhub.alexistb.com/download) picks the right file for your computer.

| System | File | Notes |
| --- | --- | --- |
| **Windows** 10/11 (x64) | `DashHub_0.3.3_x64-setup.exe` | Recommended. Installs for your account only, no admin rights. |
| Windows (x64) | `DashHub_0.3.3_x64_en-US.msi` | For managed or scripted installs. |
| **Linux** Debian, Ubuntu, Mint, Pop!_OS | `DashHub_0.3.3_amd64.deb` | `sudo apt install ./DashHub_0.3.3_amd64.deb` |
| **Linux** Fedora, openSUSE | `DashHub-0.3.3-1.x86_64.rpm` | `sudo dnf install ./DashHub-0.3.3-1.x86_64.rpm` |
| **Linux** Arch, Manjaro, anything else | `DashHub_0.3.3_amd64.AppImage` | `chmod +x` it and run it. The setup offers to install the missing tools. See [docs/LINUX.md](https://github.com/alexistb2904/DashHub/blob/v0.3.3/docs/LINUX.md). |
| **macOS** (Apple Silicon) | `DashHub_0.3.3_aarch64.dmg` | Signed ad hoc, not notarized: the first time, click Open Anyway in System Settings → Privacy & Security. |
| **macOS** (Intel) | `DashHub_0.3.3_x64.dmg` | Same first launch as above. |

The `.sig`, `.tar.gz` and `latest.json` files are used by the built-in updater. You don't need to download them.

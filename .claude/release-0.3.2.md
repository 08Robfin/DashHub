DashHub 0.3.2 brings the Mac version close to Windows and Linux. Keys can now open apps, send shortcuts, change the volume and control Apple Music or Spotify on a Mac, and Intel Macs get their own installer. Windows and Linux get a few fixes. DashHub installs this update by itself: click **Restart to update** in Settings or in the tray menu.

## What's new

### 🍎 macOS

- **Apps and computer actions.** Pick an app with its icon, open or quit it, open files and websites, change the volume, mute, lock, sleep, take a screenshot, empty the Trash.
- **Keyboard and mouse.** Shortcuts follow your keyboard layout, AZERTY and QWERTZ included, and text is typed with accents and emoji. `cmd`, `win` and `super` all mean Command.
- **Now playing for Apple Music and Spotify.** Title, cover art and playback controls for the desktop apps. It is off by default: turn it on in the setup or in Extensions.
- **Clipboard.** Text, images and files.
- **Batteries.** The MacBook battery, Bluetooth devices that report a level, and Xbox or PlayStation controllers when macOS exposes them.
- **System stats.** Processor, memory, disks and network, plus graphics card load when the Mac reports it.
- **A permissions step in the setup.** It explains Accessibility, Local Network and Automation, checks whether Accessibility is granted and opens the right pane of System Settings. You can come back to it from **Settings → macOS permissions**.
- **Closing the window keeps DashHub running.** Your screens stay connected, and the Dock or the menu bar icon brings the editor back. **Quit** in the menu stops it.
- **An installer for Intel Macs**, next to the Apple Silicon one. Each updates with its own build.
- **Casting recovers after sleep.**

Still missing on a Mac: notifications from other apps (macOS has no public way to read them), now playing for browsers and other players, per-app volume, and SteelSeries. [docs/MACOS.md](https://github.com/alexistb2904/DashHub/blob/v0.3.2/docs/MACOS.md) has the full list.

This part is new and has been tested on far fewer Macs than the Windows and Linux versions. If something misbehaves, [open an issue](https://github.com/alexistb2904/DashHub/issues) or tell us on Discord.

### 🛠️ Fixes

- **AI agents:** the list of files an agent changed is right when the project is reached through a shortcut path, and a neighbouring folder with a similar name is no longer taken for the same project.
- **Windows:** emoji in release notes show correctly in the update window.
- The log now has a time on every line and says why the server stopped when it restarts, which makes a crash easier to report.

## Download

Easiest: [dashhub.alexistb.com/download](https://dashhub.alexistb.com/download) picks the right file for your computer.

| System | File | Notes |
| --- | --- | --- |
| **Windows** 10/11 (x64) | `DashHub_0.3.2_x64-setup.exe` | Recommended. Installs for your account only, no admin rights. |
| Windows (x64) | `DashHub_0.3.2_x64_en-US.msi` | For managed or scripted installs. |
| **Linux** Debian, Ubuntu, Mint, Pop!_OS | `DashHub_0.3.2_amd64.deb` | `sudo apt install ./DashHub_0.3.2_amd64.deb` |
| **Linux** Fedora, openSUSE | `DashHub-0.3.2-1.x86_64.rpm` | `sudo dnf install ./DashHub-0.3.2-1.x86_64.rpm` |
| **Linux** Arch, Manjaro, anything else | `DashHub_0.3.2_amd64.AppImage` | `chmod +x` it and run it. The setup offers to install the missing tools. See [docs/LINUX.md](https://github.com/alexistb2904/DashHub/blob/v0.3.2/docs/LINUX.md). |
| **macOS** (Apple Silicon) | `DashHub_0.3.2_aarch64.dmg` | Signed ad hoc, not notarized: the first time, click Open Anyway in System Settings → Privacy & Security. |
| **macOS** (Intel) | `DashHub_0.3.2_x64.dmg` | Same first launch as above. |

The `.sig`, `.tar.gz` and `latest.json` files are used by the built-in updater. You don't need to download them.

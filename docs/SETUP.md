# Install and first launch

Download the latest installer from the Releases page: `DashHub_x.y.z_x64-setup.exe` for Windows. It installs for your account only, without admin rights. Linux gets a `.deb`, a `.rpm` and an AppImage, set up as described in [LINUX.md](LINUX.md). A macOS build exists too, with fewer integrations.

On first launch, an assistant walks you through:

1. the language: English by default, French, or the same as your system
2. this PC's address and a port, picked for you
3. your screen: a Cast device found on the network, with a button to show DashHub on it right away, or the address to open in a browser and the devices allowed to use it
4. the apps and devices you want on your display, with suggestions from local detection
5. optional setup for the selected apps
6. your dashboard. Start with **General**, **Development**, **Streaming**, and **Recording**, then choose the profile to open first. You can also start with an empty page or keep your current pages when you run setup again.

The starter pages use the extensions you enabled. You can skip the app steps and connect them later in the editor's **Extensions** panel.

<img src="media/themes.webp" alt="The same DashHub page split in two: dark on the left, light on the right" width="100%">

You can choose Light or Dark mode during setup or in **Settings → Appearance**, or switch between them at set hours or with sunrise and sunset.

In **Settings → Appearance**, **Restore default pages and profiles** rebuilds the starter pages for your current extensions. It backs up the old deck in `deck.backup.json` and keeps your connections and credentials.

DashHub lives in the notification area. Closing the window doesn't stop it, so your screen keeps working. From the tray icon you can reopen the editor, cast the page to your Cast device again, restart the server or quit.

Your settings and pages are stored in `%APPDATA%\com.dashhub.desktop` on Windows, `~/.local/share/com.dashhub.desktop` on Linux and `~/Library/Application Support/com.dashhub.desktop` on macOS.

To uninstall DashHub on macOS, first turn off **Start DashHub when you sign in** in Settings, so it stops opening at login. Quit it from its menu bar icon, then drag it from Applications to the Trash. Your settings stay in `~/Library/Application Support/com.dashhub.desktop` until you delete that folder.

## Platforms

| Feature | Windows | Linux | macOS |
| --- | --- | --- | --- |
| Hub, pages, editor, weather, API requests, Discord, AI agents | yes | yes | yes (agent/Discord integration needs testing) |
| App actions, keyboard, mouse, system sound, clipboard | yes | yes | native backend (Accessibility/Automation may be required) |
| Now playing | system | MPRIS | Apple Music and Spotify desktop apps, opt-in |
| Notifications | desktop and extensions | desktop and extensions | DashHub extensions only |
| Batteries | Bluetooth and supported devices | UPower and supported devices | MacBook, plus Logitech and DualSense (best effort) |
| SteelSeries | Sonar, through SteelSeries GG | Arctis headsets, through Arctis Sound Manager or directly | not supported |

On Linux, see [LINUX.md](LINUX.md). On macOS, see [MACOS.md](MACOS.md) for permissions, limitations and the validation checklist. The new native macOS backend must pass CI and manual testing before release.

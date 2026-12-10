DashHub 0.3.6 makes the editor easier to work in: you can undo your changes, drag page tabs and right-click a widget. Automations get a searchable list of actions, 19 new templates and new ways to reach you. On a phone held upright, the pages now stack. DashHub installs this update by itself: click **Restart to update** in Settings or in the tray menu.

## What's new

### ✏️ Editor

- **Undo and redo your last 50 changes.** Use Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y, or the two buttons in the top bar. Deleting a widget offers Undo in its message, and Backspace no longer deletes a widget.
- **Drag a page tab to move it.** The other tabs slide aside to show where it will land. Escape cancels.
- **Right-click a widget for its menu.** Duplicate, copy, paste, delete or move it to another page. Shift+F10 opens the same menu, and Ctrl+C and Ctrl+V carry a widget from one page to another.
- **Click a page in the preview's side rail to open it.** It works like its tab in the top bar.
- **A full page offers to put the widget on a new page.** The new page button also stays next to the tabs.
- **A failed save stays on screen with a Retry button.**
- **A shortcut can include the Windows key.** Windows keeps those shortcuts for itself, so DashHub can't record them. Add their keys from the list under the field instead.

### ⚡ Automations

- **Pick actions and triggers from a searchable list.** They are grouped by extension, and the search forgives typos. In the studio the list sits on the right, and you can click or drag an item into place.
- **19 new templates** for Discord, Twitch, OBS, Streamlabs, Spotify, Activity and the PC. The ones whose extensions are on come first.
- **Get a notification on the PC or a message on the desktop.** Two new actions: a system notification, and a message in a small window that doesn't take the focus. The screen notification can go to only some of your screens.
- **Take a screenshot in one step.** A new action saves it straight to Pictures, Screenshots. The older action, which opens the capture tool, now says so in its name.
- **Each action's name says what it does.**
- **A new automation starts paused**, so it doesn't run before you're done with it.

### 🖥️ Screens

- **On a phone held upright, the pages stack.** On a narrow screen, widgets line up four buttons across in reading order and the page scrolls down. The side rail becomes a bar at the bottom. Wider screens and landscape don't change.
- **Tapping a notification opens its app again.** It did nothing before.
- **A failed action tells you what happened in plain words.**
- **A device that isn't allowed yet sees its address and where to allow it.** The editor shows a notice so you can allow it without opening Settings.
- **Setup offers Search again and Use a browser instead** when it finds no Cast device.

### 🎵 Lyrics

- **Lines without word timing can light up all at once.** With word-by-word lyrics on, a new switch shows those lines whole instead of guessing when each word comes. It works in the dynamic style too.

### 🐧 Linux and older web engines

- **Lists, info bubbles and the colour picker open under their button again.** On WebKitGTK before 2.50 they could show up in a corner of the window, or outside it.
- **DashHub tells you when your web engine is too old.** The first step of setup and **Settings → Updates** say what to update.

### ⏱️ Activity

- **A page you reopen within five minutes shows its last numbers right away**, then refreshes them.

### 💬 Suggestions and logs

- **Suggestions are in Settings now.** Look for the new Suggestions section.
- **A suggestion now includes a description of your setup.** That means the system and its version (on Linux, the distribution, desktop and session type), the kind of package, the processor type and the web engine. It doesn't include your name or any file path.
- **The log file stays small.** It is cut at 1 MB, and the old copy is deleted after 14 days. It also records more errors, which helps when you report a problem.
- **The interface uses the same words everywhere.** It says button, screen, pages and extension, in English and in French.

### 🧩 Extension store

- **An extension installs exactly the code that was reviewed.** Each release is tied to its commit, so moving a tag no longer changes what you get. If someone else takes over an extension's repository address, downloads pause until a moderator checks it.

## Download

Easiest: [dashhub.alexistb.com/download](https://dashhub.alexistb.com/download) picks the right file for your computer.

| System | File | Notes |
| --- | --- | --- |
| **Windows** 10/11 (x64) | `DashHub_0.3.6_x64-setup.exe` | Recommended. Installs for your account only, no admin rights. |
| Windows (x64) | `DashHub_0.3.6_x64_en-US.msi` | For managed or scripted installs. |
| **Linux** Debian, Ubuntu, Mint, Pop!_OS | `DashHub_0.3.6_amd64.deb` | `sudo apt install ./DashHub_0.3.6_amd64.deb` |
| **Linux** Fedora, openSUSE | `DashHub-0.3.6-1.x86_64.rpm` | `sudo dnf install ./DashHub-0.3.6-1.x86_64.rpm` |
| **Linux** Arch, Manjaro, anything else | `DashHub_0.3.6_amd64.AppImage` | `chmod +x` it and run it. The setup offers to install the missing tools. See [docs/LINUX.md](https://github.com/alexistb2904/DashHub/blob/v0.3.6/docs/LINUX.md). |
| **macOS** (Apple Silicon) | `DashHub_0.3.6_aarch64.dmg` | Signed ad hoc, not notarized: the first time, click Open Anyway in System Settings → Privacy & Security. |
| **macOS** (Intel) | `DashHub_0.3.6_x64.dmg` | Same first launch as above. |

The `.sig`, `.tar.gz` and `latest.json` files are used by the built-in updater. You don't need to download them.

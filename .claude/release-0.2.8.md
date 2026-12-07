DashHub 0.2.8 lets two profiles share the same app and take turns, makes profile settings easier to read and adds a setting to choose how fast DashHub reacts. Weather can show Fahrenheit, and DashHub now has a Discord server for help. The website gets a store for shared profiles. DashHub installs this update by itself: click **Restart to update** in Settings or in the tray menu.

## New

- **Only if, for profiles.** A profile that follows an app can add conditions on any value an extension publishes. It switches on only while they hold, so two profiles for the same game can take turns. For example, the Flight Simulator extension reports the vehicle, so a plane cockpit and a helicopter cockpit can each get their own profile. When the conditions stop holding, the screen goes back to the profile it had before. The conditions use the same editor as automations and come along when you export the profile.
- **Reaction speed.** In the general settings, pick Light, Balanced or Fast. It sets how often automations are checked (every 3 s, 1 s or half a second) and how often DashHub reads the app in front and the PC stats (every 5, 2 or 1 s). Light also makes extensions refresh half as often, which cut DashHub's CPU use by about 30% in our tests, but profiles can take around 10 seconds to switch. Balanced stays the default.
- **Fahrenheit for Weather.** The Weather extension has a new Temperature unit setting, Celsius or Fahrenheit. Celsius stays the default.
- **A Discord server for help.** Join it at [discord.gg/M5Wr5Np6JK](https://discord.gg/M5Wr5Np6JK). The setup assistant links to it at every step, and so does the bottom of the Settings list.

## Changed

- **Profile settings are easier to read.** The window is larger and settings come in three blocks: pages, when the profile switches, and display. The trigger is now a choice of four cards, each with its explanation, instead of a list.
- **When any app is fullscreen** is a trigger of its own, with its own list of apps to leave out. A profile made for that exact app still goes first.
- **The value picker** used by Only if, automations and widget conditions groups values under their extension, with its icon. Each value shows what it reads right now and its raw name, like `flightsim.kind`.
- **Linking Discord is easier to follow.** The setup assistant walks you through creating the Discord app one click at a time, with the exact names of the portal's buttons. The help in the editor and the README follow the same steps, and link to the full guide on the website.
- **The second-generation Nest Hub is tested.** DashHub works on it the same way as on the first one.
- **Home Assistant temperatures follow Home Assistant.** Sensors and thermostats already used the unit set in Home Assistant, °C or °F. The Set a temperature action now says so.

## For extension authors

- Nothing breaks: extensions written for 0.2.7 keep working.
- With Light reaction speed, DashHub polls every extension half as often, at most once a minute. Polls that are already slower than that don't change.

## On the website

- **Docs replace the FAQ tab.** [dashhub.alexistb.com/docs](https://dashhub.alexistb.com/docs) holds the questions and answers and a [step-by-step Discord guide](https://dashhub.alexistb.com/docs/discord) with fixes for common problems. More setup guides will join it. Old links to /faq still work.
- **A store for profiles.** Shared DashHub profiles have their own store at [dashhub.alexistb.com/profiles](https://dashhub.alexistb.com/profiles). Point it at a public GitHub or GitLab repository and every exported profile in it gets listed (up to 20 per listing), read from the newest version tag or the default branch. Listings go live right away, and each needs a picture.
- **Dependencies are easier to fill in.** When you publish an extension, the dependency field is a searchable list of extensions, with a small form for apps.
- **Forms say what is missing.** Pressing Enter on a form with empty required fields lists those fields instead of sending it.
- **Public repositories only.** Submitting an extension now checks that its repository is public.
- **Discord everywhere.** The header and the footer link to the DashHub Discord, and the download page invites you to join once your download starts.
- **The store's front window fills up.** The featured extension's whole tab now fills as its turn runs out, and the next one comes up the moment it's full, even after you hover over it.
- **SVG logos and pictures.** Upload an SVG file or paste a link to one on GitHub, GitLab or Discord. The site removes scripts, links and anything else that isn't part of the drawing, then keeps its own copy.

## Download

Easiest: [dashhub.alexistb.com/download](https://dashhub.alexistb.com/download) picks the right file for your computer.

| System | File | Notes |
| --- | --- | --- |
| **Windows** 10/11 (x64) | `DashHub_0.2.8_x64-setup.exe` | Recommended. Installs for your account only, no admin rights. |
| Windows (x64) | `DashHub_0.2.8_x64_en-US.msi` | For managed or scripted installs. |
| **Linux** Debian, Ubuntu, Mint, Pop!_OS | `DashHub_0.2.8_amd64.deb` | `sudo apt install ./DashHub_0.2.8_amd64.deb` |
| **Linux** Fedora, openSUSE | `DashHub-0.2.8-1.x86_64.rpm` | `sudo dnf install ./DashHub-0.2.8-1.x86_64.rpm` |
| **Linux** Arch, Manjaro, anything else | `DashHub_0.2.8_amd64.AppImage` | `chmod +x` it and run it. See [docs/LINUX.md](https://github.com/alexistb2904/DashHub/blob/v0.2.8/docs/LINUX.md) for the one-time udev step. |
| **macOS** (Apple Silicon) | `DashHub_0.2.8_aarch64.dmg` | Not signed. Fewer integrations than Windows and Linux. |

The `.sig`, `.tar.gz` and `latest.json` files are used by the built-in updater. You don't need to download them.

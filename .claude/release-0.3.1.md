DashHub 0.3.1 puts any web API on your deck. A request fetches the data, a chart or a key figure shows it, and the same request can send a webhook when you press a key. Taps now show their result at once, profiles switch in under a second, and the system stats widget has a bar for every disk, graphics card and network card. DashHub installs this update by itself: click **Restart to update** in Settings or in the tray menu.

## ⚠️ Breaking change: the HTTP extension is gone

API requests replace it. When DashHub 0.3.1 opens your deck, it turns each HTTP action into an API request that only runs from a key or an automation, and points your keys and labels at the new variables. Nothing to do on your side, but a few things change:

- **Variables move from `http.` to `api.`**: `http.user.value` becomes `api.user`, and `http.user.ok`, `.status`, `.error` and `.at` become `api_status.user.ok` and so on.
- **`.text` is gone.** A JSON answer is only available as JSON.
- **Profiles exported from 0.3.0 still import.** Their HTTP actions are converted the same way, and the requests arrive switched off until you approve them.
- **Scripts or files written by hand** that call `http.request` or `http.get_json` need to use `api.run` instead. The [logic reference](https://github.com/alexistb2904/DashHub/blob/main/docs/LOGIC.md#api-requests) shows how.

## What's new

### 🌐 API requests

- **A workspace to build them**, under **Automations and APIs**: method, address, headers, body, a **Send** button, the answer as a tree with its status and timing, and a live preview of what your widgets get.
- **Keep only what you need** with a path (click a field in the tree), a few named fields, or a short JavaScript script that runs in a sandbox on your PC.
- **Runs on its own or from a key.** Every few minutes, when a page that shows it opens, or only when a key or an automation sends it, for webhooks and commands.
- **Dates and variables in the address**, such as `{today-30}` or the answer of another request, so requests can chain.
- **Limits you can change.** The largest answer, the time a script can run and the other limits have defaults in a new **API requests** tab in Settings.
- **Shared with profiles.** An exported profile carries the requests its pages use, with keys and secret headers left out.
- A [step-by-step guide](https://dashhub.alexistb.com/docs/api-requests) on the site.

### 📈 Charts and figures

Key figure, line chart, bar chart, pie chart, ranking, funnel, activity calendar and goal widgets show any variable, including the answer of an API request.

### ⚡ Faster

- **A tap shows its result at once.** Pause, mute, a light or a toggle no longer wait for the PC to confirm.
- **Profiles switch in under a second.** On Windows and most Linux desktops, DashHub sees a new app in front as soon as it happens. The reaction speed gets a **Lightest** preset and a **Custom** one.

### 🖥️ System stats

The system stats widget lists what your PC has: each disk, each graphics card and each network card get their own bar.

### 🛠️ Fixes

- The weather's hourly curve reaches the right edge of its tile.
- **Force update** in the tray menu reinstalls the latest release, to repair a broken install.
- Updating on Windows no longer leaves DashHub unable to start its server: the update script waits for the installer to finish.

## Download

Easiest: [dashhub.alexistb.com/download](https://dashhub.alexistb.com/download) picks the right file for your computer.

| System | File | Notes |
| --- | --- | --- |
| **Windows** 10/11 (x64) | `DashHub_0.3.1_x64-setup.exe` | Recommended. Installs for your account only, no admin rights. |
| Windows (x64) | `DashHub_0.3.1_x64_en-US.msi` | For managed or scripted installs. |
| **Linux** Debian, Ubuntu, Mint, Pop!_OS | `DashHub_0.3.1_amd64.deb` | `sudo apt install ./DashHub_0.3.1_amd64.deb` |
| **Linux** Fedora, openSUSE | `DashHub-0.3.1-1.x86_64.rpm` | `sudo dnf install ./DashHub-0.3.1-1.x86_64.rpm` |
| **Linux** Arch, Manjaro, anything else | `DashHub_0.3.1_amd64.AppImage` | `chmod +x` it and run it. The setup offers to install the missing tools. See [docs/LINUX.md](https://github.com/alexistb2904/DashHub/blob/v0.3.1/docs/LINUX.md). |
| **macOS** (Apple Silicon) | `DashHub_0.3.1_aarch64.dmg` | Signed ad hoc, not notarized: the first time, click Open Anyway in System Settings → Privacy & Security. Fewer integrations than Windows and Linux. |

The `.sig`, `.tar.gz` and `latest.json` files are used by the built-in updater. You don't need to download them.

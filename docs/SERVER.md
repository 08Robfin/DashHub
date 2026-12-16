# DashHub Server

DashHub Server is the same DashHub, running on a machine that stays on: a home lab box, a NAS, a Raspberry Pi or a small Linux server. It keeps your profiles, serves the dashboards to your screens, drives Cast and runs your automations, even when every PC is off.

It is a mode of the existing server, not a second app. The editor, the profiles, the automations, screen pairing and Cast are the ones you already know. On a PC nothing changes: "This computer" stays the default and needs no migration.

## Where to host, where to show

These are two separate choices.

- **Where to host.** This computer (DashHub runs while the PC is on) or a DashHub server (it runs day and night).
- **Where to show.** Cast to a TV or a Nest Hub, the Android app on a phone or a tablet, any browser, or a Stream Deck. Each screen is paired either to the server or to a linked PC (see "Screens of a linked PC" below).

A server can show on all of them. In the server's editor, Settings, Server lists the four and gives the address screens open.

## What runs where

The server runs everything that needs no desktop session: profiles, pages, widgets, Cast, timers, feeds, sound, Home Assistant, the network extension, webhooks, schedules and automations.

What needs Windows, macOS or a signed-in desktop stays on the PC that can do it: media keys, volume, the clipboard, notifications, Discord, Voicemeeter, Steam, sleep, shutdown. The server does not pretend to do these. You link the PC, it shows up as a linked PC on the server, and its actions appear in the library under its name ("Office PC · Shut down"). The server sends the action to the PC and gets the result back.

When a linked PC is offline, the editor says so, the action fails right away with "Office PC is offline, so the action did not run. It will not be run later.", and the action history keeps that line. Nothing is queued: a shutdown asked at noon never happens at 6 pm because the PC came back.

## Security

The defaults are safe on a home network:

- **The editor is HTTPS only**, behind an admin password. Screens use plain HTTP on the first port and only display. Opening `/edit` over HTTP redirects to the HTTPS login.
- **The first password needs a setup code** printed in the server's log and saved in `data/server/setup-code.txt` until it is used.
- **Administration is allowed from private networks and Tailscale only** (`DASHHUB_ADMIN_FROM=lan`). Loopback is not trusted on its own, and a request that went through an HTTP reverse proxy (it carries `Forwarded`, `X-Forwarded-For` or `X-Real-IP`) never opens the editor, wherever the proxy runs. So a proxy or a generated domain, in Coolify for example, cannot open the editor to the internet by mistake. Only `DASHHUB_ADMIN_FROM=any` lifts this. Behind a proxy, every visitor then shares its address, and so its limit of failed sign-ins.
- **PCs pair explicitly** with a link that holds a single-use code (valid 10 minutes) and the fingerprint of the server's certificate. The PC refuses a server whose certificate doesn't match.
- **Transport is TLS with mutual authentication.** The server has its own small certificate authority. At pairing, it signs a certificate for the PC, and from then on both sides prove who they are with standard TLS client certificates (Python `ssl` and `cryptography`, no custom crypto).
- **Admin, display and control are separate.** Screens get view or control as before. The editor needs an admin session. A linked PC only receives actions it allows.
- **The PC decides.** Each PC keeps its own rights in its own data folder and checks every request. The server only sees a copy and has no way to change it. Removing a PC on the server revokes its certificate, and the PC stops at once.
- **No remote shell.** A server can never send a command line. A PC may approve a few named commands itself ("Backup", "Open the NAS"), and the server can only ask for one of those by name.

### What the server lets each PC do

The PC decides what the server may do on it. The other way round, the server decides what each linked PC may do with the server. These rights are chosen when the link is made, in "Link a PC", and stay editable afterwards with the "Rights" button of each PC in the server's editor, Settings, Server:

| Right | Default | What it does |
| --- | --- | --- |
| Show the server's pages | on | The screens paired to this PC can show the server's pages. |
| Edit the server's pages | on | The editor on this PC can change the server's pages, as the server's own editor would. |
| Control from its screens | on | A press on a screen of this PC can run the server's actions and those of the other PCs. |
| See every device | on | The PC lists the devices of the server and of the other PCs. |
| Manage the devices | off | The PC can change what the server's devices may do and which PCs each device may control. |
| Manage the linked PCs | off | The PC can rename or remove the other PCs and change their rights. Never its own. |

A PC always decides which PCs its own screens may control, whatever these rights say.

### Rights on each PC

In DashHub on the PC, Settings, Linked server shows three presets with a summary of what they allow:

| Right | Recommended | Refuse everything | Allow everything |
| --- | --- | --- | --- |
| Everyday actions (media, volume, apps, links) | on | off | on |
| Share the status (CPU, memory, volume, song) | on | off | on |
| Sleep | on | off | on |
| Keyboard, mouse and clipboard | off | off | on |
| Shut down | off | off | on |
| Restart | off | off | on |
| Approved commands | off | off | on |

Sleep, shutdown, restart and approved commands can each be changed on their own. "Allow everything" asks for confirmation and lists what it allows.

Shutdown and restart are never forced. The PC waits for the delay set on it (60 seconds by default, up to 10 minutes), shows a notification, and can cancel from Settings, Linked server. An automation can also cancel with "Cancel shutdown".

## Install with Docker

On a Linux host on your home network, the root `docker-compose.yaml` builds DashHub from the checkout and uses host networking, because Cast needs it. No environment variables are required for a typical setup. From the repository root (check out the branch you want to test):

```sh
docker compose up -d --build
docker compose logs dashhub
```

To update after pulling changes, run `docker compose up -d --build` again. The named data volume is preserved. Host networking exposes the listeners on the host's network interfaces; keep both ports private using your host/network firewall. For a remote VPS, prefer the private-address mapping below.

The log shows the two addresses and the setup code:

```
DashHub server is running.
  Screens and Cast: http://192.168.1.20:8770/
  Editor:           https://192.168.1.20:8771/edit
  Certificate fingerprint (SHA-256): 5c9f2e…
  First time: open the editor and enter this setup code: FAM8-2W2N-4QAS
```

Open the editor address from any device on your network. The browser warns about the certificate the first time, because it comes from the server's own authority. Check that the fingerprint matches the one in the log, then continue. Enter the setup code and choose a password of 10 characters or more.

### Coolify or a remote Docker host

Use `docker-compose-coolify.yaml` instead of the default `docker-compose.yaml`. It builds from source, uses bridge networking and publishes both ports only on the private IPv4 address specified by `DASHHUB_ADDRESS` (for example, the host's Tailscale address). In Coolify, select Docker Compose, use `/` as the base directory and `/docker-compose-coolify.yaml` as the Compose location, set `DASHHUB_ADDRESS` and deploy. Do not configure a public HTTP reverse proxy or generated domain: the editor and linked PCs use DashHub's native TLS. For a standalone remote Docker host, set the same variable in `.env` and run `docker compose -f docker-compose-coolify.yaml up -d --build`.

Clients must be able to reach that private address. Cast discovery on a remote VPS does not reach your home LAN; use a linked PC on the LAN for its paired screens. Keep the ports private and verify the host firewall and VPN access rules.

On some hosts Docker rewrites the address of every device on the way in, so the server sees them all at its gateway, for example `10.0.13.1`. Settings, Devices then marks that address: allowing it would allow every device that reaches the server, and per-device rights no longer mean anything. Pair those screens to a linked PC on your home network instead, or run the root `docker-compose.yaml`, whose host networking keeps the real addresses. Linked PCs are not affected: they prove who they are with their certificate.

`packaging/docker/compose.yaml` and `packaging/docker/compose.bridge.yaml` use the published image `ghcr.io/alexistb2904/dashhub-server` instead of building it (amd64 and arm64).

Data lives in the `dashhub-data` volume (`/data` in the container): settings, profiles, the admin password hash, the certificate authority and the linked PCs. Back up that volume to keep everything.

### Docker networking and Cast

Cast needs two things from the network:

1. **Discovery.** Chromecasts and Nest Hubs announce themselves with mDNS (multicast on 224.0.0.251, UDP 5353). A container on Docker's default bridge network doesn't see this multicast traffic, so it finds no TV.
2. **A reachable address.** The TV opens the dashboard at the server's address. That address must be one the TV can reach, not the container's internal 172.17.x.x address.

With `network_mode: host`, both work with no extra setting. This is why `docker-compose.yaml` uses it.

If host networking isn't available (Docker Desktop on Windows or macOS, some NAS systems), use `packaging/docker/compose.bridge.yaml`:

- Publish both ports with the same numbers on both sides (`8770:8770` and `8771:8771`).
- Set `DASHHUB_ADDRESS` to the host's address on your network, so screens, PCs and the certificate use it.
- Browsers, phones, the Android app, the editor and linked PCs all work.
- Cast discovery doesn't, so the editor finds no TV. A macvlan network, which gives the container its own address on your LAN, brings discovery back.

On a bridge, a device on your LAN keeps its own address as seen by DashHub. Requests sent from the Docker host itself appear to come from the bridge gateway.

### Stream Deck on the server

A Stream Deck plugged into the server stays on day and night and works like on a PC once the Stream Deck extension is on. To plug it into a desk PC instead, see "Screens of a linked PC". In Docker, pass the USB device and allow the container's user to open it:

```yaml
    devices:
      - /dev/bus/usb:/dev/bus/usb
    group_add:
      - plugdev
```

On the host, install `packaging/linux/70-dashhub.rules` in `/etc/udev/rules.d/` and reload udev.

### Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `DASHHUB_MODE` | `server` in the image | `server` turns on the server mode. `--server` does the same. |
| `DASHHUB_DATA` | `/data` in the image | Where everything is stored. |
| `DASHHUB_PORT` | `8770` | Port for screens and Cast (HTTP). |
| `DASHHUB_TLS_PORT` | port + 1 | Port for the editor and linked PCs (HTTPS). |
| `DASHHUB_ADDRESS` | detected | The address screens and PCs use. Set it on a bridge network or when the server has several addresses. |
| `DASHHUB_HOSTS` | none | Other names that reach the server, comma-separated, such as `dashhub.home.arpa` or a Tailscale name. They go into its certificate and its list of accepted hosts. |
| `DASHHUB_ADMIN_FROM` | `lan` | Where the editor can be opened: `lan` (private networks and Tailscale), `local` (this machine only) or `any`. |
| `DASHHUB_BIND` | `0.0.0.0` | Address the server listens on. |
| `TZ` | UTC | Time zone of schedules and automations. Set it to yours. |

### Forgot the password

```sh
docker compose exec dashhub python -m dashhub --server admin reset
```

Without Docker:

```sh
sudo -u dashhub DASHHUB_DATA=/var/lib/dashhub /opt/dashhub/.venv/bin/python -m dashhub --server admin reset
```

The command erases the password and every session and prints a new setup code. The running server takes it at once: open the editor and enter the code. The code stays valid after a restart until it is used. `admin sessions` only signs out every browser.

## Without Docker

From a checkout on a Linux machine with Python 3.11 or newer and Node 22:

```sh
sudo useradd --system --home /var/lib/dashhub dashhub
sudo git clone https://github.com/alexistb2904/DashHub /opt/dashhub
cd /opt/dashhub
sudo python3 -m venv .venv
sudo .venv/bin/pip install -r server/requirements.txt
cd web && sudo corepack pnpm install --frozen-lockfile && sudo corepack pnpm build && cd ..
sudo cp packaging/linux/dashhub-server.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dashhub-server
journalctl -u dashhub-server -f
```

The service runs as the `dashhub` user with its data in `/var/lib/dashhub`, restarts after a crash and stops cleanly on shutdown.

## Update

The server has its own version, released apart from the desktop apps: a server can be updated without touching the PCs, and the other way round. Its editor shows it in Settings, Updates ("DashHub Server 1.0.0"), checks for a new one at start and then every day, and shows its notes. It never updates itself: the host does.

With the published image (`packaging/docker/compose.yaml`):

```sh
docker compose pull
docker compose up -d
```

Built from the checkout (the root `docker-compose.yaml` or Coolify), check out the new version and build again:

```sh
git fetch --tags
git checkout server-v1.0.1
docker compose up -d --build
```

Without Docker:

```sh
cd /opt/dashhub
sudo git fetch --tags
sudo git checkout server-v1.0.1
sudo .venv/bin/pip install -r server/requirements.txt
cd web && sudo corepack pnpm install --frozen-lockfile && sudo corepack pnpm build && cd ..
sudo systemctl restart dashhub-server
```

The data stays where it is in every case.

### Releasing a server version

1. Set the new number in `server/VERSION`.
2. Push a tag with the same number: `git tag server-v1.0.1 && git push origin server-v1.0.1`.
3. `.github/workflows/server.yml` tests the server, builds the image for amd64 and arm64, pushes `ghcr.io/<owner>/dashhub-server` as `1.0.1`, `1.0` and `latest`, then publishes a GitHub release `server-v1.0.1`. That release is never marked as the latest one, so the desktop apps keep finding their own updates.

The first time, make the `dashhub-server` package public in the repository's Packages settings, so hosts can pull it without signing in. Extensions from the marketplace are still matched against the engine's version (`desktop/src-tauri/tauri.conf.json`), the same as the desktop apps.

## Link a PC

1. In the server's editor, open Settings, Server, then "Link a PC". Choose what this PC may do with the server, then "Create the link" and copy it.
2. On the PC, open DashHub, Settings, Linked server. Choose "DashHub server", paste the link, give the PC a name, choose what the server may do there ("Recommended" is selected) and press "Link this PC".

Both sides have their rights from the first second, and both can change them later.

The PC now appears on the server with its state. Its actions appear in the server's library and automations under its name. Opening the server's editor from a PC ("Open the server editor") never requires linking it.

## Screens of a linked PC

A screen can be paired to the server or to a linked PC. Both work, for different needs.

- **Paired to the server.** It stays on day and night. When it runs an action of a PC, the server sends it to that PC as soon as the PC is online. When the PC is off, the history says so and the action is not run later.
- **Paired to a PC.** It turns off with the PC. A Stream Deck plugged into a desk PC is the usual case. In DashHub on the PC, Settings, Linked server, "Pages on this PC's screens" chooses what these screens show: once for every screen ("By default", which also applies to DashHub's own window on the PC), then for each screen on its own, so a tablet can show the server's pages while the Stream Deck keeps the PC's.
  - **The server's pages** (default). The PC is the relay. A press runs on the server, except what only this PC can do (its media keys, volume, apps, its own extensions), which runs on the PC. Going to a page, notifications on the screens, pauses and the logic of a sequence stay on the screen as usual. The server sends its readings, so the widgets show the server's lights, timers and linked PCs. The PC keeps the server's pages while it is away from it and shows them again at the next start.
  - **This PC's pages.** The pages made on the PC, as before linking it. They are kept untouched while the server's pages show, and come back as they were.

The PC's own automations keep running on the PC in both cases. On the PC's pages, an action runs on the PC, unless only the server has it.

### Edit the server's pages from a PC

When the server gives the PC "Edit the server's pages", the editor on the PC shows a switch next to the DashHub name: "This PC" or the server's name. Picking the server opens the server's pages in the same editor, with a note that says so. Each change is saved on the server and reaches every screen that shows its pages. An action only this PC can run (its volume, its apps) is saved under the PC's name, so the server's screens run it on this PC too. "Edit the server's pages" in Settings, Linked server opens the same view.

### Which machine a page acts on

Each page has a machine, in its panel in the editor: Auto, the server, or one linked PC. A tile can aim at another machine than its page under Machine in its own panel. The choice only shows once a PC is linked.

- **Auto** (default) is the PC of the screen. For a screen paired to the server it is the PC set beside that screen in Settings, Server, Devices ("Its pages on Auto act on"), and the server itself when none is set.
- **What follows the machine.** The actions and levels that act on a computer (sound, microphone, media, keyboard and mouse, apps, power, brightness, the system) and the readings a PC shares (system, media, volume). A PC's volume slider set on a page for that PC moves that PC's volume. Everything else runs where it always did: page changes, sequences, timers, API requests, and extensions such as Home Assistant.
- **Nothing falls back.** When the machine is offline, does not share its readings, or lacks the action, the tile says so ("Office PC is offline") and a press fails with that message. It never runs on another machine instead. The one exception is a tile that only shows CPU, memory or disks: it shows the server's with a "Server" badge.
- An action saved with a PC's name (`pc-<id>.windows.mute`) always goes to that PC, whatever the page says.

The Stream Deck follows the same rules: its keys show the readings and the states of the machine their page aims at, and say "offline" the same way. A PC sends its levels (volume, brightness) with its actions, so a slider aimed at it shows its level, moves it, and mutes it with a tap.

### Profiles across machines

A profile that switches on an app watches one machine, set under Machine watched in its editor:

- **Auto** (default) is the screen's Auto machine above, whatever machine the shown page aims at.
- **A PC** or **the server** watches that machine only.
- **Any PC** watches every machine in sight. The latest app change wins, and an app that matches no profile on another PC leaves the shown profile alone.

A page or a tile can aim at **Profile's machine**: the PC whose app chose the profile on screen. A "Game" profile on Any PC with a page on Profile's machine makes its media and volume buttons control whichever PC runs the game. When no app chose the profile (picked by hand, or the default), it acts on Auto. The Stream Deck always takes Auto for it.

When the machine that chose a profile goes offline, the screen keeps the profile for 15 seconds, then goes back to the default profile. A linked PC that shares its status watches its apps for the server's profiles too, not only its own.

A PC only works for its server while someone looks. It shares its readings while a screen of the server or of a linked PC is open, and the server sends its own readings to a PC only while a screen of that PC is open. A linked PC with no screen open anywhere costs about what it costs alone.

### Devices

Settings, Server on the server and Settings, Linked server on each PC show every screen of the setup, grouped by where it is paired: the server, this PC and the other linked PCs. For each device the list shows what it may do (view only, or view and press) and which PCs it may control.

- A device may control every linked PC until a rule says otherwise. Select a PC under a device to refuse or allow it. A refused press fails at once with "Tablet may not control Office PC." and the server's history shows "Device not allowed".
- On a PC, the list needs the "See every device" right. Changing the server's devices needs "Manage the devices". A PC sets the screens paired to itself in its own Devices tab.

## Automations

Each automation shows where it starts and where each action runs. On a server the trigger always comes from the server. An action of a linked PC shows the PC and whether it is online.

The reference case: at noon, the server turns off the lights through Home Assistant, then asks Office PC to shut down.

- Trigger: Time, 12:00.
- Action 1: Home Assistant, Light, `light.office`, off. This runs on the server.
- Action 2: Office PC, Power, Shut down, delay "Delay set on the PC". This runs on Office PC.

If Office PC is off at noon, the lights still turn off, the automation's history says Office PC was offline, and the shutdown is not run later. If it is on, it shows a notification and shuts down after its delay unless someone cancels.

Triggers that need a keyboard, a mouse or a screen (keys, clicks, screen reading) are not offered on a server.

## What was tested, and how

Automated, on every push that touches the server (`.github/workflows/server.yml`):

- `server/test_hosting.py` starts a real server process and a real PC process on one Linux machine. It covers a headless start, the setup code, HTTPS only, loopback not trusted, profile import, a screen and a Cast entry, starting and stopping Cast from the editor API, pairing with a wrong fingerprint and a reused code, a remote action, refused actions, a linked PC showing the server's pages (a press relayed to the server, the server's readings back on the PC, the PC's own actions kept local, a device kept from controlling a PC, the rights the server gives each PC, switching back to the PC's own pages), the delayed shutdown and its cancel, restarting the server, persistence and reconnection, the Home Assistant reference case with the PC offline (against a simulated Home Assistant), the local mode unchanged, revocation, and closing every session.
- `packaging/docker/smoke.sh` builds the image and checks it starts with no screen as a non-root user, keeps the editor behind HTTPS and a password, stops in seconds, and keeps its session and certificate across a restart.

Simulated, not real hardware: the TV and the Cast session (the tests check the editor's Cast commands and the server's state, not a picture on a TV), Home Assistant (a fake server speaking its API), the PC's shutdown (`DASHHUB_LINK_DRY_POWER=1` records it instead of shutting down), and the PC itself (a Linux process, not Windows).

Needs real hardware: a Stream Deck or a Nest Hub paired to a linked Windows PC and showing the server's pages, discovering and casting to a real Chromecast or Nest Hub from Docker with host networking, the Android app against a server, a real Windows PC shutting down from a server automation and its notification, a Stream Deck passed to the container, and arm64 boards such as a Raspberry Pi.

# Apps and devices

What the pages can show, and how to connect each app or device. Discord has [its own guide](DISCORD.md), and so do the [AI agents](AI_AGENTS.md).

## What the pages show

<img src="media/pages.webp" alt="Six DashHub pages on a Nest Hub: Discord voice and chat, Spotify playlists, a SteelSeries Sonar mixer, OBS with its live view, Home Assistant rooms, and a PC page with power keys and system load" width="100%">

- **Discord:** see who's in your voice channel and who's talking, mute, deafen or leave, and read a text channel.
- **Now playing:** cover art, controls and lyrics synced word by word when they're available. Works with Spotify and your browser. Once the Spotify extension is signed in, the same player gets like, shuffle and repeat buttons while Spotify is playing.
- **Mixing:** SteelSeries Sonar channel volumes and mutes, Windows volume and Discord output, as faders or buttons.
- **Your PC:** open and close apps, lock, sleep, turn the screen off, run commands, and watch CPU, RAM, GPU, disk and network load. It also shows the graphics card's temperature and fan speed (NVIDIA on Windows and Linux, AMD on Linux) and the CPU temperature on Linux. Windows doesn't give the CPU temperature to apps without a driver, so DashHub doesn't show one there.
- **Notifications:** Windows or Linux desktop notifications, with a short banner and a list you can filter by app.
- **Batteries:** Bluetooth devices, Logitech G HUB, Xbox controllers and PS5 controllers.
- **Weather:** current conditions and an hourly forecast.
- **Streaming and recording:** OBS Studio and Streamlabs Desktop scenes, sources, an audio mixer, stream and recording timers, dropped frames, bitrate, replay buffer and studio mode. OBS adds a live monitor of the program, filters, transitions, chapter markers and screenshots. A change made in OBS or Streamlabs shows up on the screen too.
- **Stream alerts:** a follow, a sub, bits, a raid or a tip shows as a banner on every screen, and a widget keeps the list. They come from Twitch or from your Streamlabs account, and you pick which kinds get a banner.
- **Twitch and YouTube:** viewers, followers or subscribers, the Twitch chat on screen, stream markers, clips, polls, raids, ads, chat messages and chat modes.
- **Spotify:** like the current song, start a playlist, shuffle, repeat, volume, move playback to another device, and a player that follows your account even when the music plays on a phone or a speaker.
- **Lights and home:** Home Assistant devices of any kind with their own controls, a view of the whole home with its rooms and what needs a look, cards for lights, blinds, sensors, scenes, a TV remote, the alarm and power use, thermostats, cameras, speakers, to-do lists and banners sent by your automations. Google Home gets the same cards, with Google speakers and Nest thermostats. Philips Hue and Elgato lights too.

## Connect an extension

Each one is an extension you turn on in **Editor → Extensions**. Its card says what's missing until it's connected.

## OBS Studio and Streamlabs Desktop

**OBS Studio** (28 or later). In OBS, turn on **Tools → WebSocket Server Settings → Enable WebSocket server**. When OBS runs on the same PC, leave the password empty in DashHub: it reads the password OBS saved. For OBS on another PC, enter its address and the password from **Show Connect Info**.

**Streamlabs Desktop.** In Streamlabs, open **Settings → Remote Control**, click **Show details**, turn on the websocket and copy the API token into DashHub. The websocket is off by default in Streamlabs.

Both give you: scenes and a key that goes back to the previous one, showing or hiding a source, mic and audio source mutes, a volume slider per audio source, recording, streaming, the replay buffer (start, stop, save), studio mode with its transition, switching scene collection, changing the text of a text source and refreshing a browser source.

Both also come with four widgets:

- **Status:** stream and recording timers, dropped frames, bitrate, CPU and frame rate, with a warning line when frames drop. OBS also shows free disk space, memory, rendering lag and encoding lag.
- **Audio mixer:** one row per audio source, with its volume and mute.
- **Scenes:** a grid of your scenes, the current one lit.
- **History:** warnings, plus the recordings, replays and screenshots OBS saved. In Streamlabs it's also where stream alerts go.

OBS adds: pausing a recording, the virtual camera, the preview scene, filters, the transition and its duration, profiles, audio monitoring, media sources (play, pause, restart, stop, next, previous), chapter markers, splitting the recording file, screenshots, OBS hotkeys by name and projectors. Its **Monitor** widget shows the program, the preview or one source, refreshed every 0.5 to 5 seconds. Its mixer can show live level meters, off by default.

**Stream alerts from Streamlabs.** The local connection to Streamlabs Desktop carries no follows or subs. To get them, paste your **Socket API token** in the extension's settings (on streamlabs.com: **Settings → API Settings → API Tokens**). DashHub then connects to sockets.streamlabs.com and receives follows, subscriptions, gifted subs, bits, tips, raids, hosts, Super Chats and YouTube members. Each one goes to the **Stream events** widget, and the kinds you tick in the settings also show as a banner on every screen. The **Send a test event** action adds a made-up one, so you can see how it looks before going live.

- The ready-made keys switch scenes, mute the mic, toggle recording, save a replay and show the timers and dropped frames. None of them starts a stream: add a **Stream** action yourself if you want one.
- DashHub warns you when dropped frames go above the threshold you set (2% by default). OBS also warns when the stream reconnects or stops by itself. You get one warning a minute at most for each kind, and you can turn the banners off and keep the history.
- Switching profile or scene collection is refused while you stream or record.
- In OBS, chapter markers need the **Hybrid MP4** recording format, and splitting needs **Automatic File Splitting**.
- Streamlabs' local connection has no filters, hotkeys, profiles, media controls, screenshots or level meters, so those stay OBS only.
- Banners use the **Notifications** extension. The history holds the last 30 events and empties when DashHub restarts.
- When OBS or Streamlabs closes, the keys show nothing instead of a wrong state, and DashHub reconnects by itself when the app comes back.
- Streamlabs only has toggles for recording, streaming and the replay buffer. DashHub checks the current state first, so **Start** never stops a recording. Streamlabs can't pause a recording.
- In OBS, the replay buffer and the virtual camera have to be set up in OBS first. Until then their keys say so.

## Twitch and YouTube

**Twitch.** Create an app at [dev.twitch.tv/console](https://dev.twitch.tv/console) (client type **Public**, redirect `http://localhost`) and paste its Client ID. DashHub then shows a code to enter at twitch.tv/activate. You get the viewer count, followers, title and game, how long you've been live and the time before the next ad. The actions: a stream marker, a clip, an ad, pushing the next ad back 5 minutes, a chat message, an announcement, the chat modes (slow, emote only, followers only, subscribers only), shield mode, the stream title and category, a shoutout, a raid and a poll.

Twitch also sends your channel's events live: follows, subscriptions, gifted subs, bits, raids, channel point redemptions, hype trains, polls and predictions, plus the start and end of the stream. Each one goes to the **Twitch events** widget, and the kinds you tick in the settings also show as a banner on every screen. The **Twitch chat** widget shows the chat as it comes in. If you signed in with an earlier version, DashHub asks for a new code once, because events and chat need more permissions.

**YouTube.** In Google Cloud, turn on the **YouTube Data API v3**, create an OAuth client of type **TVs and Limited Input devices**, and paste its client ID and secret. DashHub shows a code to enter on Google's page. You get the live viewer count, likes and subscribers, and an action to post in the live chat.

- No ready-made key posts in chat, runs an ad, starts a raid or a poll, or changes the title. Those are actions you add yourself.
- Ads, polls, subscriptions and channel points need an affiliate or partner channel. Twitch refuses them otherwise.
- YouTube events (Super Chats, new members) aren't read directly, because polling them would use up the daily quota. The Streamlabs extension receives them if your YouTube channel is linked to Streamlabs.
- YouTube gives each app a daily quota. DashHub reads the numbers once a minute and stops for an hour when the quota runs out. A chat message costs far more quota than a read.
- While your Google app is in **Testing**, Google signs you out after seven days: DashHub then shows a new code.

## Spotify

Create an app at [developer.spotify.com](https://developer.spotify.com/dashboard), paste its Client ID in DashHub, and add the redirect address the extension card shows (`http://127.0.0.1:<port>/p/spotify/callback`) to the app. Then open the sign-in address from the card on this PC.

The **Now playing** widget already plays, pauses and shows the cover without any of this. The Spotify extension adds what needs your account: liking the current song, starting a playlist, adding the song to a playlist, shuffle, repeat, volume, and moving playback to another device. Playback commands need Spotify Premium, and DashHub says so when Spotify refuses.

Once you're signed in, **Now playing** gets like, shuffle and repeat buttons whenever the music comes from Spotify. They show on wide players and in the full-screen view, and they go away when another app plays. So one player is enough for everything. If you'd rather have Spotify only, the **Spotify player** widget follows your account instead of this PC: it also works when the music plays on a phone or a speaker, with the same cover, controls and lyrics.

## Home Assistant

Enter the address you open Home Assistant at, then create a token in your Home Assistant profile under **Security → Long-lived access tokens** and paste it.

Widgets:

- **Device:** a tile for any device or sensor. It shows the state or the value, a tap does the usual thing (a light turns on or off, a script runs) and a long press opens its controls: brightness, color and effect for a light, target and mode for a thermostat, position for a cover, source and volume for a speaker, and so on.
- **Whole home:** every area that has devices, as a grid of rooms with the temperature and how many lights are on. A tap opens the room with its devices sorted by kind, and a long press turns its lights on or off. The top line counts what needs a look: a leak, smoke, an open door or window, an unlocked lock, a low battery, a device that went offline, and motion if you ask for it.
- **Room:** the lights of one area with a brightness slider and colors, then the area's devices. A tap uses a device and a long press opens its controls. A device you add to the area in Home Assistant shows up on its own, or you can pick the ones you want.
- **Lights** and **Blinds and doors:** every light or cover of an area, or of the whole home, each with its own slider and buttons, plus a button for all of them at once.
- **Sensors:** an area's temperature, humidity, doors, windows and leaks at a glance, with alerts in color.
- **Scenes**, **Remote** (power, volume, playback, channels and inputs of a TV or a speaker), **Alarm** (arm in any mode or disarm in one tap) and **Power use** (what each meter draws right now, biggest first).
- **Thermostat** and **Camera** (a picture refreshed every few seconds).
- **Speaker:** the DashHub player for a Home Assistant media player, with cover, controls, seeking and lyrics.
- **To-do list:** tick items off and add new ones.
- **Home Assistant activity:** the banners your automations sent and the answers from Assist.

Actions:

- **Lights:** on, off, a brightness slider, a color, or a white from warm to cool.
- **Scenes and scripts.**
- **Any device:** switches, fans, locks, covers, alarms, media players and so on, with one action that turns it on or off (lock or unlock, open or close, arm or disarm). If your alarm needs a code, enter it in the extension's advanced settings.
- **Send a command:** open, close or stop a cover or a valve, lock or unlock, arm an alarm in a given mode, start or dock a vacuum, play, pause or skip on a speaker, trigger an automation, press a button, start a timer.
- **Set a level:** brightness, cover position, fan speed, volume, thermostat target or a number, as an action or as a slider.
- **Set a temperature**, **Pick an option** (a select, an input source, a thermostat mode) and **Turn a room on or off**.
- **Send a notification** to a phone, **Say a text** on a speaker, **Ask Assist** a sentence, **Add to a list** and **Fire an event** that an automation can start from.
- **Call a service:** any Home Assistant service, with optional data in JSON, for what the actions above don't cover.

**Banners from Home Assistant.** An automation can show a banner on your screens, for a doorbell or a finished wash. Add this action to it:

```yaml
- event: dashhub_notify
  event_data:
    title: Doorbell
    message: Someone is at the front door
```

The event name is a setting, and the token has to come from an administrator account for DashHub to hear it. DashHub can also show the notifications Home Assistant adds to its own panel.

DashHub only follows the devices your pages use, so a big installation doesn't slow the screens down. The whole home card, and the lights, blinds, sensors and scenes cards when no area is picked, follow the devices of every area.

Locks, alarms, doors and gates work like the rest: what goes on your screens is your call. Keep in mind that anyone who can touch a screen with control access can press the key. When you import a profile from someone else, keys that act on any device, send a command, set a level or call a service arrive switched off until you check them.

## Google Home

Google doesn't offer a way to read your Google Home devices, so the extension works in three parts. Turn it on and use whichever you need.

**Speakers and screens.** Nest speakers, Nest Hubs, Chromecasts, Google TVs and speaker groups on your network show up by themselves, with no account. The **Google speakers** widget lists them with what's playing, play and pause, mute and a volume slider. The **Google speaker player** is the DashHub player for one of them, with cover, controls, seeking and lyrics. There's also a volume slider preset and an action that plays a link to a song, a video or a picture.

**Everything else, through Google Assistant.** Lights, plugs, blinds, locks, vacuums, TVs and thermostats get their commands the way you would say them, like "turn on Living room lamp" or "set Bedroom to 19 degrees". This needs a Google Cloud project of your own:

1. At [console.cloud.google.com](https://console.cloud.google.com), create a project and turn on the **Google Assistant API**.
2. Set up the OAuth consent screen as External and add your Google account as a test user.
3. Create an OAuth client of type **Web application** with `http://localhost:<port>/p/googlehome/callback` as the redirect URI. The extension card shows the exact address.
4. Paste the client ID and secret in DashHub, then open the sign-in address from the card on this PC.

Name devices and rooms in DashHub exactly as they're named in the Google Home app, and pick the Assistant language they're named in.

**Rooms and devices.** In the extension settings, list your devices one per line: the room, the device, then its kind, like `Living room / Ceiling light / light`. You can leave the kind out when the name already says it (a lamp, a blind, a TV). Your rooms then fill the whole home, lights, blinds and room cards on their own, and Nest thermostats join the room they're in. A TV or a speaker that's also on your network gets its real volume and what's playing.

Widgets:

- **Google Home device:** a tile for a light, plug, fan, blind, lock, garage door, vacuum, TV, speaker, thermostat or scene. A tap does the usual thing and a long press opens its controls: brightness and colors, speed, position, volume and channels, temperature and modes.
- **Whole home**, **Room**, **Lights**, **Blinds and doors**, **Scenes** and **Remote:** the same cards as Home Assistant, so both look alike on a page. The room card still takes its own list of devices if you'd rather not fill in the settings.
- **Google Home thermostat** and **Google Assistant:** type or tap a command, broadcast a message on every speaker, and read Google's answers.

Google doesn't tell DashHub the state of these devices, so the tiles show the last command DashHub sent. A change made by voice or in the Google Home app doesn't show up. Routines don't run from typed commands, which is a Google limit.

**Nest thermostats with their real state.** If you have a Device Access project (Google charges a one-time fee to open one), enter its project ID in the advanced settings and sign in again. The thermostat widget then shows the real temperature, humidity, mode and whether it's heating, and changes the target and the mode directly.

## Philips Hue and Elgato lights

**Philips Hue** talks to your bridge on the local network, without a Hue account. Turn the extension on, then press the button on the bridge when DashHub asks. Lights and rooms get on and off, a brightness slider, color, white temperature and scenes.

**Elgato** Key Light, Key Light Air, Ring Light and Light Strip are found on the network by themselves. If yours doesn't show up, add its address in the settings. You get on and off, brightness, white temperature, and color on the Light Strip.

Neither needs anything plugged into the PC.

## Network and Wake-on-LAN

The **Network** extension is off until you turn it on. List the addresses to watch, one per line: an IP, a host name, or an `https://` address for services that don't answer ping. Each one gets its status, latency, a short history and the packet loss over the last probes. An address is marked down only after 3 failed probes in a row, and back up after 2 good ones. You can change both numbers. HTTPS failures are counted on their own, apart from ping loss.

Automations can react to `network.targets.<name>.up`, for example to warn you when the internet drops.

**Wake-on-LAN** wakes a device you listed (name, MAC address, broadcast address, port, and the address to ping). The key first says the packet left, then waits for the device to answer ping before saying it's awake. DashHub can't wake the PC it runs on, since it sleeps with it: for that, send the packet from something that stays on, like your router, a NAS, a Raspberry Pi or a phone app.

## Clipboard

The **Clipboard** extension copies text (variables included), an image or files to the PC's clipboard, clears it, tells you what it holds, or reads its text into a variable when you ask. It doesn't watch the clipboard unless you turn that on, and even then screens only learn the type and the length. A short preview of the text is a second setting, off by default, and view-only screens never get it.

## Habit Streaks

**Habit Streaks** keeps track of your habits. List them under **Extensions → Habit Streaks**, one per line, then add a Habit key for each one: a tap ticks it off for today, another tap undoes it, and the key shows how many days in a row you've kept it up. The Streaks widget shows the last 21 weeks, brighter on the days you did more, and the Today widget fills a ring as you go. The history stays on the PC and survives updates. Renaming a habit starts its history over.

## Web pages on a tile

The **Web page** widget shows a site inside a tile, with a zoom and an optional reload every few minutes. Some sites refuse to be shown inside another page and stay blank.

## What stays on the PC

Passwords, tokens and client secrets stay on the PC. They never reach a screen, an exported profile or the log.

## Batteries

- **Bluetooth:** read from Windows. Only connected devices that report their battery show up.
- **Logitech:** read from G HUB, which needs to be running.
- **Xbox controllers:** four levels only, which is all Windows provides.
- **PS5 controllers:** read straight from the controller, over USB or Bluetooth.

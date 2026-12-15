# Stream Deck

DashHub can put its buttons and widgets on the keys of an Elgato Stream Deck. It talks to the device over USB, the same way the Elgato app does, so only one of the two can use the keys at a time.

This is a first version. It was built and tested against a simulated Stream Deck MK.2, because no real device was available. The table at the end lists what still needs a real one.

## Set it up

1. Open the editor and pick Stream Deck in the switch at the top (next to Screens).
2. Plug the Stream Deck in. DashHub shows the model it found and its grid. Without a device, pick the model in the list, or choose "Another model" and set the columns and rows yourself.
3. Press "Create the profile". The keys appear as a grid, one square per key.
4. Add buttons and widgets from the library. Drag an item to move it, and drag an edge to spread it over more keys.

On a first install, the setup assistant offers Stream Deck next to the screens. Pick it there and DashHub creates the profile when you finish, then opens the editor on its keys.

Stream Deck pages live in the same deck as your screen pages. They use the same actions, sequences and states, and they are saved, exported and imported with the rest. Screens never show them.

A profile can have several pages. The action that changes page, placed on a key, moves the Stream Deck between them (next, previous, or a page you pick).

The brightness slider in the page panel sets the key brightness. DashHub applies it when it takes the device, and again each time you move it.

## What each widget shows

One key is a small picture of its own. Text never runs across the gap between two keys. Only bars and curves continue from one key to the next. When a widget covers several keys, the first key says what it is and how much, and the others draw it.

| Widget | On one key | On several keys | Pressing a key |
| --- | --- | --- | --- |
| Button | Icon, text and live state | The icon and the text take a key each | Tap, long press and double tap, as on a screen |
| Slider | A ring with the level | A plus key and a minus key, the level fills the keys between them | Plus and minus change the level by 5 %, and keep going while held. The middle key mutes |
| Timer, Pomodoro | Time left and a bar | A play or pause key, then the time | A press starts or pauses, a long press resets |
| Clock | The time and the date | Hours, minutes, seconds and the date on a key each. The analog, hour, words and binary styles have their own layout | None |
| World clock | The first city | One city per key | None |
| Gauge | A ring | The value, then a bar across the other keys | None |
| Value, Text | The text | The words spread over the keys | None |
| Graph, Stat, Line chart, Bar chart | The value and a small plot | The value, then the plot across the other keys | None |
| Pie chart | The donut | The donut, then one key per slice | None |
| Ranking, Funnel | The first row | One row per key | None |
| Calendar heatmap | Seven weeks | Seven weeks per key | None |
| Goal | A ring | The ring, then the value and the target | None |
| PC load rings | One ring | One ring per key | None |
| Now playing | The cover, press to play or pause | Previous, play or pause, next. With more keys: the cover, the title, the artist and the position | Each control key runs its command |
| Discord voice controls | The mic | Mic, headphones, leave | Each key runs its command |
| Discord voice channel | Who is speaking | One person per key, with a green ring while they speak | Your own key mutes you |
| Discord server voice channels | The first channel | One channel per key, with the number of people in it | Joins the channel |
| Discord channel messages | The last message | The author, then the message | None |
| Discord soundboard | The first sound | One sound per key | Plays the sound |
| Web page, Custom HTML, other extensions | An icon and a name | The same | None |

In the library, a "Simplified" badge marks widgets that show less than on a screen, and "Not interactive" marks the ones that only show their name. Hover a widget to see how it will look on keys before you add it.

Things that work differently from a screen:

- A timer's duration is set in the editor. On a screen a long press opens a number pad, which keys cannot do, so a long press resets instead.
- The Pomodoro chime at each switch is played by the screens. With a Stream Deck alone there is no chime. A timer's end sound still plays.
- World clock cities use the time zone's own name (Kolkata, Toronto), and dates are written in numbers (15/12).
- The Lyrics widget and the players of other extensions (Spotify, Google Home, Home Assistant) only show their name for now.

## DashHub and the Elgato app

The Elgato app and DashHub both draw on the keys and read the presses, so they cannot share a Stream Deck. DashHub checks two separate things and shows both above the keys:

- whether the Elgato app is running
- whether DashHub can actually open the device over USB

While the Elgato app is running, DashHub writes nothing to the device, even if it could open it. You then get two choices:

- "Keep the Elgato app". DashHub stays away from the device until you change your mind, including after the Elgato app is closed.
- "I quit it, try again". Quit the Elgato app yourself first: right click its icon near the clock, then Quit. Closing its window is not enough, it keeps running in the notification area.

DashHub never closes the Elgato app for you. It also never reads or writes Elgato profiles. They are files that belong to the Elgato app and DashHub does not touch them.

If another program holds the device and the Elgato app is not running, DashHub says the USB access is refused and tries again every few seconds.

Unplugging and plugging back needs nothing from you. DashHub lets go of the device, then repaints every key when it comes back.

## What DashHub does to the device

DashHub sends key pictures and the brightness level, and reads key presses. That is all. It does not change the boot logo, the firmware or anything stored on the device. When DashHub lets go of the device (you remove the profile, or DashHub quits), it asks the device to show its own logo again. When the Elgato app starts while DashHub is driving, DashHub stops at once and leaves the keys as they are, so it does not draw over what the Elgato app is about to show.

A Stream Deck with no Stream Deck page in DashHub is never opened for writing.

Elgato documents the USB protocol and states that using it is at the user's own responsibility and risk. The protocol pages are at <https://docs.elgato.com/streamdeck/hid/intro/>.

## Supported models

The MK.2 (15 keys) is the target of this first version. The library DashHub uses also knows the Mini, the XL, the Plus and the Neo, and DashHub lists them, but nothing was checked on them. On the Plus and the Neo, only the keys are used. Dials, the touch strip and the Neo's small screen are ignored.

DashHub drives one Stream Deck at a time, the first one it finds.

On Linux, the `.deb` and `.rpm` packages install a udev rule that gives the logged-in user access to Elgato devices. On macOS, nothing extra should be needed. Neither system was tested.

## Test without a Stream Deck

In the Stream Deck mode, open "Test without a Stream Deck" and switch on "Simulate a Stream Deck MK.2". The pretend device goes through the same USB messages as a real one, so detection, key pictures and presses use the real code. Its switches let you:

- unplug it and plug it back
- pretend the Elgato app is running
- pretend another program holds the device
- press keys with a click ("A click presses the key")

While the simulation is on, a real Stream Deck is ignored. Switch it off before testing a real one.

## The Elgato plugin SDK

Elgato also offers a plugin SDK (<https://docs.elgato.com/streamdeck/sdk/guides/devices/>). A plugin runs inside the Elgato app, in Node.js, and adds actions the user places on keys. DashHub does not need one, and this version does not ship one. Here is what a plugin would add and where it stops.

What it would bring:

- DashHub actions on keys without quitting the Elgato app. The Elgato profiles, folders and other plugins keep working beside them. This is the only way to use both at once.
- Reliable detection. The plugin is told when a device connects or disconnects, with its name, its type and its grid size. DashHub could stop guessing whether the Elgato app is the one holding the device.
- Live state on a key. A plugin can set a key's picture and title when DashHub's state changes, and it receives key down and key up.

Where it stops:

- The user builds the layout by hand in the Elgato app, one action at a time. A plugin cannot place keys, and it cannot read or change the user's own profiles. It can only switch to profiles shipped inside the plugin.
- No widget across several keys. Nothing in the SDK lets one action cover several keys, so a gauge or a player spread over keys would be several unrelated actions to line up by hand.
- A picture or a title the user set on the key wins over what the plugin sends.
- An action has two states at most. More states mean drawing the picture ourselves, which works.
- Windows and macOS only, with Stream Deck 7.1 or later. There is no Elgato app on Linux.
- One more thing to install and keep up to date, written in Node.js.

Recommendation: keep direct USB as the way to drive the keys, because it gives DashHub's editor and widgets across keys. A small plugin is worth building later for people who want to keep the Elgato app: one "DashHub button" action that mirrors a DashHub button, with its live picture. It would be an option beside USB.

## What was tested

Everything below ran against the simulated MK.2, in automated tests (`server/test_streamdeck.py`) and by hand in the editor. No real Stream Deck was plugged in at any point.

| Area | With the simulated device | Still to check on a real Stream Deck |
| --- | --- | --- |
| Detection | Model, grid, serial and firmware are read. The editor shows them | That Windows lets DashHub open the device, and that the MK.2 answers as the simulation does |
| Key pictures | 72 px pictures are sent for every key, rotated the way the MK.2 expects | Orientation, colours, sharpness and brightness on the real keys |
| First-run assistant | Picking Stream Deck shows the detection and the conflict choices, creates the profile and opens the editor on the keys | The same with a real device |
| Button with live state | A press runs the action, the key changes with the state. Long press and page change work | Press feel and timing, long press and double tap on real keys |
| Gauge across keys | The value is on the first key, the bar on the next follows it | That the two keys line up visually across the gap |
| Timer, slider, player, Discord | Presses reach the right command. Timer start, pause and reset checked end to end | The same on real keys. Discord and the player were not pressed on the build machine |
| Elgato conflict | With the app flagged as running, DashHub writes nothing. Keep and retry both work | That the real Elgato app is detected by its process name, and what Windows answers when both want the device |
| Unplug and plug back | DashHub lets go, then repaints all keys | The same with a real cable, and after the PC sleeps |
| Other models, Linux, macOS | Not tested | Everything |

Known limits of this version: one Stream Deck at a time, keys only (no dials or touch strip), and the Stream Deck texts of the editor exist in English, French and Norwegian only (other languages show them in English).

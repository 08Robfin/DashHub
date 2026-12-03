# Plugin API reference

Everything a plugin can use, on the Python side (`dashhub.api`) and in `widget.js` (`window.DashHub`). For a walkthrough, read [PLUGINS.md](PLUGINS.md) first.

## `Plugin`

```python
from dashhub.api import Plugin, action, control, field, button, preset, slider
```

Subclass `Plugin` in `plugin.py`. Every subclass defined in that file is loaded as a separate plugin.

### Class attributes

| Attribute | Default | Meaning |
|---|---|---|
| `id` | `""` | Short unique identifier. Prefixes actions, controls, state, widget types and translation keys. |
| `name` | `""` | Name shown in the editor. A translation key. |
| `description` | `""` | One sentence shown under the name in **Extensions**. A translation key. |
| `icon` | `"puzzle"` | Icon name from the core icon set (see [Icons](#icons)). |
| `interval` | `None` | Seconds between two `poll()` calls. `None` turns polling off. |
| `always` | `False` | `True` polls even when no screen is connected. |
| `category` | `None` | Files the plugin's library items under another plugin's category, for example `"windows"`. Defaults to its own id. |
| `settings` | `()` | List of `field()`s shown in **Extensions**. Values arrive in `self.config`. |
| `widgets` | `()` | Widgets drawn by `widget.js`. See [Widget declarations](#widget-declarations). |
| `presets` | `()` | Ready-made library items, made with `button()`, `slider()` and `preset()`. |

### Methods to override

All are optional.

| Method | Returns | Called |
|---|---|---|
| `async start()` | – | When DashHub starts, or when the plugin is turned on. If it raises, the plugin stays off. |
| `async stop()` | – | When DashHub stops, or when the plugin is turned off. Exceptions are ignored. |
| `async poll()` | `dict` or `None` | Every `interval` seconds while a screen is connected (or always, with `always`), after every button press, and after `refresh()`. A returned value replaces the plugin's state. |
| `async configure()` | – | After the user saves the settings, before the next poll. |
| `status()` | `str` or `None` | When the editor lists the plugin. The default returns `self.error`. |
| `routes()` | list of `(method, name, handler)` | Once per request to `/p/<id>/<name>`. `handler` is `async def handler(request) -> aiohttp.web.Response`. |

### Attributes and helpers

| Name | Meaning |
|---|---|
| `self.config` | Dictionary of settings values: the defaults, overridden by what the user saved. |
| `self.error` | Message of the last exception raised by `start()` or `poll()`, or `None`. |
| `self.folder` | `pathlib.Path` of the plugin folder. |
| `self.host` | The host. `self.host.state` holds the live state of every plugin. Treat it as read-only. |
| `self.http` | Shared `aiohttp.ClientSession`, 8-second total timeout. |
| `self.data_dir` | `pathlib.Path` of a folder for files, shared by every plugin. Prefix your file names with the plugin id. |
| `self.publish(state, part=None)` | Sets the plugin's state, published as `<id>`, or as `<id>_<part>` with `part`. Sent to screens only when it changed. |
| `self.refresh()` | Wakes `poll()` now instead of at the next interval. |
| `self.notify(title, body="", app=None, sticky=False)` | Shows a banner on the screens. `app` defaults to the plugin's name. `sticky` keeps it up longer. |
| `self.t(key, **values)` | Translates a key from the plugin's `locales/`, replacing each `{name}` with the matching value. |

## `field()`

```python
field(key, label, kind="text", default=None, choices=None, help=None, **extra)
```

Describes one form field, for settings, actions, controls and widgets. The editor draws it.

| Argument | Meaning |
|---|---|
| `key` | Name of the value: the argument name for actions, the `self.config` key for settings, `w.<key>` for widgets. |
| `label` | Label. A translation key. |
| `kind` | Type of control, see below. |
| `default` | Initial value. |
| `choices` | For `select` and `multi`: a list of `[value, label]` pairs. A bare value is used as its own label. |
| `help` | Hint under the field. A translation key. |
| `quick=True` | Settings only: also show the field in the settings of the plugin's widgets. |
| `advanced=True` | Fold the field into an **Advanced options** section. |

### Kinds

| `kind` | Control | Value |
|---|---|---|
| `text` | One-line text | `str` |
| `textarea` | Multi-line text | `str` |
| `number` | Number | `int`, `float` or `None` |
| `bool` | Switch | `bool` |
| `select` | Dropdown of `choices` | the chosen value |
| `multi` | Toggle chips of `choices` | `list` of values |
| `list` | List of free texts. `source` is a state path that holds suggestions. | `list[str]` |
| `secret` | Password. Never sent back to the browser. Saving it empty keeps the stored value. | `str` |
| `keys` | Keyboard shortcut, with a button to record it | `str`, such as `"ctrl+shift+m"` |
| `app` | An installed app | `str` |
| `process` | A running process, or free text | `str` |
| `path` | A state path, with suggestions and its current value | `str` |
| `page` | One of the user's pages, or next / previous | page id, `"next"` or `"prev"` |
| `icon` | An icon from the core set | `str` |
| `bgcolor` | Background color swatches, with a free color | CSS color |
| `range` | Slider with its value spelled out. `min`, `max` and `step` bound it; `plus`, `minus` and `zero` are the text shown for a positive, negative and zero value (`plus="s early"`). | `float` |
| `remote` | Dropdown filled by a URL, usually one of the plugin's routes. `url` may contain `{other_field}`, replaced by that field's value. The route returns `[{"value": …, "label": …}]`, with optional `group` and `icon`. `multi=True` allows several. | the value, or with `multi` a list of `{"value", "label"}` |
| `actions` | A nested list of actions | `list` of actions |

`plus`, `minus`, `zero`, `label` and `help` are all translation keys.

## `@action`

```python
@action(id, label, fields=(), active=None, icon=None, short=None, icon_on=None, hidden=False)
```

Turns a method into an action, run as `<plugin id>.<id>`.

| Argument | Meaning |
|---|---|
| `id` | Action name, unique within the plugin. |
| `label` | Label in the action list. Also prefixes the error message when the action raises. |
| `fields` | The form. Each value is passed as the keyword argument of the same key. Other keys are ignored. |
| `active` | State path that lights the button while true. `{field}` in the path is replaced by that field's value. |
| `icon`, `icon_on` | Icon of the ready-made button, and the one shown while it's on. |
| `short` | Adds a ready-made button with this label to the library, using the fields' defaults. |
| `hidden` | Keeps the action out of the editor. The plugin's own widgets can still run it. |

The method may be plain or `async`. It may return `None`, or a dictionary with:

- `"errors"`: a list of messages to show on the screen,
- `"client"`: a list of actions for the screen itself, such as `{"do": "flow.page", "page": "next"}`.

An exception shows `"<label>: <message>"` on the screen that ran the action.

## `@control`

```python
@control(id, label, fields=(), value=None, muted=None, tap=None, icon=None)
```

Turns a method into a slider control, run as `<plugin id>.<id>`. The method is called as `method(value=<0..1>, **fields)`.

| Argument | Meaning |
|---|---|
| `value` | State path of the slider's position, between 0 and 1. |
| `muted` | State path. While true, the slider shows as muted. |
| `tap` | Action run when the user taps the slider's icon, with the slider's fields as parameters. |
| `fields`, `icon` | As for actions. |

`{field}` in `value` and `muted` is replaced by that field's value.

## Presets

```python
button(label, icon, do, icon_on=None, **params)
slider(label, icon, control, w=2, h=6, **params)
preset(label, icon, type, /, w=2, h=2, **props)
```

| Helper | Makes |
|---|---|
| `button` | A button that runs action `do` with `params`. |
| `slider` | A slider tied to control `control`, with `params` as its field values. |
| `preset` | Any widget of `type`, with `props` as its settings. |

`label` is a translation key.

## Widget declarations

```python
widgets = [dict(type="counter.big", label="counter.big_counter", icon="plus", w=2, h=2, fields=[...])]
```

| Key | Meaning |
|---|---|
| `type` | Starts with the plugin id. Must match `registerWidget()` in `widget.js`. |
| `label` | Name in the library. A translation key. |
| `icon` | Icon in the library. |
| `w`, `h` | Default size, in half buttons. `w=2, h=2` is one button. |
| `fields` | Settings of the widget, shown when it's selected. Values arrive as `w.<key>`. |

## The widget API

`widget.js` is an ES module, served at `/ext/<id>/widget.js` and loaded with the page. `widget.css` is loaded alongside it.

```js
const { html, hooks, state, registerWidget, run, Key, t } = window.DashHub;
```

| Name | Meaning |
|---|---|
| `registerWidget(type, Component)` | Registers a widget. The component gets `{ w }`, the widget as saved: `id`, `type`, `x`, `y`, `w`, `h` and its field values. |
| `html` | [htm](https://github.com/developit/htm) bound to Preact: `` html`<div class="x">${value}</div>` ``. |
| `h` | Preact's `h`, for those who prefer it to `html`. |
| `hooks` | `preact/hooks`: `useState`, `useEffect`, `useRef`, `useMemo`… |
| `state` | Signal of the whole live state. Read `state.value` in a component to redraw it on change. |
| `deck` | Signal of the deck: pages, widgets, theme. |
| `editing` | Signal, `true` while the page is shown in the editor. Skip side effects then. |
| `ambient` | Signal of the color that tints the whole Hub (the media plugin sets it from the cover art), or `null`. A widget may set it. |
| `effect(fn)` | Runs `fn` now and again whenever a signal it reads changes, outside any component. Returns a function that stops it. |
| `run(w, action, params)` | Runs an action of the widget's own plugin. Errors show on the screen. |
| `t(key, values)` | Translates a key. Call it inside the component. |
| `locale()` | Locale code for `Intl` and `toLocale…String`, such as `"en-US"`. |
| `now()` | Current time in seconds, corrected to the PC's clock. |
| `openSheet(Component, props)` | Opens a full-screen sheet over the pages. The component gets `props` and `close`. |
| `closeSheet()` | Closes it. |
| `lookup(state, path, params)` | Reads a state path after replacing each `{key}` with `params[key]` (`{key\|lower}` lowercases it). Pass the widget as `params`. |
| `resolve(state, path)` | Reads a state path. |
| `render(text, state)` | Replaces each `{path}` in a text with its value. |
| `test(state, path, op, value)` | Evaluates one condition, with the operators described in [LOGIC.md](LOGIC.md#conditions). |

### Components

| Component | Props |
|---|---|
| `Key` | The core touch key. `label` (accessible name, required), `onPress`, `onHold`, `onDouble`, `holdMs`, `active`, `background`, `class`, children. |
| `Icon` | `name`, `size`. |
| `Bar` | A labelled meter: `label`, `text`, `short` (shorter text for narrow tiles), `ratio` (0 to 1), `alert` (ratio that turns it red, 0.85 by default). |
| `Empty` | Placeholder for a widget with nothing to show: `icon`, `title`, `hint`. |
| `Approval` | The core approval card used by the AI agents plugin. |

### Style

| Variable | Use |
|---|---|
| `--tile` | Tile background |
| `--raise` | Raised surface inside a tile |
| `--line` | Borders and dividers |
| `--text`, `--text-2` | Main and secondary text |
| `--accent`, `--accent-hi` | Accent color and its brighter form |
| `--on-accent` | Text on the accent color |
| `--ease` | Standard easing curve |

Each tile is a CSS container: `@container (max-width: 200px) { … }` adapts a widget to its size. The sheet layout uses the classes `sheet-body`, `sheet-title` and `sheet-sub`.

## Icons

Icon names come from the core set, in `web/src/core/remix.ts`:

`home grid mic mic-wave mic-off headphones headphones-off volume volume-off play pause next prev music gamepad chat discord phone-off lock sliders plug bell clock cpu monitor memory disk app folder terminal keyboard mouse globe moon sun cloud cloud-sun rain snow fog bolt drop branch grip repeat variable note layers type puzzle star heart power camera video record broadcast user bot battery settings alert image plus minus x check trash copy chevron-up chevron-down chevron-left chevron-right bluetooth battery-charging battery-low download upload shuffle wifi speed`

To add one, map a name to a [Remix Icon](https://remixicon.com) in `NAMES` in `web/scripts/icons.mjs`, then run `node scripts/icons.mjs` in `web/` (after `pnpm install`) to regenerate `remix.ts`.

## HTTP endpoints

| Path | Serves |
|---|---|
| `/p/<id>/<name>` | The plugin's routes, any method. |
| `/ext/<id>/<file>` | Files at the root of the plugin folder: `.js`, `.css`, `.svg`, `.png`, `.webp`. |
| `/api/manifest` | What the editor and the screens know about every plugin, translated. Useful for debugging. |

Every request goes through the access rules: the PC itself, the Cast device and the devices the user allowed. View-only devices can only `GET`. Plugin routes don't check anything else, so a route meant for the PC alone has to check `request.remote` itself.

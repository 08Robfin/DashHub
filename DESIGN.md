---
name: DashHub
description: A night-use key deck for a touch screen beside the PC, designed on a Nest Hub, with a PC editor, where every surface colour derives from one accent.
colors:
  accent: "#6b1a22"
  accent-hi: "#e57175"
  on-accent: "#f1e7e4"
  warn: "#ddb049"
  danger: "#7f2021"
  on-danger: "#f3dcdc"
  ground: "#08070d"
  shell: "#15121c"
  tile: "#1a191f"
  raise: "#27252e"
  line: "#36313e"
  panel: "#0f0c14"
  field: "#1e1d23"
  text: "#d8d0cd"
  text-2: "#a0978f"
  placeholder: "#857a77"
typography:
  display:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "clamp(18px, min(50cqh, 30cqw), 96px)"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  display-fixed:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "56px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.02em"
  lyric:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  lyric-tile:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.25
  headline:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  subhead:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.35
  editor-title:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.35
  title:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.35
  body:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.35
    fontFeature: "tnum"
  body-small:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.35
  label:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.2
  caption:
    fontFamily: "Google Sans, Segoe UI Variable Text, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.35
  mono:
    fontFamily: "ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  mark: "1px"
  meter: "2px"
  meter-md: "3px"
  meter-lg: "4px"
  icon: "6px"
  control: "8px"
  inset: "9px"
  row: "10px"
  pill-switch: "11px"
  target: "12px"
  tile: "14px"
  pill-chip: "15px"
  frame: "18px"
  full: "50%"
spacing:
  grid-gap: "8px"
  page-padding: "12px"
  tile-inset: "16px"
  row-gap: "12px"
  touch-target: "44px"
  rail-width: "60px"
  sheet-padding: "24px"
  editor-bar: "56px"
  editor-left: "372px"
  editor-right: "388px"
  setup-rail: "248px"
  setup-hub: "360px"
  setup-screen: "280px"
components:
  key:
    backgroundColor: "{colors.tile}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.tile}"
    padding: "6px"
  key-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.tile}"
  rail-button:
    textColor: "{colors.text-2}"
    rounded: "{rounded.target}"
    size: "44px"
  rail-button-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.target}"
    size: "44px"
  transport-button:
    backgroundColor: "{colors.raise}"
    textColor: "{colors.text}"
    rounded: "{rounded.tile}"
    size: "48px"
  transport-button-main:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.tile}"
    width: "64px"
    height: "48px"
  list-row-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.row}"
    height: "48px"
  banner:
    backgroundColor: "{colors.raise}"
    textColor: "{colors.text}"
    rounded: "{rounded.tile}"
    padding: "14px 16px"
  banner-sticky:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.tile}"
    padding: "14px 16px"
  sheet:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.text}"
    padding: "20px 24px"
  sheet-close:
    backgroundColor: "{colors.raise}"
    textColor: "{colors.text}"
    rounded: "{rounded.tile}"
    size: "48px"
  editor-page-tab:
    textColor: "{colors.text-2}"
    rounded: "{rounded.row}"
    padding: "0 14px"
    height: "36px"
  editor-page-tab-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  editor-button:
    backgroundColor: "{colors.raise}"
    textColor: "{colors.text}"
    rounded: "{rounded.row}"
    padding: "0 14px"
    height: "36px"
  editor-button-hover:
    backgroundColor: "{colors.line}"
  editor-button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.row}"
    height: "36px"
  editor-button-danger-hover:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-danger}"
  editor-input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.text}"
    rounded: "{rounded.row}"
    padding: "0 12px"
    height: "36px"
  editor-chip:
    backgroundColor: "{colors.field}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.pill-chip}"
    padding: "0 11px"
    height: "30px"
  editor-chip-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  editor-segmented:
    backgroundColor: "{colors.field}"
    textColor: "{colors.text-2}"
    rounded: "{rounded.target}"
    padding: "4px"
  editor-segmented-on:
    backgroundColor: "{colors.raise}"
    textColor: "{colors.text}"
    rounded: "{rounded.inset}"
    height: "32px"
  editor-popover:
    backgroundColor: "{colors.raise}"
    textColor: "{colors.text}"
    rounded: "{rounded.target}"
    padding: "6px"
  editor-modal:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.frame}"
    width: "520px"
  editor-nav-row:
    textColor: "{colors.text-2}"
    typography: "{typography.label}"
    rounded: "{rounded.row}"
    padding: "0 10px"
    height: "40px"
  editor-nav-row-hover:
    backgroundColor: "{colors.field}"
    textColor: "{colors.text}"
  editor-nav-row-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  library-key:
    backgroundColor: "{colors.tile}"
    textColor: "{colors.text}"
    rounded: "{rounded.tile}"
    size: "52px"
  setup-key:
    backgroundColor: "{colors.tile}"
    textColor: "{colors.text}"
    rounded: "{rounded.tile}"
    padding: "14px 12px"
    width: "152px"
    height: "120px"
  setup-key-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.tile}"
  setup-step-row:
    textColor: "{colors.text-2}"
    typography: "{typography.body-small}"
    rounded: "{rounded.row}"
    padding: "0 10px"
    height: "40px"
  setup-step-row-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  setup-device:
    backgroundColor: "{colors.shell}"
    rounded: "{rounded.frame}"
    padding: "10px"
---

# Design System: DashHub

## Overview

**Creative North Star: "The Deck of Keys"**

DashHub is a grid of keys on a 1024x600 touch screen that sits next to a keyboard in a dim room. Each tile is a key, and the fill of a key is its state. An active key takes the accent as a full fill. An idle key is one step lighter than the ground. There are no borders on Hub tiles, no cards with headers, and no status text where a fill can say the same thing.

The palette comes from one registered custom property, `--accent-raw`. It holds the colour the owner picks in the editor, or the tint taken from the current album cover while music plays. `--accent` is that colour held inside a dark range, and every surface is a near-black base mixed with a small share of `--accent`. Setting `--accent-raw` on the root element recolours the Hub, the editor and every extension widget, and the change fades over 1400ms.

A tile can open a sheet: a full view that covers the whole screen, rail included. The player with lyrics, a voice member, the weather forecast and an agent session each have one.

The PC editor reuses the same tokens and adds controls for mouse and keyboard: 36px fields and buttons with 10px corners, popovers, modal windows. It shows the Hub at scale inside a framed stage, so what is edited is the real deck.

The first-run setup assistant (`web/setup.html`, eight steps: welcome, this PC, screen, deck, Discord, agents, extensions, done) is part of the same world. The deck step offers three keys (Keep my pages, Desk, Dev) above a scaled plan of the chosen deck's first page, drawn as tiles with their icons. Every choice in it is a key from the deck, and a miniature Nest Hub beside the steps stays dark until the page shows on a real screen (a Cast device, or an allowed browser), then shows the live deck.

The interface exists in French and English. The code holds only translation keys, and each language has its own files (`web/src/i18n/<lang>/`, `server/dashhub/locales/`, `plugins/<id>/locales/`). Every rule on copy below applies to both languages.

**Key Characteristics:**
- Night use. Low luminance everywhere, no pure white, album art dimmed.
- One accent, chosen by the owner or taken from the album cover. Every surface colour is derived from it.
- Fill is state. A full accent fill means on, active, speaking, current or waiting for the owner.
- Borderless Hub tiles with 14px corners on an 8px gap.
- Touch feedback starts under the finger: the ember press.
- Remix Icon glyphs, filled with the text colour, on a 24 grid.
- Each tile has its own text size (small, normal, large, extra large), set in the editor.
- Widgets adapt to their own tile size through container queries, down to half a button.
- A tile can open a full-screen sheet for the detail view.
- Setup is done by pressing keys: the chosen key takes the accent fill.

## Colors

A near-black field mixed with a small share of the accent, dim warm text, and one accent that carries all state.

The frontmatter lists each token resolved for the default accent (`#6b1a22`). Those hex values are computed from the definitions below, not measured in a browser. The definitions in `web/src/styles/deck.css` and `web/src/styles/edit.css` are the source of truth.

### Custom properties (complete list)

Declared on `:root` in `web/src/styles/deck.css`. Extension widgets read the same properties and must not redeclare them.

| Property | Definition | Role |
| --- | --- | --- |
| `--accent-raw` | registered with `@property` as a `<color>`, initial value `#6b1a22`, set at runtime | The colour the owner picked, or the album cover tint on the Hub. The only property the app writes |
| `--accent` | `oklch(from var(--accent-raw) clamp(0.3, l, 0.42) min(c, 0.14) h)` | Fill for on and active states, selection background. Lightness and chroma are capped so `--on-accent` text stays readable on any picked colour |
| `--accent-hi` | `oklch(from var(--accent) calc(l + 0.33) calc(c + 0.03) h)` | Light accent for thin marks: level edges, alert meter fills, focus ring, source names, alert values |
| `--on-accent` | `#f1e7e4` | Text and icons on an accent fill |
| `--warn` | `oklch(78% 0.13 85)` | Editor only: the save dot while saving, the ring of an invalid placement |
| `--danger` | `oklch(40% 0.13 25)` | Editor only: hover fill of a destructive button |
| `--on-danger` | `#f3dcdc` | Text on `--danger` |
| `--ground` | `color-mix(in oklch, var(--accent) 8%, #050506)` | Page background behind the grid, sheet background |
| `--shell` | `color-mix(in oklch, var(--accent) 16%, #0d0d0e)` | Rail on the Hub, top bar in the editor |
| `--tile` | `color-mix(in oklch, var(--accent) 9%, #171718)` | Idle tile, panels inside a sheet, hover in editor lists |
| `--raise` | `color-mix(in oklch, var(--accent) 11%, #242426)` | Surfaces above a tile: transport buttons, meter tracks, banner, toast, sheet close button, editor buttons and popovers |
| `--line` | `color-mix(in oklch, var(--accent) 16%, #323235)` | 1px separators, scrollbar thumb, muted slider edge, idle dot, switch track, editor button hover |
| `--text` | `#d8d0cd` | Primary text and icons |
| `--text-2` | `#a0978f` | Secondary text, idle rail icons, empty states, neutral meter fill |
| `--ease` | `cubic-bezier(0.16, 1, 0.3, 1)` | The easing curve for transitions |
| `--r` | `14px` | Tile corner radius |

`:root` also sets `transition: --accent-raw 1400ms ease` and `color-scheme: dark`.

Two more live on `:root`: `--well` (`#1c1c1e`), the base that `--field` and the glass slider rail mix the accent into, and `--bad` (`#ef8a7d`), the error text of the automation studio.

### Light theme

Dark is the default. The owner can pick Light in Settings, Appearance (`theme.mode: "light"` in the deck), which sets `data-light` on the root element of the Hub, the editor and the setup assistant. `:root[data-light]` in `web/src/styles/deck.css` redefines the same tokens and nothing else, so every component follows without its own rule.

| Property | Light definition |
| --- | --- |
| `--accent` | same formula as dark, fed by `--a-lo: 0.46`, `--a-hi: 0.54`, `--a-c: 0.17`, `--a-add: 0.04`: a brighter, richer tone of the picked hue |
| `--on-accent` | `#fff` |
| `--accent-hi` | `oklch(from var(--accent) calc(l - 0.07) calc(c + 0.02) h)`: darker and more saturated than the accent, since thin marks now sit on a light ground |
| `--warn` | `oklch(58% 0.13 70)` |
| `--ground` | `color-mix(in oklab, var(--accent) 4%, #dedad5)` |
| `--shell` | `color-mix(in oklab, var(--accent) 7%, #d2cdc7)` |
| `--tile` | `color-mix(in oklab, var(--accent) 3%, #ebe8e4)` |
| `--raise` | `color-mix(in oklab, var(--accent) 2%, #f8f6f3)` |
| `--line` | `color-mix(in oklab, var(--accent) 8%, #c0bab3)` |
| `--text` | `#26211f` |
| `--text-2` | `#524a45` |
| `--well` | `#f1eeea` |
| `--bad` | `#a8362b` |
| `--tint` | `oklch(from var(--accent) 0.72 calc(c * 0.75) h)` |
| `--depth` | `0.3` |

The order stays ground, shell, tile, raise, each lighter than the one before, and the ground is a warm grey, never white. `web/test_ui.py` checks that text keeps 4.5:1 on every surface in this theme.

`--accent` is written once: `oklch(from var(--accent-raw) clamp(var(--a-lo), l, var(--a-hi)) min(calc(c + var(--a-add)), var(--a-c)) h)`. The dark theme sets `0.3`, `0.42`, `0.14`, `0`. An accent swatch in the editor (`.accents .swatch`) uses the same formula on its own colour, so it shows the tone the current theme gives it.

The theme is chosen with cards (`ModePicker`), each a small plan of the Hub in that theme with one key in the accent: Dark, Light and Auto, in Settings and in the last step of the setup assistant (`ThemeField`). Auto (`theme.mode` `"hours"` or `"sun"`) shows light between two times the owner sets, or from sunrise to sunset as the weather extension reports them, and dark otherwise. `lightAt()` in `web/src/core/theme.ts` decides, each screen for itself.

`--hover` is the hover and keyboard highlight of an editor button or select option: `--line` in the dark theme, `color-mix(in oklab, var(--raise), var(--text) 8%)` in the light one, where `--line` would be too heavy a step.

Light is not the dark tokens inverted. Four things are translated on purpose:

- **Mixes use `--tint`, never `--accent`.** A dark accent mixed into a light surface turns dusty mauve. `--tint` is the accent itself in the dark theme and a clean mid tone of its hue in the light one, so a slider fill (`color-mix(in oklab, var(--tint) 62%, var(--tile))`) is deep red at night and a soft coral by day. Every `color-mix` that takes a share of the accent reads `--tint`. A full fill still reads `--accent`.
- **Shadows are scaled by `--depth`** (`1` dark, `0.3` light): `rgb(0 0 0 / calc(0.5 * var(--depth)))`.
- **Key tints follow the theme.** The ten dark tile tints of the editor, and any colour made with the old tile picker, are shown as pale tints of the same hue in the light theme (`paint()` in `web/src/core/store.ts`). The stored value does not change, so one deck works in both themes. Other picked colours are shown as picked.
- **Text follows the fill.** A tile or key with a picked background gets its text tokens from the shown colour (`ink()`, same file): dark text on a light fill, light text on a dark one. A label colour the owner picked is kept only while it reaches 3:1 against that surface (`legible()`), otherwise the automatic text takes over, so a white label chosen at night survives the switch to light.

A surface drawn over a darkened album cover (`.mp.d-cover`, the immersive player sheet) keeps the night values of `--text`, `--text-2` and `--accent-hi`. The ambient player design is the exception: in the light theme its blurred cover becomes a pale wash under dark text.

Three properties exist only inside the editor (`.ed` in `web/src/styles/edit.css`):

| Property | Definition | Role |
| --- | --- | --- |
| `--panel` | `color-mix(in oklch, var(--shell) 50%, var(--ground))` | Side panels, modal background, nested cards |
| `--field` | `color-mix(in oklch, var(--accent) 6%, #1c1c1e)` | Field background, chip, segmented control track, slider track |
| `--placeholder` | `color-mix(in oklch, var(--text-2) 80%, var(--tile))` | Placeholder text and empty select text |

Three more properties are layout inputs set inline by the app, not theme tokens: `--cols` and `--rows` on the grid (page columns and rows times two, because sizes go in half-button steps), and `--k` on the editor preview (its scale factor).

### Primary
- **Oxblood** (`accent`): the default accent, and the only hue on the Hub. Used as a full fill on a key that is on, the active rail button, the main transport button, a speaking member row, an agent row that needs the owner, a sticky banner, the current hour in the forecast, the active page tab and chip in the editor, the selected category in the library and the selected extension. Also the text selection background.
- **Ember Red** (`accent-hi`): the accent lifted by 0.33 in lightness. It is too bright for large areas, so it only appears as thin or small marks: the 2px level edge of a slider, the seek bar fill, a meter fill that needs attention, the arc of a low battery, the 1.5px graph line, the focus ring, the selected tile ring in the editor, a source name above a notification, a muted speaker icon, an alert value. In the setup assistant it is the error colour (a failed step, a refused port, a Hub that did not answer), the link colour, the check before a success line and the status dot once the Hub is lit.
- **Warm Paper** (`on-accent`): text and icons on the accent.

### Secondary
- **Amber Signal** (`warn`): editor only. Saving in progress and invalid placement.
- **Dark Red Signal** (`danger`) with **Pale Rose** (`on-danger`): editor only. The hover of a destructive button.

Neither follows the accent. Both stay out of the Hub.

### Neutral
- **Ground** (`ground`): the page behind the grid and the background of a sheet.
- **Shell** (`shell`): the rail and the editor top bar.
- **Tile** (`tile`): an idle key.
- **Raise** (`raise`): anything that sits on a tile or floats above the grid.
- **Line** (`line`): hairlines.
- **Panel** (`panel`) and **Field** (`field`): editor surfaces.
- **Dim Warm White** (`text`): primary text.
- **Ash** (`text-2`): secondary text. **Placeholder** (`placeholder`) is Ash mixed toward the tile.

### Derived mixes used in place
- Slider fill, on a tile and in the member sheet: `color-mix(in oklch, var(--accent) 62%, var(--tile))`. Darker than the accent on purpose, because a slider can cover half the screen.
- Editor slider fill: `color-mix(in oklch, var(--accent) 70%, var(--field))`.
- Ember: `color-mix(in oklch, var(--accent-hi) 30%, transparent)`.
- Graph area: `color-mix(in oklch, var(--accent) 55%, transparent)`.
- Lyric letter not yet sung, in word mode: `color-mix(in srgb, var(--text) 36%, transparent)`. It turns `--text` when lit.
- Primary button hover: `color-mix(in oklch, var(--accent), var(--accent-hi) 22%)`.
- Field hover: `color-mix(in oklch, var(--field), var(--raise) 50%)`.
- Editor card: `color-mix(in oklch, var(--field) 60%, var(--panel))`.
- Setup key hover: `color-mix(in oklch, var(--tile), var(--raise) 60%)`.
- Setup key hint on the accent fill: `color-mix(in oklch, var(--on-accent) 78%, var(--accent))`.
- Step number on the current step row: `color-mix(in oklch, var(--on-accent) 18%, transparent)`.
- Link underline in the setup assistant: `color-mix(in oklch, var(--accent-hi) 40%, transparent)`, full `--accent-hi` on hover.

### Literals that are not tokens
- Black: the idle dim veil (`#000`), the modal backdrop (`rgb(0 0 0 / 0.6)`), every shadow, and the lyric fade mask (`#000` stops in a `mask-image` gradient, so it is never painted).
- Overlays on top of album art, in `plugins/media/widget.css`. These exist only where the surface underneath is a picture and no token can be trusted to contrast with it:
  - `rgb(255 255 255 / 0.14)`: secondary transport buttons and the seek track in the cover design.
  - `rgb(255 255 255 / 0.12)`: the same two elements in the immersive player sheet, over the blurred cover.
  - `linear-gradient(transparent 30%, rgb(0 0 0 / 0.62))`: the bottom veil of the cover design, so the title and the controls stay legible on any cover. The one gradient painted on the Hub.
- The label backing on a key filled by a user image: `rgb(0 0 0 / 0.6)`. Same reason as the album art overlays.
- The dot and the thumb of the colour popover: `#fff` with a dark ring, because they sit on any colour. Its area and hue strip are plain `#fff`, `#000` and rainbow gradients.
- Accent presets offered in the editor: `#6b1a22`, `#6b3413`, `#5c4a12`, `#1c5133`, `#145055`, `#1c3f6e`, `#2f2f7a`, `#4c2470`, `#6b1d4d`.
- Per-key background choices in the editor: `#2a1618`, `#2b1c12`, `#2a2212`, `#14241a`, `#112526`, `#141f2e`, `#1b1b33`, `#251a30`, `#2c1826`, `#2a2a2d`. They are data chosen by the owner, not theme colours.
- The colour popover draws a hue strip and a lightness strip as inline `oklch` gradients.

### Named Rules
**The One Source Rule.** Every surface colour is `--accent`, a token derived from it, or one of the text tokens. A new surface is a `color-mix` of existing tokens, never a new hex. `--warn` and `--danger` are the two fixed signals, and they belong to the editor. The one exception is a control or a veil drawn on top of album art or a user image, which uses the white and black overlays listed above.

The one place with green and red is a file diff in the agents sheet: `--plus` (hue 150) and `--minus` (hue 22). Both are built from `--accent-hi` with relative oklch, keeping its lightness and chroma within a clamp, then mixed 18% back toward it, so they follow any accent and never look like a foreign palette.

**The Fill Is State Rule.** A full `--accent` fill means on, active, current or needing attention. The primary button in the editor is the one full fill that marks an action. Mixes of the accent (slider fill, graph area) show a level and are never a full fill.

**The Thin Light Rule.** `--accent-hi` is for marks 1.5px to 8px thick, small icons and short text. Large areas use `--accent` or a darker mix.

**The No White Rule.** The lightest values in the system are `--on-accent` and `--on-danger`. Pure white is not used for content. White appears only at 12% to 14% opacity, as a control surface on top of album art and as the swatch ring. Black is used for the idle veil, the modal backdrop, shadows and the veil over a picture.

**The Dark Range Rule.** Never write `--accent`. Write `--accent-raw` and let the clamp (lightness 0.3 to 0.42, chroma up to 0.14) keep the result usable under light text.

## Typography

**Display Font:** Google Sans (with Segoe UI Variable Text, Segoe UI, Roboto, system-ui)
**Body Font:** the same stack
**Label/Mono Font:** ui-monospace, Cascadia Mono, Consolas. Used in one place: the command detail of an agent request.

**Character:** One sans family at three weights (400, 500, and 600 in the editor only). Numerals are tabular everywhere, because volumes, clocks and percentages change in place.

**Platform fact.** No web font is loaded or bundled. Google Sans is installed on the Nest Hub (confirmed by a width probe on the device), so the Hub renders in Google Sans. The PC editor renders in Segoe UI Variable. This is known and accepted.

### Size ramp

The ramp is 12, 13, 14, 15, 16, 18, 20, 22, 26 and 56px. One size sits below it in two compact places (11px). The fluid sizes follow the tile through `cqh` and `cqw`: a figure grows with the tile height and never gets wider than the tile.

| Size | Weight | Where |
| --- | --- | --- |
| 11px | 400 | Below the ramp, two uses: the measure name in a half-button tile and the hint under a library tile. Not for new text |
| 12px | 400, 500 for editor group headings | Source names, times, meter labels, editor field labels and hints, step number |
| 13px | 400, 500 for section headings, 600 for a library category heading | Key labels, slider labels, secondary lines, empty states, toast, editor chips, category list and library tile names |
| 14px | 400, 500 for the measure value in a half-button tile | Editor body. On the Hub: notification title, channel message, battery name, sheet subtitle, forecast time and rain, track title in a half-button media tile |
| 15px | 400, 500 for titles | Hub body, banner title, slider percentage, channel and project names, graph value, the readout of a range field in the editor, the lead under a setup step title (line height 1.5, at most 60ch) |
| 16px | 600 in the editor, 400 and 500 on the Hub | Editor brand and panel titles. Track title in a low or two-button media tile, battery name in a tall tile |
| 18px | 500, 600 for the extension name in the editor | Track title in a medium media tile, forecast hour temperature, title of an agent request, extension name in its detail sheet |
| 20px | 500 | Lyric line in a tile, battery percentage inside the arc gauge, weather temperature in a half-button tile |
| 22px | 500, 600 for the language code on a setup key | Track title, sheet title, member volume value, meter value in a tall tile |
| 26px | 500 | Lyric line in the player sheet. Step title in the setup assistant (line height 1.2, -0.01em, balanced wrap) |
| 56px | 500 | Current temperature in the forecast sheet |
| `clamp(18px, min(50cqh, 30cqw), 96px)` | 500 | Clock and timer |
| `clamp(16px, min(44cqh, 19cqw), 72px)` | 500 | Clock with seconds |
| `min(54cqw, 26cqh)` | 500 | Clock in a narrow and tall tile, hours over minutes |
| `clamp(18px, min(40cqh, 28cqw), 72px)` | 500 | Timer in a tile one button wide |
| `clamp(18px, min(36cqh, 30cqw), 56px)` | 500 | Value widget |
| `clamp(24px, 42cqh, 60px)` | 500 | Weather temperature on a tile. The `24px` floor and the `60px` ceiling are the bounds of the figure |
| `clamp(22px, min(34cqh, 34cqw), 60px)` | 500 | Weather temperature in a tile one button wide |
| `clamp(20px, 30cqh, 44px)` | 500 | Note widget, large size |

### Hierarchy
- **Display** (500, `clamp(18px, min(50cqh, 30cqw), 96px)`, line-height 1, -0.02em): the clock and the timer. The digits follow the tile height and never exceed the tile width. The value, weather and note widgets use the other fluid sizes. The forecast sheet fixes the temperature at 56px.
- **Lyric** (500, 26px in the sheet and 20px in a tile, line-height 1.25): the lyric lines. Letters change colour only. There is no gradient text.
- **Headline** (500, 22px, line-height 1.15, -0.01em): track title, sheet title, large figures. The track title drops to 18px and 16px in smaller tiles.
- **Subhead** (500, 18px): forecast hour temperature and the title of an agent request.
- **Title** (500, 15px): banner title, slider percentage, channel name, project name. Editor titles are 16px at 600.
- **Body** (400, 15px, line-height 1.35): the Hub default. The editor body is 14px.
- **Label** (400, 13px, line-height 1.2): key labels, slider labels, secondary lines, empty states.
- **Caption** (400, 12px): source names, times, meter labels, editor field labels and hints.
- **Mono** (400, 15px, line-height 1.4): the command or file an agent asks about.

### Named Rules
**The Single Line Rule.** Text on a key, a slider, a meter or a list row is one line with an ellipsis. Text wraps only where reading is the point: the banner body (two lines), the note widget, lyrics, channel messages, the session log, the agent request, a widget name in the editor library (two lines), the hint on a setup key (two lines), and the lead, hints and numbered steps of the setup assistant. An English string must fit the same space as its French source.

**The Sentence Case Rule.** No uppercase styling and no letter-spaced labels. The date and the forecast day get a capital first letter. Key names in a shortcut are capitalised. A language code on a setup key ("FR", "EN") is written in capitals. Nothing else is transformed. English strings are in sentence case too, never title case.

**The Tall Tile Rule.** A meter widget in a tile at least 200px high and 300px wide steps up: value from 13px to 22px at 500, label from 12px to 14px (battery name from 14px to 16px), track from 4px to 6px.

## Layout

**Hub.** A fixed full-screen grid of two columns: a 60px rail and the pages. The rail holds one 44px button per page with 8px between them and 12px 8px padding. Each page has 12px padding and a grid with an 8px gap. The grid has `--cols` by `--rows` tracks where one button is two tracks, so widgets can be sized in half buttons (0.5x2, 1x1, 2x2, 4x2). The default page is 8 by 5 buttons. Pages sit side by side on a track that follows the finger and settles in 320ms. Nothing scrolls except lists inside a tile or a sheet, which scroll vertically with hidden scrollbars.

**Tiles.** Every tile is a size container (`container-type: size`). Widget content is positioned absolutely with `inset: 0` and adapts with container queries, not media queries. A tile whose display condition is false keeps its place in the grid and leaves it empty (see Conditional tile under Components).

**Size classes.** On the default page one grid track is about 51 by 50px, so a half button is about 51px on its short side and a 1x1 button (two tracks each way) is about 110 by 108px. The thresholds below are written against those sizes:
- **74px in height or width** (half a button): hide the key label and the clock date, put measures side by side with their short text, media on one thin line, battery as a row.
- **150px wide** (one button wide): reduced padding, weather stacks the icon over the temperature, media shows the cover as background with one button, battery shows an arc gauge when the tile is also at least 90px wide and 90px high.
- **150px wide and at least 170px high** (narrow and tall): the clock stacks hours over minutes, weather adds the condition under the temperature.
- **190px wide:** the clock shows the short date, and a measure that has a short text shows it. The number keeps its place and the name is what shortens.
- **180px wide:** weather hides its text.
- **A 5:2 ratio under 130px high:** a key becomes a row.
- **150px high:** media on one line. **210px high** at up to 300px wide: media drops the seek bar. **190px high:** usage hides notes.
- **300px wide:** media tightens (60px cover, fewer buttons in a low tile). **420px wide:** media stacks.
- **200px high and 300px wide:** meter widgets step up.

**Sheet.** A sheet covers the whole screen, rail included (`position: fixed`, `inset: 0`, above the grid, below the banner) on `--ground`. The close button is a 48px square at 12px from the top right corner. The common body is a column with 20px 24px padding and a 16px gap: a 22px title that leaves 60px free on the right for the close button, an optional 14px subtitle in `--text-2`, then the content. Content inside a sheet sits on `--tile` panels with the tile radius. The player sheet has its own layout: a 320px column for cover, title and transport, then the lyrics, with a 36px gap and 28px 84px 28px 36px padding (the right side clears the close button). The member sheet is centred at up to 640px wide.

**Spacing.** There is no named spacing scale in the CSS. Values are literals, mostly on a 2px step. The recurring ones: 8px grid gap and icon-to-label gap, 12px page padding and row gap, 14px to 18px inset for tiles that hold text, 16px to 24px inside a sheet, 44px minimum touch target (48px for media transport and the sheet close button, 56px for transport in the player sheet, 64px for the member slider and mute button). A half-button tile is about 50px high, so the media transport inside it drops to 38px to 40px high.

**Editor.** A grid at full viewport height: a 56px top bar across, then a 372px library column, a flexible stage and a 388px inspector. The top bar holds the name, the page tabs and the save state. The library has a title and search block, then two panes under a 1px `--line` rule: a 148px category column with a 1px `--line` rule on its right, and the items of the selected category in a grid of two columns. Each pane scrolls on its own. The stage centres the Hub preview at 1024x600 scaled by `--k`, with 28px padding and an 18px gap to the note under it. The inspector is a stack of collapsible sections (44px summary rows, 16px side padding, 14px between fields). The editor is desktop only and has no responsive breakpoints. Modal windows are 520px wide, or 920px for the wide variant, and at most 680px high. The settings window is the one larger window: up to 1180px wide and 900px high, never closer than 48px to the window edge. The extensions window uses the wide variant as a master-detail view: a 240px list, an 18px gap and the detail sheet, at most 520px high, each side scrolling on its own.

**Setup assistant.** Built for a 1280 by 820 window, usable down to 1024 by 700. Three columns at full height on `--panel`: a 248px step rail on `--shell` (22px 12px 16px padding, 20px between the brand and the list), the step in a flexible column, and a 360px column on `--ground` (32px 28px padding) that centres the miniature Hub vertically. The step has 72px 56px 32px padding and scrolls on its own. A footer under it holds the step count on the left and the actions on the right, 14px 56px padding, with a 1px `--line` rule above. Keys sit in a wrapped row with a 10px gap. Field rows wrap with a 10px 14px gap, 14px under the keys. Under 1180px wide the columns become 216px, flexible and 296px, the miniature screen 236px, the step padding 44px 40px 28px, the footer padding 14px 40px, and a key 136px wide. This media query is for the window, not a widget, so it does not break the container query rule of the Hub.

## Elevation & Depth

Depth is tonal. The order from back to front is ground, shell, tile, raise, each a slightly lighter mix. Tiles have no shadow and no border.

Shadows exist only for things that float above the grid or above the editor panels.

### Shadow Vocabulary
- **Banner** (`box-shadow: 0 14px 34px rgb(0 0 0 / 0.55)`): the notification banner that slides in from the top right.
- **Toast** (`box-shadow: 0 10px 28px rgb(0 0 0 / 0.5)`): the short message at the bottom centre.
- **Sheet cover** (`box-shadow: 0 18px 40px rgb(0 0 0 / 0.5)`): the album cover in the player sheet.
- **Popover** (`box-shadow: 0 18px 44px rgb(0 0 0 / 0.55)`): the select list and the colour popover in the editor.
- **Modal** (`box-shadow: 0 30px 80px rgb(0 0 0 / 0.6)`): editor windows, over a `rgb(0 0 0 / 0.6)` backdrop.
- **Preview frame** (`box-shadow: 0 0 0 1px var(--line), 0 28px 70px rgb(0 0 0 / 0.55)`): the Hub preview in the editor stage, and the miniature Hub in the setup assistant.
- **Slider thumb** (`box-shadow: 0 1px 4px rgb(0 0 0 / 0.5)`): the thumb of an editor slider.
- **Rings** (`0 0 0 1px var(--text-2)` on hover, `0 0 0 2px var(--accent-hi)` when selected, `0 0 0 2px var(--warn)` when the placement is invalid): tile outlines in the editor only. They are spread-only rings, not depth.

### Named Rules
**The Flat Grid Rule.** Nothing inside the grid casts a shadow. A shadow means the element is above the grid: a banner, a toast, the cover in a sheet, or an editor overlay.

## Shapes

Rounded rectangles throughout, with the radius following the size of the element. Tiles use `--r` (14px). Children that fill a tile inherit its radius.

### Radius scale

These are the radii in the shipped CSS.

| Radius | Where |
| --- | --- |
| 1px | The 2px mark at 100% on the member volume slider |
| 2px, 3px, 4px | Meter and seek tracks at half their height: 4px, 6px and 8px tracks. 3px is also the editor slider thumb |
| 6px | A user image that replaces an icon |
| 8px | Small editor controls: mini buttons (30px), select options, the size badge while resizing. The 28px brand mark in the setup rail |
| 9px | Editor elements nested in a 12px container: app badge, segmented buttons. The screen inside the 18px miniature Hub frame |
| 10px | Editor fields, buttons, page tabs, category rows, extension rows, the extension status line, thumbnails, icon options. On the Hub: list rows and cover art in a tile |
| 12px | 44px touch targets and the toast. In the editor: popovers, cards, library tiles, pick rows, the segmented track |
| 14px (`--r`) | Tiles, banner, transport buttons, sheet close button, panels and cover inside a sheet, the key shape in the library and in the extension detail, setup keys |
| 18px | The Hub preview frame, the miniature Hub frame in the setup assistant and modal windows |
| half the height | Pills: switch (11px at 22px high), chip (15px at 30px), editor slider (14px at 28px) |
| 50% | Avatars, status dots, colour swatches, step numbers, resize corner dots, the switch thumb |

Cover art drops to 0 when it fills a media tile (narrow tile, cover design, art design), because the tile clips it. Transport buttons step down with their size in low tiles: 12px at 40px high, 11px at 38px. Key caps in a shortcut field use 7px, a single use that is not part of the scale.

Borders are rare and always functional: the 2px `--accent-hi` edge that marks a slider level, 1px `--line` separators between rows, 1px `--line` rules between inspector sections and above a modal footer, a 1px `--line` outline on popovers and modals, and a 1px dashed `--line` outline on an "add" button. Editor fields have a transparent border that turns `--line` on hover.

Icons are one set, Remix Icon (remixicon.com, Apache 2.0). `scripts/icons.mjs` maps each DashHub icon name to a Remix glyph and writes `web/src/core/remix.ts`, one filled path per icon on a 24 by 24 viewBox, painted with `currentColor`. The names stay the ones saved decks use. Most glyphs are the `-line` form, and play and pause use the `-fill` form. The set has `bluetooth`, `battery-charging`, `battery-low`, `download`, `upload`, `shuffle`, `wifi` and `speed` for batteries, network and players. Sizes in use: 30px on a key, 24px on the rail and slider, 18px to 22px inline, 12px to 16px in editor controls. A user image can replace an icon and gets a 6px radius.

## Components

Motion applies to all of them. One curve, `--ease`. Press scale in 120ms, state fills and colour in 180ms, slider fill follows the finger in 90ms, sheet fade in 220ms, toast in 240ms, lyric letter colour in 240ms, lyric line colour and meter colour in 300ms, page change and sheet rise in 320ms, ember and banner in 420ms, lyric scroll in 520ms, meter width and battery arc in 600ms. A conditional tile leaves in 240ms and returns with a 320ms fade and a 420ms scale. Two transitions use plain `ease`: the idle dim (1200ms) and the accent change (1400ms). Editor hover transitions run in 120ms to 160ms, chevrons and the save dot in 200ms, modal entry in 220ms. In the setup assistant a step enters by rising 8px and fading in over 260ms, the miniature Hub wakes in 900ms, and its status dot changes colour in 300ms. Press scales range from 0.92 to 0.985: the smaller the element, the deeper the press. Under `prefers-reduced-motion` every transition and animation is cut to 1ms, the ember is skipped and the working pulse stops.

Focus is the same everywhere: a 2px `--accent-hi` outline with a 2px offset on `:focus-visible`.

### Key (signature)
A borderless button that fills its tile.
- **Shape:** inherits the tile radius (14px), 6px padding, icon above a 13px label with an 8px gap. In a wide low tile it becomes a row with a 15px label. Under 74px the label is hidden.
- **Idle:** `--tile` background, `--text` content. A per-key background colour can be set in the editor and applies only while the key is off.
- **On:** `--accent` background, `--on-accent` content, `aria-pressed` set.
- **Press:** the key scales to 0.97 in 120ms and the ember plays. A press does not fire if the finger moved 12px or more, because that is a page swipe.
- **Image fill:** a user image can fill the key. It is dimmed with `filter: brightness(0.8)` and the label sits at the bottom on a black backing at 60% with an 8px radius.

### Conditional tile
A tile can carry a display condition. When the condition is false the tile fades to 0, scales to 0.86 and turns hidden in 240ms, and a visible neighbor that shares a full edge with it (same height left or right, then same width above or below) takes its place. The growing tile reveals its new area with a 420ms clip-path inset on the standard curve, so its content never stretches. Without such a neighbor the place stays empty. It comes back with a 320ms fade and a 420ms scale on the standard curve. In the editor preview an absent tile stays visible at 45% opacity with a 1px dashed `--text-2` outline, so it can still be selected and set.

### Ember press (signature)
A layer inside the key filled with `--accent-hi` at 30%. On pointer down it is revealed by a `clip-path` circle that grows from the exact touch point to the tile diagonal while its opacity goes from 1 to 0, in 420ms on the standard curve. It is driven by the Web Animations API in `web/src/widgets/core.tsx`. It answers the finger and never loops.

### Slider
The whole tile is the control. Drag anywhere to set the level.
- **Fill:** the darker accent mix, anchored to the bottom (vertical) or the left (horizontal), with a 2px `--accent-hi` edge on the leading side.
- **Vertical:** everything sits at the bottom of the tile. The 44px tap target is 6px from the bottom edge, the percentage (15px, 500) is above it and the label (13px) above that. Under 74px wide the label is hidden and the percentage is 12px.
- **Horizontal:** tap target on the left, label at 15px with the percentage at 13px in `--text-2` under it, both left of the level edge. Under 74px high the label (13px) and the percentage share one line.
- **Direction:** a tile at least as tall as it is wide renders vertical, so a square slider is vertical. The owner can force either direction.
- **Mute:** the 44px tap target with a 12px radius holds the icon. When muted the fill turns `--raise`, the edge turns `--line`, and the icon turns `--accent-hi`.
- **Styles:** the owner picks one of four per tile. *Fill* is the one above. The three others draw a rail (`.slider-rail`) with a fill and a knob, and the drag distance equals the rail length so the knob follows the finger. The knob is `--text` (a muted one is `--text-2`) and the fill is dark or `--accent-hi`, never a white surface. Title and percentage sit above the rail, the 44px tap target below it. Under 260px high the title goes, under 160px the tap target goes.
  - *Glass:* a 16px rail in `--field` with a gradient fill (dark accent mix to `--accent-hi`), a 26px knob with a 4px `--accent-hi` ring at 30%, graduations every 22px on both sides of the rail, the tile icon above the title, the percentage in a `--raise` pill and a full width tap target in `--raise`. The tile takes a top-down wash of `--accent-hi` at 12%. Horizontal, it drops the ticks and the icon.
  - *Thin rail:* a 4px `--line` rail, an `--accent-hi` fill and a 20px `--accent-hi` knob.
  - *Segments:* a 24px rail masked into 9px bars every 13px, `--accent-hi` for the lit ones and `--raise` for the rest, no knob.

### Rail
- **Style:** `--shell` column, 44px buttons with a 12px radius, 24px icons in `--text-2`.
- **Active page:** `--accent` fill with `--on-accent` icon.
- **Press:** scale to 0.94. An alert icon in `--accent-hi` sits at the bottom of the rail while the connection to the PC is lost.
- **Profile button:** when the deck has profiles, the first rail button shows the current profile's icon (layers for All pages) on `--tile`. A 6px `--accent-hi` dot marks a locked profile. It opens the profile sheet: a row of 150px keys (All pages, then each profile, the current one on the accent fill), then two option keys (Keep this profile, Follow the app in front) and a hint.
- **View-only lock:** on a screen that can only view, a 20px lock in `--text-2` sticks to the bottom of the rail, on `--shell`, so it stays in sight however far the rail scrolls. A tap explains it in a toast.

### Meters
- **Style:** a 4px track in `--raise` with a 2px radius, a label at 12px in `--text-2` on the left and the value at 13px on the right. Width animates in 600ms.
- **Fill:** neutral (`--text-2`) in normal use, for system load, usage and battery alike. The fill and the value turn `--accent-hi` only when the level needs attention (high load, high usage, low battery).
- **Tall tile:** see The Tall Tile Rule. Track 6px with a 3px radius, value at 22px.
- **Narrow tile:** the number keeps its place and the name shortens with an ellipsis. Under 190px wide a measure that has a short text shows it (a percentage in place of used and total). Under 150px wide the padding drops to 8px 10px.
- **Half-button tile** (74px high or less): measures sit side by side, each as a small reading with the name (11px) above the short value (14px, 500) and a 3px track.
- **Text size:** every tile can scale its text. The editor offers four steps (85%, 100%, 120% and 145%). The tile sets `--ts` and every `font-size` in `deck.css` and in the extension stylesheets is written `calc(<size> * var(--ts, 1))`, so a new size must follow that form. Sheets sit outside the tile and keep their size. The note widget has its own size and does not offer this setting.
- **Ring gauges:** one ring per measure. A graphics card, a disk and a wireless device each get their own ring (`gpu:2`, `disk:D:`, `battery:<name>`), and the editor lists what the PC reports. Two presentations. *Compact ring*: the 300 degree arc with the icon inside, the number under it and the name under that. *Card*: the icon and name on top, a 270 degree arc with an 11px round-capped stroke in `--accent-hi` over a `--raise` track, the number at the centre (`clamp(16px, min(17cqh, 36cqw / n), 40px)`, 500) and the state icon in the gap at the foot of the arc. In a tile under 130px high a card turns into a row (ring left, name right, name hidden when there are several), and under 74px it keeps the ring only. The card ring stays `--accent-hi` at every level because that is the look of the design, and the number turns `--accent-hi` when the level needs attention.
- **Battery:** rows of the same form in a large tile, with a device icon, the name at 14px and a bolt while charging. In a tile one button wide (90px to 150px wide, at least 90px high) each device is a 240 degree arc gauge open at the bottom: an 8px round-capped stroke in `--raise`, the level in `--text-2`, the percentage at 20px and 500 in the middle, the name at 12px in `--text-2` above, the bolt at the foot of the arc. A device that does not fit whole wraps out of view and is never cut in half. At 20% or less and not charging, the arc and the percentage turn `--accent-hi`. An offline device drops to 55% opacity. Narrower or lower tiles show the icon and the number only.
- **Seek bar:** the same form at 6px (8px in the player sheet), filled with `--accent-hi`, in a row with the elapsed and total time at 12px.

### Clock and value
- **Clock:** the time at the display size over the date at 13px in `--text-2`, left aligned with 18px side padding (10px under 150px wide). The digits follow the tile height and never exceed the tile width, up to 96px. With seconds the figure is smaller so the longer string still fits.
- **Date:** long form by default (weekday, day, month), short form under 190px wide, hidden under 74px high.
- **Narrow and tall** (150px wide or less, 170px high or more): hours stack over minutes, centred, at `min(54cqw, 26cqh)` with a 0.95 line height, and the separator is hidden.
- **Value:** a 13px heading in `--text-2` with an optional icon above a figure at `clamp(18px, min(36cqh, 30cqw), 56px)` that ends in an ellipsis.

### Graph, timer, note
- **Graph:** a heading and the current value (15px, 500) over a plot that runs to the tile edges. The area is the accent at 55% and the line is `--accent-hi` at 1.5px.
- **Timer:** a key with the heading above the figure, at the clock size.
- **Note:** free text with 12px 18px padding. Small size is 13px in `--text-2`. Large size is fluid up to 44px at 500. It can be centred.

### Lists inside a tile
- **Notifications:** rows separated by a 1px `--line`, source name at 12px in `--accent-hi`, time at 12px in `--text-2`, title at 14px, body at 13px in `--text-2`.
- **Channel messages:** the same row form. Author at 13px, 500, in `--accent-hi`, time at 12px, message at 14px that wraps.
- **Rows with state** (voice members, agent sessions): 48px to 52px high, 10px radius, 12px gap. A row takes the `--accent` fill when its subject is speaking or waits for the owner, the same way a key turns on. A working session shows an 8px `--accent-hi` dot that pulses in opacity over 1.6s. Rows are buttons and open a sheet.
- **Voice, compact face:** a wrapped row of 52px round faces. The speaking one gets an `--accent-hi` ring, a quiet one drops to 45% opacity.
- **Voice, designs:** the owner picks one per tile. *List* is the rows with state above, 6px apart so two speakers stay two fills. *Grid* puts each person in a cell (56px avatar, 13px name) that takes the `--accent` fill while they speak, with a 24px `--raise` badge on the avatar for mic off, deafened or muted for me. *Spotlight* shows whoever speaks, or spoke last, with an avatar sized `clamp(48px, min(40cqh, 36cqw), 120px)` and a 3px `--accent-hi` ring while they talk, the name at 22px, and the others as faces below. Under 200px high it turns into a row. *Faces* is the compact face.
- **Channel messages, designs:** *List* (the row form above), *Chat* (a 36px avatar beside the author and time, messages from one author within five minutes share it), *Compact* (one line: time, author, text) and *Latest* (the last message alone at 22px).
- **Voice controls:** the channel name at 15px with stacked 24px faces, then keys on `--raise` with a 10px radius: mic, deafen and, in a call, leave. A key that is on takes the `--accent` fill. Leaving uses no second hue. Under 150px high the name goes, under 300px wide or 74px high the labels go, and one button wide only the mic remains.
- **Server voice channels:** each voice channel is a key on `--raise` (76px high, 10px radius, 8px gap, columns of at least 140px): the name at 15px and 500, stacked faces and the count. The channel the owner is in takes the `--accent` fill. An empty channel keeps the key and shows its name at 400 in `--text-2`. Under 300px wide a key is a 56px row with the name and the count. Stacked faces overlap by 6px with a 2px ring in the colour of the key they sit on, `--accent-hi` for someone speaking.

### Media transport
- **Buttons:** 48px squares with a 14px radius in `--raise`. The play and pause button is 64px wide in `--accent`. Press scales to 0.93. In the player sheet they are 56px, with an 84px main button.
- **Cover art:** 10px radius, dimmed with `filter: brightness(0.78) saturate(0.9)` because it is the only bright surface on screen. It is a button that opens the player sheet, or toggles play and pause when the owner turned the sheet off.
- **Designs:** the owner picks one of seven per tile. *Ambient* is the default.
  - *Ambient:* the classic layout on a blurred copy of the cover (`blur(40px) brightness(0.34) saturate(1.35)`, the same filter family as the sheet). The sharp cover keeps the tile radius. Secondary buttons and the seek track are `rgb(255 255 255 / 0.12)`, the seek track is 4px, and the main button is a pill in `--accent`.
  - *Vinyl:* the cover is a disc with a centre hole and faint grooves (`rgb(255 255 255 / 0.06)` rings). It turns once every 14s while playing and stops on pause. Reduced motion keeps it still. At one button wide it falls back to the plain cover.
  - *Classic:* cover, title, transport, seek.
  - *Cover:* the art fills the tile at `brightness(0.4) saturate(1.1)` under a bottom veil (`linear-gradient(transparent 30%, rgb(0 0 0 / 0.62))`). Title, transport and seek sit on top. Secondary buttons and the seek track are `rgb(255 255 255 / 0.14)` because `--raise` has no guaranteed contrast on a picture. The main button keeps the accent fill.
  - *Minimal:* cover and title, no buttons, no seek.
  - *Bar:* title and transport, no cover.
  - *Art:* the cover alone, filling the tile.
- **Size layouts:** each design then adapts to its tile.
  - *Full:* cover on the left at full height, title, transport and seek on the right.
  - *Medium* (420px wide or less, more than 150px high): an 84px cover beside an 18px title, transport and seek across the full width. At 300px wide or less the cover is 60px and the title 16px, and under 210px high the seek bar goes.
  - *Compact* (150px high or less): one line, no seek, title at 16px. At 420px wide or less the cover stays on the left with the title over the transport (48 by 40px buttons, 15px title).
  - *Strip* (74px high or less): one thin line, 14px title, no artist, 42 by 38px buttons. At 300px wide or less only play and pause remains.
  - *Narrow* (150px wide or less): the cover is the background at 45% opacity with one 52px play and pause button in the centre, 40px under 74px wide.

### Sheet (signature)
The full view of a widget. It rises 20px and fades in over the whole screen, rail included, so the view is one surface.
- **Frame:** `--ground` background, 48px close button in `--raise` with the tile radius at the top right.
- **Player:** a 320px column (cover with a shadow, title, transport, seek) and the lyrics. By default the view is immersive: the cover itself is the background, enlarged past the edges and filtered with `blur(56px) brightness(0.36) saturate(1.35)`, so the whole view takes the colours of the album. On that background the secondary buttons and the seek track are `rgb(255 255 255 / 0.12)` and the lyrics are `--text` at reduced opacity. With immersive off the view sits on plain `--ground` with the standard tokens.
- **Lyrics, line mode:** synced lyrics keep the current line in the middle, in `--text` at full opacity, with coming lines at 65% and past lines at 30%, under a fade mask at the top and bottom. The line changes 0.3s early so there is time to read it. Unsynced lyrics scroll by hand.
- **Lyrics, letter by letter:** the current line is drawn letter by letter. Each letter starts at `--text` mixed to 36% and turns `--text` with a 320ms ease-in-out colour transition, so the letters light up as a continuous wave. With word timings from the source, each word follows its own timing. Without them, the line is spread over an estimated singing time (about 13 letters a second, never past the next line). Colour is the only thing that changes: no gradient text, no scale, no glow.
- **Voice member:** avatar and name, then a 64px slider with the tile radius whose scale runs to 200%, with a 2px `--line` mark at 100%. The value is shown at 22px. A 64px mute button under it takes the accent fill when on.
- **Forecast:** current temperature at 56px, a strip of hours as tiles (the current hour takes the accent fill) and a `--tile` panel of day rows separated by 1px lines.
- **Agent session:** if the session waits for the owner, an accent panel with the request (18px title, monospace detail, 13px instruction). Then the log on a `--tile` panel: an 84px time column and wrapped text, the latest entry in `--text`.

### Banner and toast
- **Banner:** `--raise`, 14px radius, 14px 16px padding, up to 360px wide, slides down from above the top right corner in 420ms. Source at 12px in `--accent-hi`, title at 15px weight 500, body at 13px in `--text-2`. While a sheet is open it sits 72px from the top, under the close button.
- **Sticky banner:** a request that waits for an answer. The banner takes the `--accent` fill with all text in `--on-accent`, and stays for 45 seconds where an ordinary banner stays 6 by default.
- **Approval banner:** an agent request can carry its answer in the banner: a `--tile` block with the tool name, the detail in monospace and a row of buttons, the approve button on the accent fill, plus a close button in the top right corner.
- **Toast:** `--raise`, 12px radius, 10px 16px padding, 13px text, fades and rises 12px in 240ms.

### Empty and missing states
One shared component, `Empty` (`web/src/widgets/core.tsx`, also `window.DashHub.Empty` for extensions), used by every widget that has nothing to show: no music, no lyrics, no voice channel, Discord not linked, no notification, no session, no wireless device, no city.
- **Form:** a centred column with a 6px gap. A 56px disc in `--raise` holds the 26px icon in `--text-2`. Under it a title that says what is happening (15px, 500, `--text`, balanced wrap) and a hint that says what to do (13px, `--text-2`, at most 34ch).
- **Small tiles:** the hint goes under 190px wide or 150px high. Under 120px high the disc is 40px and the title 13px. One button wide, the title holds two lines at most. Under 74px only the disc remains.
- **In a sheet:** an 88px disc, a 22px title and a 15px hint.
- **Rest:** no animation, no accent. An empty state is calm and never looks like an error. A loading state uses the same form with a title only ("Recherche des paroles…").

### Editor buttons
- **Shape:** 36px high, 10px radius, 0 14px padding, optional icon with a 7px gap. Press scales to 0.97.
- **Default:** `--raise`, hover `--line`. **Primary:** `--accent` with `--on-accent`, hover mixed 22% toward `--accent-hi`. **Ghost:** no background, `--text-2`. **Dashed:** 1px dashed `--line`, for adding an item. **Destructive:** default look, hover `--danger` with `--on-danger`. **Disabled:** 40% opacity.
- **Mini:** 30px square, 8px radius, `--text-2`, hover `--raise`. For steppers and row actions.

### Editor chips, segmented control and swatches
- **Chip:** 30px high pill in `--field` at 13px, hover `--raise`. Selected is `--accent` with `--on-accent`.
- **Segmented control:** a `--field` track with 4px padding and a 12px radius. Options are 32px high with a 9px radius. The selected one is `--raise` with `--text`. It switches a mode, so it does not use the accent.
- **Swatch:** 28px circle with an inset 1px light ring, grows to 1.1 on hover. Selected gets a 2px `--text` outline with a 2px offset. The last swatch opens the colour popover.
- **Colour popover:** 248px wide, 10px padding, built like the picker browsers ship. A 150px saturation and brightness area with a ringed dot, a 16px hue strip, and a hex field that also takes any CSS colour. It writes a hex value and flips to stay inside the window.

### Editor fields
- **Style:** at least 36px high, `--field` background, transparent 1px border, 10px radius, 0 12px padding, caret in `--accent-hi`. Labels and hints above and below at 12px in `--text-2`.
- **Hover:** the border turns `--line` and the background lifts toward `--raise`. **Focus:** the global outline.
- **Select:** a field-shaped button that opens a popover (Popover API with CSS anchor positioning, flips above when there is no room). The popover is `--raise` with a 1px `--line` outline, 12px radius, 6px padding, at least 240px wide and at most 360px high, with a search field, 12px group names and 34px options. The option under the keyboard cursor is `--line`. The chosen option is `--accent-hi` text.
- **Picker row:** a 48px field for an app, a process or an icon. A 36px badge with a 9px radius on the left, name and 12px secondary line, chevron on the right. App icons are toned down with `filter: saturate(0.85) brightness(0.92)`.
- **Shortcut field:** at least 44px high, key caps in `--raise` at 13px and 500. The border turns `--accent-hi` while it listens.
- **Slider (Track):** a 28px pill in `--field` with an accent mix fill and a 6 by 22px `--text` thumb. The same component draws the hue and lightness strips.
- **Range:** a field kind for a signed or bounded amount. A readout in plain language at 15px and 500 ("0.5 s early", "No offset") sits above a Track. The readout states the unit and the direction, so the track needs no scale. Used for the lyrics lead setting.
- **Switch:** 38 by 22px track in `--line` with a 16px `--text` thumb. Checked track is `--accent-hi`. Native ranges use `accent-color: var(--accent-hi)`.
- **Inline field:** label on the left at 14px in `--text`, control on the right.
- **Advanced options:** a `details` element. The summary is 13px in `--text-2` with a chevron that turns when open.

### Editor cards
- **Action card** (`web/src/edit/Logic.tsx`, inspired by Macro Deck): one step of what a key does, collapsed to one 44px row on a mix of `--field` and `--panel` with a 12px radius. The row holds a drag grip in `--text-2`, a switch (an action switched off stays in the list at 50% opacity and is skipped), the action icon, the name at 500, a one-line summary of its settings at 12px in `--text-2` separated by middle dots, a chevron that turns 90 degrees when open, a note button and delete. Opening it shows its settings under a 1px `--line` rule. In a row narrower than 340px the summary, the chevron and an empty note button give their room to the name. Dragging shows where the card will land as a 2px `--accent-hi` line above the target.
- **Blocks:** If and Repeat open by default. A nested list sits 14px in, behind a 1px `--line` rule on its left, and its cards sit on `--panel`. The block keywords ("Si", "Sinon si", "Sinon", "Alors", "et", "ou", "Quand") are 12px at 600 in `--accent-hi`, like keywords in code. Branches are separated by a 1px `--line` rule. Adding a branch, an Else or a condition uses a dashed 30px button.
- **Conditions:** the variable is a select in monospace at 13px (it is data), the test and the value share the next line, and a 12px line under them shows the live value ("Maintenant: 47"). With two conditions or more, a small segmented control picks "Toutes vraies" or "Au moins une".
- **Gestures:** a segmented control above the list switches between Appui, Appui long and Double appui, each with a count badge (18px pill in `--line`).
- **States:** each state is a card with a 52px preview of the key (its background, icon and label, the accent fill when it switches the key on), its name, its condition and its look. The default state comes first and cannot be removed.

### Automations window
The same wide master-detail modal as the extensions window. Each row in the list has two lines: the name and what triggers it ("At 18:00, Monday, Tuesday"). The detail has an editable 18px title with the on switch, the Run, Duplicate and Delete buttons, the trigger (a select, then a time field and one 36px round chip per weekday, or a condition list), and the action list. With no automation yet, the detail is an empty state with one primary button.

### Profiles window
The same wide master-detail modal. The list rows show the profile's name and its apps (or its page count). Under the list: a dashed New profile button, Import and a ghost Export every page. The detail has the editable 18px title, Export and Delete, the icon field, the pages as toggle chips in deck order, the apps as removable chips over a process picker, and a hint that says it reads the process name only. An import replaces the detail with its preview: pages as static chips, missing extensions, a list of the actions that arrive switched off (32px rows on `--field`, an alert icon in `--accent-hi`, the place on the left and the action id on the right), then a sticky foot with a top rule that holds the "nothing runs" hint, a ghost Cancel and the one primary button. The foot stays in view however long the list is.

### Sequences
A second tab of the automations window, behind a segmented control (Automations, Sequences). Same master-detail: rows with the name and the action count, a detail with the editable title, how many places call it, Delete and the action list. Under any action list, a ghost "Save as sequence" opens an inline name field. An imported action that waits for a check carries a 12px "Imported, check it" tag in `--accent-hi` until its switch is turned on.

### Cast status
In the window of a screen, opened from Settings, Devices. Four checks as 40px rows on `--field` with a 10px radius: an 8px dot (`--line` not yet, a 40% mix of `--accent-hi` while in progress, `--accent-hi` done) and the line. In order: the device answers, DashHub is on the screen, the page is connected, and whether this screen can control or only view. A problem shows as one `--accent-hi` hint line, then Cast again (default) and Check again (ghost), then the page address card: a 148px QR code on its own light square (`#d8d0cd`, the code in `#141012`), the address as a link and a hint that the device still has to be allowed. The assistant shows the same card after a failed cast.

### Agent request deadline
Inside the request card, under the tool name: a 2px bar on `--line` that empties as the request runs out, filled with `--text-2` (and `--accent-hi` in the last 10 seconds), with "41 s left" at 12px in tabular numerals beside it. On a view-only screen the buttons give way to one 13px line saying where to answer, and the command is never shown.

### Extensions window
A wide modal in two parts: the list on the left, one detail sheet on the right.
- **List:** 40px rows with a 10px radius, an 18px icon and the name in `--text-2`. Hover is `--field` with `--text`. The selected row takes the `--accent` fill with `--on-accent`. A disabled extension shows its name at 60% opacity and a 12px "off" tag.
- **Detail:** the same sheet for every extension, whether it has settings or not. A head with the 52px key shape, the name at 18px and 600, the description in `--text-2` and the switch (or a tag when the extension is always on). Then the status line when there is one (a `--panel` block at 13px with a 10px radius), then two sections with 12px headings at 500 in `--text-2`: what the extension provides, as static chips, and its settings, with the primary button at the bottom right. An empty section says so in a hint line and is never left out.
- **Marketplace pane** (`web/src/edit/Market.tsx`): the last row of the list ("Get from the marketplace", store icon). The head matches the detail sheet. Under it a 44px search field with a 12px radius and an 18px search icon inside, which filters as you type and looks up an exact name or a pasted marketplace link on Enter. Then "Most popular" (12px at 500 with the count), in the marketplace's download order, built-in extensions left out. Each extension is a row, not a card: the 52px logo key (`--tile`, `--r`, the logo dimmed like app icons, or the first letter at 20px when there is none), the name at 15px and 500 with "by author" at 12px, two lines of summary at 13px in `--text-2`, then downloads, likes and an "Installed" check in `--accent-hi` at 12px in tabular numerals. On the right a ghost small "See on the site" with the external icon and a default small Install (Reinstall when installed). Rows are split by a 1px `--line` rule that starts at the text, and a hovered row takes `--tile` and hides the rules around it. Loading shows three static ghost rows. Offline, empty and no-match states use the empty-state form (56px disc), the last two with a default button (Try again, Look up). Below a 1px rule, "Install from a .zip": a dashed drop zone (file-zip icon on a 44px `--field` square, a 14px line and a 12px hint) that turns `--accent-hi` with a 22% accent wash while a file is dragged over it, then a link field with a default Install.
- **Install dialog:** a modal over the extensions window, titled "Install {name}?". The 52px logo key with the name at 18px and 600 and the author, the summary at 14px, then the facts as three `--field` cells (version, built for, your DashHub), notes and warnings as 13px blocks with an alert icon (`--field` for a note, accent mixed 24% into `--panel` with an `--accent-hi` icon for a warning), and what it needs as 42px `--field` rows. The foot holds a ghost "See on the site" on the left, a ghost Cancel and the one primary Install. After install the foot becomes a ghost Later and the primary Restart now. A manual install uses the same dialog with the file-zip or globe key, the file size or "Downloaded from this link", and the warning that nobody reviewed it.

### Editor navigation
- **Page tabs:** in the top bar. 36px high, 10px radius, 0 14px padding, `--text-2`. Hover is `--tile`. The current page is `--accent` with `--on-accent`. The last tab adds a page.
- **Save state:** 13px text in `--text-2` with an 8px dot. The dot is `--warn` while saving. On error the text and the dot turn `--accent-hi`.
- **Library:** two panes. On the left the category column: rows at least 40px high with a 10px radius, an 18px icon and the name at 13px in `--text-2`. Hover is `--field` with `--text`. The selected category takes the `--accent` fill with `--on-accent`, the same as the selected row in the extensions window. On the right, a 13px heading at 600 with the item count, then the items of that category as tiles in two columns. A tile is a button with a 12px radius: a 52px key shape (`--tile`, 14px radius, 22px icon), the name at 13px on up to two lines and an 11px hint. Hover puts the tile on `--tile` and the key shape on the accent fill. Press scales to 0.96. A click adds the item to the page.
- **Library search:** the field above both panes searches every category at once. Results are grouped under their category name, and the category column drops to 55% opacity with no row selected, because no single category is the answer. Picking a category clears the search.
- **Inspector sections:** `details` elements separated by a 1px `--line`. The summary is 44px high, 13px at 500 in `--text-2`, with a chevron that turns when open.
- **Editing a tile:** hover shows a 1px `--text-2` ring, selection a 2px `--accent-hi` ring. Four edges and four corners can be dragged to resize. The edges are invisible and only change the cursor. On the selected tile each corner shows a 10px `--accent-hi` dot with a 2px `--ground` border. A badge in the centre shows the size while resizing. An invalid placement shows a 2px `--warn` ring. A conditional tile whose condition is false shows at 45% opacity with a 1px dashed `--text-2` outline. The stage grid shows one dot per button.
- **Modal:** a `dialog` element. `--panel` background, 1px `--line` outline, 18px radius. Head and foot have 16px 18px padding and the foot has a top rule. It enters by rising 10px in 220ms. Pick windows (apps, icons) keep a fixed 640px height so only the list scrolls. Pick rows have a 12px radius and take the accent fill when chosen. Icon options are 44px cells with a 10px radius.
- **Settings window** (`web/src/edit/Settings.tsx`): a 256px side column with a 1px `--line` rule on its right, then one panel that scrolls. The side column holds the search field (36px, `--field`, a search icon and a "Ctrl K" key cap in `--raise`) and eight tabs: General, Appearance, Sounds, Devices, Performance, Vision, Updates, Help. The accent fill is one shape that travels to the chosen tab in 320ms on `--ease`. A panel opens with its name at 22px and 600 and one or two lines at 14px in `--text-2` that say what the tab is for, then rises 8px into place in 260ms.
- **Setting row** (`Setting` in `web/src/edit/ui.tsx`): the name at 14px and a 12px hint on the left, the control in a 260 to 380px column on the right, 14px above and below, split from the next row by a 1px rule at 62% of `--line`. A wide control (the theme cards, the reaction speed table) uses the `stack` variant and sits under its name. A longer explanation goes behind a 22px round "i" button that opens a 340px popover, so the row keeps one short hint at most. Rows are gathered in groups under a 15px heading at 500 with an optional 13px hint.
- **Settings search:** typing replaces the panel with up to eight results (48px rows with a 12px radius: the tab icon, the setting name, the tab name at 12px in `--text-2`). The match is fuzzy: accents, word order and one typo are forgiven, and each setting carries other words people use for it (`settings.kw_*`). The tab list drops to 55% opacity as in the library search. Picking a result opens its tab, scrolls to the row and washes it once with a 16% `--tint` that fades in 2.2s. No match offers the Discord link.
- **Devices tab:** Cast screens first. Each screen is a 60px row on `--field`: a status dot, the name at 14px and 500 over what it shows and its address at 12px, the status in words, a small Reconnect button when the screen is not ours, and a mini button that opens its window (Cast status, what it shows, its two switches). The dot is `--accent-hi` when the page is connected with the right pages, a 40% mix while DashHub is finding out, `--warn` while it waits for another app, and a hollow `--accent-hi` ring when not connected. A screen DashHub could not confirm for 75 seconds counts as not connected. Then tablets, phones and computers: the page address beside a 96px QR code, the access list, and the network settings (this PC's address, the port, restart) folded in a `details` at the foot, where the restart button is the primary only when something changed.
- **Access list** (`web/src/edit/Access.tsx`, shared by the settings and the assistant): at most 560px wide in the assistant, full width in the settings, where the Cast screens are listed above it and left out of it. Each allowed device is a 44px row on `--field` with a 12px radius: an 8px dot (`--line`, `--accent-hi` while the device has the page open), the address at 14px in tabular numerals, a small segmented control (View, Control) and a mini remove button. The Cast device shows as a fixed row with a 12px note in place of the controls. Devices refused in the last 15 minutes appear under a 12px label as chips ("Allow 192.168.1.31"), so the owner allows a tablet without typing its address. Then a field and a default "Add" button, a hint that says what view and control mean, and a segmented control for every other device on the network (No one, View, Control) with its consequence in the hint under it. Picking Control there does not save: the hint turns `--accent-hi` and a destructive button ("Let the whole network control this PC") with a ghost "Cancel" asks for confirmation. No one is the default.

### Logo (signature)
Four rounded keys on a charcoal plate, from `docs/media/logo.svg` (viewBox 320, plate 304 with a 65 radius, keys 102 with a 26 radius). Clockwise from the top left: red `#d52b3e`, slate `#90939f`, coral `#f64f4d`, slate. Each fill is a faint top-to-bottom gradient and each key has a hairline white edge from 19% to 2.5%. The logo keeps its own colours whatever the accent: it is the one brand mark, not a surface, so The One Source Rule does not apply to it. `web/src/core/logo.tsx` draws it inline at any size. The app icons are generated from `desktop/app-icon.png` with `tauri icon`, and the favicon is a flat version of the same five shapes.
- **Where:** the desktop start screen (104px, with the name and a status line), the boot screen of the Hub, the editor and the assistant (112px with one line under it), the editor top bar (24px) and the assistant rail (30px).
- **Intro (1.8s):** the plate grows from 0.8 and fades in over 620ms on `--ease`. The keys then leave the centre of the plate one after another, clockwise, 110ms apart: each one starts at a quarter of its size on the plate's centre and travels to its place in 760ms on a spring with about 5% overshoot (`linear()` easing, with a `cubic-bezier(0.34, 1.3, 0.64, 1)` fallback). When the last key lands, the plate gives a 420ms 2.8% dip, as if the keys were pressed into it. A soft white sheen (16% at its centre, skewed 18 degrees, clipped to the plate) crosses once from 980ms.
- **Working loop:** while something loads, the keys are pressed in turn, clockwise, 160ms apart, on a 2.6s cycle: down to 0.86 and 70% opacity in 156ms, back past 1.03, then rest. It starts at 1.5s, after the intro, and stops as soon as the page is ready. It is the second loop allowed in the system, with the agent dot, and only ever on a loading screen.
- **Failure:** on the start screen's error state the loop stops and the keys fade to 40%.
- **Around it:** on the desktop start screen a red halo (`#d52b3e` at 16% in a radial fade) blooms behind the logo from 700ms, the name rises 8px into place from 820ms and the status line from 1000ms. On the Hub, the status line appears from 760ms, so a fast connection shows the logo alone. The Hub keeps the boot screen for at least 1.5s so the intro finishes, then the deck fades in over 420ms.
- **Reduced motion:** no intro, no loop, no sheen and no halo. The logo is drawn in place.

### Setup assistant
The first-run assistant, in the editor's tokens. A choice is a key, a step is a row in the rail, and the proof is a small Nest Hub that lights up.
- **Screen step:** two setup keys first, "Appareil Cast" (Nest Hub, Chromecast, TV) and "Navigateur" (tablet, phone, other PC). Cast shows the found devices as keys: touch displays first, then displays without touch (hint "Sans tactile" and the address), then speakers and groups, disabled. Navigateur shows the page address with a copy button, then the access list. The miniature lights when the Cast test succeeds or when an allowed device opens the page, and its status line names that device.
- **Step rail:** the brand (the 30px logo, which plays its intro once when the assistant opens, then the name at 16px and 600), the seven steps, and a ghost button at the foot that skips the whole assistant. A step row is a 40px button with a 10px radius, 0 10px padding, a 12px gap and 14px text in `--text-2`. Hover is `--field` with `--text`. The current step takes the `--accent` fill with `--on-accent` and `aria-current="step"`. Each row starts with a 22px round number on `--raise` at 12px and 500. A step already passed shows a 14px check in place of its number. A step not reached yet is disabled.
- **Step:** a 26px title, a 15px lead in `--text-2` at most 60ch, then groups under 13px headings at 500 in `--text-2`. Hints are 13px in `--text-2` at most 60ch. A success line is 14px in `--text` after a 16px `--accent-hi` check.
- **Setup key (signature):** a Hub key at desk size. 152 by 120px (at least 120px high), 136px wide under 1180px. A wider variant (176px, 160px under 1180px) holds extension names. `--tile`, `--r` radius, 14px 12px padding, centred column with a 6px gap: a 28px icon or a 22px language code, the title at 14px and 500 on one line, and an optional hint at 12px in `--text-2` on up to two lines. Hover mixes the tile 60% toward `--raise`. The press scales to 0.97 in 120ms and plays the ember from the pointer, the same as on the Hub. A chosen key takes the `--accent` fill with `--on-accent` and `aria-pressed="true"`, and its hint turns `--on-accent` mixed 78% with the accent. A key that cannot be chosen (a Cast device without a screen) drops to 45% opacity. On the last step the keys summarise the setup and take the user back to a step: they are navigation, so they carry no `aria-pressed`, and the accent fill there means that part is done.
- **Buttons:** the editor buttons. The footer holds the step count ("Step 3 of 7") at 13px in `--text-2` on the left, then a ghost "Skip" and the primary "Continue" with a chevron. The first step has no "Skip" and its primary reads "Get started". The last step has only the primary "Open the editor". On the screen step the action in the step ("Show it on the device") is the primary, and "Continue" stays a default button until a screen is lit. Other actions inside a step (link Discord, install the hooks, pick a random port) are default buttons, and "Search again" is a ghost.
- **Error:** `--accent-hi` at 13px. A hint that turns into an error switches to `--accent-hi`. The footer error sits left of the buttons with `role="alert"`.
- **Link:** `--accent-hi` text at 13px with a 14px chevron after it, underlined 3px below the text in `--accent-hi` at 40%, fully at hover. Links open a new window and are used only for pages outside DashHub (the Discord developer portal, documentation).
- **Numbered steps:** an ordered list for a task done outside DashHub (creating the Discord application). Items at 14px with a 1.5 line height, 12px apart, at most 64ch, each after a 26px round number on `--raise` in `--text` at 12px and 500. One step is one action. A link that does the step sits at the end of its item.
- **Miniature Hub:** a frame on `--shell` with 10px padding, an 18px radius and the preview frame shadow, around a screen of 1024 by 600 drawn at 280px wide (236px under 1180px) with a 9px radius on `--ground`. Until a page shows on the real Hub the screen holds one centred line at 13px in `--text-2` ("Your pages will show up here"). Once the Hub answers, the screen holds the live deck in an iframe at 1024 by 600, scaled to the screen width from the top left, not focusable and hidden from assistive tech. It wakes in 900ms on the standard curve, from transparent and `brightness(0.4)`. Under the frame, a status line at 13px with an 8px dot: `--line` while nothing shows, `--accent-hi` once the Hub is lit. Under that, a tip for the current step at 13px in `--text-2`, at most 300px wide.
- **Motion:** a step enters by rising 8px and fading in over 260ms on `--ease`. The language change redraws the step in place.

### Named Rules
**The One Primary Rule.** A step of the setup assistant, a modal window and the Settings window each show one primary button at a time. Every other action is a default or ghost button. When an action inside the step is what moves the user forward (showing the page on the Hub), it takes the primary and the footer button steps down.

### Extension widgets
Extensions ship a `widget.css` and a `widget.js` in `plugins/<name>/`. The shipped ones (media, notifications, discord, weather, agents, battery) follow these conventions:
- The root element is `position: absolute` with `inset: 0` and lives inside a tile that already has the radius, the `--tile` background and `container-type: size`.
- Class names carry a short prefix per face: media `.mp-`, player sheet `.ps-`, lyrics `.ly-`, notifications `.nl-`, voice `.dv-`, text channel `.dc-`, member sheet `.dm-`, weather `.wx-`, forecast `.wf-`, agent sessions `.ag-`, agent usage `.au-`, session sheet `.as-`, battery `.bt-`.
- A sheet reuses the shared `.sheet-body`, `.sheet-title` and `.sheet-sub` classes, or fills the sheet itself as the player does.
- Colours come only from the custom properties listed under Colors. The only literals are black in a shadow or a mask, and the white and black overlays the media widget draws on top of album art.
- Adaptation uses `@container` queries on the tile size. A widget has a layout for the tile one button wide (150px or less) and for the half-button tile (74px or less), and keeps its one essential figure or control in both.
- Scrolling lists set `scrollbar-width: none` and `touch-action: pan-y` so a vertical drag scrolls and a horizontal drag still changes page.
- Transitions use `var(--ease)` with the durations listed above.

## Do's and Don'ts

### Do:
- **Do** take every colour from the custom properties listed under Colors, or from a `color-mix` of them.
- **Do** set `--accent-raw` when the accent changes, and read `--accent`.
- **Do** show an on, active or current state with a full `--accent` fill and `--on-accent` content.
- **Do** keep `--accent-hi` to thin marks, small icons and short text.
- **Do** keep meter fills neutral and switch to `--accent-hi` only when the level needs attention.
- **Do** keep Hub touch targets at 44px or more.
- **Do** make a widget fill its tile with `inset: 0` and adapt with `@container` queries.
- **Do** give a widget a layout for the tile one button wide (about 110 by 108px) and for the half-button tile. Keep the number and shorten the name.
- **Do** size a large figure with `min()` of a `cqh` and a `cqw` value, so it follows the tile height and never exceeds the tile width.
- **Do** open a sheet for detail that does not fit a tile, and build it from the shared sheet classes.
- **Do** use `var(--ease)` for transitions, 120ms for press and 180ms for state.
- **Do** keep text on a key, a slider, a meter or a list row to one line with an ellipsis, and use tabular numerals.
- **Do** pick font sizes from the ramp (12, 13, 14, 15, 16, 18, 20, 22, 26px) and radii from the radius scale.
- **Do** dim any bright image the way cover art is dimmed.
- **Do** draw new icons as a single stroked path on a 24 by 24 viewBox at 1.75 with round caps.
- **Do** present a choice in the setup assistant as a setup key, with the chosen key on the accent fill and `aria-pressed`.
- **Do** keep one primary button per setup step and per window.
- **Do** write every string in French in the code and give it an English translation that follows the same rules: sentence case, the same length budget, no uppercase styling.

### Don't:
- **Don't** put a border or a shadow on a Hub tile. The fill is the tile.
- **Don't** add a second hue to the Hub. `--warn` and `--danger` stay in the editor.
- **Don't** write `--accent` directly. The clamp on `--accent-raw` is what keeps a picked colour dark enough.
- **Don't** use pure white, or fill a large area with `--accent-hi`.
- **Don't** use the white overlays (12% to 14%) or the black veil anywhere but on top of album art or a user image.
- **Don't** use gradient text. Lyric letters light up with a colour transition.
- **Don't** use the full accent fill as decoration on something that is not on, active, current or waiting.
- **Don't** add motion that loops or plays without a touch or a state change. The working pulse on an agent dot and the working loop of the logo on a loading screen are the only loops.
- **Don't** use media queries for widget layout. The tile size decides, not the screen.
- **Don't** redeclare the theme custom properties inside an extension.
